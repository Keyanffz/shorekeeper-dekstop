use std::env;
use std::path::PathBuf;

pub const NAMESPACE: &str = "shorekeeper-pet";
pub const ASPECT: f64 = 0.68;
pub const HEIGHT_MIN: i32 = 200;
pub const HEIGHT_MAX: i32 = 1000;
pub const HEIGHT_START: i32 = 420;
pub const GRAVITY: f64 = 2600.0;
pub const LOW_BATTERY: u8 = 20;
pub const HOP: f64 = 0.25;
pub const VOICE_EXTENSIONS: [&str; 4] = ["ogg", "wav", "flac", "mp3"];

#[derive(Debug, Clone)]
pub struct Paths {
    pub root: PathBuf,
    pub pidfile: PathBuf,
    pub lockfile: PathBuf,
    pub state: PathBuf,
    pub voices: [PathBuf; 2],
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
            voices: [
                root.join("suara"),
                gtk::glib::user_data_dir().join(NAMESPACE).join("voices"),
            ],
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
