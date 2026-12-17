use super::Pet;
use crate::movement::Mode;
use crate::web::bridge::mask_rects;
use crate::web::{self, Call, Message};
use crate::window::menu::Toggle;
use crate::window::position::{Position, round, zoomed};

impl Pet {
    pub fn handle(&mut self, message: Message) {
        match message {
            Message::Drag { on } => {
                self.stop_drag();
                if on {
                    self.start_drag();
                }
            }
            Message::Zoom { dir } => {
                let shown = Position {
                    x: f64::from(round(self.pos.x)),
                    y: f64::from(round(self.pos.y)),
                    ..self.pos
                };
                self.pos = zoomed(shown, dir, self.screen);
                self.place(false);
                self.save();
            }
            Message::Veil { on } => {
                self.veil = on;
                self.save();
            }
            Message::Audio { pcm, rate } => self.play_effect(&pcm, rate),
            Message::Voice { name, vol } => self.say(&name, vol),
            Message::Mask { rects } => self.window.set_input_mask(&mask_rects(&rects)),
            Message::Seat { offset } => {
                let out = self.motion.seat(
                    offset,
                    self.pos.h,
                    self.paused == Some(false) && self.drag.is_none(),
                );
                self.place_top();
                self.apply(out);
            }
            Message::Gait { mps, view_h } => self.on_ready(mps, view_h),
            Message::Touch if self.motion.mode == Mode::Walk => {
                let out = self.motion.rest(6.0, 15.0, &mut self.rng);
                self.apply(out);
            }
            Message::Touch => {}
            Message::Snapshot { png } => self.finish_snapshot(&png),
            Message::Sleep { on } => {
                self.motion.asleep = on;
                eprintln!("pet: {}", if on { "tidur" } else { "bangun" });
                if on {
                    let out = self.motion.stop_walking(&mut self.rng);
                    self.apply(out);
                }
            }
        }
    }

    fn on_ready(&mut self, mps: f64, view_h: f64) {
        self.ready = true;
        self.sync_wake();
        if mps > 0.0 && view_h > 0.0 {
            self.motion.speed = mps / view_h;
        }
        self.js(Call::Stay(self.motion.stay));
        self.js(Call::Gestures(self.gestures));
        self.js(Call::Sound {
            on: self.sound,
            feedback: false,
        });
        if self.motion.mode != Mode::Idle {
            self.js(Call::Motion(self.motion.mode, self.motion.dir));
        }
        self.js(Call::Pause(self.paused == Some(true)));
        self.js(Call::Music(self.music));
        self.js(Call::Battery(self.battery_low));
        if self.fps {
            self.js(Call::Fps);
        }
    }

    fn finish_snapshot(&mut self, png: &str) {
        let Some(out) = self.snapshot.as_ref() else {
            return;
        };
        let result = match web::decode_data_url(png).map(|bytes| std::fs::write(out, bytes)) {
            Some(Ok(())) => Ok(()),
            Some(Err(e)) => Err(format!("snapshot gagal ditulis ke {}: {e}", out.display())),
            None => Err("data snapshot dari halaman rusak".to_string()),
        };
        if result.is_ok() {
            eprintln!("pet: snapshot disimpan ke {}", out.display());
        }
        self.snapshot_result = Some(result);
        gtk::main_quit();
    }

    pub fn menu_state(&self, toggle: Toggle) -> bool {
        match toggle {
            Toggle::Stay => self.motion.stay,
            Toggle::Gestures => self.gestures,
            Toggle::Sound => self.sound,
            Toggle::Wake => self.wake,
        }
    }

    pub fn menu_opened(&mut self) {
        let out = self.motion.stop_walking(&mut self.rng);
        self.apply(out);
    }

    pub fn menu_toggled(&mut self, toggle: Toggle, on: bool) {
        match toggle {
            Toggle::Stay => {
                self.activity = Default::default();
                let out = self.motion.set_stay(on, &mut self.rng);
                self.apply(out);
                self.js(Call::Stay(on));
            }
            Toggle::Gestures => {
                self.gestures = on;
                self.js(Call::Gestures(on));
            }
            Toggle::Wake => {
                self.wake = on;
                self.sync_wake();
            }
            Toggle::Sound => {
                self.sound = on;
                self.sync_wake();
                self.js(Call::Sound { on, feedback: true });
            }
        }
        self.save();
    }
}
