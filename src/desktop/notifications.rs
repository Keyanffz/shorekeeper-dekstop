//! Notifikasi masuk = panggilan `Notify` di session bus. Koneksi khusus menjadi monitor D-Bus
//! (cara kerja `dbus-monitor`), jadi tidak ada proses anak.

use crate::channel::Sender;
use gtk::gio::{
    self, BusType, DBusCallFlags, DBusConnection, DBusConnectionFlags, DBusMessage, DBusMessageType,
};
use gtk::glib::{self, ToVariant};

const RULE: &str = "type='method_call',interface='org.freedesktop.Notifications',member='Notify'";

/// Kirim `()` ke `notify` setiap ada notifikasi baru. Gagal = reaksi notifikasi mati, pet tetap jalan.
pub fn watch(notify: Sender<()>) {
    glib::MainContext::default().spawn_local(async move {
        if let Err(e) = start(notify).await {
            eprintln!("pet: pemantau notifikasi tidak aktif: {e}");
        }
    });
}

async fn start(notify: Sender<()>) -> Result<(), glib::Error> {
    let address = gio::dbus_address_get_for_bus_sync(BusType::Session, gio::Cancellable::NONE)?;
    let flags =
        DBusConnectionFlags::AUTHENTICATION_CLIENT | DBusConnectionFlags::MESSAGE_BUS_CONNECTION;
    let conn = DBusConnection::for_address_future(&address, flags, None).await?;
    // Berjalan di thread GDBus: hanya memakai Sender yang aman lintas thread.
    conn.add_filter(move |_, msg, incoming| filter(&notify, msg, incoming));
    let args = (vec![RULE], 0u32).to_variant();
    conn.call_future(
        Some("org.freedesktop.DBus"),
        "/org/freedesktop/DBus",
        "org.freedesktop.DBus.Monitoring",
        "BecomeMonitor",
        Some(&args),
        None,
        DBusCallFlags::NONE,
        -1,
    )
    .await?;
    // Tugas ini (dan koneksinya) hidup selama main loop berjalan.
    std::future::pending::<()>().await;
    drop(conn);
    Ok(())
}

/// Panggilan yang terlihat sebagai monitor tidak boleh diproses GDBus (monitor dilarang membalas).
fn filter(notify: &Sender<()>, msg: &DBusMessage, incoming: bool) -> Option<DBusMessage> {
    if !incoming || msg.message_type() != DBusMessageType::MethodCall {
        return Some(msg.clone());
    }
    if is_notify(msg.interface().as_deref(), msg.member().as_deref()) {
        notify.send(());
    }
    None
}

fn is_notify(interface: Option<&str>, member: Option<&str>) -> bool {
    interface == Some("org.freedesktop.Notifications") && member == Some("Notify")
}

#[cfg(test)]
mod tests {
    use super::is_notify;

    #[test]
    fn only_notify_calls_count() {
        assert!(is_notify(
            Some("org.freedesktop.Notifications"),
            Some("Notify")
        ));
        assert!(!is_notify(
            Some("org.freedesktop.Notifications"),
            Some("CloseNotification")
        ));
        assert!(!is_notify(None, Some("Notify")));
    }
}
