const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const metadata = JSON.parse(fs.readFileSync('metadata.json', 'utf8'));
const source = fs.readFileSync('informations.js', 'utf8')
    .replace(/^import .*;\n/gm, '')
    .replace(/^export /gm, '');
const signaux = {};
const elements = [];
let infobulle;
let adresse;
const erreurs = new Map();
const extension = {
    metadata,
    _definirErreur(source, message = null) {
        if (message === null)
            erreurs.delete(source);
        else
            erreurs.set(source, message);
    },
};
const contexte = {
    St: {Label: class {
        constructor(options) { Object.assign(this, options); infobulle = this; }
        get_preferred_width() { return [80, 80]; }
        get_preferred_height() { return [20, 20]; }
        set_position(x, y) { this.position = [x, y]; }
        show() { this.visible = true; }
        hide() { this.visible = false; }
        destroy() { this.detruite = true; }
    }},
    Main: {
        layoutManager: {
            addChrome() {},
            findMonitorForActor: () => ({x: 0, y: 0, width: 100, height: 100}),
        },
        notifyError() { assert.fail('Aucune notification GNOME attendue'); },
    },
    Gio: {AppInfo: {launch_default_for_uri: url => { adresse = url; }}},
    PopupMenu: {PopupSeparatorMenuItem: class {}},
};
vm.runInNewContext(source, contexte);
const menu = {
    isOpen: false,
    connect: (signal, callback) => { signaux[signal] = callback; },
    addMenuItem: item => elements.push(item),
    addAction: (label, action) => elements.push({label, action}),
};
const bouton = {
    menu, height: 20, hover: false,
    connect: (signal, callback) => { signaux[signal] = callback; },
    get_transformed_position: () => [90, 0],
};
contexte.ajouterInfobulle({metadata}, bouton);
assert.equal(infobulle.text, metadata.name);
bouton.hover = true;
signaux['notify::hover']();
assert.equal(infobulle.visible, true);
assert.deepEqual(infobulle.position, [20, 26]);
menu.isOpen = true;
signaux['open-state-changed']();
assert.equal(infobulle.visible, false);
signaux['notify::hover']();
assert.equal(infobulle.visible, false);
menu.isOpen = false;
signaux['notify::hover']();
bouton.hover = false;
signaux['notify::hover']();
assert.equal(infobulle.visible, false);
signaux.destroy();
assert.equal(infobulle.detruite, true);
contexte.ajouterVersion(extension, menu);
assert.equal(elements.at(-1).label, `Version ${metadata.version} — GitHub`);
elements.at(-1).action();
assert.equal(adresse, metadata.url);
contexte.Gio.AppInfo.launch_default_for_uri = () => { throw new Error('Navigateur indisponible'); };
elements.at(-1).action();
assert.equal(erreurs.get('GitHub'), 'Navigateur indisponible');
contexte.Gio.AppInfo.launch_default_for_uri = () => false;
elements.at(-1).action();
assert.equal(erreurs.get('GitHub'), 'Impossible d’ouvrir le dépôt GitHub.');
erreurs.set('Service APOD', 'Réseau indisponible');
contexte.Gio.AppInfo.launch_default_for_uri = () => true;
elements.at(-1).action();
assert.equal(erreurs.has('GitHub'), false);
assert.equal(erreurs.get('Service APOD'), 'Réseau indisponible');
