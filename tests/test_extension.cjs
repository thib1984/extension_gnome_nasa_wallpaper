const assert = require('node:assert/strict');
const fs = require('node:fs');
const test = require('node:test');
const vm = require('node:vm');

class Acteur {
    constructor(proprietes = {}) {
        Object.assign(this, proprietes);
        this.enfants = [];
        this.signaux = {};
        this.clutter_text = {connect: (signal, fonction) => { this.signaux[`texte:${signal}`] = fonction; }};
    }

    add_child(enfant) { this.enfants.push(enfant); enfant.parent = this; }
    insert_child_at_index(enfant, indice) { this.enfants.splice(indice, 0, enfant); enfant.parent = this; }
    set_child_above_sibling(enfant, frere) {
        this.enfants.splice(this.enfants.indexOf(enfant), 1);
        const indice = frere ? this.enfants.indexOf(frere) + 1 : this.enfants.length;
        this.enfants.splice(indice, 0, enfant);
    }
    add_style_class_name() {}
    add_style_pseudo_class() {}
    add_effect(effet) { this.effet = effet; }
    destroy() { this.detruit = true; }
    connect(signal, fonction) { this.signaux[signal] = fonction; }
    setOrnament(valeur) { this.ornement = valeur; }
    set_policy() {}
    set_child(enfant) { this.add_child(enfant); }
    setSensitive(valeur) { this.reactive = valeur; }
    close() { this.isOpen = false; }
    show() { this.visible = true; }
    hide() { this.visible = false; }
    get_transformed_position() { return [100, 20]; }
    get_preferred_height() { return [100, 100]; }
    set_position(x, y) { this.position = [x, y]; }
    set_text(texte) { this.text = texte; }
    get_text() { return this.text; }
}

class Menu {
    constructor() { this.elements = []; this.box = new Acteur(); }
    addMenuItem(element) { this.elements.push(element); }
    addAction(texte, fonction) {
        const element = new ElementMenu(texte);
        element.action = fonction;
        this.addMenuItem(element);
        return element;
    }
    removeAll() { this.elements = []; }
    close() { this.isOpen = false; }
    setSensitive(valeur) { this.sensitive = valeur; }
    connect() {}
}

class ElementMenu extends Acteur {
    constructor(texte) {
        super(typeof texte === 'object' ? texte : {});
        this.label = new Acteur({text: texte});
        this.menu = new Menu();
    }
}

class BoutonPanel extends Acteur {
    constructor() { super({height: 20}); this.menu = new Menu(); }
}

class ElementMenuSimple extends ElementMenu {
    constructor(texte) {
        super(texte);
        this._ornamentIcon = new Acteur();
        this.add_child(this._ornamentIcon);
        this.add_child(this.label);
    }
}

class Interrupteur extends ElementMenu {
    constructor(texte, actif) { super(texte); this.actif = actif; }
}

const processus = [];
let minuteur;
const contexte = {
    Animation: {Spinner: class extends Acteur {
        play() { this.enCours = true; }
        stop() { this.enCours = false; }
    }},
    Clutter: {Actor: Acteur, ActorAlign: {CENTER: 1}},
    GLib: {
        DateTime: {new_now_local: () => ({format: () => '2026-12-21'})},
        get_user_data_dir: () => '/donnees',
        build_filenamev: parties => parties.join('/'),
        timeout_add_seconds: (_priorite, _secondes, fonction) => { minuteur = fonction; return 1; },
        PRIORITY_DEFAULT: 0,
        SOURCE_CONTINUE: 1,
    },
    GObject: {registerClass: classe => classe},
    Calendar: {
        EventSourceBase: class {},
        Calendar: class extends Acteur {
            constructor() {
                super();
                this._selectedDate = new Date(2026, 11, 21, 12);
                this._headerFormat = '%B %Y';
                this._buildHeader();
            }
            _buildHeader() {
                this._topBox = new Acteur();
                this._topBox.add_child(new Acteur());
                this._topBox.add_child(new Acteur());
                this._topBox.add_child(new Acteur());
            }
            setEventSource(source) { this.source = source; }
            setDate(date) {
                this.date = date;
                this._selectedDate = date;
                this.signaux['selected-date-changed'](this, {
                    format: () => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`,
                });
            }
        },
    },
    Gio: {
        icon_new_for_string: chemin => chemin,
        Settings: class {},
        Cancellable: class { is_cancelled() { return false; } },
        SubprocessFlags: {STDOUT_PIPE: 1, STDERR_PIPE: 2},
        Subprocess: {new: argumentsProgramme => {
            const instance = {
                argumentsProgramme,
                communicate_utf8_async(_entree, _annulation, fonction) {
                    this.terminer = etat => fonction(this, etat);
                },
                communicate_utf8_finish: etat => [true, JSON.stringify(etat), ''],
                get_successful: () => true,
                get_if_exited: () => true,
                get_exit_status: () => 1,
            };
            processus.push(instance);
            return instance;
        }},
    },
    Pango: {WrapMode: {WORD_CHAR: 1}, EllipsizeMode: {NONE: 0, END: 1}},
    Shell: {BlurEffect: class { constructor(options) { Object.assign(this, options); } }, BlurMode: {ACTOR: 0}},
    St: {
        Icon: Acteur, Label: Acteur, ScrollView: Acteur, BoxLayout: Acteur,
        Widget: Acteur, Button: Acteur, Entry: Acteur, PolicyType: {NEVER: 0, AUTOMATIC: 1},
        ThemeContext: {get_for_stage: () => ({scale_factor: 1})},
    },
    Extension: class {
        metadata = {name: 'Fonds d’écran NASA APOD', version: 2};
    },
    ajouterInfobulle(_extension, bouton) {
        bouton.connect('notify::hover', () => {});
    },
    ajouterVersion(_extension, menu) { menu.addAction('Version', () => {}); },
    global: {
        window_group: {
            add_child() {},
            set_child_above_sibling() {},
        },
    },
    Main: {
        panel: {addToStatusArea() {}},
        notifyError() { assert.fail('Aucune notification GNOME attendue'); },
        layoutManager: {
            addChrome() {},
            signaux: {},
            connect(signal, fonction) { this.signaux[signal] = fonction; return 1; },
            primaryMonitor: {x: 0, y: 0, width: 1280, height: 800},
            monitors: [{x: 0, y: 0, width: 1280, height: 800}],
            _backgroundGroup: new Acteur(),
            findMonitorForActor: () => ({x: 0, y: 0, width: 1280, height: 800}),
        },
    },
    PanelMenu: {Button: BoutonPanel},
    PopupMenu: {
        PopupMenuItem: ElementMenuSimple,
        PopupBaseMenuItem: ElementMenu,
        PopupSubMenuMenuItem: ElementMenu,
        PopupSeparatorMenuItem: ElementMenu,
        PopupSwitchMenuItem: Interrupteur,
        Ornament: {NONE: 0, DOT: 1},
    },
    console,
};
const source = fs.readFileSync('extension.js', 'utf8')
    .replace(/^import .*;$/gm, '')
    .replace('export default class NasaApod', 'globalThis.NasaApod = class NasaApod');
vm.runInNewContext(source, contexte);

test('calendrier et saisie appliquent la date choisie', () => {
    const extension = new contexte.NasaApod();
    extension._bouton = new BoutonPanel();
    extension._etat = {courante: null, favoris: Array(10).fill(null)};
    const actions = [];
    extension._executer = (...action) => actions.push(action);
    extension._construireMenu();
    const dates = extension._bouton.menu.elements.find(element => element.label.text === 'Choisir une date');
    const [saisie, bouton] = dates.menu.elements[0].enfants;
    const calendrier = dates.menu.elements[1].enfants[0];
    calendrier.setDate(new Date(1995, 5, 16, 12));
    assert.equal(saisie.get_text(), '1995-06-16');
    bouton.signaux.clicked();
    assert.deepEqual(actions, [['date', '1995-06-16']]);
    saisie.set_text('2000-02-29');
    saisie.signaux['texte:activate']();
    assert.equal(calendrier.date.getFullYear(), 2000);
    saisie.set_text('2000-02-30');
    saisie.signaux['texte:activate']();
    assert.equal(calendrier.date.getDate(), 29);
    assert.match(extension._statut.label.text, /Saisie de date : Date attendue/);
    assert.equal(extension._symboleStatut.text, '✕');
    assert.equal(extension._symboleStatut.style_class, 'nasa-apod-statut-erreur');
    assert.deepEqual(extension._statut.enfants, [
        extension._statut._ornamentIcon, extension._symboleStatut, extension._statut.label,
    ]);
    bouton.signaux.clicked();
    assert.equal(actions.length, 1);
    for (const date of ['1995-06-15', '9999-12-31']) {
        saisie.set_text(date);
        bouton.signaux.clicked();
        assert.equal(actions.length, 1);
        assert.match(extension._statut.label.text, /Date attendue entre/);
    }
    saisie.set_text('2000-02-29');
    saisie.signaux['texte:activate']();
    assert.equal(extension._statut.label.text, 'OK');
    assert.equal(extension._symboleStatut.text, '✓');
    assert.equal(extension._symboleStatut.style_class, '');
    const [precedent, , , , suivant] = calendrier._topBox.enfants;
    assert.equal(precedent.accessible_name, 'Année précédente');
    assert.equal(suivant.accessible_name, 'Année suivante');
    assert.equal(calendrier._headerFormatWithoutYear, calendrier._headerFormat);
    precedent.signaux.clicked();
    assert.equal(saisie.get_text(), '1999-02-28');
    bouton.signaux.clicked();
    assert.deepEqual(actions.at(-1), ['date', '1999-02-28']);
    suivant.signaux.clicked();
    assert.equal(saisie.get_text(), '2000-02-28');
    calendrier._buildHeader();
    assert.equal(calendrier._topBox.enfants[0].accessible_name, 'Année précédente');
});

test('titre et date sur la première ligne, actualisation sur la deuxième', () => {
    const extension = new contexte.NasaApod();
    extension._bouton = new BoutonPanel();
    extension._etat = {
        courante: {titre: 'Photo', date: '1995-06-16'},
        favoris: Array(10).fill(null), recherche: 'aleatoire',
    };
    const actions = [];
    extension._executer = (...action) => actions.push(action);
    extension._construireMenu();
    const elements = extension._bouton.menu.elements;
    assert.equal(elements[0].label.text, 'Photo (1995-06-16)');
    assert.equal(elements[1].label.text, 'Actualiser');
    const derniere = elements.find(element => element.label.text === 'Dernière photo');
    const aleatoire = elements.find(element => element.label.text === 'Photo aléatoire (tout l’historique)');
    assert.equal(derniere.ornement, 0);
    assert.equal(aleatoire.ornement, 1);
    derniere.activate();
    aleatoire.activate();
    assert.deepEqual(actions, [['jour'], ['aleatoire']]);
});

test('favoris accessibles sans sous-menu imbriqué', () => {
    const extension = new contexte.NasaApod();
    extension._bouton = new BoutonPanel();
    extension._etat = {courante: {titre: 'Photo'}, favoris: [null, {titre: 'Favori'}, ...Array(8).fill(null)]};
    const actions = [];
    extension._executer = (...action) => actions.push(action);
    extension._construireMenu();

    const favoris = extension._bouton.menu.elements.find(element => element.label.text === 'Favoris — 10 emplacements');
    assert.equal(favoris.menu.elements.length, 10);
    const [vide, rempli] = favoris.menu.elements;
    assert.deepEqual(vide.enfants.slice(1).map(bouton => bouton.reactive), [false, true, false]);
    assert.deepEqual(rempli.enfants.slice(1).map(bouton => bouton.reactive), [true, true, true]);
    vide.enfants[2].signaux.clicked();
    rempli.enfants[1].signaux.clicked();
    rempli.enfants[2].signaux.clicked();
    rempli.enfants[3].signaux.clicked();
    assert.deepEqual(actions, [['sauver', '1'], ['charger', '2'], ['sauver', '2'], ['effacer', '2']]);
});

test('le survol du bouton i affiche la légende', () => {
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._executer = () => {};
    extension.enable();
    assert.equal(extension._bouton.enfants[0].gicon, '/extension/fusee-symbolic.svg');
    const legende = 'L'.repeat(1000);
    extension._etat = {courante: {titre: 'Photo', date: '2026-12-21', legende, credits: 'NASA'}};
    assert.equal(typeof extension._bouton.signaux['notify::hover'], 'function');
    assert.equal(extension._bouton.menu.elements.some(element => element.label.text === 'Légende et crédits'), false);
    assert.deepEqual(extension._infoFond.position, [1240, 760]);
    extension._infoFond.hover = true;
    extension._infoFond.signaux['notify::hover']();
    assert.equal(extension._infobulle.visible, true);
    assert.ok(extension._infobulle.text.includes(legende));
    extension._infoFond.hover = false;
    extension._infoFond.signaux['notify::hover']();
    assert.equal(extension._infobulle.visible, false);
});

test('mode choisi dans le menu et appliqué au fond', () => {
    const extension = new contexte.NasaApod();
    extension._fondsFloutes = [];
    extension._bouton = new BoutonPanel();
    extension._etat = {courante: null, favoris: Array(10).fill(null), mode: 'wallpaper'};
    const actions = [];
    extension._executer = (...action) => actions.push(action);
    extension._construireMenu();
    const modes = extension._bouton.menu.elements.find(element => element.label.text === 'Affichage du fond');
    assert.deepEqual(modes.menu.elements.map(element => element.label.text),
        ['Étiré', 'Original', 'Adapté', 'Adapté flouté', 'Mosaïque']);
    assert.deepEqual(modes.menu.elements.map(element => element.ornement), [0, 0, 0, 0, 1]);
    modes.menu.elements[2].action();
    assert.deepEqual(actions, [['mode', 'scaled']]);
    const automatique = extension._bouton.menu.elements.find(element => element.label.text === 'Actualisation automatique');
    const info = extension._bouton.menu.elements.find(element => element.label.text === 'Afficher le bouton d’information');
    const elements = extension._bouton.menu.elements;
    assert.equal(elements.at(-1).label.text, 'Version');
    const favoris = elements.find(element => element.label.text === 'Favoris — 10 emplacements');
    assert.ok(elements.indexOf(automatique) < elements.indexOf(modes));
    assert.ok(elements.indexOf(info) < elements.indexOf(modes));
    assert.ok(elements.indexOf(modes) < elements.indexOf(favoris));
    assert.equal(elements.some(element => element.label.text === 'Ouvrir la page NASA'), false);
    automatique.signaux.toggled(automatique, false);
    info.signaux.toggled(info, false);
    assert.deepEqual(actions.slice(1), [['actualisation_auto', 'false'], ['afficher_info', 'false']]);

    contexte.Gio.File = {new_for_path: () => ({query_exists: () => true, get_uri: () => 'file:///photo'})};
    extension._dossier = '/donnees';
    const parametres = [];
    extension._fond = {
        delay() {}, apply() {}, revert() {},
        set_string: (cle, valeur) => { parametres.push([cle, valeur]); return true; },
    };
    extension._appliquer({fichier: 'photo.jpg'}, 'centered');
    assert.deepEqual(parametres, [
        ['picture-uri', 'file:///photo'],
        ['picture-uri-dark', 'file:///photo'],
        ['picture-options', 'centered'],
    ]);
});

test('fond flouté adapté à chaque écran puis supprimé au changement de mode', () => {
    const extension = new contexte.NasaApod();
    extension._dossier = '/donnees';
    extension._fondsFloutes = [];
    extension._infoFond = new Acteur();
    contexte.Main.layoutManager._backgroundGroup.add_child(extension._infoFond);
    contexte.Gio.File = {new_for_path: () => ({query_exists: () => true, get_uri: () => 'file:///photo.jpg'})};
    const parametres = [];
    extension._fond = {
        delay() {}, apply() {}, revert() {},
        set_string: (cle, valeur) => { parametres.push([cle, valeur]); return true; },
    };
    const moniteurs = contexte.Main.layoutManager.monitors;
    moniteurs.push({x: 1280, y: 0, width: 1920, height: 1080});
    try {
        extension._appliquer({fichier: 'photo.jpg'}, 'blurred');
        assert.equal(extension._fondsFloutes.length, 2);
        const [premier, second] = extension._fondsFloutes;
        assert.equal(premier.parent, contexte.Main.layoutManager._backgroundGroup);
        assert.equal(second.parent, contexte.Main.layoutManager._backgroundGroup);
        assert.equal(contexte.Main.layoutManager._backgroundGroup.enfants.at(-1), extension._infoFond);
        assert.equal(second.x, 1280);
        assert.equal(second.enfants[0].width, 1920);
        assert.match(premier.enfants[0].style, /background-size: cover/);
        assert.equal(premier.enfants[0].effet.radius, 30);
        assert.match(premier.enfants[1].style, /background-size: contain/);
        assert.equal(premier.enfants[1].effet, undefined);
        assert.deepEqual(parametres.at(-1), ['picture-options', 'scaled']);
        extension._appliquer({fichier: 'photo.jpg'}, 'centered');
        assert.equal(extension._fondsFloutes.length, 0);
        assert.equal(premier.detruit, true);
        assert.equal(second.detruit, true);
    } finally {
        moniteurs.pop();
    }
});

test('connexion vérifie puis réapplique la photo conservée', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._dossier = '/donnees';
    extension._bouton = new BoutonPanel();
    extension._infoFond = new Acteur();
    extension._cacherInfobulle = () => {};
    extension._construireMenu();
    const appliquees = [];
    extension._appliquer = (photo, mode) => appliquees.push([photo, mode]);
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null),
        mode: 'stretched', actualisation_auto: true, afficher_info: true,
    };
    extension._executer('etat');
    processus[0].terminer(etat);
    assert.equal(processus[1].argumentsProgramme.at(-1), 'actualiser');
    processus[1].terminer(etat);
    assert.equal(appliquees.length, 1);
    assert.equal(appliquees[0][0].fichier, etat.courante.fichier);
    assert.equal(appliquees[0][1], 'stretched');
    extension._executer('mode', 'wallpaper');
    processus[2].terminer({...etat, mode: 'wallpaper'});
    assert.equal(appliquees[1][1], 'wallpaper');
    extension._executer('date', '1995-06-16');
    assert.deepEqual(Array.from(processus[3].argumentsProgramme.slice(-2)), ['date', '1995-06-16']);
    processus[3].terminer(etat);
    assert.equal(appliquees.length, 3);
});

test('chargement manuel garde le menu ouvert et rétablit les commandes', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._dossier = '/donnees';
    extension._bouton = new BoutonPanel();
    extension._infoFond = new Acteur();
    extension._cacherInfobulle = () => {};
    extension._appliquer = () => {};
    extension._etat = {courante: null, favoris: Array(10).fill(null)};
    extension._construireMenu();
    extension._bouton.menu.isOpen = true;
    const action = extension._bouton.menu.elements.find(element => element.label.text === 'Dernière photo');
    action.activate();
    assert.equal(extension._bouton.menu.isOpen, true);
    assert.equal(extension._bouton.menu.sensitive, false);
    assert.equal(extension._chargement.visible, true);
    assert.equal(extension._spinner.enCours, true);
    processus[0].terminer({
        courante: {titre: 'Photo', fichier: 'photo.jpg'}, favoris: Array(10).fill(null),
        mode: 'scaled', actualisation_auto: false, afficher_info: true,
    });
    assert.equal(extension._bouton.menu.isOpen, true);
    assert.equal(extension._bouton.menu.sensitive, true);
    assert.equal(extension._chargement.visible, false);

    const aleatoire = extension._bouton.menu.elements.find(
        element => element.label.text === 'Photo aléatoire (tout l’historique)');
    aleatoire.activate();
    assert.equal(processus[1].argumentsProgramme.at(-1), 'aleatoire');
    assert.equal(extension._bouton.menu.isOpen, true);
    processus[1].get_successful = () => false;
    processus[1].terminer({});
    assert.equal(extension._bouton.menu.sensitive, true);
    assert.equal(extension._chargement.visible, false);
});

test('Actualiser force le mode sélectionné même avec la même image et sans automatisme', () => {
    for (const [recherche, action] of [['derniere', 'jour'], ['aleatoire', 'aleatoire']]) {
        processus.length = 0;
        const extension = new contexte.NasaApod();
        extension.path = '/extension';
        extension._dossier = '/donnees';
        extension._bouton = new BoutonPanel();
        extension._infoFond = new Acteur();
        const etat = {
            courante: {titre: 'Photo', fichier: 'photo.jpg'},
            favoris: Array(10).fill(null), mode: 'scaled', recherche,
            actualisation_auto: false, afficher_info: true,
            verification: '2026-12-21',
        };
        extension._etat = etat;
        const appliquees = [];
        extension._appliquer = photo => appliquees.push(photo);
        extension._construireMenu();
        const bouton = extension._bouton.menu.elements.find(element => element.label.text === 'Actualiser');
        bouton.activate();
        assert.equal(processus[0].argumentsProgramme.at(-1), action);
        assert.equal(extension._chargement.visible, true);
        processus[0].terminer(etat);
        assert.equal(appliquees.length, 1);
        assert.equal(extension._etat.recherche, recherche);
        assert.equal(extension._chargement.visible, false);
    }
});

test('options désactivées préservent le fond système au démarrage et arrêtent le minuteur', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    const appliquees = [];
    extension._appliquer = (photo, mode) => appliquees.push([photo, mode]);
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'scaled',
        actualisation_auto: false, afficher_info: false,
    };
    processus[0].terminer(etat);
    assert.equal(processus.length, 1);
    assert.equal(extension._infoFond.visible, false);
    assert.equal(appliquees.length, 0);
    minuteur();
    assert.equal(processus.length, 1);
    extension._executer('afficher_info', 'true');
    processus[1].terminer({...etat, afficher_info: true});
    assert.equal(extension._infoFond.visible, true);
    extension._executer('actualisation_auto', 'true');
    processus[2].terminer({...etat, afficher_info: true, actualisation_auto: true});
    assert.equal(processus[3].argumentsProgramme.at(-1), 'actualiser');
});

test('aucune restauration du fond flouté au redémarrage sans automatisme', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    const appliquees = [];
    extension._appliquer = (...argumentsFond) => appliquees.push(argumentsFond);
    extension._afficherFondFloute = (...argumentsFond) => appliquees.push(argumentsFond);
    extension.enable();
    processus[0].terminer({
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'blurred',
        actualisation_auto: false, afficher_info: true,
    });
    contexte.Main.layoutManager.signaux['monitors-changed']();
    assert.equal(appliquees.length, 0);
    assert.equal(processus.length, 1);
});

test('désactiver automatisme et modifier les options ne réapplique jamais le fond', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    const appliquees = [];
    extension._appliquer = (...argumentsFond) => appliquees.push(argumentsFond);
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'scaled',
        actualisation_auto: false, afficher_info: true,
    };
    processus[0].terminer(etat);
    extension._etat.actualisation_auto = true;
    extension._executer('actualisation_auto', 'false');
    processus[1].terminer({...etat, courante: {fichier: 'autre.jpg'}});
    minuteur();
    assert.equal(processus.length, 2);
    extension._executer('afficher_info', 'false');
    processus[2].terminer({...etat, afficher_info: false});
    extension._executer('actualiser', null, true);
    processus[3].terminer(etat);
    assert.equal(appliquees.length, 0);
    extension._executer('jour');
    processus[4].terminer(etat);
    assert.equal(appliquees.length, 1);
});

test('options récupérables si la photo locale manque', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._appliquer = () => { throw new Error('Image locale introuvable.'); };
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'scaled',
        actualisation_auto: false, afficher_info: false,
    };
    processus[0].terminer(etat);
    extension._executer('mode', 'scaled');
    processus[1].terminer(etat);
    assert.equal(extension._etat.actualisation_auto, false);
    assert.equal(extension._infoFond.visible, false);
    const automatique = extension._bouton.menu.elements.find(element => element.label.text === 'Actualisation automatique');
    assert.equal(automatique.actif, false);
});

test('fond flouté restauré avant la vérification réseau', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    const appliquees = [];
    extension._appliquer = (_photo, mode) => appliquees.push(mode);
    extension.enable();
    processus[0].terminer({
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'blurred',
        actualisation_auto: true, afficher_info: true,
    });
    assert.deepEqual(appliquees, ['blurred']);
    assert.equal(processus[1].argumentsProgramme.at(-1), 'actualiser');
});

test('statut conserve les erreurs indépendantes et ne valide pas le réseau avec un succès local ou en cache', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._appliquer = () => {};
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'scaled',
        actualisation_auto: false, afficher_info: true, verification: '2026-12-21',
    };
    processus[0].terminer(etat);
    assert.equal(extension._statut.label.text, 'OK');
    extension._executer('jour');
    processus[1].get_successful = () => false;
    processus[1].communicate_utf8_finish = () => [true, '', 'Connexion impossible'];
    processus[1].get_exit_status = () => 75;
    processus[1].terminer({});
    assert.match(extension._statut.label.text, /Service APOD : Connexion impossible/);

    const detail = 'Navigateur indisponible <span foreground="red">& erreur</span>';
    extension._definirErreur('GitHub', detail);
    assert.ok(extension._statut.label.text.includes(detail));
    const dates = extension._bouton.menu.elements.find(element => element.label.text === 'Choisir une date');
    const saisie = dates.menu.elements[0].enfants[0];
    saisie.set_text('2026-02-30');
    saisie.signaux['texte:activate']();
    assert.match(extension._statut.label.text, /Saisie de date/);
    for (const [action, valeur] of [
        ['afficher_info', 'false'], ['mode', 'scaled'], ['charger', '1'], ['etat', null],
        ['actualiser', null],
    ]) {
        extension._executer(action, valeur);
        processus.at(-1).terminer(etat);
        assert.match(extension._statut.label.text, /Connexion impossible/);
        assert.match(extension._statut.label.text, /Saisie de date/);
        assert.match(extension._statut.label.text, /Navigateur indisponible/);
    }
    // Même activée, une actualisation déjà vérifiée aujourd'hui utilise le cache.
    extension._etat = {...etat, actualisation_auto: true};
    extension._executer('actualiser');
    processus.at(-1).terminer(extension._etat);
    assert.match(extension._statut.label.text, /Connexion impossible/);

    extension._executer('jour');
    processus.at(-1).terminer(etat);
    assert.doesNotMatch(extension._statut.label.text, /Connexion impossible/);
    assert.match(extension._statut.label.text, /Saisie de date/);
    assert.match(extension._statut.label.text, /Navigateur indisponible/);
    const datesCorrigees = extension._bouton.menu.elements.find(element => element.label.text === 'Choisir une date');
    const saisieCorrigee = datesCorrigees.menu.elements[0].enfants[0];
    saisieCorrigee.set_text('2000-02-29');
    saisieCorrigee.signaux['texte:activate']();
    assert.doesNotMatch(extension._statut.label.text, /Saisie de date/);
    assert.match(extension._statut.label.text, /Navigateur indisponible/);
});

test('erreur de fond conservée sans application puis effacée après réparation du flou ou remplacement réussi', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    let echec = true;
    extension._afficherFondFloute = () => {
        if (echec)
            throw new Error('Flou indisponible');
    };
    extension._appliquer = () => extension._afficherFondFloute();
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'blurred',
        actualisation_auto: false, afficher_info: true,
    };
    processus[0].terminer(etat);
    extension._fondsFloutes = [new Acteur()];
    contexte.Main.layoutManager.signaux['monitors-changed']();
    assert.match(extension._statut.label.text, /Fond flouté : Flou indisponible/);
    extension._executer('afficher_info', 'false');
    processus.at(-1).terminer(etat);
    extension._executer('actualiser');
    processus.at(-1).terminer(etat);
    assert.match(extension._statut.label.text, /Flou indisponible/);

    extension._executer('jour');
    processus.at(-1).get_successful = () => false;
    processus.at(-1).get_if_exited = () => false;
    processus.at(-1).get_exit_status = () => { throw new Error('Processus interrompu par signal'); };
    processus.at(-1).terminer({});
    echec = false;
    contexte.Main.layoutManager.signaux['monitors-changed']();
    assert.doesNotMatch(extension._statut.label.text, /Fond flouté/);
    assert.match(extension._statut.label.text, /Service APOD/);

    extension._appliquer = () => { throw new Error('Paramètres GNOME indisponibles'); };
    extension._executer('mode', 'blurred');
    processus.at(-1).terminer(etat);
    contexte.Main.layoutManager.signaux['monitors-changed']();
    assert.match(extension._statut.label.text, /Fond d’écran : Paramètres GNOME indisponibles/);
    extension._appliquer = () => extension._afficherFondFloute();
    echec = true;
    contexte.Main.layoutManager.signaux['monitors-changed']();
    extension._executer('jour');
    processus.at(-1).terminer(etat);
    assert.doesNotMatch(extension._statut.label.text, /Service APOD/);
    assert.match(extension._statut.label.text, /Flou indisponible/);
    extension._appliquer = () => {};
    extension._executer('mode', 'scaled');
    processus.at(-1).terminer({...etat, mode: 'scaled'});
    assert.equal(extension._statut.label.text, 'OK');
});

test('échecs de lancement, de communication et de réponse JSON restent discrets et récupérables', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._appliquer = () => {};
    extension.enable();
    const etat = {
        courante: null, favoris: Array(10).fill(null),
        actualisation_auto: false, afficher_info: true,
    };
    processus[0].terminer(etat);
    const lancer = contexte.Gio.Subprocess.new;
    contexte.Gio.Subprocess.new = () => { throw new Error('Python indisponible'); };
    try {
        extension._executer('jour');
        assert.match(extension._statut.label.text, /Python indisponible/);
        assert.equal(extension._bouton.menu.sensitive, true);
        assert.equal(extension._chargement.visible, false);
    } finally {
        contexte.Gio.Subprocess.new = lancer;
    }
    for (const terminer of [
        () => { throw new Error('Communication interrompue'); },
        () => [true, 'JSON invalide', ''],
    ]) {
        extension._executer('jour');
        processus.at(-1).communicate_utf8_finish = terminer;
        processus.at(-1).terminer({});
        assert.match(extension._statut.label.text, /Service APOD/);
        assert.equal(extension._occupe, false);
    }
    extension._executer('jour');
    processus.at(-1).terminer(etat);
    assert.equal(extension._statut.label.text, 'OK');
});

test('une nouvelle vérification quotidienne réussie rétablit le statut du service APOD', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._appliquer = () => {};
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'scaled',
        actualisation_auto: false, afficher_info: true, verification: '2026-12-20',
    };
    processus[0].terminer(etat);
    extension._etat.actualisation_auto = true;
    extension._executer('actualiser');
    processus.at(-1).get_successful = () => false;
    processus.at(-1).terminer({});
    extension._executer('actualiser');
    processus.at(-1).terminer({...etat, actualisation_auto: true, verification: '2026-12-21'});
    assert.equal(extension._statut.label.text, 'OK');
});

test('un lancement réussi corrige seulement les échecs de lancement, pas les erreurs réseau ou propres aux actions', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    const lancer = contexte.Gio.Subprocess.new;
    const refuserLancement = () => { throw new Error('Python indisponible'); };
    contexte.Gio.Subprocess.new = refuserLancement;
    try {
        extension.enable();
        assert.match(extension._statut.label.text, /Python indisponible/);
        assert.equal(extension._occupe, false);
    } finally {
        contexte.Gio.Subprocess.new = lancer;
    }

    extension._executer('jour');
    assert.doesNotMatch(extension._statut.label.text, /Python indisponible/);
    processus.at(-1).get_successful = () => false;
    processus.at(-1).communicate_utf8_finish = () => [true, '', 'Connexion impossible'];
    processus.at(-1).get_exit_status = () => 75;
    processus.at(-1).terminer({});
    extension._executer('etat');
    processus.at(-1).get_successful = () => false;
    processus.at(-1).communicate_utf8_finish = () => [true, '', 'État illisible'];
    processus.at(-1).terminer({});

    contexte.Gio.Subprocess.new = refuserLancement;
    try {
        extension._executer('etat');
        assert.match(extension._statut.label.text, /Python indisponible/);
        assert.match(extension._statut.label.text, /Service APOD \(etat\) : État illisible/);
        assert.match(extension._statut.label.text, /Service APOD : Connexion impossible/);
    } finally {
        contexte.Gio.Subprocess.new = lancer;
    }
    extension._executer('afficher_info', 'false');
    processus.at(-1).terminer({
        courante: null, favoris: Array(10).fill(null),
        actualisation_auto: false, afficher_info: false,
    });
    assert.doesNotMatch(extension._statut.label.text, /Python indisponible/);
    assert.match(extension._statut.label.text, /Service APOD \(etat\) : État illisible/);
    assert.match(extension._statut.label.text, /Service APOD : Connexion impossible/);
});

test('réussir une autre action prouve la reprise réseau mais ne corrige pas une photo absente à une date précise', () => {
    processus.length = 0;
    const extension = new contexte.NasaApod();
    extension.path = '/extension';
    extension._appliquer = () => {};
    extension.enable();
    const etat = {
        courante: {fichier: 'photo.jpg'}, favoris: Array(10).fill(null), mode: 'scaled',
        actualisation_auto: false, afficher_info: true,
    };
    processus[0].terminer(etat);
    extension._executer('date', '2000-12-20');
    processus.at(-1).get_successful = () => false;
    processus.at(-1).communicate_utf8_finish = () => [true, '', 'Aucune publication APOD trouvée à cette date.'];
    processus.at(-1).terminer({});
    const erreurDate = extension._statut.label.text;

    extension._executer('jour');
    processus.at(-1).get_successful = () => false;
    processus.at(-1).get_exit_status = () => 75;
    processus.at(-1).communicate_utf8_finish = () => [true, '', 'Réseau inaccessible'];
    processus.at(-1).terminer({});
    assert.ok(extension._statut.label.text.includes(erreurDate));
    assert.match(extension._statut.label.text, /Réseau inaccessible/);
    for (const [action, valeur] of [
        ['jour', null], ['aleatoire', null], ['date', '2000-12-21'],
    ]) {
        extension._executer(action, valeur);
        processus.at(-1).terminer(etat);
        assert.equal(extension._statut.label.text, erreurDate);
    }
    extension._executer('date', '2000-12-20');
    processus.at(-1).terminer(etat);
    assert.equal(extension._statut.label.text, 'OK');
});
