from datetime import date
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import Mock, patch
from urllib.error import URLError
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

    def test_100_publications_depuis_categorie_archive(self):
        categorie = '{"post_types":["image-article"],"base_terms":"{\\"category\\":\\"123\\"}"}'
        archive = f"<div data-starting-query='{categorie}'></div>".encode()
        publications = [
            {"link": f"{apod.SITE}/image-article/apod-{indice}/"} for indice in range(100)
        ]
        with patch("apod.recuperer", side_effect=[archive, json.dumps(publications).encode()]) as reseau:
            urls = apod.dernieres_publications()
        self.assertEqual(len(urls), 100)
        self.assertIn("categories=123&per_page=100", reseau.call_args.args[0])
        self.assertEqual(urls[-1], publications[-1]["link"])
        with patch("apod.recuperer", side_effect=[archive, b"[]"]):
            with self.assertRaisesRegex(ValueError, "au lieu de 100"):
                apod.dernieres_publications()

    def test_aleatoire_ecarte_video_sans_sortir_des_100(self):
        urls = [f"{apod.SITE}/image-article/apod-{indice}/" for indice in range(100)]
        with patch("apod.dernieres_publications", return_value=urls), \
                patch("apod.random.shuffle"), \
                patch("apod.recuperer", side_effect=[page(False).encode(), page().encode()]) as reseau:
            photo = apod.choisir_photo(True)
        self.assertEqual(photo["page"], urls[1])
        self.assertEqual(reseau.call_count, 2)
        with patch("apod.dernieres_publications", return_value=urls), \
                patch("apod.random.shuffle"), \
                patch("apod.recuperer", return_value=page(False).encode()) as reseau:
            with self.assertRaises(apod.PasDePhoto):
                apod.choisir_photo(True)
        self.assertEqual(reseau.call_count, 100)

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
            (dossier / "etat.json").write_text(json.dumps(ancien_etat))
            with patch("apod.choisir_photo", return_value=photo) as choisir, \
                    patch("apod.recuperer", return_value=b"\xff\xd8\xffimage"):
                etat = apod.executer(dossier, "actualiser")
                choisir.assert_called_once_with(False)
            self.assertNotIn("mode_aleatoire", etat)
            self.assertEqual(etat["verification"], date.today().isoformat())
            with patch("apod.choisir_photo", side_effect=AssertionError("déjà vérifié")):
                self.assertEqual(apod.executer(dossier, "actualiser"), etat)
            (dossier / "etat.json").write_text('{"favoris":[]}')
            with self.assertRaisesRegex(ValueError, "État APOD invalide"):
                apod.executer(dossier, "etat")
            self.assertEqual((dossier / "etat.json").read_text(), '{"favoris":[]}')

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
