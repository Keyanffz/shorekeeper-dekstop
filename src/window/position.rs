//! Geometri jendela pet di koordinat logis monitor. Tepi bawah jendela = telapak kaki.

use crate::config::{ASPECT, HEIGHT_MAX, HEIGHT_MIN};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Screen {
    pub w: i32,
    pub h: i32,
}

/// Posisi kiri-atas jendela berdiri dan tingginya. `y + h` selalu garis lantai.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Position {
    pub x: f64,
    pub y: f64,
    pub h: i32,
}

impl Position {
    pub fn width(&self) -> i32 {
        width(self.h)
    }
}

/// Pembulatan seperti `round()` Python supaya hasil sama dengan versi lama.
pub fn round(v: f64) -> i32 {
    v.round_ties_even() as i32
}

pub fn width(h: i32) -> i32 {
    round(f64::from(h) * ASPECT)
}

pub fn clamp_pos(x: f64, y: f64, h: i32, screen: Screen) -> (f64, f64) {
    let max_x = f64::from(screen.w - width(h));
    let max_y = f64::from(screen.h - h);
    (x.min(max_x).max(0.0), y.min(max_y).max(0.0))
}

/// Margin atas jendela. Saat duduk jendela turun sejauh `seat_offset`, lantai tetap di `y + h`.
pub fn window_top(y: f64, h: i32, seat_offset: f64) -> i32 {
    round(y + f64::from(h) * seat_offset)
}

/// Satu langkah zoom (`direction < 0` = membesar) dengan titik tengah bawah tetap.
pub fn zoomed(pos: Position, direction: f64, screen: Screen) -> Position {
    let h = f64::from(pos.h);
    let scaled = if direction < 0.0 { h * 1.1 } else { h / 1.1 };
    let nh = round(scaled).clamp(HEIGHT_MIN, HEIGHT_MAX);
    let nx = pos.x + f64::from((width(pos.h) - width(nh)).div_euclid(2));
    let (x, y) = clamp_pos(nx, pos.y + h - f64::from(nh), nh, screen);
    Position { x, y, h: nh }
}

#[cfg(test)]
mod tests {
    use super::*;

    const SCREEN: Screen = Screen { w: 1920, h: 1080 };

    #[test]
    fn zoom_keeps_feet_and_center() {
        let p = zoomed(
            Position {
                x: 1000.0,
                y: 600.0,
                h: 400,
            },
            -1.0,
            SCREEN,
        );
        assert_eq!(p.h, 440);
        assert_eq!(p.y + 440.0, 1000.0, "kaki tetap");
        let center = p.x + 440.0 * ASPECT / 2.0;
        assert!(
            (center - (1000.0 + 400.0 * ASPECT / 2.0)).abs() <= 1.0,
            "tengah tetap"
        );
    }

    #[test]
    fn zoom_respects_limits() {
        let big = Position {
            x: 0.0,
            y: 0.0,
            h: HEIGHT_MAX,
        };
        assert_eq!(zoomed(big, -1.0, SCREEN).h, HEIGHT_MAX);
        let small = Position {
            x: 0.0,
            y: 0.0,
            h: HEIGHT_MIN,
        };
        assert_eq!(zoomed(small, 1.0, SCREEN).h, HEIGHT_MIN);
    }

    #[test]
    fn clamp_keeps_window_on_screen() {
        assert_eq!(
            clamp_pos(5000.0, -50.0, 400, SCREEN),
            (f64::from(1920 - width(400)), 0.0)
        );
        let tall = Screen { w: 100, h: 100 };
        assert_eq!(
            clamp_pos(50.0, 50.0, 400, tall),
            (0.0, 0.0),
            "layar lebih kecil dari pet"
        );
    }

    #[test]
    fn seated_window_keeps_floor() {
        let y = 680.0;
        for offset in [0.0, 0.12, 0.38] {
            let top = window_top(y, 400, offset);
            assert!((f64::from(top) + 400.0 * (1.0 - offset) - 1080.0).abs() <= 0.5);
        }
        assert_eq!(
            window_top(y, 400, 0.0),
            680,
            "bangun kembali ke posisi berdiri"
        );
    }
}
