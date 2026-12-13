import { canvas, gl, renderer } from './renderer.js';
import { native, post } from '../core/native.js';

const STEP = 4;
let pixels = new Uint8Array(0);

export function sendMask() {
  if (!native) return;
  const w = canvas.width, h = canvas.height, r = renderer.getPixelRatio();
  if (pixels.length !== w * h * 4) pixels = new Uint8Array(w * h * 4);
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const rects = [];
  for (let y = 0; y < h; y += STEP) {
    let start = -1;
    for (let x = 0; x <= w; x += STEP) {
      const solid = x < w && pixels[((h - 1 - y) * w + x) * 4 + 3] > 8;
      if (solid && start < 0) start = x;
      if (!solid && start >= 0) {
        rects.push(start / r, y / r, (x - start) / r, STEP / r);
        start = -1;
      }
    }
  }
  post({ type: 'mask', rects });
}
