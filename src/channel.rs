//! Kirim pesan dari thread lain ke main loop GTK tanpa polling: mpsc untuk datanya,
//! satu byte di socketpair untuk membangunkan main loop.

use gtk::glib;
use std::io::{Read, Write};
use std::os::fd::AsRawFd;
use std::os::unix::net::UnixStream;
use std::sync::Arc;
use std::sync::mpsc;

pub struct Sender<T> {
    tx: mpsc::Sender<T>,
    wake: Arc<UnixStream>,
}

impl<T> Clone for Sender<T> {
    fn clone(&self) -> Self {
        Self {
            tx: self.tx.clone(),
            wake: Arc::clone(&self.wake),
        }
    }
}

impl<T> Sender<T> {
    /// `false` kalau main loop sudah berhenti mendengarkan.
    pub fn send(&self, value: T) -> bool {
        if self.tx.send(value).is_err() {
            return false;
        }
        // Buffer penuh berarti main loop memang akan bangun; byte tambahan tidak perlu.
        let _ = (&*self.wake).write(&[1]);
        true
    }
}

/// Buat kanal yang `on_message`-nya dijalankan di main loop GTK thread pemanggil.
pub fn channel<T: 'static>(mut on_message: impl FnMut(T) + 'static) -> std::io::Result<Sender<T>> {
    let (tx, rx) = mpsc::channel();
    let (mut reader, writer) = UnixStream::pair()?;
    reader.set_nonblocking(true)?;
    writer.set_nonblocking(true)?;
    let fd = reader.as_raw_fd();
    glib::source::unix_fd_add_local(fd, glib::IOCondition::IN, move |_, _| {
        let mut buf = [0u8; 64];
        while matches!(reader.read(&mut buf), Ok(n) if n > 0) {}
        while let Ok(value) = rx.try_recv() {
            on_message(value);
        }
        glib::ControlFlow::Continue
    });
    Ok(Sender {
        tx,
        wake: Arc::new(writer),
    })
}
