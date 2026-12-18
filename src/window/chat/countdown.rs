use super::*;

pub(super) struct Timer {
    message: String,
    remaining: Duration,
    started: Option<Instant>,
    source: Option<glib::SourceId>,
}

impl Timer {
    fn left(&self) -> Duration {
        match self.started {
            Some(t) => self.remaining.saturating_sub(t.elapsed()),
            None => self.remaining,
        }
    }

    fn stop_tick(&mut self) {
        if let Some(source) = self.source.take() {
            source.remove();
        }
    }
}

pub(super) struct Controls {
    pub row: gtk::Box,
    pub pause: gtk::Button,
    pub cancel: gtk::Button,
    clock: gtk::Label,
}

impl Controls {
    pub fn new() -> Self {
        let row = gtk::Box::new(Orientation::Horizontal, 8);
        let clock = gtk::Label::new(None);
        clock.set_xalign(0.0);
        let pause = gtk::Button::with_label("Jeda");
        let cancel = gtk::Button::with_label("Batalkan");
        row.pack_start(&clock, true, true, 0);
        row.pack_start(&pause, false, false, 0);
        row.pack_start(&cancel, false, false, 0);
        row.show_all();
        row.set_no_show_all(true);
        row.hide();
        Self {
            row,
            clock,
            pause,
            cancel,
        }
    }
}

impl Chat {
    pub(super) fn connect_timer(self: &Rc<Self>) {
        let weak = Rc::downgrade(self);
        self.controls.pause.connect_clicked(move |_| {
            if let Some(chat) = weak.upgrade() {
                let pause = chat
                    .timer
                    .borrow()
                    .as_ref()
                    .is_some_and(|t| t.started.is_some());
                chat.change_timer(pause);
            }
        });
        let weak = Rc::downgrade(self);
        self.controls.cancel.connect_clicked(move |_| {
            if let Some(chat) = weak.upgrade() {
                chat.cancel_timer();
            }
        });
    }

    pub(super) fn start_timer(self: &Rc<Self>, duration: Duration, message: String) {
        if self.timer.borrow().is_some() {
            self.reply("Masih ada timer. Bilang ‘sisa waktu’ atau ‘batal timer’ dulu, ya.");
            return;
        }
        self.timer.replace(Some(Timer {
            message,
            remaining: duration,
            started: Some(Instant::now()),
            source: None,
        }));
        self.tick_timer();
        self.reply(&format!(
            "Aku ingatkan dalam {}. Biarkan pet tetap aktif, ya.",
            duration_text(duration)
        ));
    }

    pub(super) fn cancel_timer(&self) -> &'static str {
        if let Some(mut timer) = self.timer.take() {
            timer.stop_tick();
            self.hide_timer();
            "Timer sudah kubatalkan."
        } else {
            "Belum ada timer aktif."
        }
    }

    fn hide_timer(&self) {
        self.controls.row.hide();
        (self.react)(Event::Timer(0, false));
    }

    pub(super) fn remaining(&self) -> String {
        let current = self.timer.borrow();
        let Some(t) = current.as_ref() else {
            return "Belum ada timer aktif.".into();
        };
        let prefix = if t.started.is_none() {
            "Timer dijeda. "
        } else {
            ""
        };
        format!("{prefix}Sisa waktu {}.", duration_text(t.left()))
    }

    pub(super) fn adjust_timer(self: &Rc<Self>, delta: i64) -> String {
        let mut current = self.timer.borrow_mut();
        let Some(timer) = current.as_mut() else {
            return "Belum ada timer aktif.".into();
        };
        let left = timer.left();
        let change = Duration::from_secs(delta.unsigned_abs());
        let remaining = if delta > 0 {
            left.saturating_add(change)
        } else {
            left.saturating_sub(change)
        };
        if left.is_zero() || remaining.is_zero() {
            return "Timer tetap sama. Kurangi lebih sedikit atau bilang ‘batal timer’.".into();
        }
        if remaining > Duration::from_secs(86400) {
            return "Timer tetap sama. Batasnya 24 jam.".into();
        }
        timer.stop_tick();
        timer.remaining = remaining;
        timer.started = timer.started.map(|_| Instant::now());
        drop(current);
        self.tick_timer();
        self.remaining()
    }

    pub(super) fn change_timer(self: &Rc<Self>, pause: bool) -> &'static str {
        let mut current = self.timer.borrow_mut();
        let Some(t) = current.as_mut() else {
            return "Belum ada timer aktif.";
        };
        if pause == t.started.is_none() {
            return if pause {
                "Timer sudah dijeda."
            } else {
                "Timer masih berjalan."
            };
        }
        t.stop_tick();
        t.remaining = t.left();
        t.started = (!pause).then(Instant::now);
        drop(current);
        self.tick_timer();
        if pause {
            "Timer dijeda."
        } else {
            "Timer dilanjutkan."
        }
    }

    fn tick_timer(self: &Rc<Self>) {
        let mut current = self.timer.borrow_mut();
        let Some(t) = current.as_mut() else { return };
        let left = t.left();
        if left.is_zero() {
            let message = std::mem::take(&mut t.message);
            current.take();
            drop(current);
            self.hide_timer();
            self.append("Pengingat", &message);
            (self.react)(Event::Alarm);
            if !self.window.is_active() {
                crate::desktop::notifications::reminder(&message);
            }
            return;
        }
        let paused = t.started.is_none();
        let secs = seconds_up(left);
        self.controls
            .clock
            .set_text(&format!("Timer   {:02}:{:02}", secs / 60, secs % 60));
        self.controls
            .pause
            .set_label(if paused { "Lanjut" } else { "Jeda" });
        self.controls.row.show();
        (self.react)(Event::Timer(secs, paused));
        if !paused {
            // Hitung dari waktu mulai supaya jeda main loop tidak menggeser alarm.
            let delay = left - Duration::from_secs(secs - 1);
            let weak = Rc::downgrade(self);
            t.source = Some(glib::timeout_add_local_once(
                Duration::from_millis(delay.as_nanos().div_ceil(1_000_000) as u64),
                move || {
                    if let Some(chat) = weak.upgrade() {
                        chat.tick_timer();
                    }
                },
            ));
        }
    }
}

fn seconds_up(d: Duration) -> u64 {
    d.as_secs() + u64::from(d.subsec_nanos() > 0)
}

pub(super) fn duration_text(d: Duration) -> String {
    let seconds = seconds_up(d);
    match (seconds / 60, seconds % 60) {
        (0, s) => format!("{s} detik"),
        (m, 0) if m.is_multiple_of(60) => format!("{} jam", m / 60),
        (m, 0) => format!("{m} menit"),
        (m, s) => format!("{m} menit {s} detik"),
    }
}
