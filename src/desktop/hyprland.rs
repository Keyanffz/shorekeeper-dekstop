//! IPC Hyprland lewat socket `.socket.sock` (tanpa `hyprctl`).

use crate::movement::floor::WindowBox;
use crate::window::position::{Screen, round};
use serde::Deserialize;
use std::collections::HashMap;
use std::io::{self, Read, Write};
use std::os::unix::net::UnixStream;
use std::path::PathBuf;
use std::time::Duration;

/// Batas tunggu tiap permintaan, supaya Hyprland yang macet tidak membekukan pet.
const TIMEOUT: Duration = Duration::from_millis(500);

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default)]
pub struct Workspace {
    pub name: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Monitor {
    pub id: i64,
    pub name: String,
    pub x: i32,
    pub y: i32,
    pub width: i32,
    pub height: i32,
    pub scale: f64,
    pub focused: bool,
    pub dpms_status: bool,
    pub active_workspace: Workspace,
    pub special_workspace: Workspace,
}

impl Default for Monitor {
    fn default() -> Self {
        Self {
            id: 0,
            name: String::new(),
            x: 0,
            y: 0,
            width: 1920,
            height: 1080,
            scale: 1.0,
            focused: false,
            dpms_status: true,
            active_workspace: Workspace::default(),
            special_workspace: Workspace::default(),
        }
    }
}

#[derive(Debug, Clone, Default, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct Client {
    pub address: String,
    pub at: [i32; 2],
    pub size: [i32; 2],
    pub workspace: Workspace,
    pub mapped: bool,
    pub hidden: bool,
    pub fullscreen: i32,
    pub monitor: i64,
    #[serde(rename = "focusHistoryID")]
    pub focus_history_id: i64,
    pub class: String,
    pub initial_class: String,
    pub tags: Vec<String>,
}

#[derive(Deserialize)]
struct LayerMonitor {
    levels: HashMap<String, Vec<Layer>>,
}

#[derive(Deserialize)]
struct Layer {
    namespace: String,
}

#[derive(Debug, Clone)]
pub struct Hyprland {
    socket: PathBuf,
}

impl Hyprland {
    pub fn new(socket: PathBuf) -> Self {
        Self { socket }
    }

    fn request(&self, command: &str) -> io::Result<String> {
        let mut stream = UnixStream::connect(&self.socket)?;
        stream.set_read_timeout(Some(TIMEOUT))?;
        stream.set_write_timeout(Some(TIMEOUT))?;
        stream.write_all(command.as_bytes())?;
        let mut reply = String::new();
        stream.read_to_string(&mut reply)?;
        Ok(reply)
    }

    fn json<T: for<'de> Deserialize<'de>>(&self, command: &str) -> io::Result<T> {
        serde_json::from_str(&self.request(command)?).map_err(io::Error::other)
    }

    pub fn cursor(&self) -> io::Result<(f64, f64)> {
        parse_cursor(&self.request("cursorpos")?)
            .ok_or_else(|| io::Error::other("cursorpos tidak terbaca"))
    }

    pub fn monitors(&self) -> io::Result<Vec<Monitor>> {
        self.json("j/monitors")
    }

    pub fn clients(&self) -> io::Result<Vec<Client>> {
        self.json("j/clients")
    }

    /// Nama monitor yang memuat layer dengan namespace ini.
    pub fn layer_monitor(&self, namespace: &str) -> io::Result<Option<String>> {
        let layers: HashMap<String, LayerMonitor> = self.json("j/layers")?;
        Ok(layers.into_iter().find_map(|(name, m)| {
            let found = m
                .levels
                .values()
                .flatten()
                .any(|l| l.namespace == namespace);
            found.then_some(name)
        }))
    }
}

fn parse_cursor(text: &str) -> Option<(f64, f64)> {
    let (x, y) = text.trim().split_once(',')?;
    Some((x.trim().parse().ok()?, y.trim().parse().ok()?))
}

pub fn logical_size(mon: &Monitor) -> Screen {
    let scale = if mon.scale > 0.0 { mon.scale } else { 1.0 };
    Screen {
        w: round(f64::from(mon.width) / scale),
        h: round(f64::from(mon.height) / scale),
    }
}

pub fn visible_clients<'a>(
    mon: &Monitor,
    clients: &'a [Client],
) -> impl Iterator<Item = &'a Client> {
    let active = mon.active_workspace.name.clone();
    let special = mon.special_workspace.name.clone();
    clients.iter().filter(move |c| {
        let ws = &c.workspace.name;
        c.mapped && !c.hidden && !ws.is_empty() && (*ws == active || *ws == special)
    })
}

/// Lapisan Top tertutup app fullscreen, jadi render dijeda; begitu juga saat layar mati.
pub fn paused(mon: &Monitor, clients: &[Client]) -> bool {
    !mon.dpms_status || visible_clients(mon, clients).any(|c| c.fullscreen >= 2)
}

/// Jendela terlihat di koordinat monitor, untuk mencari atap tempat berdiri.
pub fn window_boxes(mon: &Monitor, clients: &[Client]) -> Vec<WindowBox> {
    visible_clients(mon, clients)
        .map(|c| WindowBox {
            id: parse_address(&c.address),
            x: f64::from(c.at[0] - mon.x),
            top: f64::from(c.at[1] - mon.y),
            width: f64::from(c.size[0]),
            fullscreen: c.fullscreen != 0,
        })
        .collect()
}

fn parse_address(address: &str) -> u64 {
    u64::from_str_radix(address.trim_start_matches("0x"), 16).unwrap_or(0)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn monitor() -> Monitor {
        Monitor {
            name: "m".into(),
            active_workspace: Workspace { name: "1".into() },
            ..Monitor::default()
        }
    }

    fn client(fullscreen: i32, ws: &str) -> Client {
        Client {
            fullscreen,
            workspace: Workspace { name: ws.into() },
            mapped: true,
            ..Client::default()
        }
    }

    #[test]
    fn pauses_for_fullscreen_or_dpms() {
        let mon = monitor();
        assert!(
            !paused(&mon, &[client(0, "1"), client(1, "1")]),
            "maximize tidak menjeda"
        );
        assert!(
            paused(&mon, &[client(0, "1"), client(2, "1")]),
            "fullscreen menjeda"
        );
        assert!(
            !paused(&mon, &[client(2, "3")]),
            "fullscreen di workspace lain"
        );
        assert!(
            paused(
                &Monitor {
                    dpms_status: false,
                    ..monitor()
                },
                &[]
            ),
            "layar mati"
        );
    }

    #[test]
    fn parses_real_ipc_json() {
        let mon: Vec<Monitor> = serde_json::from_str(
            r#"[{"id":0,"name":"eDP-1","x":0,"y":0,"width":1920,"height":1080,"scale":1.25,"focused":true,
            "dpmsStatus":true,"activeWorkspace":{"id":1,"name":"1"},"specialWorkspace":{"id":0,"name":""},"extra":1}]"#,
        )
        .expect("monitor");
        assert_eq!(logical_size(&mon[0]), Screen { w: 1536, h: 864 });
        let clients: Vec<Client> = serde_json::from_str(
            r#"[{"address":"0x55aa","mapped":true,"hidden":false,"at":[10,40],"size":[800,600],
            "workspace":{"id":1,"name":"1"},"fullscreen":0,"monitor":0,"focusHistoryID":0,"class":"code","tags":[]}]"#,
        )
        .expect("client");
        let boxes = window_boxes(&mon[0], &clients);
        assert_eq!(boxes[0].id, 0x55aa);
        assert_eq!(
            (boxes[0].x, boxes[0].top, boxes[0].width),
            (10.0, 40.0, 800.0)
        );
    }

    #[test]
    fn parses_cursor_and_rejects_garbage() {
        assert_eq!(parse_cursor("812, 455\n"), Some((812.0, 455.0)));
        assert_eq!(parse_cursor("unknown request"), None);
    }

    #[test]
    fn missing_socket_is_an_error_not_a_panic() {
        let h = Hyprland::new(PathBuf::from("/tmp/shorekeeper-tidak-ada.sock"));
        assert!(h.cursor().is_err() && h.monitors().is_err());
    }
}
