pub mod clips;

use rodio::buffer::SamplesBuffer;
use rodio::{Decoder, DeviceSinkBuilder, MixerDeviceSink, Player};
use std::fs::File;
use std::num::NonZero;
use std::path::Path;
use std::time::{Duration, Instant};

const IDLE_CLOSE: Duration = Duration::from_secs(5);
const RETRY_AFTER: Duration = Duration::from_secs(30);

#[derive(Default)]
pub struct Audio {
    sink: Option<MixerDeviceSink>,
    voice: Option<Player>,
    speech: bool,
    busy_until: Option<Instant>,
    failed_at: Option<Instant>,
}

#[derive(Debug, PartialEq, Eq)]
pub enum Poll {
    Active,
    VoiceEnded,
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

    pub fn play_speech(&mut self, pcm: &[u8]) -> bool {
        let Some(rate) = NonZero::new(22050) else {
            return false;
        };
        self.stop_voice();
        let Some(mixer) = self.mixer() else {
            return false;
        };
        let player = Player::connect_new(mixer);
        player.set_volume(0.75);
        player.append(SamplesBuffer::new(
            NonZero::<u16>::MIN,
            rate,
            pcm_to_samples(pcm),
        ));
        self.voice = Some(player);
        self.speech = true;
        true
    }

    pub fn stop_speech(&mut self) -> bool {
        if !self.speech {
            return false;
        }
        self.stop_voice();
        self.extend_busy(Duration::ZERO);
        true
    }

    pub fn stop_voice(&mut self) {
        self.speech = false;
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

    pub fn poll(&mut self) -> Poll {
        if self.voice.as_ref().is_some_and(Player::empty) {
            self.voice = None;
            self.speech = false;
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

// Satu nilai per 40 ms, dikirim sekali bersama awal pemutaran.
pub fn levels(pcm: &[u8]) -> Vec<u8> {
    pcm.chunks(882 * 2)
        .map(|frame| {
            let samples = frame.as_chunks::<2>().0;
            let energy = samples
                .iter()
                .map(|b| f32::from(i16::from_le_bytes(*b)).powi(2))
                .sum::<f32>();
            let rms = (energy / samples.len().max(1) as f32).sqrt();
            (255.0 * ((rms - 90.0).max(0.0) / 4800.0).sqrt()) as u8
        })
        .collect()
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
    fn speech_energy_tracks_pauses() {
        let mut pcm = vec![0; 1764];
        pcm.extend([1500i16.to_le_bytes(); 882].concat());
        pcm.extend(20000i16.to_le_bytes());
        let values = super::levels(&pcm);
        assert_eq!(values.len(), 3);
        assert_eq!(values[0], 0);
        assert!((1..255).contains(&values[1]));
        assert_eq!(values[2], 255);
    }

    #[test]
    fn converts_s16le_pcm() {
        let pcm = [0x00, 0x00, 0xff, 0x7f, 0x00, 0x80, 0x01];
        let s = pcm_to_samples(&pcm);
        assert_eq!(s.len(), 3, "byte sisa diabaikan");
        assert_eq!(s[0], 0.0);
        assert!((s[1] - 1.0).abs() < 1e-4 && s[2] == -1.0);
    }
}
