//! Klip ucapan per kejadian di folder `suara/` (lihat `suara/BACA.txt`).

use crate::config::VOICE_EXTENSIONS;
use std::fs;
use std::path::{Path, PathBuf};

/// Klip untuk kejadian `name`: `<name>.ogg`, `<name>-2.wav`, `<name>_hai.mp3`, dst. (bukan `<name>ku.ogg`).
pub fn voice_files(name: &str, folder: &Path) -> Vec<PathBuf> {
    let Ok(entries) = fs::read_dir(folder) else {
        return Vec::new();
    };
    let mut files: Vec<PathBuf> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| matches(name, p))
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
        let names: Vec<_> = voice_files("pipi", &dir)
            .iter()
            .filter_map(|p| p.file_name())
            .map(|n| n.to_string_lossy().into_owned())
            .collect();
        assert_eq!(names, ["pipi-2.WAV", "pipi.ogg", "pipi_hihi.mp3"]);
        assert!(voice_files("elus", &dir).is_empty());
        assert!(voice_files("pipi", &dir.join("tidak-ada")).is_empty());
        assert!(
            voice_files("../pipi", &dir).is_empty(),
            "nama dari halaman tidak bisa keluar folder"
        );
    }
}
