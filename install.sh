#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

for commande in python3 gnome-extensions zip; do
    if ! command -v "$commande" >/dev/null 2>&1; then
        printf 'Commande requise introuvable : %s\n' "$commande" >&2
        exit 1
    fi
done

if ! python3 -c 'from gi.repository import Gio' >/dev/null 2>&1; then
    printf 'Liaisons Python GObject requises : installez python3-gi.\n' >&2
    exit 1
fi

mkdir -p dist
gnome-extensions pack --force --extra-source=apod.py --extra-source=fusee-symbolic.svg \
    --extra-source=informations.js --out-dir=dist .
gnome-extensions install --force dist/nasa-apod@local.shell-extension.zip

printf '\nInstallation terminée. Fermez puis rouvrez la session GNOME.\n'
printf 'Puis : gnome-extensions enable nasa-apod@local\n'
