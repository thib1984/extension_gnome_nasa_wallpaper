import Clutter from 'gi://Clutter';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import GObject from 'gi://GObject';
import Pango from 'gi://Pango';
import Shell from 'gi://Shell';
import St from 'gi://St';

import {Extension} from 'resource:///org/gnome/shell/extensions/extension.js';
import * as Animation from 'resource:///org/gnome/shell/ui/animation.js';
import * as Calendar from 'resource:///org/gnome/shell/ui/calendar.js';
import * as Main from 'resource:///org/gnome/shell/ui/main.js';
import * as PanelMenu from 'resource:///org/gnome/shell/ui/panelMenu.js';
import * as PopupMenu from 'resource:///org/gnome/shell/ui/popupMenu.js';

import {ajouterInfobulle, ajouterVersion} from './informations.js';

const SourceCalendrier = GObject.registerClass(class SourceCalendrier extends Calendar.EventSourceBase {
    get isLoading() { return false; }
    get hasCalendars() { return false; }
    requestRange() {}
    getEvents() { return []; }
    hasEvents() { return false; }
});

const CalendrierApod = GObject.registerClass(class CalendrierApod extends Calendar.Calendar {
    _buildHeader() {
        super._buildHeader();
        for (const [libelle, decalage, position] of [
            ['Année précédente', -1, 0],
            ['Année suivante', 1, -1],
        ]) {
            const bouton = new St.Button({
                label: decalage < 0 ? '«' : '»',
                style_class: 'pager-button',
                accessible_name: libelle,
                can_focus: true,
            });
            bouton.connect('clicked', () => {
                const date = this._selectedDate;
                const annee = date.getFullYear() + decalage;
                const mois = date.getMonth();
                const jour = Math.min(date.getDate(), new Date(annee, mois + 1, 0).getDate());
                this.setDate(new Date(annee, mois, jour, 12));
            });
            if (position === 0)
                this._topBox.insert_child_at_index(bouton, 0);
            else
                this._topBox.add_child(bouton);
        }
    }
});

export default class NasaApod extends Extension {
    _erreurs = new Map();

    enable() {
        this._erreurs.clear();
        this._dossier = GLib.build_filenamev([GLib.get_user_data_dir(), 'nasa-apod']);
        this._fond = new Gio.Settings({schema_id: 'org.gnome.desktop.background'});
        this._etat = null;
        this._occupe = false;
        this._fondsFloutes = [];
        this._bouton = new PanelMenu.Button(0.0, this.metadata.name);
        this._bouton.add_child(new St.Icon({
            gicon: Gio.icon_new_for_string(GLib.build_filenamev([this.path, 'fusee-symbolic.svg'])),
            style_class: 'system-status-icon',
        }));
        Main.panel.addToStatusArea(this.uuid, this._bouton);
        ajouterInfobulle(this, this._bouton);
        this._infobulle = new St.Label({
            style_class: 'nasa-apod-infobulle',
            visible: false,
            reactive: false,
        });
        this._infobulle.clutter_text.line_wrap = true;
        this._infobulle.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        Main.layoutManager.addChrome(this._infobulle);
        this._infoFond = new St.Button({
            label: 'i',
            style_class: 'nasa-apod-info-fond',
            accessible_name: 'Informations sur le fond NASA APOD',
            reactive: true,
            can_focus: true,
            visible: false,
        });
        Main.layoutManager._backgroundGroup.add_child(this._infoFond);
        this._positionnerInfoFond();
        this._moniteursSignal = Main.layoutManager.connect('monitors-changed', () => {
            this._positionnerInfoFond();
            if (this._fondsFloutes.length && this._etat?.mode === 'blurred' && this._etat.courante) {
                try {
                    this._afficherFondFloute(this._etat.courante);
                    this._definirErreur('Fond flouté');
                } catch (erreur) {
                    this._definirErreur('Fond flouté', erreur.message);
                }
            }
        });
        this._infoFond.connect('notify::hover', () => {
            if (this._infoFond.hover)
                this._montrerInfobulle(this._infoFond);
            else
                this._cacherInfobulle();
        });
        this._infoFond.connect('key-focus-in', () => this._montrerInfobulle(this._infoFond));
        this._infoFond.connect('key-focus-out', () => this._cacherInfobulle());
        this._bouton.menu.connect('open-state-changed', () => this._cacherInfobulle());
        this._construireMenu();
        this._executer('etat');
        this._minuteur = GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 3600, () => {
            if (this._etat?.actualisation_auto)
                this._executer('actualiser');
            return GLib.SOURCE_CONTINUE;
        });
    }

    _informations() {
        const photo = this._etat?.courante;
        if (!photo)
            return 'NASA APOD — aucune photo chargée.';
        return `${photo.titre}\n${photo.date}\n\n${photo.legende}\n\nCrédits : ${photo.credits || 'voir la page NASA'}`;
    }

    _positionnerInfoFond() {
        const moniteur = Main.layoutManager.primaryMonitor;
        if (moniteur)
            this._infoFond.set_position(moniteur.x + moniteur.width - 40,
                moniteur.y + moniteur.height - 40);
    }

    _montrerInfobulle(ancre) {
        this._infobulle.text = this._informations();
        const moniteur = Main.layoutManager.findMonitorForActor(ancre)
            ?? Main.layoutManager.primaryMonitor;
        if (!moniteur)
            return;
        this._infobulle.width = Math.min(480, moniteur.width - 24);
        this._infobulle.show();
        const [x, y] = ancre.get_transformed_position();
        const [, hauteur] = this._infobulle.get_preferred_height(this._infobulle.width);
        this._infobulle.set_position(
            Math.max(moniteur.x + 12, Math.min(x, moniteur.x + moniteur.width - this._infobulle.width - 12)),
            Math.max(moniteur.y + 12, Math.min(y - hauteur - 8,
                moniteur.y + moniteur.height - hauteur - 12)));
    }

    _cacherInfobulle() {
        this._infobulle?.hide();
    }

    _definirErreur(source, message = null) {
        if (message !== null) {
            this._erreurs.set(source, message);
            console.error(`[NASA APOD] ${message}`);
        } else {
            this._erreurs.delete(source);
        }
        this._actualiserStatut();
    }

    _actualiserStatut() {
        if (this._statut) {
            this._symboleStatut.text = this._erreurs.size ? '✕' : '✓';
            this._symboleStatut.style_class = this._erreurs.size ? 'nasa-apod-statut-erreur' : '';
            this._statut.label.text = this._erreurs.size
                ? [...this._erreurs].map(([origine, detail]) => `${origine} : ${detail}`).join('\n')
                : 'OK';
        }
    }

    _construireMenu() {
        const menu = this._bouton.menu;
        menu.removeAll();
        const photo = this._etat?.courante;
        const titre = new PopupMenu.PopupMenuItem(
            photo?.date ? `${photo.titre} (${photo.date})` : photo?.titre ?? 'NASA APOD',
            {reactive: false});
        titre.label.add_style_class_name('nasa-apod-titre');
        titre.label.clutter_text.ellipsize = Pango.EllipsizeMode.MIDDLE;
        menu.addMenuItem(titre);
        const actualiser = new PopupMenu.PopupMenuItem('Actualiser');
        actualiser.activate = () => this._executer(
            this._etat?.recherche === 'aleatoire' ? 'aleatoire' : 'jour');
        menu.addMenuItem(actualiser);
        for (const [libelle, action, recherche] of [
            ['Dernière photo', 'jour', 'derniere'],
            ['Photo aléatoire (tout l’historique)', 'aleatoire', 'aleatoire'],
        ]) {
            const element = new PopupMenu.PopupMenuItem(libelle);
            element.setOrnament((this._etat?.recherche ?? 'derniere') === recherche
                ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
            element.activate = () => this._executer(action);
            menu.addMenuItem(element);
        }
        const dates = new PopupMenu.PopupSubMenuMenuItem('Choisir une date');
        const calendrier = new CalendrierApod();
        calendrier.add_style_class_name('nasa-apod-calendrier');
        calendrier._headerFormatWithoutYear = calendrier._headerFormat;
        calendrier.setEventSource(new SourceCalendrier());
        const saisie = new St.Entry({
            text: GLib.DateTime.new_now_local().format('%Y-%m-%d'),
            accessible_name: 'Date APOD au format AAAA-MM-JJ',
            can_focus: true,
            x_expand: true,
        });
        calendrier.connect('selected-date-changed', (_calendrier, date) => {
            saisie.set_text(date.format('%Y-%m-%d'));
        });
        const validerDate = () => {
            const texte = saisie.get_text();
            const jour = new Date(`${texte}T12:00:00`);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(texte) || Number.isNaN(jour.getTime())
                || `${jour.getFullYear()}-${String(jour.getMonth() + 1).padStart(2, '0')}-${String(jour.getDate()).padStart(2, '0')}` !== texte) {
                this._definirErreur('Saisie de date', 'Date attendue au format AAAA-MM-JJ.');
                return null;
            }
            if (texte < '1995-06-16' || texte > GLib.DateTime.new_now_local().format('%Y-%m-%d')) {
                this._definirErreur('Saisie de date', 'Date attendue entre le 16 juin 1995 et aujourd’hui.');
                return null;
            }
            this._definirErreur('Saisie de date');
            return jour;
        };
        saisie.clutter_text.connect('activate', () => {
            const jour = validerDate();
            if (jour)
                calendrier.setDate(jour);
        });
        const ligneDate = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        ligneDate.add_child(saisie);
        const boutonDate = new St.Button({
            label: 'Appliquer', style_class: 'button nasa-apod-action',
            can_focus: true, accessible_name: 'Appliquer la photo à cette date',
        });
        boutonDate.connect('clicked', () => {
            if (validerDate())
                this._executer('date', saisie.get_text());
        });
        ligneDate.add_child(boutonDate);
        dates.menu.addMenuItem(ligneDate);
        const ligneCalendrier = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
        ligneCalendrier.add_child(calendrier);
        dates.menu.addMenuItem(ligneCalendrier);
        menu.addMenuItem(dates);
        this._chargement = new PopupMenu.PopupMenuItem('Chargement de l’image…', {reactive: false});
        this._spinner = new Animation.Spinner(16);
        this._chargement.add_child(this._spinner);
        this._chargement.hide();
        menu.addMenuItem(this._chargement);
        for (const [libelle, option] of [
            ['Actualisation automatique', 'actualisation_auto'],
            ['Afficher le bouton d’information', 'afficher_info'],
        ]) {
            const interrupteur = new PopupMenu.PopupSwitchMenuItem(
                libelle, this._etat?.[option] ?? true);
            interrupteur.connect('toggled', (_interrupteur, actif) =>
                this._executer(option, String(actif)));
            menu.addMenuItem(interrupteur);
        }
        const modes = new PopupMenu.PopupSubMenuMenuItem('Affichage du fond');
        for (const [libelle, mode] of [
            ['Étiré', 'stretched'], ['Original', 'centered'],
            ['Adapté', 'scaled'], ['Adapté flouté', 'blurred'], ['Mosaïque', 'wallpaper'],
        ]) {
            const element = modes.menu.addAction(libelle, () => this._executer('mode', mode));
            element.setOrnament((this._etat?.mode ?? 'stretched') === mode
                ? PopupMenu.Ornament.DOT : PopupMenu.Ornament.NONE);
        }
        menu.addMenuItem(modes);
        const favoris = new PopupMenu.PopupSubMenuMenuItem('Favoris — 10 emplacements');
        for (let indice = 0; indice < 10; indice++) {
            const photo = this._etat?.favoris[indice];
            const emplacement = new PopupMenu.PopupBaseMenuItem({reactive: false, can_focus: false});
            const titreFavori = new St.Label({
                text: `${indice + 1}. ${photo?.titre ?? 'Emplacement vide'}`,
                style_class: 'nasa-apod-favori-titre',
                x_expand: true,
                y_align: Clutter.ActorAlign.CENTER,
            });
            titreFavori.clutter_text.ellipsize = Pango.EllipsizeMode.END;
            emplacement.add_child(titreFavori);
            for (const [libelle, action, disponible] of [
                ['Appliquer', 'charger', Boolean(photo)],
                [photo ? 'Remplacer' : 'Sauver', 'sauver', Boolean(this._etat?.courante)],
                ['Vider', 'effacer', Boolean(photo)],
            ]) {
                const bouton = new St.Button({
                    label: libelle,
                    style_class: 'button nasa-apod-action',
                    reactive: disponible,
                    can_focus: disponible,
                    accessible_name: `${libelle}, emplacement ${indice + 1}`,
                });
                if (!disponible)
                    bouton.add_style_pseudo_class('insensitive');
                bouton.connect('clicked', () => this._executer(action, `${indice + 1}`));
                emplacement.add_child(bouton);
            }
            favoris.menu.addMenuItem(emplacement);
        }
        menu.addMenuItem(favoris);
        this._statut = new PopupMenu.PopupMenuItem('', {reactive: false});
        this._symboleStatut = new St.Label({text: '✓', y_align: Clutter.ActorAlign.START});
        this._statut.insert_child_at_index(this._symboleStatut, 1);
        this._statut.label.add_style_class_name('nasa-apod-statut-detail');
        this._statut.label.clutter_text.ellipsize = Pango.EllipsizeMode.NONE;
        this._statut.label.clutter_text.line_wrap = true;
        this._statut.label.clutter_text.line_wrap_mode = Pango.WrapMode.WORD_CHAR;
        menu.addMenuItem(this._statut);
        this._actualiserStatut();
        ajouterVersion(this, menu);
        this._bouton.accessible_name = this._etat?.courante
            ? `NASA APOD : ${this._etat.courante.titre}`
            : 'NASA APOD';
    }

    _appliquer(photo, mode) {
        const fichier = Gio.File.new_for_path(GLib.build_filenamev([this._dossier, photo.fichier]));
        if (!fichier.query_exists(null))
            throw new Error('Image locale introuvable.');
        if (mode === 'blurred')
            this._afficherFondFloute(photo);
        this._fond.delay();
        try {
            for (const cle of ['picture-uri', 'picture-uri-dark']) {
                if (!this._fond.set_string(cle, fichier.get_uri()))
                    throw new Error(`Impossible de modifier ${cle}.`);
            }
            if (!this._fond.set_string('picture-options', mode === 'blurred' ? 'scaled' : mode))
                throw new Error('Impossible de modifier le mode du fond d’écran.');
            this._fond.apply();
            if (mode !== 'blurred')
                this._supprimerFondsFloutes();
        } catch (erreur) {
            if (mode === 'blurred')
                this._supprimerFondsFloutes();
            this._fond.revert();
            throw erreur;
        }
    }

    _supprimerFondsFloutes() {
        for (const fond of this._fondsFloutes)
            fond.destroy();
        this._fondsFloutes = [];
    }

    _afficherFondFloute(photo) {
        const fichier = Gio.File.new_for_path(GLib.build_filenamev([this._dossier, photo.fichier]));
        if (!fichier.query_exists(null))
            throw new Error('Image locale introuvable.');
        const uri = fichier.get_uri();
        const fonds = [];
        try {
            for (const moniteur of Main.layoutManager.monitors) {
                const conteneur = new Clutter.Actor({
                    x: moniteur.x, y: moniteur.y,
                    width: moniteur.width, height: moniteur.height,
                    clip_to_allocation: true,
                });
                fonds.push(conteneur);
                for (const taille of ['cover', 'contain']) {
                    const image = new St.Widget({
                        width: moniteur.width,
                        height: moniteur.height,
                        style: `background-image: url("${uri}"); background-size: ${taille};`,
                    });
                    if (taille === 'cover')
                        image.add_effect(new Shell.BlurEffect({
                            radius: 30 * St.ThemeContext.get_for_stage(global.stage).scale_factor,
                            brightness: 1,
                            mode: Shell.BlurMode.ACTOR,
                        }));
                    conteneur.add_child(image);
                }
                Main.layoutManager._backgroundGroup.add_child(conteneur);
            }
            if (this._infoFond)
                Main.layoutManager._backgroundGroup.set_child_above_sibling(this._infoFond, null);
        } catch (erreur) {
            for (const fond of fonds)
                fond.destroy();
            throw erreur;
        }
        this._supprimerFondsFloutes();
        this._fondsFloutes = fonds;
    }

    _executer(action, valeur = null, appliquerAuDemarrage = false) {
        if (this._occupe) {
            console.warn(`[NASA APOD] Action ignorée : ${action} (${valeur}), opération déjà en cours.`);
            return;
        }
        console.log(`[NASA APOD] Début : ${action} (${valeur}), actualisation_auto=${this._etat?.actualisation_auto}.`);
        this._occupe = true;
        this._cacherInfobulle();
        this._bouton.menu.setSensitive(false);
        this._chargement.label.text = ['jour', 'aleatoire', 'actualiser', 'date'].includes(action)
            ? 'Chargement de l’image…' : 'Opération en cours…';
        this._chargement.show();
        this._spinner.play();
        this._bouton.accessible_name = 'NASA APOD : opération en cours';
        const annulation = new Gio.Cancellable();
        this._annulation = annulation;
        const sourceService = `Service APOD (${action}${valeur === null ? '' : ` : ${valeur}`})`;
        let sourceErreur = 'Lancement du service APOD';
        try {
            const argumentsProgramme = [
                'python3', GLib.build_filenamev([this.path, 'apod.py']),
                '--dossier', this._dossier, action,
            ];
            if (valeur !== null)
                argumentsProgramme.push(valeur);
            this._processus = Gio.Subprocess.new(argumentsProgramme,
                Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_PIPE);
            this._definirErreur(sourceErreur);
            sourceErreur = sourceService;
            this._processus.communicate_utf8_async(null, annulation, (processus, resultat) => {
                let actualiser = false;
                try {
                    const [, sortie, erreur] = processus.communicate_utf8_finish(resultat);
                    if (this._annulation !== annulation)
                        return;
                    if (!processus.get_successful()) {
                        if (processus.get_if_exited() && processus.get_exit_status() === 75)
                            sourceErreur = 'Service APOD';
                        throw new Error(erreur.trim() || 'Le service APOD a échoué.');
                    }
                    const etat = JSON.parse(sortie);
                    actualiser = (action === 'etat' || action === 'actualisation_auto')
                        && etat.actualisation_auto;
                    const fichierPrecedent = this._etat?.courante?.fichier;
                    const verificationPrecedente = this._etat?.verification;
                    this._etat = etat;
                    this._infoFond.visible = etat.afficher_info;
                    // Une actualisation en cache ne prouve pas le rétablissement du service.
                    const reseauVerifie = ['jour', 'aleatoire', 'date'].includes(action)
                        || (action === 'actualiser' && etat.actualisation_auto
                        && (etat.verification !== verificationPrecedente
                            || etat.courante?.fichier !== fichierPrecedent));
                    if (action !== 'actualiser' || reseauVerifie)
                        this._definirErreur(sourceService);
                    if (reseauVerifie)
                        this._definirErreur('Service APOD');
                    if (etat.courante && (
                        (action === 'etat' && etat.actualisation_auto && etat.mode === 'blurred')
                        || (action === 'actualiser' && etat.actualisation_auto
                            && (etat.courante.fichier !== fichierPrecedent || appliquerAuDemarrage))
                        || ['jour', 'aleatoire', 'date', 'charger', 'mode'].includes(action))) {
                        console.log(`[NASA APOD] Application du fond : action=${action}, actualisation_auto=${etat.actualisation_auto}, mode=${etat.mode}.`);
                        sourceErreur = 'Fond d’écran';
                        this._appliquer(etat.courante, etat.mode);
                        this._definirErreur('Fond d’écran');
                        this._definirErreur('Fond flouté');
                    }
                    console.log(`[NASA APOD] Fin : ${action}, actualisation_auto=${etat.actualisation_auto}.`);
                } catch (erreur) {
                    if (!annulation.is_cancelled() && this._annulation === annulation) {
                        this._definirErreur(sourceErreur, erreur.message);
                    }
                } finally {
                    if (this._annulation === annulation) {
                        this._processus = null;
                        this._annulation = null;
                        this._occupe = false;
                        this._spinner.stop();
                        this._bouton.menu.setSensitive(true);
                        this._construireMenu();
                        if (actualiser)
                            this._executer('actualiser', null, true);
                    }
                }
            });
        } catch (erreur) {
            this._occupe = false;
            this._annulation = null;
            this._processus = null;
            this._spinner.stop();
            this._bouton.menu.setSensitive(true);
            this._construireMenu();
            this._definirErreur(sourceErreur, erreur.message);
        }
    }

    disable() {
        if (this._minuteur) {
            GLib.Source.remove(this._minuteur);
            this._minuteur = 0;
        }
        this._cacherInfobulle();
        this._annulation?.cancel();
        this._annulation = null;
        this._processus?.force_exit();
        this._processus = null;
        this._occupe = false;
        if (this._moniteursSignal)
            Main.layoutManager.disconnect(this._moniteursSignal);
        this._moniteursSignal = 0;
        this._infoFond?.destroy();
        this._infoFond = null;
        this._supprimerFondsFloutes();
        this._infobulle?.destroy();
        this._infobulle = null;
        this._bouton?.destroy();
        this._bouton = null;
        this._statut = null;
        this._symboleStatut = null;
        this._erreurs.clear();
        this._fond = null;
        this._etat = null;
    }
}
