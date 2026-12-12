//! Keadaan pet yang hidup di main loop GTK: posisi jendela, langkah fisika, dan penyimpanan.

mod desktop;
mod drag;
mod messages;
mod sound;

use crate::audio::Audio;
use crate::config::Paths;
use crate::desktop::activity::Activity;
use crate::desktop::hyprland::{self, Client, Hyprland, Monitor};
use crate::movement::floor::{Floor, floor_lines};
use crate::movement::{Mode, Motion, Outcome};
use crate::random::Rng;
use crate::settings::{self, Settings};
use crate::web::{self, Call};
use crate::window::PetWindow;
use crate::window::position::{Position, Screen, round, window_top};
use gtk::glib::{self, ControlFlow, SourceId};
use gtk::prelude::*;
use std::cell::RefCell;
use std::path::PathBuf;
use std::rc::Weak;
use std::time::{Duration, Instant};
use webkit2gtk::WebView;

/// Selisih waktu terbesar satu langkah fisika, supaya jeda panjang tidak membuat lompatan.
const MAX_DT: f64 = 0.15;

pub struct Pet {
    me: Weak<RefCell<Pet>>,
    pub(crate) window: PetWindow,
    pub(crate) view: WebView,
    pub(crate) hypr: Hyprland,
    paths: Paths,
    audio: Option<Audio>,
    audio_timer: Option<SourceId>,
    /// File tujuan `--snapshot`; `None` = pet biasa.
    pub(crate) snapshot: Option<PathBuf>,
    /// Hasil `--snapshot`; `None` = belum ada gambar yang diterima.
    pub(crate) snapshot_result: Option<Result<(), String>>,
    fps: bool,
    monitor: Monitor,
    screen: Screen,
    clients: Vec<Client>,
    floors: Vec<Floor>,
    floors_height: Option<i32>,
    pos: Position,
    veil: bool,
    sound: bool,
    motion: Motion,
    rng: Rng,
    activity: Activity,
    paused: Option<bool>,
    music: bool,
    battery_low: bool,
    cursor_rel: Option<(f64, f64)>,
    cursor_abs: Option<(f64, f64)>,
    drag: Option<drag::Drag>,
    drag_timer: Option<SourceId>,
    ready: bool,
    placed: Option<(i32, i32)>,
    frames: Option<gtk::TickCallbackId>,
    last_tick: Instant,
    started: Instant,
}

/// Bagian yang dibuat sebelum `Pet` ada.
pub struct Parts {
    pub window: PetWindow,
    pub view: WebView,
    pub hypr: Hyprland,
    pub paths: Paths,
    pub monitor: Monitor,
    pub settings: Settings,
    pub snapshot: Option<PathBuf>,
    pub fps: bool,
}

impl Pet {
    pub fn new(me: Weak<RefCell<Pet>>, p: Parts) -> Self {
        let mut motion = Motion::new(p.settings.stay);
        if p.snapshot.is_some() {
            motion.stay_put();
        }
        Self {
            me,
            screen: hyprland::logical_size(&p.monitor),
            audio: p.snapshot.is_none().then(Audio::default),
            audio_timer: None,
            fps: p.fps,
            snapshot: p.snapshot,
            snapshot_result: None,
            window: p.window,
            view: p.view,
            hypr: p.hypr,
            paths: p.paths,
            monitor: p.monitor,
            clients: Vec::new(),
            floors: Vec::new(),
            floors_height: None,
            pos: p.settings.pos,
            veil: p.settings.veil,
            sound: p.settings.sound,
            motion,
            rng: Rng::from_time(),
            activity: Activity::default(),
            paused: None,
            music: false,
            battery_low: false,
            cursor_rel: None,
            cursor_abs: None,
            drag: None,
            drag_timer: None,
            ready: false,
            placed: None,
            frames: None,
            last_tick: Instant::now(),
            started: Instant::now(),
        }
    }

    pub(crate) fn js(&self, call: Call) {
        web::call(&self.view, &call);
    }

    /// Teruskan hasil logika gerak ke halaman dan jendela.
    pub(crate) fn apply(&mut self, out: Outcome) {
        if let Some((mode, dir)) = out.mode {
            eprintln!("pet: {} {dir}", mode.as_str());
            self.js(Call::Motion(mode, dir));
            self.follow_frames();
        }
        if let Some(strength) = out.landed {
            self.js(Call::Land(strength));
        }
        if out.place {
            self.place(true);
        }
        if out.save {
            self.save();
        }
    }

    pub(crate) fn place(&mut self, report: bool) {
        let pos = (round(self.pos.x), round(self.pos.y));
        if let Some(prev) = self.placed.filter(|p| report && *p != pos) {
            let pace = self.motion.pace(self.pos.h);
            self.js(Call::Moved {
                dx: pos.0 - prev.0,
                dy: pos.1 - prev.1,
                pace,
            });
        }
        self.placed = Some(pos);
        self.window.set_left(pos.0);
        self.place_top();
        self.window.set_size(self.pos.width(), self.pos.h);
    }

    pub(crate) fn place_top(&self) {
        self.window
            .set_top(window_top(self.pos.y, self.pos.h, self.motion.seat_offset));
    }

    pub(crate) fn save(&self) {
        if self.snapshot.is_some() {
            return;
        }
        let s = Settings {
            pos: self.pos,
            veil: self.veil,
            sound: self.sound,
            stay: self.motion.stay,
        };
        if let Err(e) = settings::save(&self.paths.state, &s) {
            eprintln!("pet: pengaturan tidak tersimpan: {e}");
        }
    }

    fn can_tick(&self) -> bool {
        self.paused == Some(false) && self.drag.is_none()
    }

    fn wants_frames(&self) -> bool {
        self.motion.mode != Mode::Idle && self.paused != Some(true) && self.drag.is_none()
    }

    pub(crate) fn tick(&mut self) {
        let now = Instant::now();
        let dt = (now - self.last_tick).as_secs_f64().min(MAX_DT);
        self.last_tick = now;
        if !self.can_tick() {
            return;
        }
        if self.floors_height != Some(self.pos.h) {
            let boxes = hyprland::window_boxes(&self.monitor, &self.clients);
            self.floors = floor_lines(self.screen, &boxes, self.pos.h);
            self.floors_height = Some(self.pos.h);
        }
        let out = self
            .motion
            .tick(&mut self.pos, &self.floors, dt, &mut self.rng);
        self.apply(out);
    }

    /// Selama pet bergerak, langkah fisika mengikuti frame clock jendela (60/120/144 Hz).
    pub(crate) fn follow_frames(&mut self) {
        if self.frames.is_some() || !self.wants_frames() {
            return;
        }
        self.last_tick = Instant::now();
        let me = self.me.clone();
        let id = self.window.window.add_tick_callback(move |_, _| {
            let Some(pet) = me.upgrade() else {
                return ControlFlow::Break;
            };
            let mut pet = pet.borrow_mut();
            if !pet.wants_frames() {
                pet.frames = None;
                return ControlFlow::Break;
            }
            pet.tick();
            ControlFlow::Continue
        });
        self.frames = Some(id);
    }

    /// Detak 10 Hz saat diam: hitung mundur jalan berikutnya dan deteksi lantai yang hilang.
    pub(crate) fn idle_tick(&mut self) {
        if self.frames.is_some() {
            return;
        }
        if self.motion.mode == Mode::Idle {
            self.tick()
        } else {
            self.follow_frames()
        }
    }

    /// Disembunyikan: simpan posisi, lepas pidfile supaya bisa langsung dimunculkan lagi, lalu memudar.
    pub(crate) fn hide(&mut self) {
        self.save();
        let _ = std::fs::remove_file(&self.paths.pidfile);
        if let Some(audio) = self.audio.as_mut() {
            audio.stop_voice();
        }
        self.js(Call::Bye);
        glib::timeout_add_local_once(Duration::from_millis(350), gtk::main_quit);
    }
}
