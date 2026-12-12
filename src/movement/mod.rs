//! Gerak jendela pet: jatuh dengan gravitasi, mendarat di lantai, ikut jendela tempatnya berdiri,
//! dan sesekali jalan. Animasi badannya di halaman (`window.pet.motion`).

pub mod floor;
pub mod walk;

use crate::config::{GRAVITY, HOP};
use crate::random::Rng;
use crate::window::position::Position;
use floor::{Floor, landing, moved_floor, support, walk_range};
use walk::{choose_walk, walk_step};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mode {
    Idle,
    Walk,
    Fall,
}

impl Mode {
    pub fn as_str(self) -> &'static str {
        match self {
            Mode::Idle => "idle",
            Mode::Walk => "walk",
            Mode::Fall => "fall",
        }
    }
}

/// Akibat satu langkah logika yang harus diteruskan ke jendela dan halaman.
#[derive(Debug, Default, PartialEq)]
pub struct Outcome {
    pub mode: Option<(Mode, i8)>,
    pub landed: Option<f64>,
    pub place: bool,
    pub save: bool,
}

pub struct Motion {
    pub mode: Mode,
    pub dir: i8,
    vy: f64,
    pub walk_speed: f64,
    floor: Option<Floor>,
    target: f64,
    wait: f64,
    /// Kecepatan jalan dalam tinggi pet per detik, dari gaya jalan di halaman.
    pub speed: f64,
    pub asleep: bool,
    pub seat_offset: f64,
    pub stay: bool,
    pending_hop: bool,
}

impl Motion {
    pub fn new(stay: bool) -> Self {
        Self {
            mode: Mode::Idle,
            dir: 0,
            vy: 0.0,
            walk_speed: 0.0,
            floor: None,
            target: 0.0,
            wait: 6.0,
            speed: 0.5 / 1.76,
            asleep: false,
            seat_offset: 0.0,
            stay,
            pending_hop: false,
        }
    }

    /// Mode `--snapshot`: tidak pernah mulai jalan sendiri.
    pub fn stay_put(&mut self) {
        self.wait = f64::INFINITY;
    }

    /// Rasio kecepatan jalan sekarang terhadap kecepatan jelajah, untuk ayunan kain.
    pub fn pace(&self, h: i32) -> f64 {
        self.walk_speed / (self.speed * f64::from(h))
    }

    fn set_mode(&mut self, mode: Mode, dir: i8, out: &mut Outcome) {
        if (mode, dir) != (self.mode, self.dir) {
            self.mode = mode;
            self.dir = dir;
            self.walk_speed = 0.0;
            out.mode = Some((mode, dir));
        }
    }

    fn rest_into(&mut self, lo: f64, hi: f64, rng: &mut Rng, out: &mut Outcome) {
        self.set_mode(Mode::Idle, 0, out);
        self.wait = rng.uniform(lo, hi);
        out.save = true;
    }

    pub fn rest(&mut self, lo: f64, hi: f64, rng: &mut Rng) -> Outcome {
        let mut out = Outcome::default();
        self.rest_into(lo, hi, rng, &mut out);
        out
    }

    /// Hentikan jalan (menu dibuka, pet disentuh, atau tertidur).
    pub fn stop_walking(&mut self, rng: &mut Rng) -> Outcome {
        if self.mode == Mode::Walk {
            self.rest(8.0, 25.0, rng)
        } else {
            Outcome::default()
        }
    }

    /// Lompat kaget: kecepatan awal ke atas supaya puncaknya `HOP` × tinggi pet, lalu jatuh seperti biasa.
    pub fn hop(&mut self, h: i32, can_move: bool) -> Outcome {
        let mut out = Outcome::default();
        if !self.stay && can_move && self.mode != Mode::Fall {
            self.vy = -(2.0 * GRAVITY * HOP * f64::from(h)).sqrt();
            self.floor = None;
            self.set_mode(Mode::Fall, 0, &mut out);
        }
        out
    }

    /// Notifikasi masuk. Kalau sedang duduk, lompatnya ditunda sampai berdiri.
    pub fn notify(&mut self, h: i32, can_move: bool) -> Outcome {
        if self.seat_offset != 0.0 && !self.stay {
            self.pending_hop = true;
            return Outcome::default();
        }
        self.hop(h, can_move)
    }

    pub fn seat(&mut self, offset: f64, h: i32, can_move: bool) -> Outcome {
        self.seat_offset = offset;
        if offset == 0.0 && self.pending_hop {
            self.pending_hop = false;
            return self.hop(h, can_move);
        }
        Outcome::default()
    }

    /// Mulai diseret: berhenti dan lepas dari lantai.
    pub fn grab(&mut self, rng: &mut Rng) -> Outcome {
        self.floor = None;
        self.rest(8.0, 25.0, rng)
    }

    pub fn set_stay(&mut self, on: bool, rng: &mut Rng) -> Outcome {
        self.stay = on;
        self.pending_hop = false;
        self.stop_walking(rng)
    }

    /// Reaksi aktivitas mulai: jalan berhenti dan jeda sebelum jalan lagi minimal 4 detik.
    pub fn hold_for_cue(&mut self, rng: &mut Rng) -> Outcome {
        let out = self.stop_walking(rng);
        self.wait = self.wait.max(4.0);
        out
    }

    /// Satu langkah fisika `dt` detik. Pemanggil tidak memanggilnya selama dijeda atau diseret.
    pub fn tick(&mut self, pos: &mut Position, lines: &[Floor], dt: f64, rng: &mut Rng) -> Outcome {
        let mut out = Outcome::default();
        let width = pos.width();
        let h = f64::from(pos.h);
        let moved = self.floor.as_ref().and_then(|f| moved_floor(lines, f));
        if let (Some(m), Some(prev)) = (moved, self.floor) {
            pos.x += m.x0 - prev.x0;
            pos.y += m.y - prev.y;
        }
        let cx = pos.x + f64::from(width) / 2.0;
        let bottom = pos.y + h;
        if self.mode == Mode::Fall {
            self.fall(pos, lines, cx, bottom, dt, rng, &mut out);
            return out;
        }
        self.floor = support(lines, cx, bottom);
        match self.floor {
            None => {
                self.pending_hop = false;
                self.vy = 0.0;
                self.set_mode(Mode::Fall, 0, &mut out);
            }
            Some(f) if self.mode == Mode::Walk => self.walk(pos, &f, cx, dt, rng, &mut out),
            Some(_) if moved.is_some() => out.place = true,
            Some(f) => self.maybe_start_walk(&f, width, cx, dt, rng, &mut out),
        }
        out
    }

    #[allow(clippy::too_many_arguments)]
    fn fall(
        &mut self,
        pos: &mut Position,
        lines: &[Floor],
        cx: f64,
        bottom: f64,
        dt: f64,
        rng: &mut Rng,
        out: &mut Outcome,
    ) {
        let h = f64::from(pos.h);
        let dy = self.vy * dt + 0.5 * GRAVITY * dt * dt;
        self.vy += GRAVITY * dt;
        let land = if dy > 0.0 {
            landing(lines, cx, bottom, bottom + dy)
        } else {
            None
        };
        match land {
            Some(f) => {
                pos.y = f.y - h;
                let strength = (self.vy / (3.0 * h)).clamp(0.16, 1.0);
                self.vy = 0.0;
                self.floor = Some(f);
                self.rest_into(3.0, 8.0, rng, out);
                out.landed = Some(strength);
            }
            None => pos.y += dy,
        }
        out.place = true;
    }

    fn walk(
        &mut self,
        pos: &mut Position,
        f: &Floor,
        cx: f64,
        dt: f64,
        rng: &mut Rng,
        out: &mut Outcome,
    ) {
        let (lo, hi) = walk_range(f, pos.width());
        let end = if self.dir > 0 {
            self.target.min(hi)
        } else {
            self.target.max(lo)
        };
        let remaining = ((end - cx) * f64::from(self.dir)).max(0.0);
        let (speed, step) = walk_step(
            self.walk_speed,
            self.speed * f64::from(pos.h),
            remaining,
            dt,
        );
        self.walk_speed = speed;
        pos.x += f64::from(self.dir) * step;
        if step >= remaining {
            self.rest_into(8.0, 25.0, rng, out);
        }
        out.place = true;
    }

    fn maybe_start_walk(
        &mut self,
        f: &Floor,
        width: i32,
        cx: f64,
        dt: f64,
        rng: &mut Rng,
        out: &mut Outcome,
    ) {
        if self.stay || self.asleep || self.seat_offset != 0.0 {
            return;
        }
        self.wait -= dt;
        if self.wait > 0.0 {
            return;
        }
        let (lo, hi) = walk_range(f, width);
        match choose_walk(cx, lo, hi, rng) {
            Some((dir, target)) => {
                self.target = target;
                self.set_mode(Mode::Walk, dir, out);
            }
            None => self.rest_into(8.0, 25.0, rng, out),
        }
    }
}

#[cfg(test)]
mod tests;
