import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session } from 'electron';
import { join } from 'node:path';
import { Library, readJSON, saveJSON } from './library.mjs';
import { events } from './import.mjs';
import { handler } from './protocol.mjs';
import { Desktop } from './desktop.mjs';
import { manage, explain } from './actions.mjs';

app.setName('Shorekeeper Pet');
app.setAppUserModelId('Shorekeeper.Pet');
protocol.registerSchemesAsPrivileged([{
  scheme: 'pet', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true },
}]);

const root = app.getAppPath();
const library = new Library(join(app.getPath('userData'), 'collection'));
const settings = join(app.getPath('userData'), 'pet.json');
const state = { h: 420, sound: true, stay: false, gestures: true, veil: true };
const options = {
  webPreferences: {
    preload: join(root, 'windows', 'preload.cjs'),
    nodeIntegration: false, contextIsolation: true, sandbox: true, webSecurity: true,
    autoplayPolicy: 'no-user-gesture-required',
  },
};
let manager, pet, saving = Promise.resolve(), busy = false, quitting = false;

function view(extra) {
  return { items: library.items, events, visible: !!pet, ...extra };
}

function update(extra) {
  if (manager && !manager.isDestroyed()) manager.webContents.send('changed', view(extra));
}

function openManager() {
  if (!manager) {
    manager = new BrowserWindow({
      ...options, title: 'Shorekeeper Pet', width: 1080, height: 742,
      minWidth: 580, minHeight: 510, backgroundColor: '#081d2e',
    });
    manager.on('closed', () => { manager = null; });
    manager.loadURL('pet://app/ui/index.html').catch(error => {
      dialog.showErrorBox('Gagal membuka koleksi', explain(error));
    });
  }
  if (manager.isMinimized()) manager.restore();
  manager.show();
  manager.focus();
}

function save() {
  const snapshot = { ...state };
  saving = saving.then(() => saveJSON(settings, snapshot)).catch(error => {
    update({ error: explain(error) });
  });
}

function hide() {
  openManager();
  pet?.win.destroy();
}

function show() {
  if (!library.active('model')) throw new Error('Aktifkan model dengan rig Shorekeeper dahulu.');
  pet?.win.destroy();
  pet = new Desktop(options, state, library, {
    manager: openManager, save, hide, quit: () => app.quit(),
    closed(instance) {
      if (pet === instance) pet = null;
      update();
    },
    error(message) {
      openManager();
      dialog.showErrorBox('Shorekeeper Pet', message);
    },
  });
  update();
}

function trusted(event, win) {
  return win && !win.isDestroyed() && event.sender === win.webContents &&
    event.senderFrame === win.webContents.mainFrame;
}

function visual() {
  return [library.active('model')?.id, library.active('shading')?.id].join('/');
}

async function request(event, command, data = {}) {
  if (!trusted(event, manager)) throw new Error('Jendela tidak dikenal.');
  if (command === 'list') return view();
  if (busy) return view({ error: 'Tunggu proses sebelumnya selesai.' });
  busy = true;
  try {
    if (command === 'show') show();
    else if (command === 'hide') hide();
    else if (command === 'quit') app.quit();
    else {
      const before = visual();
      const result = await manage(library, dialog, manager, command, data);
      if (pet && before !== visual()) {
        if (library.active('model')) show();
        else hide();
      }
      return view(result);
    }
    return view();
  } catch (error) {
    return view({ error: explain(error) });
  } finally {
    busy = false;
  }
}

async function start() {
  await app.whenReady();
  Menu.setApplicationMenu(null);
  await library.open();
  const stored = await readJSON(settings, {});
  for (const key of ['sound', 'stay', 'gestures', 'veil']) if (typeof stored[key] === 'boolean') state[key] = stored[key];
  for (const key of ['x', 'y', 'h']) if (Number.isFinite(stored[key])) state[key] = stored[key];
  session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  protocol.handle('pet', handler(root, library, net));
  app.on('web-contents-created', (_, contents) => {
    contents.setWindowOpenHandler(() => ({ action: 'deny' }));
    contents.on('will-navigate', event => event.preventDefault());
    contents.on('will-attach-webview', event => event.preventDefault());
  });
  ipcMain.handle('collection', request);
  ipcMain.on('pet', (event, msg) => {
    if (trusted(event, pet?.win)) pet.handle(msg);
  });
  ipcMain.on('pressed', (event, value) => {
    if (trusted(event, pet?.win)) pet.pressed = !!value;
  });
  for (const event of ['display-removed', 'display-metrics-changed']) {
    screen.on(event, () => pet?.updateDisplay());
  }
  app.on('second-instance', openManager);
  app.on('window-all-closed', () => { if (!pet) app.quit(); });
  app.on('before-quit', event => {
    if (quitting) return;
    event.preventDefault();
    quitting = true;
    save();
    saving.finally(() => app.quit());
  });
  openManager();
  if (library.active('model')) show();
}

if (!app.requestSingleInstanceLock()) app.quit();
else start().catch(error => {
  dialog.showErrorBox('Shorekeeper Pet', explain(error));
  app.quit();
});
