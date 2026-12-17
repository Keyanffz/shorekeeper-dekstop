use super::*;
use crate::assistant::speech;
use std::cell::Cell;

#[derive(Default)]
pub(super) struct Wake {
    pub(super) allowed: Cell<bool>,
    session: Cell<bool>,
    retries: Cell<u32>,
    child: RefCell<Option<gio::Subprocess>>,
    pub direct: Cell<bool>,
    pub playing: Cell<bool>,
}

pub(super) fn start(mode: &str) -> Result<gio::Subprocess, glib::Error> {
    let flags = gio::SubprocessFlags::STDOUT_PIPE | gio::SubprocessFlags::STDIN_PIPE;
    let launcher = gio::SubprocessLauncher::new(flags);
    launcher.setenv("OPENBLAS_NUM_THREADS", "1", true);
    launcher.setenv("OMP_NUM_THREADS", "1", true);
    launcher.setenv("ORT_DISABLE_TELEMETRY", "1", true);
    let dir = speech::root();
    launcher.spawn(&[
        dir.join("venv/bin/python").as_os_str(),
        "-I".as_ref(),
        "-u".as_ref(),
        crate::config::Paths::from_env()
            .root
            .join("tools/wake.py")
            .as_os_str(),
        dir.join("wake").as_os_str(),
        mode.as_ref(),
    ])
}

impl Chat {
    // Pemanggil bisa sedang meminjam Pet saat menu berubah.
    fn indicator(self: &Rc<Self>, state: &'static str) {
        let weak = Rc::downgrade(self);
        glib::idle_add_local_once(move || {
            if let Some(chat) = weak.upgrade() {
                (chat.react)(Event::Mic(state));
            }
        });
    }

    pub fn allow_wake(self: &Rc<Self>, enabled: bool) {
        self.wake.allowed.set(enabled);
        self.wake.retries.set(0);
        if enabled {
            self.resume();
        } else {
            self.suspend();
        }
    }

    pub(super) fn suspend(self: &Rc<Self>) {
        if let Some(child) = self.wake.child.take() {
            self.discard_ai();
            if let Some(pipe) = child.stdin_pipe() {
                let _ = pipe.close(gio::Cancellable::NONE);
            }
        }
        self.wake.session.set(false);
        self.wake.direct.set(false);
        self.indicator("off");
    }

    pub(super) fn resume(self: &Rc<Self>) {
        if !self.wake.allowed.get()
            || self.wake.playing.get()
            || self.voice.speaking.borrow().is_some()
            || self.voice.recording.borrow().is_some()
            || self.wake.direct.get()
            || self.wake.child.borrow().is_some()
            || !self.voice.mic.is_sensitive()
        {
            return;
        }
        if !speech::can_listen() || !speech::can_speak() {
            self.indicator("failed");
            return;
        }
        let Ok(child) = start(if self.wake.session.get() {
            "follow"
        } else {
            "wake"
        }) else {
            self.indicator("failed");
            return;
        };
        self.wake.child.replace(Some(child.clone()));
        let chat = self.clone();
        glib::MainContext::default().spawn_local(async move {
            let raw = chat.read_wake(&child).await;
            let _ = child.wait_future().await;
            if chat.wake.child.borrow().as_ref() != Some(&child) {
                return;
            }
            chat.wake.direct.set(false);
            let Some(raw) = raw else {
                chat.discard_ai();
                chat.wake.child.take();
                chat.wake.session.set(false);
                chat.indicator("failed");
                let attempt = chat.wake.retries.get();
                if attempt < 4 {
                    chat.wake.retries.set(attempt + 1);
                    glib::timeout_add_local_once(Duration::from_secs(2 << attempt), move || {
                        chat.resume()
                    });
                }
                return;
            };
            chat.indicator("thinking");
            chat.prepare_ai();
            chat.prewarm_voice();
            let text = speech::transcribe(&raw).await;
            if chat.wake.child.borrow().as_ref() != Some(&child) {
                return;
            }
            chat.wake.child.take();
            chat.wake.direct.set(true);
            match text {
                Some(t) if t.chars().count() <= 512 && !t.trim().is_empty() => chat.process(t),
                _ => {
                    chat.discard_ai();
                    chat.wake.session.set(false);
                    chat.reply("Aku belum dengar jelas. Coba panggil aku lagi, ya.");
                }
            }
        });
    }

    async fn read_wake(self: &Rc<Self>, child: &gio::Subprocess) -> Option<Vec<u8>> {
        let stream = gio::DataInputStream::new(&child.stdout_pipe()?);
        while let Ok(line) = stream.read_line_future(glib::Priority::DEFAULT).await {
            if self.wake.child.borrow().as_ref() != Some(child) {
                return None;
            }
            match std::str::from_utf8(&line).ok()? {
                "greeting" => {
                    self.wake.direct.set(true);
                    (self.react)(Event::Mic("greeting"));
                    self.speak(voice::GREETING, false);
                }
                "waiting" => {
                    self.discard_ai();
                    self.wake.session.set(false);
                    self.wake.retries.set(0);
                    self.indicator("waiting");
                }
                "listening" => {
                    (self.react)(Event::Mic("listening"));
                }
                line if line.starts_with("level ") => {
                    let n = line[6..].parse::<u8>().ok()?;
                    if n > 0 {
                        self.prepare_ai();
                    }
                    (self.react)(Event::Level(n.min(5)));
                }
                data => return Some(glib::base64_decode(data.strip_prefix("audio ")?)),
            }
        }
        None
    }

    pub fn session_active(&self) -> bool {
        self.wake.session.get()
    }

    pub fn toggle_session(self: &Rc<Self>) {
        let start = !self.session_active();
        self.suspend();
        self.quiet();
        self.wake.session.set(start);
        self.resume();
    }

    pub fn can_start_session(&self) -> bool {
        self.wake.allowed.get()
            && self.voice.mic.is_sensitive()
            && self.voice.recording.borrow().is_none()
    }

    pub(super) fn session_command(self: &Rc<Self>, input: &str) -> bool {
        let key = input
            .trim()
            .trim_end_matches(['.', '!', '?'])
            .trim()
            .to_lowercase();
        match key.as_str() {
            "mode percakapan" | "lanjut bicara" | "mode ngobrol" | "mulai ngobrol"
            | "ayo ngobrol" | "lanjut ngobrol" => {
                if !self.can_start_session() {
                    self.reply("Aktifkan Suara dan Halo Shorekeeper di menu klik kanan dulu, ya.");
                } else {
                    self.wake.session.set(true);
                    self.reply("Aku dengarkan. Kamu bisa lanjut tanpa memanggilku lagi. Bilang cukup untuk selesai.");
                }
            }
            "cukup" | "selesai" | "akhiri obrolan" | "berhenti ngobrol" => {
                self.wake.session.set(false);
                self.reply("Baik. Panggil aku lagi kapan saja.");
            }
            _ => return false,
        }
        true
    }

    pub fn playback_ended(self: &Rc<Self>) {
        self.wake.playing.set(false);
        if let Some(tail) = self.voice.tail.take() {
            if let playback::Tail::Ready(pcm) = tail {
                self.play_answer(Some(pcm));
            }
            return;
        }
        if !self.wake.direct.replace(false) {
            self.resume();
            return;
        }
        let recorder = self.wake.child.borrow().clone();
        if let Some(child) = recorder {
            // Satu byte membuka giliran pengguna sesudah audio salam selesai.
            if let Some(pipe) = child.stdin_pipe()
                && pipe.write(b"1", gio::Cancellable::NONE).is_ok()
            {
                return;
            }
            self.suspend();
            self.indicator("failed");
        } else {
            self.resume();
        }
    }
}
