# Fonds d’écran NASA APOD

Extension pour **GNOME Shell 46**, version détectée sur cette machine.
Python 3, ses liaisons GObject (`python3-gi`) et les outils `bash`,
`gnome-extensions` et `zip` doivent être installés. Aucune clé API.

## Installation

Depuis un terminal dans votre session GNOME, clonez le dépôt puis lancez
l'installation :

```sh
git clone https://github.com/thib1984/extension_gnome_nasa_wallpaper.git
cd extension_gnome_nasa_wallpaper
./install.sh
```

Fermez puis rouvrez votre session GNOME, puis activez l'extension :

```bash
gnome-extensions enable nasa-apod@local
```

Sous Wayland, `Alt+F2`, `r` ne redémarre pas GNOME Shell.
Le script produit aussi le paquet installable :
`dist/nasa-apod@local.shell-extension.zip`. Il ne nécessite ni `make` ni `sudo`.
Il installe l'extension pour votre compte et conserve vos données.

### Mise à jour

Depuis le dossier du dépôt :

```sh
git pull
./install.sh
```

Fermez puis rouvrez votre session et réactivez l'extension si nécessaire.

## Utilisation

Cliquez sur l'icône de fusée dans la barre supérieure :

- **Dernière photo** : télécharge et applique la dernière image publiée sur
  <https://science.nasa.gov/apod/>.
- **Photo aléatoire (tout l’historique)** : tire une date entre le 16 juin 1995
  et aujourd'hui, puis télécharge et applique son image. Les publications vidéo
  et les dates sans publication sont écartées.
- **Actualiser** : force une nouvelle récupération selon le mode sélectionné,
  même si une actualisation a déjà eu lieu aujourd'hui ou si l'actualisation
  automatique est désactivée.
- **Choisir une date** : sélectionnez une date dans le calendrier ou saisissez-la
  au format `AAAA-MM-JJ`, puis cliquez sur **Appliquer**. Les archives commencent
  le 16 juin 1995 ; la touche Entrée dans le champ déplace le calendrier.
  Les boutons « et » dans l'en-tête changent directement l'année ; les week-ends
  restent affichés sans grisage.
- **Affichage du fond** : étiré (par défaut), original centré à sa taille
  réelle, adapté sans déformation, adapté avec bords floutés ou mosaïque à
  taille réelle. Le flou est rendu par GNOME Shell sur chaque écran ; il
  disparaît lorsque l'extension est désactivée.
- **Actualisation automatique** : active ou suspend le chargement quotidien ;
  une fois désactivée, l'extension ne réapplique plus sa photo, même après un
  redémarrage de l'extension ou de la session. Les actions manuelles restent disponibles.
- **Afficher le bouton d’information** : affiche ou masque le « i » en bas à
  droite du bureau. Son survol affiche la légende et les crédits.
- **Favoris — 10 emplacements** : chaque emplacement permet de sauver la photo
  actuelle, de l'appliquer sans réseau, de la remplacer ou de le vider.

Survolez l'icône pour afficher le nom de l'extension ; la dernière entrée du
menu affiche sa version et ouvre le dépôt GitHub.

La première ligne du menu affiche le titre et la date de la photo actuelle.
Les modes de recherche et d'affichage et les interrupteurs sont conservés
entre les sessions. Un point indique le mode de recherche sélectionné.

Par défaut, l'extension récupère la dernière image publiée, jamais une image
aléatoire. Les boutons **Dernière photo** et **Photo aléatoire (tout l’historique)**
appliquent une image et sélectionnent le mode des prochaines actualisations.
Si l'actualisation automatique est activée, à chaque ouverture de
session, l'extension vérifie la sélection quotidienne selon ce mode
et réapplique la photo sélectionnée si elle a déjà été vérifiée aujourd'hui.
Une vérification toutes les heures détecte ensuite les changements de jour,
selon la date locale. Il n'y a pas de
minuteur qui change l'image chaque heure. Un favori choisi reste affiché jusqu'au
prochain jour ou à une action manuelle. Il en va de même pour une photo aléatoire.

Les variantes claire et sombre du fond d'écran sont mises à jour ensemble.
Le mode d'affichage GNOME est modifié ; l'écran de verrouillage reste inchangé.
Une extension affichant ses propres icônes de bureau peut masquer le « i ».
Désactiver l'extension arrête les téléchargements et le minuteur, sans restaurer
l'ancien fond d'écran ni supprimer les favoris.

## Données et réseau

Images, légendes, crédits et favoris restent dans
`${XDG_DATA_HOME:-~/.local/share}/nasa-apod/`. Les dix emplacements sont persistants.
Les images non référencées sont nettoyées ; l'image précédente reste conservée.
Plusieurs favoris peuvent référencer la même image sans la dupliquer.

Le tirage aléatoire couvre toutes les dates depuis le premier APOD,
sans limite aux publications récentes et sans clé API.
L'extension lit le bloc APOD réel, pas l'image de partage des métadonnées.
Les images sont téléchargées à leur résolution source.

Seuls les hôtes HTTPS `apod.nasa.gov`, `science.nasa.gov` et
`assets.science.nasa.gov` sont autorisés,
y compris lors des redirections. Les variables de proxy système `HTTP_PROXY` et
`HTTPS_PROXY` sont prioritaires. Si elles sont absentes, le proxy GNOME est
résolu pour chaque adresse, y compris via un script de configuration automatique.
Seule la première route proposée est utilisée ; les proxys HTTP et l'accès direct
sont pris en charge. La limite est de 100 Mio par image et le délai réseau de
40 secondes par requête.

Le menu affiche **✓ OK** ou une croix **✕** rouge suivie du détail des erreurs, sans notification
GNOME. Chaque erreur reste affichée jusqu'à la réussite de l'opération
correspondante : service APOD, validation de la date, application du fond ou
ouverture du dépôt GitHub. Les erreurs indépendantes restent visibles ; changer
une option ou lire une photo en cache ne valide pas le rétablissement du réseau.
Un échec de lancement du service disparaît dès qu'un nouveau sous-processus
démarre, sans effacer les erreurs réseau ou celles d'une action particulière.
Une récupération réussie prouve la reprise du réseau, mais ne résout pas une
erreur propre à une autre action ou à une autre date. Le service utilise le code
de sortie 75 pour une panne réseau temporaire ; une publication absente
(HTTP 404) ou une vidéo reste une erreur de l'action concernée.
En cas d'erreur réseau, de page modifiée ou d'APOD vidéo choisi, le fond actuel
reste inchangé. Les favoris restent
utilisables hors ligne. Les légendes restent dans la langue publiée par NASA.
Les crédits sont conservés : certaines images APOD sont protégées par les droits
de leur auteur, leur présence sur NASA ne les place pas toutes dans le domaine public.

## Vérification et désactivation

```bash
python3 -m unittest discover -s tests -v
node --test tests/test_extension.cjs
node tests/informations.test.cjs
gnome-extensions disable nasa-apod@local
```

La désinstallation de l'extension conserve les données personnelles :

```bash
gnome-extensions uninstall nasa-apod@local
```
