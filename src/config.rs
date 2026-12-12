//! Konstanta perilaku pet dan lokasi file runtime.

use std::env;
use std::path::PathBuf;

pub const NAMESPACE: &str = "shorekeeper-pet";
/// Lebar/tinggi jendela: badan penuh, rok, dan tangan yang melambai muat.
pub const ASPECT: f64 = 0.68;
pub const HEIGHT_MIN: i32 = 200;
pub const HEIGHT_MAX: i32 = 1000;
pub const HEIGHT_START: i32 = 420;
/// Percepatan jatuh, px/s².
pub const GRAVITY: f64 = 2600.0;
/// Persen baterai yang dianggap lemah saat tidak dicas.
pub const LOW_BATTERY: u8 = 20;
/// Tinggi lompatan kaget saat notifikasi, kali tinggi pet.
pub const HOP: f64 = 0.25;
pub const VOICE_EXTENSIONS: [&str; 4] = ["ogg", "wav", "flac", "mp3"];

/// Semua path yang dipakai pet, dihitung sekali dari environment.
#[derive(Debug, Clone)]
pub struct Paths {
    /// Root proyek: berisi web/, build/, node_modules/three/, dan suara/.
    pub root: PathBuf,
    pub pidfile: PathBuf,
    pub lockfile: PathBuf,
    pub state: PathBuf,
    pub voices: PathBuf,
    pub hypr_socket: PathBuf,
}

impl Paths {
    pub fn from_env() -> Self {
        let root = env::var_os("SHOREKEEPER_ROOT")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from(env!("CARGO_MANIFEST_DIR")));
        let runtime = env::var_os("XDG_RUNTIME_DIR")
            .map(PathBuf::from)
            .unwrap_or_else(|| PathBuf::from("/tmp"));
        let state_dir = env::var_os("XDG_STATE_HOME")
            .map(PathBuf::from)
            .unwrap_or_else(|| home().join(".local/state"));
        let signature = env::var("HYPRLAND_INSTANCE_SIGNATURE").unwrap_or_default();
        Self {
            voices: root.join("suara"),
            pidfile: runtime.join("shorekeeper-pet.pid"),
            lockfile: runtime.join("shorekeeper-pet.lock"),
            hypr_socket: runtime.join("hypr").join(signature).join(".socket.sock"),
            state: state_dir.join("shorekeeper-pet.json"),
            root,
        }
    }
}

fn home() -> PathBuf {
    env::var_os("HOME").map(PathBuf::from).unwrap_or_default()
}
