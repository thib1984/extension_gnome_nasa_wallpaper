from datetime import date, timedelta
from contextlib import nullcontext
from io import StringIO
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import HTTPError, URLError
from urllib.request import Request

import apod


def page(image=True, date_avec_deux_points=False):
    media = (
        '<a href="https://assets.science.nasa.gov/content/dam/photo.jpg">'
        '<img src="https://assets.science.nasa.gov/dynamicimage/assets/photo.jpg?w=20"></a>'
        if image else '<iframe src="https://www.youtube.com/embed/exemple"></iframe>'
    )
    return f"""
        <meta property="og:image" content="https://exemple.net/mauvaise-photo.jpg">
        <h1>Titre du site, pas de la photo</h1>
        <div class="hds-media-detail-hero autre-classe">
            <div>{media}</div>
            <h2>Une galaxie &amp; ses étoiles</h2>
            <p class="media-detail-hero__description">
                <strong>Explanation:</strong> Une <a href="#">belle</a> galaxie.<br>
                Deuxième ligne. <strong>Tomorrow's picture:</strong> surprise
            </p>
            <table><tr><th>Date{':' if date_avec_deux_points else ''}</th>
                <td>December 21, 2026</td></tr>
                <tr><th>Credit &amp; Copyright:</th><td>Alice &amp; Bob</td></tr>
            </table>
        </div><p>Texte hors légende</p>
    """


class TestAPOD(unittest.TestCase):
    def test_codes_erreur_distinguent_reseau_et_action(self):
        for erreur, code in (
            (URLError("hors ligne"), 75),
            (HTTPError(apod.ACCUEIL, 503, "indisponible", {}, None), 75),
            (HTTPError(apod.ACCUEIL, 429, "limite", {}, None), 75),
            (HTTPError(apod.ACCUEIL, 404, "absente", {}, None), 1),
            (apod.PasDePhoto("vidéo"), 1),
            (OSError("fichier local inaccessible"), 1),
        ):
            with self.subTest(erreur=erreur), \
                    patch("sys.argv", ["apod.py", "jour"]), \
                    patch("apod.verrouiller", return_value=nullcontext()), \
                    patch("apod.executer", side_effect=erreur), \
                    patch("sys.stderr", new_callable=StringIO):
                self.assertEqual(apod.main(), code)

    def test_erreurs_transport_normalisees_sans_masquer_http(self):
        for erreur in (
            TimeoutError("délai dépassé"), ConnectionError("connexion interrompue"),
            HTTPError(apod.ACCUEIL, 404, "absente", {}, None),
        ):
            with self.subTest(erreur=erreur), \
                    patch("apod.getproxies", return_value={"https": "http://proxy.exemple:8080"}), \
                    patch("apod.build_opener") as ouvrir:
                ouvrir.return_value.open.side_effect = erreur
                with self.assertRaises(URLError) as levee:
                    apod.recuperer(apod.ACCUEIL)
                if isinstance(erreur, HTTPError):
                    self.assertIs(levee.exception, erreur)
                else:
                    self.assertIs(levee.exception.__cause__, erreur)

    def test_formats_accueil_et_archive(self):
        for deux_points in (False, True):
            with self.subTest(deux_points=deux_points):
                photo = apod.lire_photo(page(date_avec_deux_points=deux_points), apod.ACCUEIL)
                self.assertEqual(photo["titre"], "Une galaxie & ses étoiles")
                self.assertEqual(photo["date"], "2026-12-21")
                self.assertEqual(photo["legende"], "Une belle galaxie. Deuxième ligne.")
                self.assertEqual(photo["credits"], "Alice & Bob")
                self.assertEqual(photo["image"], "https://assets.science.nasa.gov/content/dam/photo.jpg")
        accueil = page().replace(
            'href="https://assets.science.nasa.gov/content/dam/photo.jpg"',
            'href="https://science.nasa.gov/image-article/apod-exemple/"')
        self.assertEqual(
            apod.lire_photo(accueil, apod.ACCUEIL)["image"],
            "https://assets.science.nasa.gov/content/dam/photo.jpg")

    def test_video_et_page_inconnue(self):
        with self.assertRaises(apod.PasDePhoto):
            apod.lire_photo(page(image=False), apod.ACCUEIL)
        with self.assertRaisesRegex(ValueError, "non reconnue"):
            apod.lire_photo("<html>Site modifié</html>", apod.ACCUEIL)
        with self.assertRaisesRegex(ValueError, "pas une image"):
            apod.extension_image(b"<html>Erreur du proxy</html>")

    def test_aleatoire_couvre_tout_historique(self):
        dernier = (date.today() - apod.PREMIER_APOD).days
        for decalage in (0, dernier):
            with self.subTest(decalage=decalage), \
                    patch("apod.random.sample", return_value=[decalage]) as tirage, \
                    patch("apod.photo_a_date", return_value={"titre": "Photo"}) as chercher:
                self.assertEqual(apod.choisir_photo(True), {"titre": "Photo"})
                tirage.assert_called_once_with(range(dernier + 1), dernier + 1)
                chercher.assert_called_once_with(
                    (apod.PREMIER_APOD + timedelta(days=decalage)).isoformat())

    def test_aleatoire_ecarte_videos_et_dates_absentes_sans_masquer_erreurs(self):
        absente = HTTPError(apod.ACCUEIL, 404, "absente", {}, None)
        with patch("apod.random.sample", return_value=[0, 1, 2]), \
                patch("apod.photo_a_date", side_effect=[
                    apod.PasDePhoto("vidéo"), absente, {"titre": "Photo"},
                ]) as chercher:
            self.assertEqual(apod.choisir_photo(True), {"titre": "Photo"})
        self.assertEqual(chercher.call_count, 3)
        with patch("apod.random.sample", return_value=[0, 1]), \
                patch("apod.photo_a_date", side_effect=apod.PasDePhoto("vidéo")) as chercher:
            with self.assertRaises(apod.PasDePhoto):
                apod.choisir_photo(True)
        self.assertEqual(chercher.call_count, 2)
        for erreur in (URLError("hors ligne"), HTTPError(apod.ACCUEIL, 503, "erreur", {}, None)):
            with self.subTest(erreur=erreur), \
                    patch("apod.random.sample", return_value=[0]), \
                    patch("apod.photo_a_date", side_effect=erreur):
                with self.assertRaises(type(erreur)):
                    apod.choisir_photo(True)

    def test_photo_a_date_et_erreurs_conservent_etat(self):
        url = "https://apod.nasa.gov/apod/ap001221.html"
        ancienne_page = page().replace("December 21, 2026", "December 21, 2000")
        with patch("apod.recuperer", return_value=ancienne_page.encode()) as reseau:
            photo = apod.photo_a_date("2000-12-21")
        self.assertEqual(photo["page"], url)
        reseau.assert_called_once_with(url)
        with tempfile.TemporaryDirectory() as temporaire:
            dossier = Path(temporaire)
            with patch("apod.recuperer", side_effect=[ancienne_page.encode(), b"\xff\xd8\xffimage"]):
                etat = apod.executer(dossier, "date", "2000-12-21")
            self.assertEqual(etat["courante"]["date"], "2000-12-21")
            avant = (dossier / "etat.json").read_bytes()
            for valeur in (None, "1995-06-15", "2999-01-01", "20261221", "2026-02-30"):
                with self.subTest(valeur=valeur), self.assertRaises(ValueError):
                    apod.executer(dossier, "date", valeur)
            with patch("apod.recuperer", return_value=page(False).encode()):
                with self.assertRaises(apod.PasDePhoto):
                    apod.executer(dossier, "date", "2000-12-21")
            with patch("apod.recuperer", return_value=ancienne_page.encode()):
                with self.assertRaisesRegex(ValueError, "Aucune publication"):
                    apod.executer(dossier, "date", "2000-12-20")
            self.assertEqual((dossier / "etat.json").read_bytes(), avant)

    def test_favoris_hors_ligne_atomicite_et_nettoyage(self):
        photo = apod.lire_photo(page(), apod.ACCUEIL)
        with tempfile.TemporaryDirectory() as temporaire:
            dossier = Path(temporaire)
            with patch("apod.choisir_photo", return_value=photo), \
                    patch("apod.recuperer", return_value=b"\xff\xd8\xffimage-a"):
                premier = apod.executer(dossier, "jour")
            for slot in range(1, 11):
                apod.executer(dossier, "sauver", str(slot))
            with patch("apod.choisir_photo", return_value=photo) as choisir, \
                    patch("apod.recuperer", return_value=b"\xff\xd8\xffimage-b"):
                apod.executer(dossier, "aleatoire")
                choisir.assert_called_once_with(True)
            etat_avant_erreur = (dossier / "etat.json").read_bytes()
            with patch("apod.choisir_photo", side_effect=URLError("hors ligne")):
                with self.assertRaises(URLError):
                    apod.executer(dossier, "jour")
            self.assertEqual((dossier / "etat.json").read_bytes(), etat_avant_erreur)
            with patch("apod.recuperer", side_effect=AssertionError("aucun accès réseau")):
                etat = apod.executer(dossier, "charger", "10")
                self.assertEqual(etat["courante"], premier["courante"])
                self.assertEqual(len(etat["favoris"]), 10)
                self.assertTrue((dossier / etat["courante"]["fichier"]).is_file())
                for valeur in ("0", "11", "-1", "../1"):
                    with self.assertRaises(ValueError):
                        apod.executer(dossier, "sauver", valeur)
                etat = apod.executer(dossier, "effacer", "10")
                self.assertIsNone(etat["favoris"][9])
            orphelin = dossier / ("f" * 64 + ".jpg")
            orphelin.write_bytes(b"image orpheline")
            apod.executer(dossier, "effacer", "10")
            self.assertFalse(orphelin.exists())
            self.assertEqual(apod.lire_etat(dossier)["favoris"][0], premier["courante"])

    def test_actualisation_quotidienne_et_etat_corrompu(self):
        photo = apod.lire_photo(page(), apod.ACCUEIL)
        with tempfile.TemporaryDirectory() as temporaire:
            dossier = Path(temporaire)
            ancien_etat = {**apod.etat_initial(), "mode_aleatoire": True}
            del ancien_etat["recherche"]
            (dossier / "etat.json").write_text(json.dumps(ancien_etat))
            with patch("apod.choisir_photo", return_value=photo) as choisir, \
                    patch("apod.recuperer", return_value=b"\xff\xd8\xffimage"):
                etat = apod.executer(dossier, "actualiser")
                choisir.assert_called_once_with(False)
            self.assertNotIn("mode_aleatoire", etat)
            self.assertEqual(etat["recherche"], "derniere")
            self.assertEqual(etat["verification"], date.today().isoformat())
            with patch("apod.choisir_photo", side_effect=AssertionError("déjà vérifié")):
                self.assertEqual(apod.executer(dossier, "actualiser"), etat)
            (dossier / "etat.json").write_text('{"favoris":[]}')
            with self.assertRaisesRegex(ValueError, "État APOD invalide"):
                apod.executer(dossier, "etat")
            self.assertEqual((dossier / "etat.json").read_text(), '{"favoris":[]}')

    def test_recherche_persistante_pilote_actualisation(self):
        photo = apod.lire_photo(page(), apod.ACCUEIL)
        with tempfile.TemporaryDirectory() as temporaire:
            dossier = Path(temporaire)
            for action, mode, aleatoire in (
                    ("aleatoire", "aleatoire", True), ("jour", "derniere", False)):
                with self.subTest(mode=mode), \
                        patch("apod.choisir_photo", return_value=photo) as choisir, \
                        patch("apod.recuperer", return_value=b"\xff\xd8\xffimage"):
                    apod.executer(dossier, action)
                    choisir.assert_called_once_with(aleatoire)
                    etat = apod.lire_etat(dossier)
                    self.assertEqual(etat["recherche"], mode)
                    etat["verification"] = "1995-06-16"
                    (dossier / "etat.json").write_text(json.dumps(etat))
                    choisir.reset_mock()
                    apod.executer(dossier, "actualiser")
                    choisir.assert_called_once_with(aleatoire)
            etat["recherche"] = "invalide"
            (dossier / "etat.json").write_text(json.dumps(etat))
            with self.assertRaisesRegex(ValueError, "Mode de recherche invalide"):
                apod.lire_etat(dossier)

    def test_mode_persistant_et_etat_ancien(self):
        with tempfile.TemporaryDirectory() as temporaire:
            dossier = Path(temporaire)
            ancien = apod.etat_initial()
            del ancien["mode"]
            (dossier / "etat.json").write_text(json.dumps(ancien))
            self.assertEqual(apod.executer(dossier, "etat")["mode"], "stretched")
            for mode in ("wallpaper", "centered", "scaled", "blurred", "stretched"):
                apod.executer(dossier, "mode", mode)
                self.assertEqual(apod.lire_etat(dossier)["mode"], mode)
            with self.assertRaisesRegex(ValueError, "Mode"):
                apod.executer(dossier, "mode", "invalide")
            self.assertEqual(apod.lire_etat(dossier)["mode"], "stretched")

    def test_interrupteurs_et_actualisation_desactivee(self):
        with tempfile.TemporaryDirectory() as temporaire:
            dossier = Path(temporaire)
            ancien = apod.etat_initial()
            del ancien["actualisation_auto"], ancien["afficher_info"]
            (dossier / "etat.json").write_text(json.dumps(ancien))
            self.assertTrue(apod.lire_etat(dossier)["actualisation_auto"])
            self.assertTrue(apod.lire_etat(dossier)["afficher_info"])
            for option in ("actualisation_auto", "afficher_info"):
                apod.executer(dossier, option, "false")
                self.assertFalse(apod.lire_etat(dossier)[option])
                with self.assertRaisesRegex(ValueError, "Valeur invalide"):
                    apod.executer(dossier, option, "invalide")
            with patch("apod.choisir_photo", side_effect=AssertionError("aucun réseau")):
                self.assertFalse(apod.executer(dossier, "actualiser")["actualisation_auto"])
            for option in ("actualisation_auto", "afficher_info"):
                apod.executer(dossier, option, "true")
                self.assertTrue(apod.lire_etat(dossier)[option])

    def test_urls_et_redirections_limitees_a_nasa(self):
        for url in (
            "http://science.nasa.gov/apod/", "file:///etc/passwd",
            "https://science.nasa.gov.exemple.net/photo.jpg",
            "https://utilisateur@science.nasa.gov/apod/",
            "https://assets.science.nasa.gov:8443/photo.jpg",
        ):
            with self.subTest(url=url), self.assertRaises(ValueError):
                apod.verifier_url(url)
        with self.assertRaises(ValueError):
            apod.RedirectionNASA().redirect_request(
                None, None, 302, "", {}, "https://exemple.net/photo.jpg")

    def test_proxy_gnome_resolu_pour_chaque_adresse(self):
        resolveur = Mock()
        resolveur.lookup.side_effect = [
            ["http://proxy.exemple:8080"], ["direct://"], ["socks://proxy.exemple:1080"],
        ]
        proxy = apod.ProxyGNOME(resolveur)
        accueil = Request(apod.ACCUEIL)
        image = Request("https://assets.science.nasa.gov/content/dam/photo.jpg")
        with patch.object(proxy, "proxy_open") as ouvrir:
            proxy.https_open(accueil)
            ouvrir.assert_called_once_with(accueil, "http://proxy.exemple:8080", "https")
            self.assertIsNone(proxy.https_open(image))
            self.assertEqual(ouvrir.call_count, 1)
            with self.assertRaisesRegex(ValueError, "non pris en charge"):
                proxy.https_open(image)
        self.assertEqual(resolveur.lookup.call_args_list[0].args, (apod.ACCUEIL, None))
        self.assertEqual(resolveur.lookup.call_args_list[1].args, (image.full_url, None))


if __name__ == "__main__":
    unittest.main()
