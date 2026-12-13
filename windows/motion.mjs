const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), Math.max(lo, hi));
const delay = () => 8 + Math.random() * 17;

export class Motion {
  constructor(state, area) {
    this.state = state;
    this.mode = 'idle';
    this.sleeping = false;
    this.seat = 0;
    this.velocity = 0;
    this.wait = 6;
    this.speed = 0.28;
    this.resize(area, state.h);
    state.x = clamp(state.x ?? this.right - 40, area.x, this.right);
    state.y = clamp(state.y ?? this.floor, area.y, this.floor);
  }

  resize(area, height) {
    this.area = area;
    const s = this.state;
    s.h = Math.min(area.height, Math.round(clamp(height, 200, 1000)));
    this.width = Math.round(s.h * 0.68);
    this.right = area.x + area.width - this.width;
    this.floor = area.y + area.height - s.h;
    this.place(s.x ?? this.right - 40, s.y ?? this.floor);
  }

  place(x, y) {
    this.state.x = clamp(x, this.area.x, this.right);
    this.state.y = clamp(y, this.area.y, this.floor);
  }

  zoom(dir) {
    const { x, y, h } = this.state, w = this.width;
    this.rest();
    this.resize(this.area, dir < 0 ? h * 1.1 : h / 1.1);
    this.place(x + (w - this.width) / 2, y + h - this.state.h);
  }

  bounds() {
    const { x, y, h } = this.state;
    return { x: Math.round(x), y: Math.round(y + this.seat * h), width: this.width, height: h };
  }

  rest() {
    this.wait = delay();
    this.mode = 'idle';
    this.velocity = 0;
  }

  tick(dt) {
    const s = this.state;
    if (this.drag) return;
    if (s.y < this.floor) {
      this.mode = 'fall';
      this.velocity += 2600 * dt;
      s.y = Math.min(this.floor, s.y + this.velocity * dt);
      if (s.y === this.floor) {
        const strength = Math.min(1, this.velocity / 950);
        this.rest();
        return strength;
      }
      return;
    }
    if (this.sleeping || s.stay || this.seat || this.right <= this.area.x) return;
    if (this.mode === 'idle') {
      this.wait -= dt;
      if (this.wait > 0) return;
      this.target = this.area.x + Math.random() * (this.right - this.area.x);
      if (Math.abs(this.target - s.x) < 40) return this.rest();
      this.mode = 'walk';
      this.dir = Math.sign(this.target - s.x);
    }
    const remaining = Math.abs(this.target - s.x);
    const speed = this.speed * s.h;
    this.velocity = Math.min(speed, this.velocity + speed * 3 * dt, Math.sqrt(6 * speed * remaining));
    s.x += this.dir * Math.min(remaining, this.velocity * dt);
    if (Math.abs(s.x - this.target) < 0.5) this.rest();
  }
}

export function hit(rects, x, y) {
  for (let i = 0; i < rects.length; i += 4) {
    const [left, top, w, h] = [rects[i], rects[i + 1], rects[i + 2], rects[i + 3]];
    if (x >= left && x < left + w && y >= top && y < top + h) return true;
  }
  return false;
}
