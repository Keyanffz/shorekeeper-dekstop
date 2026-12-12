//! Menyeret pet: jendela mengikuti kursor sampai tombol dilepas.

use super::Pet;
use crate::window::position::{clamp_pos, round};
use gtk::glib::{self, ControlFlow};
use std::time::Duration;

pub(super) struct Drag {
    cursor: (f64, f64),
    origin: (i32, i32),
}

impl Pet {
    pub(crate) fn start_drag(&mut self) {
        self.stop_drag();
        let Ok(cursor) = self.hypr.cursor() else {
            return;
        };
        let out = self.motion.grab(&mut self.rng);
        self.apply(out);
        self.drag = Some(Drag {
            cursor,
            origin: (round(self.pos.x), round(self.pos.y)),
        });
        let me = self.me.clone();
        let timer =
            glib::timeout_add_local(Duration::from_millis(16), move || match me.upgrade() {
                Some(pet) => pet.borrow_mut().drag_tick(),
                None => ControlFlow::Break,
            });
        self.drag_timer = Some(timer);
    }

    pub(crate) fn stop_drag(&mut self) {
        self.drag = None;
        if let Some(timer) = self.drag_timer.take() {
            timer.remove();
        }
    }

    fn drag_tick(&mut self) -> ControlFlow {
        let Some(drag) = &self.drag else {
            self.drag_timer = None;
            return ControlFlow::Break;
        };
        let (origin, start) = (drag.origin, drag.cursor);
        if let Ok((cx, cy)) = self.hypr.cursor() {
            let x = f64::from(origin.0 + round(cx - start.0));
            let y = f64::from(origin.1 + round(cy - start.1));
            (self.pos.x, self.pos.y) = clamp_pos(x, y, self.pos.h, self.screen);
            self.place(true);
        }
        ControlFlow::Continue
    }
}
