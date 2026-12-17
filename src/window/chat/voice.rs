use super::*;
use crate::assistant::speech;

pub(super) const GREETING: &str = "Halo, ada apa?";

pub(super) struct Voice {
    pub(super) tail: RefCell<Option<playback::Tail>>,
    idle: RefCell<Option<(speech::Speaker, glib::SourceId)>>,
    greeting: RefCell<Option<(speech::Style, glib::Bytes)>>,
    pub mic: gtk::Button,
    pub read: gtk::CheckButton,
    pub style: std::cell::Cell<speech::Style>,
    pub(super) recording: RefCell<Option<gio::Subprocess>>,
    pub(super) speaking: RefCell<Option<gio::Subprocess>>,
}

impl Voice {
    pub fn new(sound: bool) -> Self {
        let mic = gtk::Button::with_label("Bicara");
        mic.set_tooltip_text(Some("Otomatis kirim setelah jeda. Tekan Esc untuk batal."));
        let read = gtk::CheckButton::with_label("Bacakan");
        read.set_active(sound && speech::can_speak());
        Self {
            mic,
            read,
            style: Default::default(),
            idle: Default::default(),
            tail: Default::default(),
            greeting: Default::default(),
            recording: Default::default(),
            speaking: Default::default(),
        }
    }
}

impl Chat {
    pub(super) fn connect_voice(self: &Rc<Self>) {
        let weak = Rc::downgrade(self);
        self.voice.mic.connect_clicked(move |_| {
            let Some(chat) = weak.upgrade() else { return };
            let current = chat.voice.recording.borrow().clone();
            if let Some(recorder) = current {
                chat.voice.mic.set_sensitive(false);
                if let Some(pipe) = recorder.stdin_pipe() {
                    let _ = pipe.write(b"1", gio::Cancellable::NONE);
                } else {
                    recorder.send_signal(libc::SIGINT);
                }
            } else {
                chat.listen();
            }
        });
        let weak = Rc::downgrade(self);
        self.voice.read.connect_toggled(move |button| {
            let Some(chat) = weak.upgrade() else { return };
            if !button.is_active() && !chat.wake.direct.get() {
                chat.quiet();
                chat.resume();
            } else if !speech::can_speak() {
                button.set_active(false);
                chat.append("Suara", "Model suara Indonesia belum terpasang.");
            }
        });
        let weak = Rc::downgrade(self);
        self.window.connect_hide(move |_| {
            let Some(chat) = weak.upgrade() else { return };
            if !chat.wake.direct.get() {
                chat.quiet();
            }
            if let Some(recorder) = chat.voice.recording.take() {
                if let Some(pipe) = recorder.stdin_pipe() {
                    let _ = pipe.close(gio::Cancellable::NONE);
                } else if chat.voice.mic.is_sensitive() {
                    recorder.force_exit();
                }
                chat.discard_ai();
                chat.reset_mic();
            }
            chat.resume();
        });
    }

    pub(super) fn quiet(&self) {
        self.voice.tail.take();
        if let Some(child) = self.voice.speaking.take() {
            child.force_exit();
            self.status();
        }
        self.wake.playing.set(false);
        (self.react)(Event::Quiet);
    }

    pub(super) fn english_voice(&self) -> bool {
        self.voice.style.get() == speech::Style::Amy
            && speech::has_amy()
            && (self.wake.direct.get() || self.voice.read.is_active())
    }

    pub(super) fn prewarm_voice(self: &Rc<Self>) {
        if self.voice.style.get() != speech::Style::Natural
            || !(self.wake.allowed.get() || self.voice.read.is_active() && self.window.is_visible())
            || self.voice.speaking.borrow().is_some()
            || self.voice.idle.borrow().is_some()
            || !speech::has_supertonic()
        {
            return;
        }
        if let Ok(worker) = speech::speaker(speech::Style::Natural) {
            self.keep_worker(worker);
        }
    }

    fn keep_worker(self: &Rc<Self>, worker: speech::Speaker) {
        if !worker.reusable {
            return;
        }
        let weak = Rc::downgrade(self);
        let timeout = glib::timeout_add_local_once(Duration::from_secs(120), move || {
            if let Some(chat) = weak.upgrade() {
                chat.voice.idle.take();
            }
        });
        if let Some((_, old)) = self.voice.idle.replace(Some((worker, timeout))) {
            old.remove();
        }
    }

    fn next_speaker(&self, style: speech::Style) -> Result<speech::Speaker, glib::Error> {
        if style == speech::Style::Natural
            && let Some((worker, timeout)) = self.voice.idle.take()
        {
            timeout.remove();
            return Ok(worker);
        }
        speech::speaker(style)
    }

    pub(super) fn speak(self: &Rc<Self>, text: &str, ai: bool) {
        if !self.wake.direct.get() && (!self.window.is_visible() || !self.voice.read.is_active()) {
            return;
        }
        let greeting = text == GREETING && !ai;
        let (style, text) = self.voice.style.get().prepare(text, ai);
        if greeting
            && let Some((cached, pcm)) = self.voice.greeting.borrow().as_ref()
            && *cached == style
        {
            self.play_answer(Some(pcm.clone()));
            return;
        }
        let Ok(mut worker) = self.next_speaker(style) else {
            self.playback_ended();
            self.append("Suara", "Mesin suara gagal dijalankan.");
            return;
        };
        self.voice.speaking.replace(Some(worker.child.clone()));
        self.header.set_subtitle(Some("Menyiapkan suara…"));
        let chat = self.clone();
        glib::MainContext::default().spawn_local(async move {
            let (mut pcm, failed) = chat.generate(&mut worker, &text, ai).await;
            if let Some(raw) = pcm.as_ref()
                && let Some(filtered) = style.apply(raw).await
            {
                pcm = Some(filtered);
            }
            if chat.voice.speaking.borrow().as_ref() != Some(&worker.child) {
                return;
            }
            chat.voice.speaking.take();
            chat.status();
            if !chat.window.is_visible() && !chat.wake.direct.get() {
                return;
            }
            if pcm.is_some() {
                chat.keep_worker(worker);
            }
            if greeting
                && !failed
                && let Some(data) = pcm.as_ref()
            {
                chat.voice.greeting.replace(Some((style, data.clone())));
            }
            chat.finish_speech(pcm);
        });
    }

    fn listen(self: &Rc<Self>) {
        if !speech::can_listen() {
            self.append(
                "Mikrofon",
                "Whisper atau model pengenal ucapan belum terpasang.",
            );
            return;
        }
        if !self.entry.text().trim().is_empty() {
            self.header
                .set_subtitle(Some("Kirim atau kosongkan tulisanmu dulu."));
            return;
        }
        self.suspend();
        self.quiet();
        let auto = speech::root().join("wake/silero_vad.onnx").is_file();
        let recorder = if auto {
            wake::start("manual")
        } else {
            speech::record()
        };
        let Ok(child) = recorder else {
            self.resume();
            self.append("Mikrofon", "Tidak bisa menjalankan pw-record.");
            return;
        };
        self.prewarm_voice();
        self.voice.recording.replace(Some(child.clone()));
        self.voice.mic.set_label("Selesai");
        self.header.set_subtitle(Some(if auto {
            "Mendengarkan · Otomatis kirim saat jeda"
        } else {
            "Merekam · Maks. 25 detik"
        }));
        self.entry.set_sensitive(false);
        self.send.set_sensitive(false);
        let chat = self.clone();
        glib::MainContext::default().spawn_local(async move {
            let recorded = speech::recorded_audio(&child, auto).await;
            if chat.voice.recording.borrow().as_ref() != Some(&child) {
                return;
            }
            chat.voice.mic.set_sensitive(false);
            chat.header.set_subtitle(Some("Mengenali ucapan…"));
            let text = match recorded {
                Some(raw) if !raw.is_empty() => {
                    chat.prepare_ai();
                    speech::transcribe(&raw).await
                }
                _ => None,
            };
            if chat.voice.recording.borrow().as_ref() != Some(&child) {
                return;
            }
            chat.voice.recording.take();
            chat.reset_mic();
            match text {
                Some(text) => chat.accept_transcript(&text),
                None => {
                    chat.discard_ai();
                    chat.append(
                        "Mikrofon",
                        "Ucapan belum terbaca. Periksa mikrofon dan coba lagi.",
                    )
                }
            }
            chat.resume();
        });
    }

    pub(super) fn accept_transcript(self: &Rc<Self>, text: &str) {
        self.entry.set_text(text);
        let intent = text.trim().trim_end_matches(['.', '!', '?']).trim();
        if intent.eq_ignore_ascii_case("hapus chat") {
            self.discard_ai();
            self.header
                .set_subtitle(Some("Tekan Kirim untuk menghapus chat."));
        } else if text.chars().count() > 512 {
            self.discard_ai();
            self.header
                .set_subtitle(Some("Pesan terpotong. Periksa sebelum kirim."));
        } else {
            self.submit();
        }
    }

    fn reset_mic(&self) {
        self.voice.mic.set_label("Bicara");
        self.voice.mic.set_sensitive(true);
        self.send.set_sensitive(true);
        self.entry.set_sensitive(true);
        self.status();
    }
}
