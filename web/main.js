// Titik masuk halaman: muat model, pasang interaksi, mulai loop render, lalu sambungkan ke Rust.
import { rig } from './core/character.js';
import { native, post } from './core/native.js';
import { pet, hold } from './core/state.js';
import { run } from './core/loop.js';
import { installBridge } from './core/bridge.js';
import { installPointer } from './interaction/pointer.js';
import { startIdle } from './animation/idle.js';
import { sound, voice } from './audio/sound.js';

sound.volume = 0.5; // efek (pop, lonceng) 0..1; opsi Suara di menu klik kanan
sound.voice = 1; // klip ucapan dari folder suara/, 0..1

const params = new URLSearchParams(location.search);
if (params.get('veil') === '0') for (const m of rig.veil) m.visible = false;
sound.on = params.get('sound') !== '0';
pet.stay = params.get('stay') === '1';
if (native) sound.post = post;

installPointer();
startIdle();
hold('waveL', 2.4);
hold('smile', 2.4);
voice('muncul');
run();
installBridge();
