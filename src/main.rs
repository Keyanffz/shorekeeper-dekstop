mod app;
mod assistant;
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

const USAGE: &str = "pemakaian: shorekeeper-pet [--fps | --snapshot out.png [tinggi] [tudung 1/0] [butterfly|dance|bow|stretch]]";

fn parse(args: &[String]) -> Result<Mode, String> {
    match args {
        [] => Ok(Mode::Toggle { fps: false }),
        [flag] if flag == "--fps" => Ok(Mode::Toggle { fps: true }),
        [flag, out, rest @ ..] if flag == "--snapshot" && rest.len() <= 3 => {
            let height = match rest.first() {
                Some(h) => h.parse().map_err(|_| format!("tinggi tidak valid: {h}"))?,
                None => 900,
            };
            let height = height.clamp(config::HEIGHT_MIN, 2000);
            let veil = rest.get(1).is_none_or(|v| v != "0");
            let pose = rest
                .get(2)
                .map(|key| {
                    ["butterfly", "dance", "bow", "stretch"]
                        .into_iter()
                        .find(|kind| kind == key)
                        .ok_or_else(|| USAGE.to_owned())
                })
                .transpose()?;
            Ok(Mode::Snapshot {
                out: PathBuf::from(out),
                height,
                veil,
                pose,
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
mod cli_tests;
