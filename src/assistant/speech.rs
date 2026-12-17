mod english;
mod worker;
use gtk::{gio, gio::prelude::DataInputStreamExtManual, glib};
use std::path::PathBuf;
pub use worker::{Speaker, speaker, synthesize};

const AMY: &str = "en_US-amy-medium.onnx";
const VOICE: &str = "id_ID-news_tts-medium.onnx";
const WHISPER: &str = "ggml-small-q5_1.bin";

pub(crate) fn root() -> PathBuf {
    glib::user_data_dir().join("shorekeeper-pet/speech")
}

pub fn has_amy() -> bool {
    let dir = root();
    dir.join(AMY).is_file() && dir.join(format!("{AMY}.json")).is_file()
}

fn dubbing_script() -> PathBuf {
    crate::config::Paths::from_env()
        .root
        .join("tools/dubbing.py")
}

pub fn has_supertonic() -> bool {
    let dir = root();
    let model = dir.join("supertonic-3");
    dir.join("venv-supertonic/bin/python").is_file()
        && dubbing_script().is_file()
        && std::path::Path::new("/usr/bin/ffmpeg").is_file()
        && [
            "voice_styles/F3.json",
            "onnx/duration_predictor.onnx",
            "onnx/text_encoder.onnx",
            "onnx/vector_estimator.onnx",
            "onnx/vocoder.onnx",
            "onnx/tts.json",
            "onnx/unicode_indexer.json",
        ]
        .iter()
        .all(|file| model.join(file).is_file())
}

pub fn can_speak() -> bool {
    let dir = root();
    has_supertonic() || (dir.join("venv/bin/piper").is_file() && dir.join(VOICE).is_file())
}

pub fn can_listen() -> bool {
    let dir = root();
    dir.join("usr/bin/whisper-cli").is_file() && dir.join(WHISPER).is_file()
}

pub fn record() -> Result<gio::Subprocess, glib::Error> {
    let args = [
        "/usr/bin/pw-record",
        "--raw",
        "--rate=16000",
        "--channels=1",
        "--format=s16",
        "--sample-count=400000",
        "-",
    ];
    gio::Subprocess::newv(
        &args.map(std::ffi::OsStr::new),
        gio::SubprocessFlags::STDOUT_PIPE,
    )
}

pub async fn recorded_audio(child: &gio::Subprocess, auto: bool) -> Option<glib::Bytes> {
    if !auto {
        return child.communicate_future(None).await.ok()?.0;
    }
    let stream = gio::DataInputStream::new(&child.stdout_pipe()?);
    let line = stream
        .read_line_future(glib::Priority::DEFAULT)
        .await
        .ok()?;
    child.wait_check_future().await.ok()?;
    let encoded = std::str::from_utf8(&line).ok()?.strip_prefix("audio ")?;
    Some(glib::Bytes::from_owned(glib::base64_decode(encoded)))
}

#[derive(Debug, Default, Clone, Copy, PartialEq)]
pub enum Style {
    Amy,
    #[default]
    Natural,
    Bright,
    Normal,
}

impl Style {
    pub fn prepare(self, text: &str, ai: bool) -> (Self, String) {
        if self == Self::Amy {
            if !has_amy() || (ai && english::sounds_indonesian(text)) {
                return (Self::Natural, text.to_owned());
            }
            if !ai {
                return match english::line(text) {
                    Some(line) => (Self::Amy, line),
                    None => (Self::Natural, text.to_owned()),
                };
            }
        }
        (self, text.to_owned())
    }

    pub async fn apply(self, raw: &glib::Bytes) -> Option<glib::Bytes> {
        let scale = match self {
            Self::Normal | Self::Natural => return Some(raw.clone()),
            Self::Amy => "pitch=1.045:tempo=0.98",
            Self::Bright => "pitch=1.06:tempo=1.04",
        };
        let filter = format!(
            "highpass=f=85,rubberband={scale}:formant=preserved:pitchq=quality:transients=mixed,\
             equalizer=f=3300:t=q:w=1:g=-2,alimiter=limit=0.9:level=false"
        );
        let args = [
            "/usr/bin/ffmpeg",
            "-nostdin",
            "-loglevel",
            "error",
            "-f",
            "s16le",
            "-ar",
            "22050",
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-af",
            &filter,
            "-f",
            "s16le",
            "pipe:1",
        ];
        let flags = gio::SubprocessFlags::STDOUT_PIPE | gio::SubprocessFlags::STDIN_PIPE;
        let child = gio::Subprocess::newv(&args.map(std::ffi::OsStr::new), flags).ok()?;
        let (pcm, _) = child.communicate_future(Some(raw)).await.ok()?;
        pcm.filter(|data| child.is_successful() && !data.is_empty())
    }
}

fn wav(pcm: &[u8]) -> Option<glib::Bytes> {
    if !(9600..=800000).contains(&pcm.len()) || !pcm.len().is_multiple_of(2) {
        return None;
    }
    let voiced = pcm
        .as_chunks::<2>()
        .0
        .iter()
        .filter(|b| i16::from_le_bytes(**b).unsigned_abs() > 300)
        .count();
    if voiced < 320 {
        return None;
    }
    // Whisper membaca WAV dari stdin. Sampel mikrofon tidak perlu ditulis ke disk.
    let len = pcm.len() as u32;
    let mut out = Vec::with_capacity(pcm.len() + 44);
    out.extend_from_slice(b"RIFF");
    out.extend_from_slice(&(36 + len).to_le_bytes());
    out.extend_from_slice(b"WAVEfmt ");
    out.extend_from_slice(&16u32.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&1u16.to_le_bytes());
    out.extend_from_slice(&16000u32.to_le_bytes());
    out.extend_from_slice(&32000u32.to_le_bytes());
    out.extend_from_slice(&2u16.to_le_bytes());
    out.extend_from_slice(&16u16.to_le_bytes());
    out.extend_from_slice(b"data");
    out.extend_from_slice(&len.to_le_bytes());
    out.extend_from_slice(pcm);
    Some(glib::Bytes::from_owned(out))
}

// Whisper terkadang mengulang satu kalimat yang sama setelah jeda.
fn single_sentence(text: &str) -> &str {
    if let Some(end) = text.find(['?', '!', '.']) {
        let first = &text[..=end];
        if first.split_whitespace().count() >= 2
            && text.split(first).all(|part| part.trim().is_empty())
        {
            return first;
        }
    }
    text
}

pub async fn transcribe(pcm: &[u8]) -> Option<String> {
    let input = wav(pcm)?;
    let dir = root();
    let flags = gio::SubprocessFlags::STDOUT_PIPE | gio::SubprocessFlags::STDIN_PIPE;
    let launcher = gio::SubprocessLauncher::new(flags);
    launcher.setenv("LD_LIBRARY_PATH", dir.join("usr/lib"), true);
    launcher.set_cwd(dir.join("usr/lib/ggml"));
    // Whisper memproses 50 token audio per detik. Sisakan jeda di akhir ucapan.
    let context = (pcm.len() / 640 + 120).clamp(300, 1500).to_string();
    let child = launcher
        .spawn(&[
            dir.join("usr/bin/whisper-cli").as_os_str(),
            "-m".as_ref(),
            dir.join(WHISPER).as_os_str(),
            "-l".as_ref(),
            "id".as_ref(),
            "-t".as_ref(),
            "4".as_ref(),
            "-bs".as_ref(),
            "1".as_ref(),
            "-bo".as_ref(),
            "1".as_ref(),
            "-ng".as_ref(),
            "-nt".as_ref(),
            "-np".as_ref(),
            "-ac".as_ref(),
            context.as_ref(),
            "-otxt".as_ref(),
            "-of".as_ref(),
            "-".as_ref(),
            "-f".as_ref(),
            "-".as_ref(),
        ])
        .ok()?;
    let (output, _) = child.communicate_future(Some(&input)).await.ok()?;
    let output = output?;
    let text = std::str::from_utf8(&output)
        .ok()?
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");
    (child.is_successful() && !text.is_empty() && !text.contains('\0') && !text.starts_with('['))
        .then(|| single_sentence(&text).to_owned())
}

#[cfg(test)]
mod tests;
