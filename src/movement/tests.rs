use super::floor::{Floor, WindowBox, floor_lines};
use super::*;
use crate::window::position::Screen;

const SCREEN: Screen = Screen { w: 1920, h: 1080 };

fn ground() -> Vec<Floor> {
    floor_lines(SCREEN, &[], 400)
}

fn roof(top: f64) -> Vec<Floor> {
    let w = WindowBox {
        id: 9,
        x: 600.0,
        top,
        width: 500.0,
        fullscreen: false,
    };
    floor_lines(SCREEN, &[w], 400)
}

fn run(
    m: &mut Motion,
    pos: &mut Position,
    lines: &[Floor],
    seconds: f64,
    hz: f64,
    rng: &mut Rng,
) -> Vec<Outcome> {
    (0..(seconds * hz) as usize)
        .map(|_| m.tick(pos, lines, 1.0 / hz, rng))
        .collect()
}

#[test]
fn falls_and_lands_on_the_ground() {
    let (mut m, mut rng) = (Motion::new(true), Rng::new(3));
    let mut pos = Position {
        x: 100.0,
        y: 0.0,
        h: 400,
    };
    let out = run(&mut m, &mut pos, &ground(), 2.0, 60.0, &mut rng);
    assert_eq!(
        out[0].mode,
        Some((Mode::Fall, 0)),
        "tanpa lantai langsung jatuh"
    );
    let landed: Vec<_> = out.iter().filter_map(|o| o.landed).collect();
    assert_eq!(landed.len(), 1);
    assert!((0.16..=1.0).contains(&landed[0]));
    assert_eq!(pos.y + 400.0, 1080.0, "kaki tepat di dasar layar");
    assert_eq!(m.mode, Mode::Idle);
}

#[test]
fn landing_time_matches_across_refresh_rates() {
    let frames = |hz: f64| {
        let (mut m, mut rng) = (Motion::new(true), Rng::new(3));
        let mut pos = Position {
            x: 100.0,
            y: 0.0,
            h: 400,
        };
        let out = run(&mut m, &mut pos, &ground(), 2.0, hz, &mut rng);
        out.iter()
            .position(|o| o.landed.is_some())
            .map(|i| i as f64 / hz)
    };
    let (slow, fast) = (frames(60.0).unwrap_or(0.0), frames(144.0).unwrap_or(0.0));
    assert!(
        slow > 0.0 && (slow - fast).abs() < 0.03,
        "60 Hz {slow} vs 144 Hz {fast}"
    );
}

#[test]
fn lands_on_a_window_roof_and_follows_it() {
    let (mut m, mut rng) = (Motion::new(true), Rng::new(3));
    let mut pos = Position {
        x: 700.0,
        y: 0.0,
        h: 400,
    };
    run(&mut m, &mut pos, &roof(600.0), 1.0, 60.0, &mut rng);
    assert_eq!(pos.y + 400.0, 600.0, "berdiri di atap");
    let out = m.tick(&mut pos, &roof(650.0), 1.0 / 60.0, &mut rng);
    assert!(
        out.place && pos.y + 400.0 == 650.0,
        "ikut turun bersama jendela"
    );
    run(&mut m, &mut pos, &ground(), 1.0, 60.0, &mut rng);
    assert_eq!(
        pos.y + 400.0,
        1080.0,
        "jendela ditutup: jatuh ke dasar layar"
    );
}

#[test]
fn walks_within_the_screen() {
    let (mut m, mut rng) = (Motion::new(false), Rng::new(11));
    let mut pos = Position {
        x: 1700.0,
        y: 680.0,
        h: 400,
    };
    let mut walks = 0;
    for out in run(&mut m, &mut pos, &ground(), 120.0, 60.0, &mut rng) {
        walks += usize::from(matches!(out.mode, Some((Mode::Walk, _))));
        assert!(
            pos.x >= 0.0 && pos.x + f64::from(pos.width()) <= 1920.0,
            "tidak keluar layar"
        );
    }
    assert!(walks >= 2, "jalan beberapa kali dalam dua menit");
}

#[test]
fn stay_mode_never_walks() {
    let (mut m, mut rng) = (Motion::new(true), Rng::new(5));
    let mut pos = Position {
        x: 500.0,
        y: 680.0,
        h: 400,
    };
    let out = run(&mut m, &mut pos, &ground(), 60.0, 30.0, &mut rng);
    assert!(out.iter().all(|o| o.mode.is_none()));
    assert_eq!(pos.x, 500.0);
    let hop = m.hop(400, true);
    assert_eq!(hop.mode, None, "tetap di tempat: tidak melompat");
}

#[test]
fn seated_pet_waits_and_hops_after_standing() {
    let (mut m, mut rng) = (Motion::new(false), Rng::new(5));
    let mut pos = Position {
        x: 500.0,
        y: 680.0,
        h: 400,
    };
    m.seat(0.38, 400, true);
    let out = run(&mut m, &mut pos, &ground(), 60.0, 30.0, &mut rng);
    assert!(out.iter().all(|o| o.mode.is_none()), "duduk: tidak jalan");
    assert_eq!(m.notify(400, true), Outcome::default(), "lompat ditunda");
    assert_eq!(
        m.seat(0.0, 400, true).mode,
        Some((Mode::Fall, 0)),
        "berdiri lalu melompat"
    );
}

#[test]
fn notification_hop_rises_then_lands() {
    let (mut m, mut rng) = (Motion::new(false), Rng::new(5));
    let mut pos = Position {
        x: 500.0,
        y: 680.0,
        h: 400,
    };
    m.tick(&mut pos, &ground(), 0.1, &mut rng);
    assert_eq!(m.notify(400, true).mode, Some((Mode::Fall, 0)));
    let mut top = pos.y;
    for _ in 0..90 {
        m.tick(&mut pos, &ground(), 1.0 / 60.0, &mut rng);
        top = top.min(pos.y);
    }
    assert!(
        (680.0 - top - 100.0).abs() < 5.0,
        "puncak lompatan 0,25 × tinggi"
    );
    assert_eq!(pos.y, 680.0);
    assert_eq!(
        m.hop(400, false).mode,
        None,
        "dijeda atau diseret: tidak melompat"
    );
}

#[test]
fn grabbing_and_cues_stop_walking() {
    let (mut m, mut rng) = (Motion::new(false), Rng::new(2));
    let mut pos = Position {
        x: 900.0,
        y: 680.0,
        h: 400,
    };
    while m.mode != Mode::Walk {
        m.tick(&mut pos, &ground(), 0.1, &mut rng);
    }
    assert_eq!(m.hold_for_cue(&mut rng, 4.0).mode, Some((Mode::Idle, 0)));
    assert!(m.wait >= 4.0);
    assert!(m.grab(&mut rng).save);
    assert_eq!(m.set_stay(true, &mut rng), Outcome::default(), "sudah diam");
}
