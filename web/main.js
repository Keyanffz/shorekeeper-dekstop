import { rig } from './core/character.js';
import { native, post } from './core/native.js';
import { pet, hold } from './core/state.js';
import { run } from './core/loop.js';
import { installBridge } from './core/bridge.js';
import { installPointer } from './interaction/pointer.js';
import { startIdle } from './animation/idle.js';
import { sound, voice } from './audio/sound.js';

sound.volume = 0.5;
sound.voice = 1;

const params = new URLSearchParams(location.search);
if (params.get('veil') === '0') for (const m of rig.veil) m.visible = false;
sound.on = params.get('sound') !== '0';
pet.stay = params.get('stay') === '1';
pet.gestures = params.get('gestures') !== '0';
if (native) sound.post = post;

installPointer();
startIdle();
run();
installBridge();
// Tunggu render pertama supaya kompilasi shader tidak memotong sapaan.
requestAnimationFrame(() => {
  if (pet.leaving || pet.asleep || pet.paused || pet.gesture) return;
  hold('waveL', 2.4);
  hold('smile', 2.4);
  voice('muncul');
});
