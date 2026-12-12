//! Pemutaran suara lewat rodio. WebAudio WebKitGTK tidak bisa membuka perangkat audio, jadi efek
//! dirender halaman (PCM) dan diputar di sini; klip ucapan dibaca dari folder `suara/`.
//! Aliran audio hanya dibuka selama ada suara, supaya perangkat audio bisa tidur saat pet diam.

pub mod clips;

use rodio::buffer::SamplesBuffer;
use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player};
use std::fs::File;
use std::num::NonZero;
use std::path::Path;
use std::time::{Duration, Instant};

/// Aliran ditutup setelah diam selama ini.
const IDLE_CLOSE: Duration = Duration::from_secs(5);
/// Setelah gagal membuka perangkat (PipeWire belum siap), coba lagi paling cepat setelah ini.
const RETRY_AFTER: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct Audio {
    sink: Option<MixerDeviceSink>,
    voice: Option<Player>,
    busy_until: Option<Instant>,
    failed_at: Option<Instant>,
}

/// Perubahan yang perlu diteruskan ke halaman setelah `poll`.
#[derive(Debug, PartialEq, Eq)]
pub enum Poll {
    /// Masih ada suara atau aliran masih terbuka: panggil `poll` lagi nanti.
    Active,
    /// Klip ucapan baru selesai.
    VoiceEnded,
    /// Semua suara selesai dan aliran sudah ditutup.
    Closed,
}

impl Audio {
    fn mixer(&mut self) -> Option<&rodio::mixer::Mixer> {
        let waiting = self.failed_at.is_some_and(|t| t.elapsed() < RETRY_AFTER);
        if self.sink.is_none() && !waiting {
            match DeviceSinkBuilder::open_default_sink() {
                Ok(mut sink) => {
                    sink.log_on_drop(false);
                    self.sink = Some(sink);
                    self.failed_at = None;
                }
                Err(e) => {
                    self.failed_at = Some(Instant::now());
                    eprintln!("pet: perangkat audio tidak tersedia, dicoba lagi nanti: {e}");
                }
            }
        }
        self.sink.as_ref().map(MixerDeviceSink::mixer)
    }

    /// Putar PCM s16le mono dari halaman.
    pub fn play_pcm(&mut self, pcm: &[u8], rate: u32) -> bool {
        let Some(rate) = NonZero::new(rate) else {
            return false;
        };
        let samples = pcm_to_samples(pcm);
        let length = Duration::from_secs_f64(samples.len() as f64 / f64::from(rate.get()));
        let Some(mixer) = self.mixer() else {
            return false;
        };
        mixer.add(SamplesBuffer::new(NonZero::<u16>::MIN, rate, samples));
        self.extend_busy(length);
        true
    }

    /// Mulai klip ucapan (menghentikan yang sedang diputar). `false` = gagal diputar.
    pub fn play_voice(&mut self, path: &Path, volume: f64) -> bool {
        let decoder = match File::open(path)
            .map_err(|e| e.to_string())
            .and_then(|f| Decoder::try_from(f).map_err(|e| e.to_string()))
        {
            Ok(d) => d,
            Err(e) => {
                eprintln!("pet: klip {} tidak bisa diputar: {e}", path.display());
                return false;
            }
        };
        self.stop_voice();
        let Some(mixer) = self.mixer() else {
            return false;
        };
        let player = Player::connect_new(mixer);
        player.set_volume(volume.clamp(0.0, 1.0) as f32);
        player.append(decoder);
        self.voice = Some(player);
        true
    }

    pub fn stop_voice(&mut self) {
        if let Some(player) = self.voice.take() {
            player.stop();
        }
    }

    pub fn talking(&self) -> bool {
        self.voice.is_some()
    }

    fn extend_busy(&mut self, length: Duration) {
        let end = Instant::now() + length;
        self.busy_until = Some(self.busy_until.map_or(end, |b| b.max(end)));
    }

    /// Cek klip yang selesai dan tutup aliran yang menganggur.
    pub fn poll(&mut self) -> Poll {
        if self.voice.as_ref().is_some_and(Player::empty) {
            self.voice = None;
            self.extend_busy(Duration::ZERO);
            return Poll::VoiceEnded;
        }
        let idle_since = self.busy_until.unwrap_or_else(Instant::now);
        if self.voice.is_none() && idle_since.elapsed() >= IDLE_CLOSE {
            self.sink = None;
            self.busy_until = None;
            return Poll::Closed;
        }
        Poll::Active
    }
}

fn pcm_to_samples(pcm: &[u8]) -> Vec<f32> {
    pcm.as_chunks::<2>()
        .0
        .iter()
        .map(|b| f32::from(i16::from_le_bytes(*b)) / 32768.0)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::pcm_to_samples;

    #[test]
    fn converts_s16le_pcm() {
        let pcm = [0x00, 0x00, 0xff, 0x7f, 0x00, 0x80, 0x01];
        let s = pcm_to_samples(&pcm);
        assert_eq!(s.len(), 3, "byte sisa diabaikan");
        assert_eq!(s[0], 0.0);
        assert!((s[1] - 1.0).abs() < 1e-4 && s[2] == -1.0);
    }
}
