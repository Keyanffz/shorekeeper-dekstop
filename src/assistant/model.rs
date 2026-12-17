use super::memory::Memory;
use gtk::gio::prelude::*;
use gtk::{gio, glib};
use serde_json::{Value, json};
use std::cell::RefCell;
use std::ffi::OsStr;
use std::io;
use std::os::unix::fs::DirBuilderExt;
use std::rc::Rc;

const ROLE: &str = include_str!("../../tools/assistant/chat.md");

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Provider {
    Claude,
    Gemini,
}

impl Provider {
    pub fn label(self) -> &'static str {
        match self {
            Self::Claude => "Claude · Online",
            Self::Gemini => "Gemini · agy",
        }
    }
}

pub struct Model {
    pub provider: Provider,
    memory: Rc<RefCell<Memory>>,
}

impl Model {
    pub fn new(provider: Provider, memory: Rc<RefCell<Memory>>) -> Self {
        Self { provider, memory }
    }

    pub fn request(&self, name: &str, input: &str, english: bool) -> String {
        // Data obrolan hanya lewat stdin. Hindari ekspansi referensi berkas oleh CLI.
        json!({
            "reply_language": if english { "English" } else { "Bahasa Indonesia" },
            "nickname": name,
            "previous_turns": self.memory.borrow().context(self.provider, input),
            "message": input,
        })
        .to_string()
        .replace('@', "\\u0040")
    }

    pub fn remember(&self, question: &str, answer: &str) -> io::Result<()> {
        self.memory
            .borrow_mut()
            .remember(self.provider, question, answer)
    }

    pub fn launch(provider: Provider) -> Option<gio::Subprocess> {
        let flags = gio::SubprocessFlags::STDIN_PIPE
            | gio::SubprocessFlags::STDOUT_PIPE
            | gio::SubprocessFlags::STDERR_SILENCE;
        let launcher = gio::SubprocessLauncher::new(flags);
        // Jangan wariskan direktori proyek, berkas instruksi, atau alat pengembang.
        let dir = glib::user_runtime_dir()
            .join(format!("shorekeeper-chat-{}", glib::uuid_string_random()));
        std::fs::DirBuilder::new().mode(0o700).create(&dir).ok()?;
        launcher.set_cwd(&dir);
        let result = match provider {
            Provider::Claude => {
                let exe = glib::home_dir().join(".local/bin/claude");
                let args = [
                    "--safe-mode",
                    "-p",
                    "--tools",
                    "",
                    "--strict-mcp-config",
                    "--no-session-persistence",
                    "--disable-slash-commands",
                    "--model",
                    "haiku",
                    "--system-prompt",
                    ROLE,
                    "--output-format",
                    "json",
                ];
                let mut argv = vec![exe.as_os_str()];
                argv.extend(args.map(OsStr::new));
                launcher.spawn(&argv)
            }
            Provider::Gemini => {
                let exe = glib::home_dir().join(".local/bin/agy");
                let args = [
                    "--disable-slash-commands",
                    "--model",
                    "gemini-4-hydrogen-low",
                    "--input-format",
                    "stream-json",
                    "--output-format",
                    "stream-json",
                    "--print-timeout",
                    "28s",
                    "--settings",
                    r#"{"permissions":{"deny":["read_file(*)","write_file(*)","command(*)","read_url(*)","mcp(*)"]}}"#,
                ];
                let mut argv = vec![exe.as_os_str()];
                argv.extend(args.map(OsStr::new));
                launcher.spawn(&argv)
            }
        };
        let Ok(child) = result else {
            let _ = std::fs::remove_dir(dir);
            return None;
        };
        let running = child.clone();
        glib::MainContext::ref_thread_default().spawn_local(async move {
            let _ = running.wait_future().await;
            let _ = std::fs::remove_dir(dir);
        });
        Some(child)
    }

    pub async fn send(
        provider: Provider,
        child: gio::Subprocess,
        body: String,
    ) -> Option<gio::Subprocess> {
        let pipe = child.stdin_pipe()?;
        let body = match provider {
            Provider::Claude => body,
            Provider::Gemini => {
                let message =
                    json!({"event":"user", "message":{"content":format!("{ROLE}\n{body}")}});
                format!("{message}\n")
            }
        };
        let written = pipe.write_all_future(body, glib::Priority::DEFAULT).await;
        if !matches!(written, Ok((_, _, None)))
            || pipe.close_future(glib::Priority::DEFAULT).await.is_err()
        {
            child.force_exit();
            return None;
        }
        Some(child)
    }

    pub async fn read(child: &gio::Subprocess) -> Option<String> {
        let stream = child.stdout_pipe()?;
        let mut data = Vec::new();
        let mut offset = 0;
        loop {
            let bytes = stream
                .read_bytes_future(8192, glib::Priority::DEFAULT)
                .await
                .ok()?;
            if bytes.is_empty() {
                break;
            }
            if data.len() + bytes.len() > 131072 {
                child.force_exit();
                return None;
            }
            let start = data.len();
            data.extend_from_slice(&bytes);
            // agy masih membersihkan sesi setelah mengirim hasil final.
            for end in start..data.len() {
                if data[end] == b'\n' {
                    let line = &data[offset..end];
                    offset = end + 1;
                    if let Some(text) = final_line(line) {
                        return Some(text);
                    }
                }
            }
        }
        child.wait_check_future().await.ok()?;
        answer(&data)
    }
}

fn final_line(line: &[u8]) -> Option<String> {
    let value: Value = serde_json::from_slice(line).ok()?;
    (value["event"] == "result").then(|| result_text(&value))?
}

fn answer(data: &[u8]) -> Option<String> {
    let last = data
        .split(|b| *b == b'\n')
        .rfind(|line| !line.iter().all(u8::is_ascii_whitespace))?;
    let value: Value = serde_json::from_slice(last).ok()?;
    result_text(&value)
}

fn result_text(value: &Value) -> Option<String> {
    if value["is_error"] == true || !value["error"].is_null() {
        return None;
    }
    let text = match value["event"].as_str() {
        Some("result") if value["result"]["status"] == "SUCCESS" => {
            value["result"]["response"].as_str()?
        }
        None => value["result"].as_str()?,
        _ => return None,
    }
    .trim();
    (!text.is_empty() && text.len() <= 8192 && !text.contains('\0')).then(|| text.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn provider_replies_and_errors() {
        assert_eq!(answer(br#"{"result":"Hi"}"#).as_deref(), Some("Hi"));
        assert_eq!(
            answer(
                br#"{"event":"init"}
{"event":"result","result":{"status":"SUCCESS","response":"Halo"}}
"#
            )
            .as_deref(),
            Some("Halo")
        );
        assert!(answer(br#"{"is_error":true,"result":"bad"}"#).is_none());
        assert!(answer(br#"{"error":{"code":403}}"#).is_none());
        assert!(answer(b"").is_none());
    }

    #[test]
    fn complete_gemini_result_does_not_wait_for_exit() {
        glib::MainContext::new().block_on(async {
            let script = r#"printf '%s\n' '{"event":"init"}' '{"event":"step_update","response":"ignore"}'
printf '%s' '{"event":"result","result":{"status":"SUCCESS","response":"H'
printf '%s\n' 'alo!"}}'
read -r done"#;
            let child = gio::Subprocess::newv(
                &["/usr/bin/sh".as_ref(), "-c".as_ref(), script.as_ref()],
                gio::SubprocessFlags::STDOUT_PIPE | gio::SubprocessFlags::STDIN_PIPE,
            ).expect("proses uji");
            let result = glib::future_with_timeout(std::time::Duration::from_secs(3), Model::read(&child)).await;
            child.force_exit();
            let _ = child.wait_future().await;
            assert_eq!(result.expect("hasil sebelum EOF").as_deref(), Some("Halo!"));
        });
    }

    #[test]
    fn bounded_context_and_literal_input() {
        let memory = Rc::new(RefCell::new(Memory::load()));
        let m = Model::new(Provider::Claude, memory.clone());
        for i in 0..9 {
            m.remember(&i.to_string(), "ok").expect("simpan");
        }
        let body = m.request("Key", "Halo @file", true);
        assert!(!body.contains('@'));
        let v: Value = serde_json::from_str(&body).expect("json");
        assert_eq!(v["previous_turns"][0]["user"], "6");
        assert_eq!(v["message"], "Halo @file");
        let other = Model::new(Provider::Gemini, memory.clone());
        let context = |m: &Model| {
            serde_json::from_str::<Value>(&m.request("", "halo", false))
                .expect("json")["previous_turns"].clone()
        };
        assert_eq!(context(&other), json!([]));
        memory.borrow_mut().clear().expect("hapus");
        assert_eq!(context(&m), json!([]));
    }
}
