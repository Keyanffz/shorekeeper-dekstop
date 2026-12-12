import * as THREE from 'three';

export const { clamp, smoothstep } = THREE.MathUtils;
// Faktor pendekatan eksponensial per frame yang tidak bergantung refresh rate.
export const ease = (k, dt) => 1 - Math.exp(-k * dt);
export const spring = () => ({ x: 0, v: 0 });
export const step = (s, target, dt, k = 160, c = 9) => { s.v += ((target - s.x) * k - s.v * c) * dt; s.x += s.v * dt; };
// Detik, basis waktu yang sama dengan requestAnimationFrame.
export const clock = () => performance.now() / 1000;
