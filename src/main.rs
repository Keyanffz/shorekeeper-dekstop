//! Desktop pet 3D Shorekeeper untuk Hyprland.
//!
//! shorekeeper-pet                         nyalakan; kalau sudah nyala, sembunyikan (SUPER+P)
//! shorekeeper-pet --fps                   sama, plus catat FPS halaman tiap detik ke konsol
//! shorekeeper-pet --snapshot out.png [tinggi] [tudung 1/0]   simpan render canvas pet ke PNG

mod app;
mod audio;
mod channel;
mod config;
mod desktop;
mod instance;
mod movement;
mod random;
mod settings;
mod web;
mod window;

use app::Mode;
use std::path::PathBuf;
use std::process::ExitCode;

const USAGE: &str = "pemakaian: shorekeeper-pet [--fps | --snapshot out.png [tinggi] [tudung 1/0]]";

fn parse(args: &[String]) -> Result<Mode, String> {
    match args {
        [] => Ok(Mode::Toggle { fps: false }),
        [flag] if flag == "--fps" => Ok(Mode::Toggle { fps: true }),
        [flag, out, rest @ ..] if flag == "--snapshot" && rest.len() <= 2 => {
            let height = match rest.first() {
                Some(h) => h.parse().map_err(|_| format!("tinggi tidak valid: {h}"))?,
                None => 900,
            };
            let height = height.clamp(config::HEIGHT_MIN, 2000);
            let veil = rest.get(1).is_none_or(|v| v != "0");
            Ok(Mode::Snapshot {
                out: PathBuf::from(out),
                height,
                veil,
            })
        }
        _ => Err(USAGE.into()),
    }
}

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let mode = match parse(&args) {
        Ok(mode) => mode,
        Err(message) => {
            eprintln!("{message}");
            return ExitCode::from(2);
        }
    };
    match app::run(mode) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("pet: {e}");
            ExitCode::FAILURE
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn args(list: &[&str]) -> Vec<String> {
        list.iter().map(|s| s.to_string()).collect()
    }

    #[test]
    fn parses_command_line() {
        assert!(matches!(parse(&[]), Ok(Mode::Toggle { fps: false })));
        assert!(matches!(
            parse(&args(&["--fps"])),
            Ok(Mode::Toggle { fps: true })
        ));
        assert!(matches!(
            parse(&args(&["--snapshot", "a.png"])),
            Ok(Mode::Snapshot {
                height: 900,
                veil: true,
                ..
            })
        ));
        assert!(matches!(
            parse(&args(&["--snapshot", "a.png", "600", "0"])),
            Ok(Mode::Snapshot {
                height: 600,
                veil: false,
                ..
            })
        ));
        assert!(parse(&args(&["--snapshot", "a.png", "x"])).is_err());
        assert!(parse(&args(&["--cek"])).is_err());
    }
}
