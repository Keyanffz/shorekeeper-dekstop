use super::Provider;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs::{self, OpenOptions};
use std::io::{self, ErrorKind, Read, Write};
use std::os::unix::fs::{DirBuilderExt, OpenOptionsExt};
use std::path::{Path, PathBuf};

const CAPACITY: usize = 50;
const RECENT: usize = 3;
const RELATED: usize = 2;
const MAX_BYTES: u64 = 1_048_576;

#[derive(Serialize, Deserialize)]
pub(super) struct Turn {
    user: String,
    assistant: String,
}

#[derive(Default, Serialize, Deserialize)]
struct History {
    name: String,
    gemini: Vec<Turn>,
    claude: Vec<Turn>,
}

pub struct Memory {
    path: Option<PathBuf>,
    history: History,
    blocked: bool,
}

impl Memory {
    pub fn load() -> Self {
        // Tes GTK juga memanggil hapus chat. Jangan buka memori pengguna saat tes.
        let path = (!cfg!(test)).then(|| {
            crate::config::Paths::from_env()
                .state
                .with_file_name("shorekeeper-pet")
                .join("memory.json")
        });
        Self::open(path)
    }

    fn open(path: Option<PathBuf>) -> Self {
        let mut history = History::default();
        let mut blocked = false;
        if let Some(file) = &path {
            match read(file) {
                Ok(data) => history = data,
                Err(e) if e.kind() == ErrorKind::NotFound => {}
                Err(e) => {
                    eprintln!("Memori Shorekeeper tidak bisa dibaca ({:?}).", e.kind());
                    blocked = true;
                }
            }
        }
        Self {
            path,
            history,
            blocked,
        }
    }

    pub fn name(&self) -> &str {
        &self.history.name
    }

    pub fn set_name(&mut self, name: &str) -> io::Result<()> {
        if self.name() == name {
            return Ok(());
        }
        self.history.name = name.chars().take(32).collect();
        self.save()
    }

    pub(super) fn remember(
        &mut self,
        provider: Provider,
        input: &str,
        answer: &str,
    ) -> io::Result<()> {
        let turns = match provider {
            Provider::Gemini => &mut self.history.gemini,
            Provider::Claude => &mut self.history.claude,
        };
        turns.push(Turn {
            user: input.chars().take(512).collect(),
            assistant: answer.chars().take(800).collect(),
        });
        turns.drain(..turns.len().saturating_sub(CAPACITY));
        self.save()
    }

    fn turns(&self, provider: Provider) -> &[Turn] {
        match provider {
            Provider::Gemini => &self.history.gemini,
            Provider::Claude => &self.history.claude,
        }
    }

    pub fn last_question(&self, provider: Provider) -> Option<&str> {
        self.turns(provider).last().map(|turn| turn.user.as_str())
    }

    pub(super) fn context(&self, provider: Provider, input: &str) -> Vec<&Turn> {
        let turns = self.turns(provider);
        let (older, recent) = turns.split_at(turns.len().saturating_sub(RECENT));
        const COMMON: &str = "aku kamu saya gua gue kita yang itu ini dan dari untuk ada apa siapa
        nama berapa gimana bagaimana kalau bisa mau tentang masih ingat inget dong tadi pernah
        sudah lagi tolong sekarang the you";
        let mut query = keywords(input);
        for common in COMMON.split_whitespace() {
            query.remove(common);
        }
        if older.is_empty() || query.is_empty() {
            return recent.iter().collect();
        }

        // Utamakan topik yang disebut pengguna sendiri. Seri dimenangkan pesan terbaru.
        let mut matches = Vec::new();
        for (index, turn) in older.iter().enumerate() {
            let score = keywords(&turn.user).intersection(&query).count() * 2
                + keywords(&turn.assistant).intersection(&query).count();
            if score > 0 {
                matches.push((score, index));
            }
        }
        matches.sort_unstable_by(|a, b| b.cmp(a));
        matches.truncate(RELATED);
        matches.sort_unstable_by_key(|&(_, index)| index);
        matches
            .into_iter()
            .map(|(_, index)| &older[index])
            .chain(recent)
            .collect()
    }

    pub fn clear(&mut self) -> io::Result<()> {
        self.history = History::default();
        if let Some(file) = &self.path
            && let Err(e) = fs::remove_file(file)
            && e.kind() != ErrorKind::NotFound
        {
            return Err(e);
        }
        self.blocked = false;
        Ok(())
    }

    fn save(&self) -> io::Result<()> {
        let Some(file) = &self.path else {
            return Ok(());
        };
        if self.blocked {
            return Err(io::Error::new(
                ErrorKind::InvalidData,
                "memori lama tidak terbaca",
            ));
        }
        if let Some(dir) = file.parent() {
            fs::DirBuilder::new()
                .recursive(true)
                .mode(0o700)
                .create(dir)?;
        }
        let tmp = file.with_extension(gtk::glib::uuid_string_random().as_str());
        let mut writer = OpenOptions::new()
            .create_new(true)
            .write(true)
            .mode(0o600)
            .open(&tmp)?;
        let result = writer
            .write_all(&serde_json::to_vec(&self.history)?)
            .and_then(|()| fs::rename(&tmp, file));
        if result.is_err() {
            let _ = fs::remove_file(tmp);
        }
        result
    }
}

fn read(path: &Path) -> io::Result<History> {
    let file = OpenOptions::new()
        .read(true)
        .custom_flags(libc::O_NOFOLLOW | libc::O_NONBLOCK)
        .open(path)?;
    let meta = file.metadata()?;
    if !meta.is_file() || meta.len() > MAX_BYTES {
        return Err(ErrorKind::InvalidData.into());
    }
    let mut bytes = Vec::new();
    file.take(MAX_BYTES + 1).read_to_end(&mut bytes)?;
    let history: History = serde_json::from_slice(&bytes)?;
    if history.name.chars().count() > 32
        || [&history.gemini, &history.claude].iter().any(|turns| {
            turns.len() > CAPACITY
                || turns.iter().any(|turn| {
                    turn.user.chars().count() > 512 || turn.assistant.chars().count() > 800
                })
        })
    {
        return Err(ErrorKind::InvalidData.into());
    }
    Ok(history)
}

fn keywords(text: &str) -> HashSet<String> {
    text.split(|c: char| !c.is_alphanumeric())
        .filter(|w| w.len() >= 3)
        .map(|w| w.to_lowercase())
        .map(|mut word| {
            if word.len() > 5 && (word.ends_with("ku") || word.ends_with("mu")) {
                word.truncate(word.len() - 2);
            }
            word
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use Provider::{Claude, Gemini};
    use std::os::unix::fs::PermissionsExt;

    fn path() -> PathBuf {
        std::env::temp_dir()
            .join(format!("pet-mem-{}", gtk::glib::uuid_string_random()))
            .join("memory.json")
    }

    #[test]
    fn restart_private_providers_and_delete() -> io::Result<()> {
        let file = path();
        let mut memory = Memory::open(Some(file.clone()));
        memory.set_name("Key")?;
        memory.remember(Gemini, "Bahas kampus", "Udinus")?;
        memory.remember(Claude, "Bahas kucing", "Milo")?;
        assert_eq!(fs::metadata(&file)?.permissions().mode() & 0o777, 0o600);
        let mut loaded = Memory::open(Some(file.clone()));
        assert_eq!(loaded.name(), "Key");
        assert_eq!(loaded.last_question(Gemini), Some("Bahas kampus"));
        assert_eq!(loaded.last_question(Claude), Some("Bahas kucing"));
        assert_eq!(loaded.context(Gemini, "kucing").len(), 1);
        loaded.clear()?;
        assert_eq!(loaded.last_question(Claude), None);
        assert_eq!(loaded.name(), "");
        assert!(!file.exists());
        fs::remove_dir(file.parent().expect("dir"))
    }

    #[test]
    fn cap_and_retrieve_older_topics() -> io::Result<()> {
        let mut memory = Memory::load();
        assert!(memory.path.is_none());
        for i in 0..CAPACITY {
            memory.remember(Gemini, &format!("contoh {i}"), "oke")?;
        }
        memory.remember(Gemini, "Kucingku namanya Suki", "Halo Suki!")?;
        for i in 0..4 {
            memory.remember(Gemini, &format!("pesan {i}"), &"é".repeat(1000))?;
        }
        assert_eq!(memory.turns(Gemini).len(), CAPACITY);
        assert_eq!(memory.turns(Gemini)[0].user, "contoh 5");
        let context = memory.context(Gemini, "Masih ingat nama KUCING aku?");
        assert_eq!(context.len(), RECENT + 1);
        assert_eq!(context[0].assistant, "Halo Suki!");
        assert_eq!(context[3].assistant.chars().count(), 800);
        assert_eq!(memory.context(Gemini, "contoh").len(), RECENT + RELATED);
        assert_eq!(memory.context(Gemini, "aku dan kamu").len(), RECENT);
        Ok(())
    }

    #[test]
    fn corrupt_memory_survives_until_explicit_clear() -> io::Result<()> {
        let file = path();
        let dir = file.parent().expect("dir");
        fs::create_dir(dir)?;
        fs::write(&file, "{")?;
        let mut memory = Memory::open(Some(file.clone()));
        assert!(memory.set_name("Key").is_err());
        assert_eq!(memory.name(), "Key");
        assert_eq!(fs::read_to_string(&file)?, "{");
        memory.clear()?;
        memory.set_name("Key")?;
        assert_eq!(read(&file)?.name, "Key");
        memory.clear()?;
        fs::remove_dir(dir)
    }
}
