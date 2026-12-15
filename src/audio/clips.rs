use crate::config::VOICE_EXTENSIONS;
use std::fs;
use std::path::{Path, PathBuf};

pub fn voice_files(name: &str, folders: &[PathBuf]) -> Vec<PathBuf> {
    folders
        .iter()
        .map(|dir| clips_in(name, dir))
        .find(|files| !files.is_empty())
        .unwrap_or_default()
}

fn clips_in(name: &str, folder: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| matches(name, p) && p.is_file())
        .collect();
    files.sort();
    files
}

fn matches(name: &str, path: &Path) -> bool {
    let ext = path.extension().map(|e| e.to_string_lossy().to_lowercase());
    if !ext.is_some_and(|e| VOICE_EXTENSIONS.contains(&e.as_str())) {
        return false;
    }
    let Some(stem) = path.file_stem().map(|s| s.to_string_lossy()) else {
        return false;
    };
    match stem.strip_prefix(name) {
        Some("") => true,
        Some(rest) => rest.starts_with(['-', '_', ' ']),
        None => false,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn user_clips_only_fill_missing_events() {
        let root = std::env::temp_dir().join(format!("pet-voice-order-{}", std::process::id()));
        let folders = [root.join("project"), root.join("personal")];
        for dir in &folders {
            fs::create_dir_all(dir).expect("folder");
            fs::write(dir.join("pipi.ogg"), b"").expect("klip");
        }
        fs::write(folders[1].join("elus.ogg"), b"").expect("klip pribadi");
        assert_eq!(voice_files("pipi", &folders), [folders[0].join("pipi.ogg")]);
        assert_eq!(voice_files("elus", &folders), [folders[1].join("elus.ogg")]);
        assert!(voice_files("ketuk", &folders).is_empty());
        fs::remove_dir_all(root).expect("bersihkan folder tes");
    }

    #[test]
    fn picks_clips_for_one_event() {
        let dir = std::env::temp_dir().join(format!("shorekeeper-voice-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).expect("folder");
        for f in [
            "pipi.ogg",
            "pipi-2.WAV",
            "pipi_hihi.mp3",
            "pipiku.ogg",
            "pipi.txt",
            "cubit.ogg",
        ] {
            fs::write(dir.join(f), b"").expect("tulis");
        }
        let names: Vec<_> = clips_in("pipi", &dir)
            .iter()
            .filter_map(|p| p.file_name())
            .map(|n| n.to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, ["pipi-2.WAV", "pipi.ogg", "pipi_hihi.mp3"]);
        assert!(clips_in("elus", &dir).is_empty());
        assert!(clips_in("pipi", &dir.join("tidak-ada")).is_empty());
        assert!(
            clips_in("../pipi", &dir).is_empty(),
            "nama dari halaman tidak bisa keluar folder"
        );
    }
}
