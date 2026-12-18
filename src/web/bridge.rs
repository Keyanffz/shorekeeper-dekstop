use crate::desktop::activity::Cue;
use crate::movement::Mode;
use serde::Deserialize;

#[derive(Debug, Deserialize, PartialEq)]
#[serde(tag = "type", rename_all = "lowercase")]
pub enum Message {
    Drag {
        on: bool,
    },
    Zoom {
        dir: f64,
    },
    Veil {
        on: bool,
    },
    Audio {
        pcm: String,
        rate: u32,
    },
    Voice {
        name: String,
        #[serde(default = "full")]
        vol: f64,
    },
    Mask {
        rects: Vec<f64>,
    },
    Seat {
        offset: f64,
    },
    Gait {
        mps: f64,
        #[serde(rename = "viewH")]
        view_h: f64,
    },
    Touch,
    Snapshot {
        png: String,
    },
    Sleep {
        on: bool,
    },
}

fn full() -> f64 {
    1.0
}

pub fn parse(json: &str) -> Result<Message, serde_json::Error> {
    serde_json::from_str(json)
}

#[derive(Debug, Clone, PartialEq)]
pub enum Call {
    Input,
    Pause(bool),
    Motion(Mode, i8),
    Land(f64),
    Moved { dx: i32, dy: i32, pace: f64 },
    Activity(Cue),
    Stay(bool),
    Gestures(bool),
    Perform(&'static str),
    Sound { on: bool, feedback: bool },
    Talk(bool),
    Speech(Vec<u8>),
    Mic(&'static str),
    Level(u8),
    Timer(u64, bool),
    Chat(bool),
    Music(bool),
    Battery(bool),
    Notify,
    Snapshot,
    Bye,
    Fps,
}

impl Call {
    pub fn script(&self) -> String {
        match self {
            Call::Input => "window.pet?.input()".into(),
            Call::Pause(on) => format!("window.pet?.pause({on})"),
            Call::Motion(mode, dir) => format!("window.pet?.motion(\"{}\", {dir})", mode.as_str()),
            Call::Land(strength) => format!("window.pet?.land({strength:.3})"),
            Call::Moved { dx, dy, pace } => format!("window.pet?.moved({dx}, {dy}, {pace:.3})"),
            Call::Activity(cue) => format!("window.pet?.activity(\"{}\")", cue.as_str()),
            Call::Gestures(on) => format!("window.pet?.gestures({on})"),
            Call::Perform(kind) => format!("window.pet?.perform({kind:?})"),
            Call::Stay(on) => format!("window.pet?.stay({on})"),
            Call::Sound { on, feedback } => format!("window.pet?.sound({on}, {feedback})"),
            Call::Chat(alarm) => format!("window.pet?.chat({alarm})"),
            Call::Timer(seconds, paused) => format!("window.pet?.timer({seconds}, {paused})"),
            Call::Level(n) => format!("window.pet?.level({n})"),
            Call::Mic(state) => format!("window.pet?.mic({state:?})"),
            Call::Speech(levels) => format!("window.pet?.speech({levels:?})"),
            Call::Talk(on) => format!("window.pet?.talk({on})"),
            Call::Music(on) => format!("window.pet?.music({on})"),
            Call::Battery(low) => format!("window.pet?.battery({low})"),
            Call::Notify => "window.pet?.notify()".into(),
            Call::Snapshot => "window.pet?.snapshot()".into(),
            Call::Bye => "window.pet?.bye()".into(),
            Call::Fps => "window.pet?.fps()".into(),
        }
    }
}

pub fn mask_rects(values: &[f64]) -> Vec<[i32; 4]> {
    values
        .as_chunks::<4>()
        .0
        .iter()
        .map(|r| r.map(crate::window::position::round))
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_every_message_type() {
        assert_eq!(
            parse(r#"{"type":"drag","on":true}"#).ok(),
            Some(Message::Drag { on: true })
        );
        assert_eq!(
            parse(r#"{"type":"zoom","dir":-1}"#).ok(),
            Some(Message::Zoom { dir: -1.0 })
        );
        assert_eq!(
            parse(r#"{"type":"voice","name":"pipi"}"#).ok(),
            Some(Message::Voice {
                name: "pipi".into(),
                vol: 1.0
            })
        );
        assert_eq!(
            parse(r#"{"type":"gait","mps":0.34,"viewH":1.76}"#).ok(),
            Some(Message::Gait {
                mps: 0.34,
                view_h: 1.76
            })
        );
        assert_eq!(parse(r#"{"type":"touch"}"#).ok(), Some(Message::Touch));
        assert_eq!(
            parse(r#"{"type":"seat","offset":0.38}"#).ok(),
            Some(Message::Seat { offset: 0.38 })
        );
        assert!(matches!(
            parse(r#"{"type":"audio","rate":24000,"pcm":"AAA="}"#),
            Ok(Message::Audio { rate: 24000, .. })
        ));
        assert!(matches!(
            parse(r#"{"type":"mask","rects":[0,0,4,4]}"#),
            Ok(Message::Mask { .. })
        ));
    }

    #[test]
    fn rejects_unknown_or_broken_messages() {
        assert!(parse(r#"{"type":"hapus","path":"/"}"#).is_err());
        assert!(parse(r#"{"type":"drag"}"#).is_err());
        assert!(parse("bukan json").is_err());
    }

    #[test]
    fn formats_page_calls() {
        assert_eq!(
            Call::Motion(Mode::Walk, -1).script(),
            r#"window.pet?.motion("walk", -1)"#
        );
        assert_eq!(
            Call::Moved {
                dx: 3,
                dy: -2,
                pace: 0.51234
            }
            .script(),
            "window.pet?.moved(3, -2, 0.512)"
        );
        assert_eq!(Call::Land(0.5).script(), "window.pet?.land(0.500)");
        assert_eq!(
            Call::Activity(Cue::Reading).script(),
            r#"window.pet?.activity("reading")"#
        );
        assert_eq!(
            Call::Sound {
                on: false,
                feedback: false
            }
            .script(),
            "window.pet?.sound(false, false)"
        );
        assert_eq!(Call::Chat(true).script(), "window.pet?.chat(true)");
        assert_eq!(
            Call::Speech(vec![0, 255]).script(),
            "window.pet?.speech([0, 255])"
        );
        assert_eq!(
            Call::Timer(120, false).script(),
            "window.pet?.timer(120, false)"
        );
        assert_eq!(
            Call::Perform("bow").script(),
            r#"window.pet?.perform("bow")"#
        );
        assert_eq!(
            Call::Gestures(false).script(),
            "window.pet?.gestures(false)"
        );
        assert_eq!(Call::Input.script(), "window.pet?.input()");
    }

    #[test]
    fn mask_groups_of_four() {
        assert_eq!(mask_rects(&[0.0, 4.4, 8.6, 2.0, 1.0]), [[0, 4, 9, 2]]);
        assert!(mask_rects(&[]).is_empty());
    }

    #[test]
    fn every_call_has_a_method_in_the_page() {
        let page = include_str!("../../web/core/bridge.js");
        let calls = [
            Call::Input,
            Call::Pause(true),
            Call::Motion(Mode::Idle, 0),
            Call::Land(1.0),
            Call::Moved {
                dx: 0,
                dy: 0,
                pace: 0.0,
            },
            Call::Activity(Cue::Game),
            Call::Stay(true),
            Call::Gestures(false),
            Call::Perform("butterfly"),
            Call::Sound {
                on: true,
                feedback: true,
            },
            Call::Mic("listening"),
            Call::Level(4),
            Call::Timer(123, true),
            Call::Talk(true),
            Call::Speech(vec![0, 255]),
            Call::Chat(false),
            Call::Music(true),
            Call::Battery(true),
            Call::Notify,
            Call::Snapshot,
            Call::Bye,
            Call::Fps,
        ];
        for call in calls {
            let script = call.script();
            let name = script
                .strip_prefix("window.pet?.")
                .and_then(|s| s.split('(').next());
            let name = name.unwrap_or_default();
            let defined =
                page.contains(&format!("  {name}(")) || page.contains(&format!("  {name}:"));
            assert!(defined, "window.pet.{name} tidak ada di web/core/bridge.js");
        }
    }
}
