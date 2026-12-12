//! Klip ucapan dan efek suara dari halaman.

use super::Pet;
use crate::audio::{self, Audio, Poll};
use crate::web::Call;
use gtk::glib::{self, ControlFlow};
use std::time::Duration;

impl Pet {
    /// Satu klip ucapan sekaligus; notifikasi memotong yang sedang bicara.
    pub(crate) fn say(&mut self, name: &str, volume: f64) {
        let files = audio::clips::voice_files(name, &self.paths.voices);
        let Some(file) = self.rng.pick(&files).cloned() else {
            return;
        };
        let Some(audio) = self.audio.as_mut() else {
            return;
        };
        if audio.talking() && name != "notif" {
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

    /// Cek klip selesai dan tutup aliran audio yang menganggur, hanya selama aliran terbuka.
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
