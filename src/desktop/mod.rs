pub mod activity;
pub mod battery;
pub mod hyprland;
pub mod music;
pub mod notifications;

use crate::channel::Sender;
use crate::config::NAMESPACE;
use activity::Counters;
use hyprland::{Client, Hyprland, Monitor};
use std::path::{Path, PathBuf};
use std::thread;
use std::time::{Duration, Instant};

const INTERVAL: Duration = Duration::from_millis(500);
const KEYBOARD_RESCAN: Duration = Duration::from_secs(30);
const BATTERY_INTERVAL: Duration = Duration::from_secs(5);
const LAYER_RESCAN: Duration = Duration::from_secs(5);

pub struct Snapshot {
    pub monitor: Monitor,
    pub focused: Monitor,
    pub clients: Vec<Client>,
    pub keyboard: Counters,
    pub pointer_moved: bool,
    pub battery_low: bool,
}

impl Snapshot {
    pub fn focused_client(&self) -> Option<&Client> {
        hyprland::visible_clients(&self.focused, &self.clients)
            .find(|c| c.focus_history_id == 0 && c.monitor == self.focused.id)
    }
}

pub fn spawn_poller(hypr: Hyprland, tx: Sender<Snapshot>) -> std::io::Result<()> {
    thread::Builder::new()
        .name("desktop".into())
        .spawn(move || Poller::new(hypr).run(&tx))?;
    Ok(())
}

struct Poller {
    hypr: Hyprland,
    pet_monitor: Option<String>,
    layers_at: Option<Instant>,
    cursor: Option<(f64, f64)>,
    keyboards: Vec<PathBuf>,
    keyboards_at: Option<Instant>,
    battery_low: bool,
    battery_at: Option<Instant>,
}

fn due(at: Option<Instant>, every: Duration) -> bool {
    at.is_none_or(|t| t.elapsed() >= every)
}

impl Poller {
    fn new(hypr: Hyprland) -> Self {
        Self {
            hypr,
            pet_monitor: None,
            layers_at: None,
            cursor: None,
            keyboards: Vec::new(),
            keyboards_at: None,
            battery_low: false,
            battery_at: None,
        }
    }

    fn run(mut self, tx: &Sender<Snapshot>) {
        loop {
            if let Some(snapshot) = self.observe()
                && !tx.send(snapshot)
            {
                return;
            }
            thread::sleep(INTERVAL);
        }
    }

    fn observe(&mut self) -> Option<Snapshot> {
        let monitors = self.hypr.monitors().ok()?;
        let known = self
            .pet_monitor
            .as_ref()
            .is_some_and(|n| monitors.iter().any(|m| &m.name == n));
        if !known || due(self.layers_at, LAYER_RESCAN) {
            self.pet_monitor = self.hypr.layer_monitor(NAMESPACE).ok()?;
            self.layers_at = Some(Instant::now());
        }
        let name = self.pet_monitor.as_ref()?;
        let monitor = monitors.iter().find(|m| &m.name == name)?.clone();
        let focused = monitors
            .iter()
            .find(|m| m.focused)
            .cloned()
            .unwrap_or_else(|| monitor.clone());
        let clients = self.hypr.clients().ok()?;
        let pointer_moved = self
            .hypr
            .cursor()
            .is_ok_and(|pos| self.cursor.replace(pos).is_some_and(|old| pos != old));
        Some(Snapshot {
            pointer_moved,
            monitor,
            focused,
            clients,
            keyboard: self.keyboard(),
            battery_low: self.battery(),
        })
    }

    fn keyboard(&mut self) -> Counters {
        if due(self.keyboards_at, KEYBOARD_RESCAN) {
            self.keyboards = activity::keyboard_counters(Path::new("/sys/class/input"));
            self.keyboards_at = Some(Instant::now());
        }
        activity::counts(&self.keyboards)
    }

    fn battery(&mut self) -> bool {
        if due(self.battery_at, BATTERY_INTERVAL) {
            self.battery_low = battery::low(Path::new("/sys/class/power_supply"));
            self.battery_at = Some(Instant::now());
        }
        self.battery_low
    }
}
