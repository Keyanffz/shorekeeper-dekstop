use super::{AMY, Style, VOICE, dubbing_script, has_supertonic, root};
use gtk::{gio, gio::prelude::*, glib};

pub struct Speaker {
    pub child: gio::Subprocess,
    pub reusable: bool,
}

impl Drop for Speaker {
    fn drop(&mut self) {
        if self.reusable
            && let Some(pipe) = self.child.stdin_pipe()
        {
            let _ = pipe.close(gio::Cancellable::NONE);
        }
    }
}

pub fn speaker(style: Style) -> Result<Speaker, glib::Error> {
    let dir = root();
    let flags = gio::SubprocessFlags::STDOUT_PIPE | gio::SubprocessFlags::STDIN_PIPE;
    let launcher = gio::SubprocessLauncher::new(flags);
    launcher.setenv("OPENBLAS_NUM_THREADS", "1", true);
    launcher.setenv("OMP_NUM_THREADS", "2", true);
    launcher.setenv("ORT_DISABLE_TELEMETRY", "1", true);
    if style == Style::Natural && has_supertonic() {
        launcher.setenv("HF_HUB_OFFLINE", "1", true);
        let child = launcher.spawn(&[
            dir.join("venv-supertonic/bin/python").as_os_str(),
            "-I".as_ref(),
            dubbing_script().as_os_str(),
            dir.join("supertonic-3").as_os_str(),
            "--worker".as_ref(),
        ])?;
        return Ok(Speaker {
            child,
            reusable: true,
        });
    }
    launcher.setenv("ORT_INTRA_OP_NUM_THREADS", "2", true);
    launcher.setenv("ORT_INTER_OP_NUM_THREADS", "1", true);
    let child = launcher.spawn(&[
        dir.join("venv/bin/piper").as_os_str(),
        "-m".as_ref(),
        dir.join(if style == Style::Amy { AMY } else { VOICE })
            .as_os_str(),
        "--output-raw".as_ref(),
    ])?;
    Ok(Speaker {
        child,
        reusable: false,
    })
}

pub async fn synthesize(voice: &Speaker, text: &str) -> Option<glib::Bytes> {
    let mut plain: String = text
        .chars()
        .filter(|c| !matches!(c, '*' | '#' | '`'))
        .take(600)
        .collect::<String>()
        .replace(['\n', '\r'], " ");
    if !voice.reusable {
        let input = glib::Bytes::from_owned(plain.into_bytes());
        let (raw, _) = voice.child.communicate_future(Some(&input)).await.ok()?;
        return raw.filter(|bytes| voice.child.is_successful() && !bytes.is_empty());
    }

    // Satu baris masuk, lalu panjang PCM little-endian dan sampel tanpa header WAV.
    plain.push('\n');
    let input = voice.child.stdin_pipe()?;
    let output = voice.child.stdout_pipe()?;
    let (data, sent, error) = input
        .write_all_future(plain.into_bytes(), glib::Priority::DEFAULT)
        .await
        .ok()?;
    if sent != data.len() || error.is_some() {
        return None;
    }
    let (header, 4, None) = output
        .read_all_future([0u8; 4], glib::Priority::DEFAULT)
        .await
        .ok()?
    else {
        return None;
    };
    let size = u32::from_le_bytes(header) as usize;
    if size == 0 || !size.is_multiple_of(2) || size > 22050 * 2 * 120 {
        return None;
    }
    let (audio, received, None) = output
        .read_all_future(vec![0u8; size], glib::Priority::DEFAULT)
        .await
        .ok()?
    else {
        return None;
    };
    (received == size).then(|| glib::Bytes::from_owned(audio))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn mock_worker(code: &str) -> Speaker {
        let flags = gio::SubprocessFlags::STDOUT_PIPE | gio::SubprocessFlags::STDIN_PIPE;
        let child = gio::Subprocess::newv(
            &["/usr/bin/python3".as_ref(), "-Ic".as_ref(), code.as_ref()],
            flags,
        )
        .expect("proses uji");
        Speaker {
            child,
            reusable: true,
        }
    }

    #[test]
    fn worker_separates_requests_and_preserves_binary_output() {
        glib::MainContext::new().block_on(async {
            let speaker = mock_worker(
                r#"
import sys
for line in sys.stdin.buffer:
    data = line.rstrip(b'\n') + b'\n\x00'
    sys.stdout.buffer.write(len(data).to_bytes(4, 'little') + data)
    sys.stdout.buffer.flush()
"#,
            );
            for (text, expected) in [("a\nbc", "a bc"), ("#*Halo", "Halo")] {
                let pcm = synthesize(&speaker, text).await.expect("PCM");
                assert_eq!(pcm.as_ref(), format!("{expected}\n\0").as_bytes());
            }
        });
    }

    #[test]
    fn rejects_unbounded_or_truncated_frames() {
        glib::MainContext::new().block_on(async {
            for bad in [
                b"\xff\xff\xff\xff".as_slice(),
                b"\x04\0\0\0ab",
                b"\x03\0\0\0abc",
                b"\x02\0",
            ] {
                let speaker = mock_worker(&format!(
                    "import sys; input(); sys.stdout.buffer.write(bytes({bad:?}))"
                ));
                assert!(synthesize(&speaker, "Halo").await.is_none());
            }
        });
    }
}
