use super::Pet;
use crate::desktop::Snapshot;
use crate::desktop::hyprland;
use crate::movement::Mode;
use crate::web::Call;

impl Pet {
    pub(crate) fn on_desktop(&mut self, mut s: Snapshot) {
        let paused = hyprland::paused(&s.monitor, &s.clients);
        if self.paused != Some(paused) {
            self.js(Call::Pause(paused));
        }
        if self.battery_low != s.battery_low {
            self.battery_low = s.battery_low;
            self.js(Call::Battery(s.battery_low));
        }
        if self.ready && self.snapshot.is_none() {
            let now = self.started.elapsed().as_secs_f64();
            let counters = if paused {
                Default::default()
            } else {
                std::mem::take(&mut s.keyboard)
            };
            let cue = self.activity.cue(s.focused_client(), counters, now, paused);
            if !paused && (s.pointer_moved || self.activity.had_input()) {
                self.js(Call::Input);
            }
            if let Some(cue) = cue.filter(|_| {
                !self.motion.stay && self.drag.is_none() && self.motion.mode != Mode::Fall
            }) {
                let out = self.motion.hold_for_cue(&mut self.rng, 4.0);
                self.apply(out);
                self.js(Call::Activity(cue));
            }
        }
        let screen = hyprland::logical_size(&s.monitor);
        let boxes = hyprland::window_boxes(&s.monitor, &s.clients);
        if self.screen != screen || self.boxes != boxes {
            self.screen = screen;
            self.boxes = boxes;
            self.floors_height = None;
        }
        if self.paused != Some(paused) {
            self.paused = Some(paused);
            self.sync_wake();
            eprintln!("pet: {}", if paused { "jeda" } else { "aktif" });
        }
    }

    pub(crate) fn on_notify(&mut self) {
        eprintln!("pet: notifikasi");
        self.js(Call::Notify);
        let out = self.motion.notify(self.pos.h, self.can_tick());
        self.apply(out);
    }

    pub(crate) fn set_music(&mut self, on: bool) {
        eprintln!("pet: musik {}", if on { "diputar" } else { "berhenti" });
        self.music = on;
        self.js(Call::Music(on));
    }
}
