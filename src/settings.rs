use crate::config::{HEIGHT_MAX, HEIGHT_MIN, HEIGHT_START};
use crate::window::position::{Position, Screen, clamp_pos, round, width};
use serde::Deserialize;
use std::fs;
use std::io;
use std::path::Path;

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Settings {
    pub pos: Position,
    pub veil: bool,
    pub sound: bool,
    pub stay: bool,
    pub wake: bool,
    pub gestures: bool,
}

#[derive(Deserialize)]
struct Stored {
    x: f64,
    y: f64,
    h: f64,
    #[serde(default = "yes")]
    veil: bool,
    #[serde(default = "yes")]
    sound: bool,
    #[serde(default)]
    stay: bool,
    #[serde(default)]
    wake: bool,
    #[serde(default = "yes")]
    gestures: bool,
}

fn yes() -> bool {
    true
}

pub fn initial(screen: Screen) -> Settings {
    let h = HEIGHT_START;
    let pos = Position {
        x: f64::from(screen.w - width(h) - 40),
        y: f64::from(screen.h - h),
        h,
    };
    Settings {
        pos,
        veil: true,
        sound: true,
        stay: false,
        wake: false,
        gestures: true,
    }
}

pub fn load(path: &Path, screen: Screen) -> Settings {
    let stored = fs::read_to_string(path)
        .ok()
        .and_then(|text| serde_json::from_str::<Stored>(&text).ok());
    let Some(s) = stored.filter(|s| s.x.is_finite() && s.y.is_finite() && s.h.is_finite()) else {
        return initial(screen);
    };
    let h = (s.h as i32).clamp(HEIGHT_MIN, HEIGHT_MAX);
    let (x, y) = clamp_pos(s.x, s.y, h, screen);
    Settings {
        pos: Position { x, y, h },
        veil: s.veil,
        sound: s.sound,
        stay: s.stay,
        wake: s.wake,
        gestures: s.gestures,
    }
}

pub fn save(path: &Path, s: &Settings) -> io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let text = serde_json::json!({
        "x": round(s.pos.x),
        "y": round(s.pos.y),
        "h": s.pos.h,
        "veil": s.veil,
        "sound": s.sound,
        "stay": s.stay,
        "wake": s.wake,
        "gestures": s.gestures,
    })
    .to_string();
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, text)?;
    fs::rename(tmp, path)
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Screen = Screen { w: 1920, h: 1080 };

    fn temp(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!(
            "shorekeeper-settings-{}-{name}",
            std::process::id()
        ));
        let _ = fs::remove_dir_all(&dir);
        dir.join("state").join("pet.json")
    }

    #[test]
    fn missing_file_uses_start_position() {
        let s = load(&temp("missing"), SCREEN);
        assert_eq!(s, initial(SCREEN));
        assert_eq!(s.pos.x, f64::from(1920 - width(HEIGHT_START) - 40));
    }

    #[test]
    fn round_trip_restores_everything() {
        let path = temp("roundtrip");
        let pos = Position {
            x: 700.4,
            y: 300.6,
            h: 500,
        };
        save(
            &path,
            &Settings {
                pos,
                veil: false,
                sound: false,
                stay: true,
                wake: true,
                gestures: false,
            },
        )
        .expect("simpan");
        let s = load(&path, SCREEN);
        assert_eq!((s.pos.x, s.pos.y, s.pos.h), (700.0, 301.0, 500));
        assert!(s.wake);
        assert!(!s.gestures);
        assert_eq!((s.veil, s.sound, s.stay), (false, false, true));
    }

    #[test]
    fn python_file_without_new_keys_still_loads() {
        let path = temp("legacy");
        fs::create_dir_all(path.parent().expect("folder")).expect("folder");
        fs::write(&path, r#"{"x": 1, "y": 2, "h": 300, "veil": true}"#).expect("tulis");
        let s = load(&path, SCREEN);
        assert!(s.gestures);
        assert_eq!(
            (s.sound, s.stay, s.wake),
            (true, false, false),
            "suara nyala, gerak otomatis"
        );
        fs::write(
            &path,
            r#"{"x": 1551, "y": 566, "h": 514, "veil": true, "sound": true, "stay": true}"#,
        )
        .expect("tulis");
        assert_eq!(
            load(&path, SCREEN).pos,
            Position {
                x: 1551.0,
                y: 566.0,
                h: 514
            }
        );
    }

    #[test]
    fn out_of_range_values_are_pulled_back() {
        let path = temp("range");
        let pos = Position {
            x: 5000.0,
            y: 5000.0,
            h: 5000,
        };
        save(
            &path,
            &Settings {
                pos,
                veil: true,
                sound: true,
                stay: false,
                wake: false,
                gestures: true,
            },
        )
        .expect("simpan");
        let s = load(&path, SCREEN);
        let expected = Position {
            x: f64::from(1920 - width(HEIGHT_MAX)),
            y: f64::from(1080 - HEIGHT_MAX),
            h: HEIGHT_MAX,
        };
        assert_eq!(s.pos, expected);
    }

    #[test]
    fn corrupt_file_falls_back() {
        let path = temp("corrupt");
        fs::create_dir_all(path.parent().expect("folder")).expect("folder");
        for text in ["{rusak", r#"{"x": "a", "y": 1, "h": 300}"#, "[]", ""] {
            fs::write(&path, text).expect("tulis");
            assert_eq!(load(&path, SCREEN).pos.h, HEIGHT_START, "{text}");
        }
    }
}
