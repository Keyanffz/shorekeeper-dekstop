//! Baterai lemah = sedang tidak dicas dan kapasitas di bawah ambang.

use crate::config::LOW_BATTERY;
use std::fs;
use std::path::Path;

/// Baterai pertama yang terbaca di `/sys/class/power_supply/BAT*`. Tanpa baterai = tidak lemah.
pub fn low(power_supply: &Path) -> bool {
    let Ok(entries) = fs::read_dir(power_supply) else {
        return false;
    };
    let mut batteries: Vec<_> = entries
        .flatten()
        .map(|e| e.path())
        .filter(|p| {
            p.file_name()
                .is_some_and(|n| n.to_string_lossy().starts_with("BAT"))
        })
        .collect();
    batteries.sort();
    batteries.iter().find_map(|bat| read(bat)).unwrap_or(false)
}

fn read(bat: &Path) -> Option<bool> {
    let status = fs::read_to_string(bat.join("status")).ok()?;
    let capacity: u8 = fs::read_to_string(bat.join("capacity"))
        .ok()?
        .trim()
        .parse()
        .ok()?;
    Some(status.trim() == "Discharging" && capacity <= LOW_BATTERY)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn battery(root: &Path, name: &str, status: &str, capacity: &str) {
        let dir = root.join(name);
        fs::create_dir_all(&dir).expect("folder");
        fs::write(dir.join("status"), status).expect("tulis");
        fs::write(dir.join("capacity"), capacity).expect("tulis");
    }

    #[test]
    fn detects_low_battery_only_when_discharging() {
        let root = std::env::temp_dir().join(format!("shorekeeper-bat-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        battery(&root, "BAT0", "Discharging\n", "15\n");
        assert!(low(&root));
        battery(&root, "BAT0", "Charging\n", "15\n");
        assert!(!low(&root), "sedang dicas");
        battery(&root, "BAT0", "Discharging\n", "rusak");
        battery(&root, "BAT1", "Discharging\n", "80");
        assert!(!low(&root), "BAT0 rusak, BAT1 penuh");
        assert!(!low(&root.join("tidak-ada")), "tanpa baterai");
    }
}
