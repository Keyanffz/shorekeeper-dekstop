//! Musik diputar = ada pemutar MPRIS berstatus Playing. Event-driven lewat sinyal D-Bus, tanpa `playerctl`.

use gtk::gio::prelude::*;
use gtk::gio::{self, BusType, DBusCallFlags, DBusConnection, DBusSignalFlags};
use gtk::glib::{self, Variant};
use std::cell::Cell;
use std::rc::Rc;

const MPRIS: &str = "org.mpris.MediaPlayer2";
const PLAYER: &str = "org.mpris.MediaPlayer2.Player";
const TIMEOUT_MS: i32 = 1000;

/// Pantau status musik; `on_change` dipanggil di main loop hanya saat status berubah.
pub fn watch(on_change: impl Fn(bool) + 'static) {
    glib::MainContext::default().spawn_local(async move {
        let conn = match gio::bus_get_future(BusType::Session).await {
            Ok(conn) => conn,
            Err(e) => return eprintln!("pet: session bus tidak tersedia, reaksi musik mati: {e}"),
        };
        let state = Rc::new(Watcher {
            conn: conn.clone(),
            playing: Cell::new(false),
            on_change: Box::new(on_change),
        });
        subscribe(&conn, &state);
        state.refresh().await;
    });
}

struct Watcher {
    conn: DBusConnection,
    /// Halaman mulai dengan anggapan tidak ada musik.
    playing: Cell<bool>,
    on_change: Box<dyn Fn(bool)>,
}

impl Watcher {
    async fn refresh(&self) {
        let now = any_playing(&self.conn).await;
        if self.playing.replace(now) != now {
            (self.on_change)(now);
        }
    }
}

/// Status berubah (PropertiesChanged) atau pemutar muncul/hilang (NameOwnerChanged): cek ulang.
/// Langganan memegang `state` selama koneksi hidup, yaitu sepanjang umur pet.
fn subscribe(conn: &DBusConnection, state: &Rc<Watcher>) {
    let refresh = {
        let state = Rc::clone(state);
        move |_: &DBusConnection, _: &str, _: &str, _: &str, _: &str, _: &Variant| {
            let state = Rc::clone(&state);
            glib::MainContext::default().spawn_local(async move { state.refresh().await });
        }
    };
    let path = "/org/mpris/MediaPlayer2";
    let props = "org.freedesktop.DBus.Properties";
    conn.signal_subscribe(
        None,
        Some(props),
        Some("PropertiesChanged"),
        Some(path),
        Some(PLAYER),
        DBusSignalFlags::NONE,
        refresh.clone(),
    );
    let bus = "org.freedesktop.DBus";
    let flags = DBusSignalFlags::MATCH_ARG0_NAMESPACE;
    conn.signal_subscribe(
        Some(bus),
        Some(bus),
        Some("NameOwnerChanged"),
        Some("/org/freedesktop/DBus"),
        Some(MPRIS),
        flags,
        refresh,
    );
}

async fn any_playing(conn: &DBusConnection) -> bool {
    for name in players(conn).await {
        if status(conn, &name).await.as_deref() == Some("Playing") {
            return true;
        }
    }
    false
}

async fn players(conn: &DBusConnection) -> Vec<String> {
    let reply = conn
        .call_future(
            Some("org.freedesktop.DBus"),
            "/org/freedesktop/DBus",
            "org.freedesktop.DBus",
            "ListNames",
            None,
            None,
            DBusCallFlags::NONE,
            TIMEOUT_MS,
        )
        .await;
    let names: Vec<String> = reply
        .ok()
        .and_then(|v| v.get::<(Vec<String>,)>())
        .map(|(n,)| n)
        .unwrap_or_default();
    names.into_iter().filter(|n| is_player(n)).collect()
}

fn is_player(name: &str) -> bool {
    name.strip_prefix(MPRIS)
        .is_some_and(|rest| rest.starts_with('.'))
}

async fn status(conn: &DBusConnection, name: &str) -> Option<String> {
    let args = (PLAYER, "PlaybackStatus").to_variant();
    let reply = conn
        .call_future(
            Some(name),
            "/org/mpris/MediaPlayer2",
            "org.freedesktop.DBus.Properties",
            "Get",
            Some(&args),
            None,
            DBusCallFlags::NONE,
            TIMEOUT_MS,
        )
        .await
        .ok()?;
    let (value,) = reply.get::<(Variant,)>()?;
    let value = if value.type_().is_variant() {
        value.as_variant()?
    } else {
        value
    };
    value.get::<String>()
}

#[cfg(test)]
mod tests {
    use super::is_player;

    #[test]
    fn only_mpris_players_count() {
        assert!(is_player("org.mpris.MediaPlayer2.spotify"));
        assert!(is_player("org.mpris.MediaPlayer2.firefox.instance_1_23"));
        assert!(!is_player("org.mpris.MediaPlayer2"));
        assert!(!is_player("org.mpris.MediaPlayer2x.fake"));
        assert!(!is_player("org.freedesktop.Notifications"));
    }
}
