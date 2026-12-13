import test from 'node:test';
import assert from 'node:assert/strict';
import { Motion, hit } from '../motion.mjs';

const area = { x: -1920, y: 30, width: 1920, height: 1040 };

test('posisi awal, zoom dan batas monitor dengan taskbar', () => {
  const m = new Motion({ h: 420 }, area);
  const before = m.bounds();
  assert.equal(before.y + before.height, 1070);
  assert.equal(before.x + before.width, -40);
  m.zoom(-1);
  const b = m.bounds();
  assert.equal(b.height, 462);
  assert.equal(b.y + b.height, 1070);
  assert.ok(Math.abs(b.x + b.width / 2 - before.x - before.width / 2) <= 1);
  m.place(1000, -100);
  assert.equal(m.bounds().y, area.y);
  assert.equal(m.bounds().x + m.width, 0);
});

test('diam saat diseret, jatuh setelah dilepas, dan berhenti di lantai', () => {
  const m = new Motion({ h: 420, stay: true }, area);
  m.place(-800, 50);
  m.drag = {};
  m.tick(0.03);
  assert.equal(m.state.y, 50);
  m.drag = null;
  let landed = 0;
  for (let i = 0; i < 300; i++) if (m.tick(1 / 60)) landed++;
  assert.equal(landed, 1);
  assert.equal(m.bounds().y, m.floor);
  assert.equal(m.mode, 'idle');
});

test('langkah berakhir di target dan pet tidur tidak berjalan', () => {
  const m = new Motion({ h: 420 }, area);
  m.target = -1000;
  m.mode = 'walk';
  m.dir = -1;
  for (let i = 0; i < 1000 && m.mode === 'walk'; i++) m.tick(1 / 60);
  assert.equal(m.mode, 'idle');
  assert.ok(Math.abs(m.state.x + 1000) < 1);
  m.sleeping = true;
  m.wait = 0;
  m.tick(1);
  assert.equal(m.mode, 'idle');
});

test('hanya piksel pet yang menangkap klik', () => {
  const mask = [10, 10, 4, 6, 20, 5, 8, 8];
  assert.equal(hit(mask, 10, 10), true);
  assert.equal(hit(mask, 20, 10), true);
  assert.equal(hit(mask, 14, 15), false);
  assert.equal(hit(mask, 27, 13), false);
});
