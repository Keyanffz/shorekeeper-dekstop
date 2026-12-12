//! Satu pet saja. Menjalankan pet lagi saat sudah tampil = menyembunyikannya.

use std::fs::{self, File, OpenOptions, TryLockError};
use std::io;
use std::path::Path;
use std::thread;
use std::time::{Duration, Instant};

/// Nama yang dicari di `/proc/<pid>/cmdline` untuk memastikan pid milik pet.
pub const MARKER: &str = "shorekeeper-pet";

/// pid pet yang sedang tampil menurut pidfile, kalau prosesnya masih hidup dan memang pet.
pub fn running_pid(pid_path: &Path, marker: &str) -> Option<i32> {
    let pid: i32 = fs::read_to_string(pid_path).ok()?.trim().parse().ok()?;
    let cmdline = fs::read(format!("/proc/{pid}/cmdline")).ok()?;
    String::from_utf8_lossy(&cmdline)
        .contains(marker)
        .then_some(pid)
}

/// Kunci yang dipegang selama pet hidup. `None` = jangan jalan: pet lain sedang tampil (lalu `hide`
/// dipanggil dengan pid-nya) atau pet lama tidak selesai menutup dalam `wait`.
pub fn acquire(
    lock_path: &Path,
    pid_path: &Path,
    marker: &str,
    wait: Duration,
    hide: impl Fn(i32),
) -> io::Result<Option<File>> {
    let lock = OpenOptions::new()
        .create(true)
        .truncate(true)
        .write(true)
        .open(lock_path)?;
    let deadline = Instant::now() + wait;
    loop {
        match lock.try_lock() {
            Ok(()) => return Ok(Some(lock)),
            Err(TryLockError::WouldBlock) => {}
            Err(TryLockError::Error(e)) => return Err(e),
        }
        let pid = running_pid(pid_path, marker);
        if let Some(pid) = pid {
            hide(pid);
        }
        if pid.is_some() || Instant::now() >= deadline {
            return Ok(None);
        }
        // Pet lama sedang memudar (pidfile sudah dilepas): tunggu, lalu tampil.
        thread::sleep(Duration::from_millis(50));
    }
}

/// Minta pet lain menutup diri dengan SIGTERM.
pub fn terminate(pid: i32) {
    // SAFETY: kill() hanya mengirim sinyal; pid berasal dari pidfile yang sudah dicek cmdline-nya.
    unsafe {
        libc::kill(pid, libc::SIGTERM);
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::RefCell;

    fn exe_marker() -> String {
        let exe = std::env::current_exe().expect("exe");
        exe.file_name()
            .expect("nama")
            .to_string_lossy()
            .into_owned()
    }

    #[test]
    fn one_instance_and_toggle_behaviour() {
        let dir = std::env::temp_dir().join(format!("shorekeeper-instance-{}", std::process::id()));
        fs::create_dir_all(&dir).expect("folder");
        let (lock, pid) = (dir.join("l"), dir.join("p"));
        let _ = fs::remove_file(&pid);
        let marker = exe_marker();
        let first = acquire(&lock, &pid, &marker, Duration::ZERO, |_| {}).expect("io");
        assert!(first.is_some(), "kunci bebas: boleh jalan");

        let start = Instant::now();
        let second = acquire(&lock, &pid, &marker, Duration::from_millis(200), |_| {}).expect("io");
        assert!(
            second.is_none() && start.elapsed() >= Duration::from_millis(200),
            "tunggu lalu menyerah"
        );

        fs::write(&pid, std::process::id().to_string()).expect("pid");
        let hidden = RefCell::new(Vec::new());
        let third = acquire(&lock, &pid, &marker, Duration::from_secs(3), |p| {
            hidden.borrow_mut().push(p)
        })
        .expect("io");
        assert!(third.is_none(), "tidak membuat pet kedua");
        assert_eq!(
            *hidden.borrow(),
            [std::process::id() as i32],
            "pet yang tampil disembunyikan"
        );

        drop(first);
        assert!(
            acquire(&lock, &pid, &marker, Duration::ZERO, |_| {})
                .expect("io")
                .is_some(),
            "setelah keluar: boleh jalan"
        );
    }

    #[test]
    fn stale_or_foreign_pid_is_ignored() {
        let dir = std::env::temp_dir().join(format!("shorekeeper-pid-{}", std::process::id()));
        fs::create_dir_all(&dir).expect("folder");
        let pid = dir.join("p");
        fs::write(&pid, "1").expect("pid");
        assert_eq!(
            running_pid(&pid, "shorekeeper-pet-tidak-ada"),
            None,
            "pid 1 bukan pet"
        );
        fs::write(&pid, "bukan angka").expect("pid");
        assert_eq!(running_pid(&pid, MARKER), None);
        assert_eq!(running_pid(&dir.join("tidak-ada"), MARKER), None);
    }
}
