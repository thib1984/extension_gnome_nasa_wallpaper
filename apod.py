#!/usr/bin/env python3
"""Récupération APOD et conservation locale des dix favoris, sans dépendance."""

import argparse
from contextlib import contextmanager
from datetime import date, datetime
import fcntl
import hashlib
from html.parser import HTMLParser
import json
import os
from pathlib import Path
import random
import re
import sys
import tempfile
from urllib.error import URLError
from urllib.parse import urlencode, urljoin, urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener, getproxies


SITE = "https://science.nasa.gov"
ACCUEIL = f"{SITE}/apod/"
ARCHIVE = f"{ACCUEIL}archive/"
PREMIER_APOD = date(1995, 6, 16)
NOM_IMAGE = re.compile(r"[a-f0-9]{64}\.(?:jpg|png|webp|gif)")
BALISES_VIDES = {
    "area", "base", "br", "col", "embed", "hr", "img", "input",
    "link", "meta", "param", "source", "track", "wbr",
}


class PasDePhoto(ValueError):
    """Une publication vidéo ne peut pas devenir un fond d'écran."""


def verifier_url(url):
    cible = urlsplit(url)
    if (cible.scheme != "https"
            or cible.hostname not in {"apod.nasa.gov", "science.nasa.gov", "assets.science.nasa.gov"}
            or cible.username or cible.password or cible.port not in (None, 443)):
        raise ValueError(f"Adresse NASA non autorisée : {url}")
    return url


class RedirectionNASA(HTTPRedirectHandler):
    def redirect_request(self, requete, flux, code, message, entetes, url):
        verifier_url(url)
        return super().redirect_request(requete, flux, code, message, entetes, url)


class ProxyGNOME(ProxyHandler):
    def __init__(self, resolveur):
        super().__init__({})
        self.resolveur = resolveur

    def https_open(self, requete):
        from gi.repository import GLib

        try:
            routes = self.resolveur.lookup(requete.full_url, None)
        except GLib.Error as erreur:
            raise OSError(f"Résolution du proxy GNOME impossible : {erreur.message}") from erreur
        if not routes:
            raise OSError("Aucune route renvoyée par le proxy GNOME.")
        proxy = routes[0]
        if proxy == "direct://":
            return None
        if urlsplit(proxy).scheme != "http":
            raise ValueError("Type de proxy GNOME non pris en charge : "
                             f"{urlsplit(proxy).scheme}.")
        return self.proxy_open(requete, proxy, "https")


def recuperer(url, limite=4 * 1024 * 1024):
    requete = Request(verifier_url(url), headers={"User-Agent": "NASA-APOD-GNOME/1.0"})
    proxys = getproxies()
    if any(cle in proxys for cle in ("http", "https", "all")):
        proxy = ProxyHandler(proxys)
    else:
        from gi.repository import Gio
        proxy = ProxyGNOME(Gio.ProxyResolver.get_default())
    with build_opener(proxy, RedirectionNASA()).open(requete, timeout=40) as reponse:
        contenu = reponse.read(limite + 1)
        if len(contenu) > limite:
            raise ValueError("Réponse NASA trop volumineuse.")
        return contenu


class PageAPOD(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.pile = []
        self.profondeur = None
        self.captures = []
        self.photo = {}
        self.libelle = ""
        self.video = False

    def handle_starttag(self, balise, attributs):
        attributs = dict(attributs)
        classes = attributs.get("class", "").split()
        if balise not in BALISES_VIDES:
            self.pile.append(balise)
        if "hds-media-detail-hero" in classes:
            self.profondeur = len(self.pile)
        if self.profondeur is None:
            return
        if balise in {"iframe", "video"}:
            self.video = True
        if balise == "a":
            url = urljoin(SITE, attributs.get("href", ""))
            if (urlsplit(url).hostname == "assets.science.nasa.gov"
                    and "/content/dam/" in urlsplit(url).path):
                self.photo.setdefault("image", verifier_url(url))
        if balise == "img":
            source = urlsplit(urljoin(SITE, attributs.get("src", "")))
            if (source.hostname == "assets.science.nasa.gov"
                    and source.path.startswith("/dynamicimage/assets/")):
                chemin = source.path.replace("/dynamicimage/assets/", "/content/dam/", 1)
                self.photo.setdefault("image", f"https://assets.science.nasa.gov{chemin}")
        cle = None
        if balise in {"h1", "h2"} and "titre" not in self.photo:
            cle = "titre"
        elif "media-detail-hero__description" in classes:
            cle = "legende"
        elif balise in {"th", "td"}:
            cle = balise
        if cle:
            self.captures.append((len(self.pile), cle, []))
        if balise == "br":
            self.handle_data(" ")

    def handle_endtag(self, balise):
        if balise not in self.pile:
            return
        profondeur = len(self.pile) - self.pile[::-1].index(balise)
        while self.captures and self.captures[-1][0] >= profondeur:
            _, cle, morceaux = self.captures.pop()
            texte = " ".join("".join(morceaux).split())
            if cle == "th":
                self.libelle = texte
            elif cle == "td":
                if self.libelle.rstrip(":") == "Date":
                    self.photo["date"] = datetime.strptime(texte, "%B %d, %Y").date().isoformat()
                elif "Credit" in self.libelle:
                    self.photo["credits"] = texte
            else:
                self.photo[cle] = texte
        if self.profondeur is not None and profondeur <= self.profondeur:
            self.profondeur = None
        del self.pile[profondeur - 1:]

    def handle_data(self, texte):
        for _, _, morceaux in self.captures:
            morceaux.append(texte)


def lire_photo(html, url):
    page = PageAPOD()
    page.feed(html)
    photo = page.photo
    if not photo.get("image") and page.video:
        raise PasDePhoto("Cet APOD est une vidéo. Le fond actuel est conservé.")
    if not all(photo.get(cle) for cle in ("titre", "legende", "date", "image")):
        raise ValueError("Page APOD non reconnue : image, date ou légende manquante.")
    photo["legende"] = re.sub(r"^Explanation:\s*", "", photo["legende"])
    photo["legende"] = re.split(
        r"Tomorrow['’]s (?:image|picture):", photo["legende"], flags=re.IGNORECASE)[0].strip()
    if not photo["legende"]:
        raise ValueError("Légende APOD vide.")
    photo["page"] = verifier_url(url)
    photo.setdefault("credits", "")
    return photo


class PageArchive(HTMLParser):
    def __init__(self):
        super().__init__()
        self.categorie = None

    def handle_starttag(self, balise, attributs):
        attributs = dict(attributs)
        if "data-starting-query" in attributs:
            requete = json.loads(attributs["data-starting-query"])
            if requete.get("post_types") == ["image-article"]:
                self.categorie = json.loads(requete["base_terms"])["category"]


def dernieres_publications():
    archive = PageArchive()
    archive.feed(recuperer(ARCHIVE).decode("utf-8"))
    if not archive.categorie or not str(archive.categorie).isdigit():
        raise ValueError("Catégorie APOD introuvable dans les archives NASA.")
    parametres = urlencode({
        "categories": archive.categorie, "per_page": 100,
        "orderby": "date", "order": "desc", "_fields": "link",
    })
    publications = json.loads(recuperer(f"{SITE}/wp-json/wp/v2/image-article?{parametres}"))
    urls = list(dict.fromkeys(verifier_url(article["link"]) for article in publications))
    if len(urls) != 100:
        raise ValueError(f"Archive NASA incomplète : {len(urls)} publications au lieu de 100.")
    return urls


def choisir_photo(aleatoire=False):
    urls = dernieres_publications() if aleatoire else [ACCUEIL]
    if aleatoire:
        random.shuffle(urls)
    for url in urls:
        try:
            return lire_photo(recuperer(url).decode("utf-8"), url)
        except PasDePhoto:
            if not aleatoire:
                raise
    raise PasDePhoto("Aucune photo parmi les 100 dernières publications APOD.")


def photo_a_date(valeur):
    try:
        jour = date.fromisoformat(valeur)
    except (TypeError, ValueError):
        raise ValueError("Date attendue au format AAAA-MM-JJ.") from None
    if jour.isoformat() != valeur or not PREMIER_APOD <= jour <= date.today():
        raise ValueError("Date attendue entre le 16 juin 1995 et aujourd'hui.")
    url = f"https://apod.nasa.gov/apod/ap{jour:%y%m%d}.html"
    photo = lire_photo(recuperer(url).decode("utf-8"), url)
    if photo["date"] != valeur:
        raise ValueError("Aucune publication APOD trouvée à cette date.")
    return photo


def extension_image(contenu):
    if contenu.startswith(b"\xff\xd8\xff"):
        return "jpg"
    if contenu.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if contenu[:6] in (b"GIF87a", b"GIF89a"):
        return "gif"
    if contenu.startswith(b"RIFF") and contenu[8:12] == b"WEBP":
        return "webp"
    raise ValueError("Le téléchargement NASA n'est pas une image JPEG, PNG, GIF ou WebP.")


def ecrire_atomique(chemin, contenu):
    with tempfile.NamedTemporaryFile(dir=chemin.parent, delete=False) as fichier:
        temporaire = Path(fichier.name)
        try:
            fichier.write(contenu)
            fichier.flush()
            os.fsync(fichier.fileno())
        except BaseException:
            temporaire.unlink(missing_ok=True)
            raise
    try:
        temporaire.replace(chemin)
    finally:
        temporaire.unlink(missing_ok=True)


def etat_initial():
    return {
        "verification": "", "courante": None,
        "precedente": None, "favoris": [None] * 10, "mode": "stretched",
        "actualisation_auto": True, "afficher_info": True,
    }


def lire_etat(dossier):
    chemin = dossier / "etat.json"
    if not chemin.exists():
        return etat_initial()
    etat = json.loads(chemin.read_text(encoding="utf-8"))
    if (not isinstance(etat, dict)
            or not isinstance(etat.get("verification"), str)
            or not isinstance(etat.get("favoris"), list)
            or len(etat["favoris"]) != 10
            or "courante" not in etat or "precedente" not in etat):
        raise ValueError("État APOD invalide. Conservez etat.json avant toute réparation.")
    for photo in [etat["courante"], *etat["favoris"]]:
        if photo is not None and (
                not isinstance(photo, dict)
                or not all(isinstance(photo.get(cle), str)
                           for cle in ("titre", "legende", "credits", "date", "page", "image", "fichier"))
                or not NOM_IMAGE.fullmatch(photo["fichier"])):
            raise ValueError("Photo enregistrée invalide dans etat.json.")
    if etat["precedente"] is not None and (
            not isinstance(etat["precedente"], str)
            or not NOM_IMAGE.fullmatch(etat["precedente"])):
        raise ValueError("Image précédente invalide dans etat.json.")
    etat.setdefault("mode", "stretched")
    if etat["mode"] not in ("stretched", "wallpaper", "centered", "scaled", "blurred"):
        raise ValueError("Mode de fond d'écran invalide dans etat.json.")
    for cle in ("actualisation_auto", "afficher_info"):
        etat.setdefault(cle, True)
        if not isinstance(etat[cle], bool):
            raise ValueError(f"Option {cle} invalide dans etat.json.")
    etat.pop("mode_aleatoire", None)
    return etat


def telecharger_photo(photo, dossier):
    contenu = recuperer(photo["image"], limite=100 * 1024 * 1024)
    nom = f"{hashlib.sha256(contenu).hexdigest()}.{extension_image(contenu)}"
    chemin = dossier / nom
    if not chemin.exists():
        ecrire_atomique(chemin, contenu)
    return {**photo, "fichier": nom}


def executer(dossier, action, valeur=None):
    etat = lire_etat(dossier)
    aujourd_hui = date.today().isoformat()
    if action == "actualiser" and not etat["actualisation_auto"]:
        return etat
    if action == "actualiser" and etat["verification"] == aujourd_hui:
        if etat["courante"] and (dossier / etat["courante"]["fichier"]).is_file():
            return etat
    if action in {"jour", "aleatoire", "actualiser", "date"}:
        photo = photo_a_date(valeur) if action == "date" else choisir_photo(action == "aleatoire")
        photo = telecharger_photo(photo, dossier)
        etat["precedente"] = etat["courante"]["fichier"] if etat["courante"] else None
        etat["courante"] = photo
        etat["verification"] = aujourd_hui
    elif action == "mode":
        if valeur not in ("stretched", "wallpaper", "centered", "scaled", "blurred"):
            raise ValueError("Mode de fond d'écran invalide.")
        etat["mode"] = valeur
    elif action in {"actualisation_auto", "afficher_info"}:
        if valeur not in ("true", "false"):
            raise ValueError(f"Valeur invalide pour {action}.")
        etat[action] = valeur == "true"
    elif action in {"sauver", "charger", "effacer"}:
        if valeur is None or not valeur.isdigit() or not 1 <= int(valeur) <= 10:
            raise ValueError("Emplacement favori attendu entre 1 et 10.")
        indice = int(valeur) - 1
        if action == "sauver":
            if not etat["courante"] or not (dossier / etat["courante"]["fichier"]).is_file():
                raise ValueError("Aucune photo locale à sauvegarder.")
            etat["favoris"][indice] = etat["courante"].copy()
        elif action == "charger":
            photo = etat["favoris"][indice]
            if not photo or not (dossier / photo["fichier"]).is_file():
                raise ValueError("Cet emplacement est vide ou son image locale est manquante.")
            etat["precedente"] = etat["courante"]["fichier"] if etat["courante"] else None
            etat["courante"] = photo.copy()
            etat["verification"] = aujourd_hui
        else:
            etat["favoris"][indice] = None
    elif action == "etat":
        return etat
    else:
        raise ValueError(f"Action inconnue : {action}")
    ecrire_atomique(dossier / "etat.json", json.dumps(
        etat, ensure_ascii=False, indent=2).encode("utf-8"))
    conserves = {photo["fichier"] for photo in [etat["courante"], *etat["favoris"]] if photo}
    conserves.add(etat["precedente"])
    for fichier in dossier.iterdir():
        if NOM_IMAGE.fullmatch(fichier.name) and fichier.name not in conserves:
            fichier.unlink()
    return etat


@contextmanager
def verrouiller(dossier):
    dossier.mkdir(mode=0o700, parents=True, exist_ok=True)
    with (dossier / "operation.lock").open("a") as verrou:
        try:
            fcntl.flock(verrou, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError as erreur:
            raise ValueError("Une opération APOD est déjà en cours.") from erreur
        yield


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--dossier", type=Path, default=Path(
        os.environ.get("XDG_DATA_HOME", str(Path.home() / ".local/share"))) / "nasa-apod")
    parser.add_argument("action", choices=(
        "etat", "actualiser", "jour", "aleatoire", "date", "sauver", "charger", "effacer", "mode",
        "actualisation_auto", "afficher_info"))
    parser.add_argument("valeur", nargs="?")
    args = parser.parse_args()
    try:
        with verrouiller(args.dossier):
            etat = executer(args.dossier, args.action, args.valeur)
        print(json.dumps(etat, ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError, URLError) as erreur:
        print(f"NASA APOD : {erreur}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
