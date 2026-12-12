//! Lantai tempat pet berdiri: dasar layar dan atap jendela yang cukup tinggi.

use crate::window::position::Screen;

/// Jendela terlihat di koordinat monitor. `id` = alamat jendela Hyprland.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct WindowBox {
    pub id: u64,
    pub x: f64,
    pub top: f64,
    pub width: f64,
    pub fullscreen: bool,
}

/// Garis lantai horizontal. `window = None` berarti dasar layar.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Floor {
    pub y: f64,
    pub x0: f64,
    pub x1: f64,
    pub window: Option<u64>,
}

/// Dasar layar plus atap jendela yang muat untuk pet setinggi `h`.
pub fn floor_lines(screen: Screen, windows: &[WindowBox], h: i32) -> Vec<Floor> {
    let ground = Floor {
        y: f64::from(screen.h),
        x0: 0.0,
        x1: f64::from(screen.w),
        window: None,
    };
    let roofs = windows
        .iter()
        .filter(|w| !w.fullscreen && w.top - f64::from(h) >= 0.0)
        .map(|w| Floor {
            y: w.top,
            x0: w.x,
            x1: w.x + w.width,
            window: Some(w.id),
        });
    std::iter::once(ground).chain(roofs).collect()
}

fn under(line: &Floor, cx: f64) -> bool {
    line.x0 <= cx && cx <= line.x1
}

/// Lantai yang sedang dipijak kaki (toleransi 3 px).
pub fn support(lines: &[Floor], cx: f64, bottom: f64) -> Option<Floor> {
    lines
        .iter()
        .copied()
        .find(|l| under(l, cx) && (bottom - l.y).abs() <= 3.0)
}

/// Lantai teratas yang dilewati kaki saat jatuh dari `prev_bottom` ke `bottom`.
pub fn landing(lines: &[Floor], cx: f64, prev_bottom: f64, bottom: f64) -> Option<Floor> {
    lines
        .iter()
        .copied()
        .filter(|l| under(l, cx) && prev_bottom - 1.0 <= l.y && l.y <= bottom)
        .min_by(|a, b| a.y.total_cmp(&b.y))
}

/// Rentang titik tengah pet: di dasar layar badan tetap di layar, di atap jendela kaki tetap di atap.
pub fn walk_range(line: &Floor, width: i32) -> (f64, f64) {
    let w = f64::from(width);
    let margin = if line.window.is_none() {
        w / 2.0
    } else {
        w * 0.2
    };
    (line.x0 + margin, line.x1 - margin)
}

/// Lantai jendela yang sama dengan `previous` tetapi sudah bergeser.
pub fn moved_floor(lines: &[Floor], previous: &Floor) -> Option<Floor> {
    let id = previous.window?;
    lines
        .iter()
        .copied()
        .find(|l| l.window == Some(id) && l != previous)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn window(id: u64, x: f64, top: f64, width: f64) -> WindowBox {
        WindowBox {
            id,
            x,
            top,
            width,
            fullscreen: false,
        }
    }

    fn lines() -> Vec<Floor> {
        let tiled = window(1, 6.0, 58.0, 948.0);
        let floating = window(2, 600.0, 600.0, 500.0);
        floor_lines(Screen { w: 1920, h: 1080 }, &[tiled, floating], 400)
    }

    #[test]
    fn tall_windows_are_ignored() {
        let ids: Vec<_> = lines().iter().map(|l| l.window).collect();
        assert_eq!(ids, [None, Some(2)], "atap jendela tile terlalu tinggi");
        let full = WindowBox {
            fullscreen: true,
            ..window(3, 0.0, 700.0, 100.0)
        };
        assert_eq!(
            floor_lines(Screen { w: 10, h: 10 }, &[full], 1).len(),
            1,
            "fullscreen bukan lantai"
        );
    }

    #[test]
    fn support_and_landing() {
        let l = lines();
        assert_eq!(support(&l, 800.0, 600.0).and_then(|f| f.window), Some(2));
        assert!(support(&l, 300.0, 600.0).is_none());
        assert_eq!(
            support(&l, 300.0, 1080.0).map(|f| f.window),
            Some(None),
            "dasar layar"
        );
        assert_eq!(
            landing(&l, 800.0, 100.0, 650.0).and_then(|f| f.window),
            Some(2)
        );
        assert_eq!(
            landing(&l, 300.0, 100.0, 1100.0).map(|f| f.window),
            Some(None)
        );
        assert!(landing(&l, 300.0, 100.0, 500.0).is_none());
    }

    #[test]
    fn walk_range_margins() {
        let l = lines();
        assert_eq!(
            walk_range(&l[1], 272),
            (600.0 + 272.0 * 0.2, 1100.0 - 272.0 * 0.2)
        );
        assert_eq!(
            walk_range(&l[0], 272),
            (136.0, 1784.0),
            "seluruh badan tetap di layar"
        );
    }

    #[test]
    fn detects_moved_window() {
        let l = lines();
        let mut shifted = l.clone();
        shifted[1].y += 20.0;
        assert_eq!(moved_floor(&shifted, &l[1]).map(|f| f.y), Some(620.0));
        assert!(moved_floor(&l, &l[1]).is_none());
        assert!(
            moved_floor(&l, &l[0]).is_none(),
            "dasar layar tidak bergeser"
        );
    }
}
