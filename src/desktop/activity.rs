//! Isyarat aktivitas lokal untuk reaksi Shorekeeper. Ketikan hanya dihitung dari jumlah transfer
//! perangkat keyboard; tombol dan isi ketikan tidak pernah dibaca.

use super::hyprland::Client;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Cue {
    Typing,
    Game,
    Reading,
}

impl Cue {
    pub fn as_str(self) -> &'static str {
        match self {
            Cue::Typing => "typing",
            Cue::Game => "game",
            Cue::Reading => "reading",
        }
    }

    /// Jeda sebelum reaksi berikutnya boleh muncul, detik.
    fn cooldown(self) -> f64 {
        match self {
            Cue::Typing => 10.0,
            Cue::Game => 28.0,
            Cue::Reading => 38.0,
        }
    }
}

pub type Counters = HashMap<PathBuf, u64>;

/// Q, A, Z, dan Spasi: perangkat yang punya keempatnya dianggap keyboard.
const KEYBOARD_KEYS: [u32; 4] = [16, 30, 44, 57];

/// Penghitung transfer tiap keyboard. Receiver USB yang juga mengirim gerak mouse dilewati.
pub fn keyboard_counters(input_root: &Path) -> Vec<PathBuf> {
    let mut keyboards = Vec::new();
    let mut mice = Vec::new();
    let Ok(entries) = fs::read_dir(input_root) else {
        return keyboards;
    };
    for entry in entries.flatten() {
        if !entry.file_name().to_string_lossy().starts_with("event") {
            continue;
        }
        let device = entry.path().join("device");
        let Some(kind) = classify(&device) else {
            continue;
        };
        match kind {
            Device::Mouse(usb) => mice.push(usb),
            Device::Keyboard(path) => keyboards.push(path),
        }
    }
    keyboards.retain(|k| !mice.contains(k));
    keyboards.sort();
    keyboards.dedup();
    keyboards
}

enum Device {
    Mouse(PathBuf),
    Keyboard(PathBuf),
}

fn classify(device: &Path) -> Option<Device> {
    let real = fs::canonicalize(device).ok()?;
    let usb = real
        .ancestors()
        .skip(1)
        .map(|p| p.join("urbnum"))
        .find(|p| p.is_file());
    let rel = read_hex_word(&device.join("capabilities/rel"))?;
    if let Some(usb) = usb.as_ref().filter(|_| rel & 3 != 0) {
        return Some(Device::Mouse(usb.clone()));
    }
    let keys = read_hex_word(&device.join("capabilities/key"))?;
    if !KEYBOARD_KEYS.iter().all(|k| keys & (1 << k) != 0) {
        return None;
    }
    if let Some(usb) = usb {
        return Some(Device::Keyboard(usb));
    }
    let i8042 = real
        .ancestors()
        .any(|p| p.file_name().is_some_and(|n| n == "i8042"));
    let irq = Path::new("/sys/kernel/irq/1");
    let owned = fs::read_to_string(irq.join("actions")).is_ok_and(|a| a.trim() == "i8042");
    (i8042 && owned).then(|| Device::Keyboard(irq.join("per_cpu_count")))
}

/// Kata terakhir bitmap sysfs memuat bit 0–63 (kernel menulis kata tertinggi lebih dulu).
fn read_hex_word(path: &Path) -> Option<u64> {
    let text = fs::read_to_string(path).ok()?;
    u64::from_str_radix(text.split_whitespace().last()?, 16).ok()
}

/// Nilai tiap penghitung (`per_cpu_count` berisi angka per CPU yang dijumlahkan).
pub fn counts(paths: &[PathBuf]) -> Counters {
    paths
        .iter()
        .filter_map(|p| {
            let text = fs::read_to_string(p).ok()?;
            let sum = text
                .trim()
                .split(',')
                .map(|n| n.trim().parse::<u64>().ok())
                .sum::<Option<u64>>()?;
            Some((p.clone(), sum))
        })
        .collect()
}

pub fn app_activity(client: &Client) -> Option<Cue> {
    let classes = [
        client.class.to_lowercase(),
        client.initial_class.to_lowercase(),
    ];
    if client.tags.iter().any(|t| t == "game") || classes.iter().any(|c| is_game(c)) {
        return Some(Cue::Game);
    }
    let readers = ["okular", "evince", "papers", "zathura"];
    let reading = classes
        .iter()
        .any(|c| readers.contains(&c.rsplit('.').next().unwrap_or("")));
    reading.then_some(Cue::Reading)
}

fn is_game(class: &str) -> bool {
    let steam = class
        .strip_prefix("steam_app_")
        .is_some_and(|id| !id.is_empty() && id.bytes().all(|b| b.is_ascii_digit()));
    let unreal = class.ends_with("-win64-shipping") || class.ends_with("-win64-shipping.exe");
    let minecraft = class == "minecraft"
        || class
            .strip_prefix("minecraft")
            .map(|rest| rest.strip_prefix('*').unwrap_or(rest))
            .and_then(|rest| rest.strip_prefix(' '))
            .is_some_and(|rest| rest.starts_with(|c: char| c.is_ascii_digit()));
    class == "gamescope" || steam || unreal || minecraft || class == "wuthering waves"
}

/// Memutuskan kapan reaksi aktivitas muncul, dengan jeda antar-reaksi.
pub struct Activity {
    previous: Counters,
    last_input: f64,
    app: Option<String>,
    since: f64,
    next_cue: f64,
    hidden_game: bool,
}

impl Default for Activity {
    fn default() -> Self {
        Self {
            previous: Counters::new(),
            last_input: f64::NEG_INFINITY,
            app: None,
            since: 0.0,
            next_cue: 0.0,
            hidden_game: false,
        }
    }
}

impl Activity {
    /// `client` = jendela fokus (atau `None`), `now` dalam detik monoton.
    pub fn cue(
        &mut self,
        client: Option<&Client>,
        counters: Counters,
        now: f64,
        paused: bool,
    ) -> Option<Cue> {
        let kind = client.and_then(app_activity);
        let delta: u64 = counters
            .iter()
            .map(|(p, n)| n.saturating_sub(*self.previous.get(p).unwrap_or(n)))
            .sum();
        self.previous = counters;
        if paused {
            self.hidden_game |=
                kind == Some(Cue::Game) && client.is_some_and(|c| c.fullscreen >= 2);
            self.last_input = f64::NEG_INFINITY;
            self.app = None;
            return None;
        }
        let app = client.map(|c| c.address.clone()).filter(|a| !a.is_empty());
        if app != self.app {
            self.app = app;
            self.since = now;
            self.next_cue = self.next_cue.min(now + 1.5);
            self.last_input = f64::NEG_INFINITY;
        }
        if self.hidden_game {
            self.hidden_game = false;
            self.next_cue = now + 10.0;
            return Some(Cue::Game);
        }
        self.app.as_ref()?;
        let kind = kind.or_else(|| self.typing(delta, now));
        let kind = kind?;
        if now < self.next_cue || (kind != Cue::Typing && now - self.since < 2.0) {
            return None;
        }
        self.next_cue = now + kind.cooldown();
        Some(kind)
    }

    /// Dua sampel berdekatan membedakan rentetan ketikan dari satu pintasan.
    fn typing(&mut self, delta: u64, now: f64) -> Option<Cue> {
        if delta < 2 {
            return None;
        }
        let burst = now - self.last_input <= 1.2;
        self.last_input = now;
        burst.then_some(Cue::Typing)
    }
}

#[cfg(test)]
mod tests;
