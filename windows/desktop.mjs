import { BrowserWindow, Menu, powerMonitor, screen } from 'electron';
import { Motion, hit } from './motion.mjs';

export class Desktop {
  constructor(options, state, library, actions) {
    this.state = state;
    this.library = library;
    this.actions = actions;
    const point = Number.isFinite(state.x) ? { x: Math.round(state.x), y: Math.round(state.y) } : screen.getCursorScreenPoint();
    this.motion = new Motion(state, screen.getDisplayNearestPoint(point).workArea);
    this.bounds = this.motion.bounds();
    this.mask = [];
    this.win = new BrowserWindow({
      ...options, ...this.bounds, show: false, frame: false, transparent: true,
      resizable: false, alwaysOnTop: true, skipTaskbar: true, hasShadow: false, focusable: false,
    });
    this.win.setIgnoreMouseEvents(true);
    this.ignoring = true;
    this.win.webContents.on('context-menu', () => this.menu());
    this.win.webContents.on('render-process-gone', () => this.failed());
    this.win.once('closed', () => {
      clearTimeout(this.timer);
      clearTimeout(this.timeout);
      this.actions.closed(this);
    });
    this.timeout = setTimeout(() => this.failed(), 30000);
    const params = new URLSearchParams({ veil: +state.veil, sound: +state.sound, stay: +state.stay, gestures: +state.gestures });
    this.win.loadURL('pet://app/web/index.html?' + params).catch(() => this.failed());
  }

  failed() {
    if (this.win.isDestroyed()) return;
    this.win.destroy();
    this.actions.error('Pet gagal dimuat. Periksa model, paket shading, dan dukungan WebGL.');
  }

  send(method, ...args) {
    if (!this.win.isDestroyed()) this.win.webContents.send('call', method, ...args);
  }

  handle(msg) {
    const m = this.motion;
    switch (msg?.type) {
      case 'gait':
        if (this.ready || !(msg.mps > 0 && msg.viewH > 0)) break;
        clearTimeout(this.timeout);
        m.speed = Math.min(2, msg.mps / msg.viewH);
        this.ready = true;
        this.win.showInactive();
        this.last = performance.now();
        this.step();
        break;
      case 'touch':
        if (m.mode === 'walk') m.rest();
        break;
      case 'drag': {
        const cursor = screen.getCursorScreenPoint();
        m.rest();
        m.drag = msg.on ? { x: cursor.x - this.bounds.x, y: cursor.y - this.bounds.y } : null;
        if (!m.drag) this.actions.save();
        break;
      }
      case 'zoom':
        if (msg.dir === -1 || msg.dir === 1) {
          m.zoom(msg.dir);
          this.actions.save();
        }
        break;
      case 'veil':
        this.state.veil = !!msg.on;
        this.actions.save();
        break;
      case 'mask':
        if (Array.isArray(msg.rects) && msg.rects.length % 4 === 0 && msg.rects.every(Number.isFinite)) {
          this.mask = msg.rects;
        }
        break;
      case 'seat':
        if (Number.isFinite(msg.offset)) m.seat = Math.min(0.75, Math.max(0, msg.offset));
        break;
      case 'sleep':
        m.sleeping = !!msg.on;
        if (m.sleeping) m.rest();
        break;
      case 'voice': {
        if (!this.state.sound) break;
        const list = this.library.items.filter(i => i.kind === 'voice' && i.active && i.event === msg.name);
        const clip = list[Math.floor(Math.random() * list.length)];
        if (clip) this.send('clip', '/assets/' + clip.id + '/' + clip.files[0]);
        break;
      }
    }
  }

  updateDisplay() {
    const m = this.motion;
    m.rest();
    m.resize(screen.getDisplayMatching(this.bounds).workArea, this.state.h);
    this.actions.save();
  }

  step() {
    const m = this.motion, cursor = screen.getCursorScreenPoint(), now = performance.now();
    if (!this.inputAt || now >= this.inputAt) {
      this.inputAt = now + 500;
      if (powerMonitor.getSystemIdleTime() === 0) this.send('input');
    }
    if (m.drag) {
      const area = screen.getDisplayNearestPoint(cursor).workArea;
      if (area.x !== m.area.x || area.y !== m.area.y) m.resize(area, this.state.h);
      m.place(cursor.x - m.drag.x, cursor.y - m.drag.y);
    }
    const land = m.tick(Math.min(0.05, (now - this.last) / 1000));
    this.last = now;
    if (m.mode !== this.mode) {
      if (this.mode && m.mode === 'idle') this.actions.save();
      this.mode = m.mode;
      this.send('motion', m.mode, m.mode === 'walk' ? m.dir : 0);
    }
    if (land) this.send('land', land);
    const b = m.bounds(), dx = b.x - this.bounds.x, dy = b.y - this.bounds.y;
    const changed = dx || dy || b.height !== this.bounds.height;
    if (changed) {
      this.win.setBounds(b);
      this.bounds = b;
      this.send('moved', dx, dy, m.mode === 'walk' ? m.velocity / (m.speed * b.height) : 0);
    }
    const x = cursor.x - b.x, y = cursor.y - b.y;
    const ignore = !m.drag && !this.pressed && !hit(this.mask, x, y);
    if (ignore !== this.ignoring) {
      this.ignoring = ignore;
      this.win.setIgnoreMouseEvents(ignore);
    }
    this.timer = setTimeout(() => this.step(), m.drag || m.mode !== 'idle' ? 16 : 50);
  }

  menu() {
    if (this.motion.mode === 'walk') this.motion.rest();
    const checkbox = (key, label) => ({
      label, type: 'checkbox', checked: this.state[key],
      click: item => {
        this.state[key] = item.checked;
        this.send(key, item.checked, true);
        this.actions.save();
      },
    });
    Menu.buildFromTemplate([
      { label: 'Kelola aset', click: this.actions.manager },
      { label: 'Gerakan', submenu: [
        ['butterfly', 'Panggil kupu-kupu'], ['dance', 'Menari'], ['bow', 'Beri hormat'],
        ['stretch', 'Peregangan'], ['wave', 'Melambai'],
      ].map(([kind, label]) => ({ label, click: () => this.send('perform', kind) })) },
      checkbox('stay', 'Tetap di tempat'), checkbox('gestures', 'Gerak santai'), checkbox('sound', 'Suara'),
      { type: 'separator' },
      { label: 'Sembunyikan pet', click: () => this.actions.hide() },
      { label: 'Keluar', click: this.actions.quit },
    ]).popup({ window: this.win });
  }
}
