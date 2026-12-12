//! Reaksi pet terhadap desktop: jendela dan layar, kursor, notifikasi, dan musik.

use super::Pet;
use crate::desktop::Snapshot;
use crate::desktop::hyprland;
use crate::movement::Mode;
use crate::web::Call;
use crate::window::position::{round, window_top};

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
        if self.ready && self.snapshot.is_none() && !self.motion.stay {
            let now = self.started.elapsed().as_secs_f64();
            let counters = if paused {
                Default::default()
            } else {
                std::mem::take(&mut s.keyboard)
            };
            let cue = self.activity.cue(s.focused_client(), counters, now, paused);
            if let Some(cue) = cue.filter(|_| self.drag.is_none() && self.motion.mode != Mode::Fall)
            {
                let out = self.motion.hold_for_cue(&mut self.rng);
                self.apply(out);
                self.js(Call::Activity(cue));
            }
        }
        self.screen = hyprland::logical_size(&s.monitor);
        self.monitor = s.monitor;
        self.clients = s.clients;
        self.floors_height = None;
        if self.paused != Some(paused) {
            self.paused = Some(paused);
            eprintln!("pet: {}", if paused { "jeda" } else { "aktif" });
        }
    }

    /// Kirim posisi kursor relatif ke jendela, juga saat kursor di atas jendela lain.
    pub(crate) fn on_cursor_timer(&mut self) {
        if self.paused != Some(false) {
            return;
        }
        let Ok((cx, cy)) = self.hypr.cursor() else {
            return;
        };
        let top = window_top(self.pos.y, self.pos.h, self.motion.seat_offset);
        let rel = (
            cx - f64::from(self.monitor.x + round(self.pos.x)),
            cy - f64::from(self.monitor.y + top),
        );
        // Yang dihitung "pengguna aktif" hanya gerak kursor di layar, bukan gerak jendela pet.
        let moved = self.cursor_abs != Some((cx, cy));
        if self.cursor_rel != Some(rel) || moved {
            self.cursor_rel = Some(rel);
            self.cursor_abs = Some((cx, cy));
            self.js(Call::Cursor {
                x: rel.0,
                y: rel.1,
                moved,
            });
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
