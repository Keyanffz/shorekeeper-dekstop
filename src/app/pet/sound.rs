use super::Pet;
use crate::audio::{self, Audio, Poll};
use crate::web::Call;
use gtk::glib::{self, ControlFlow};
use std::time::Duration;

impl Pet {
    pub(super) fn sync_wake(&self) {
        if let Some(chat) = &self.chat {
            chat.allow_wake(
                self.wake
                    && self.sound
                    && self.ready
                    && self.snapshot.is_none()
                    && self.paused == Some(false),
            );
        }
    }

    pub(crate) fn chat_event(&mut self, event: crate::window::chat::Event) -> bool {
        use crate::window::chat::Event;
        match event {
            Event::Perform(kind) => {
                let out = self.motion.hold_for_cue(&mut self.rng, 6.5);
                self.apply(out);
                self.js(Call::Perform(kind));
            }
            Event::Timer(seconds, paused) => self.js(Call::Timer(seconds, paused)),
            Event::Level(n) => self.js(Call::Level(n)),
            Event::Mic(state) => {
                if matches!(state, "greeting" | "listening") {
                    self.menu_opened();
                    if let Some(audio) = self.audio.as_mut() {
                        audio.stop_voice();
                    }
                    self.js(Call::Talk(false));
                }
                self.js(Call::Mic(state));
            }
            Event::Reply | Event::Alarm => {
                self.menu_opened();
                self.js(Call::Chat(matches!(event, Event::Alarm)));
            }
            Event::Speech(pcm) => {
                if !self.audio.as_mut().is_some_and(|a| a.play_speech(&pcm)) {
                    return false;
                }
                self.js(Call::Speech(audio::levels(&pcm)));
                self.watch_audio();
            }
            Event::Quiet => {
                if self.audio.as_mut().is_some_and(Audio::stop_speech) {
                    self.js(Call::Talk(false));
                }
            }
        }
        true
    }

    pub(crate) fn say(&mut self, name: &str, volume: f64) {
        let files = audio::clips::voice_files(name, &self.paths.voices);
        let Some(file) = self.rng.pick(&files).cloned() else {
            return;
        };
        let Some(audio) = self.audio.as_mut() else {
            return;
        };
        if audio.talking() {
            return;
        }
        if audio.play_voice(&file, volume) {
            self.js(Call::Talk(true));
            self.watch_audio();
        }
    }

    pub(crate) fn play_effect(&mut self, pcm: &str, rate: u32) {
        let bytes = glib::base64_decode(pcm);
        if self
            .audio
            .as_mut()
            .is_some_and(|a| a.play_pcm(&bytes, rate))
        {
            self.watch_audio();
        }
    }

    fn watch_audio(&mut self) {
        if self.audio_timer.is_some() {
            return;
        }
        let me = self.me.clone();
        let timer = glib::timeout_add_local(Duration::from_millis(100), move || {
            let Some(pet) = me.upgrade() else {
                return ControlFlow::Break;
            };
            let mut pet = pet.borrow_mut();
            match pet.audio.as_mut().map(Audio::poll) {
                Some(Poll::Active) => ControlFlow::Continue,
                Some(Poll::VoiceEnded) => {
                    pet.js(Call::Talk(false));
                    // Pemutaran kalimat lanjutan bisa langsung meminjam Pet lagi.
                    let chat = pet.chat.clone();
                    drop(pet);
                    if let Some(chat) = chat {
                        chat.playback_ended();
                    }
                    ControlFlow::Continue
                }
                Some(Poll::Closed) | None => {
                    pet.audio_timer = None;
                    ControlFlow::Break
                }
            }
        });
        self.audio_timer = Some(timer);
    }
}
