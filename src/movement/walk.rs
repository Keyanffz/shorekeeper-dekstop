//! Memilih tujuan jalan dan menghitung kecepatan dengan percepatan serta rem.

use crate::random::Rng;

/// (arah, tujuan titik tengah) jalan berikutnya, atau `None` kalau lantainya terlalu sempit.
pub fn choose_walk(cx: f64, lo: f64, hi: f64, rng: &mut Rng) -> Option<(i8, f64)> {
    if hi - lo < 40.0 {
        return None;
    }
    let mut dir = rng.sign();
    if (dir > 0 && hi - cx < 40.0) || (dir < 0 && cx - lo < 40.0) {
        dir = -dir;
    }
    let target = cx + f64::from(dir) * rng.uniform(80.0, 400.0);
    Some((dir, target.clamp(lo, hi)))
}

/// Kecepatan baru dan jarak tempuh satu frame. Rem sebelum tujuan supaya kaki dan jendela berhenti bersama.
pub fn walk_step(speed: f64, cruise: f64, remaining: f64, dt: f64) -> (f64, f64) {
    let accel = cruise / 0.28;
    let speed = cruise
        .min(speed + accel * dt)
        .min((2.0 * accel * remaining).sqrt());
    (speed, remaining.min(speed * dt))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn turns_back_at_the_edge() {
        let mut rng = Rng::new(1);
        for _ in 0..50 {
            let (dir, target) = choose_walk(1800.0, 136.0, 1784.0, &mut rng).expect("lantai lebar");
            assert!(dir == -1 && (136.0..1800.0).contains(&target));
        }
        assert!(
            choose_walk(500.0, 480.0, 510.0, &mut rng).is_none(),
            "lantai terlalu sempit"
        );
    }

    #[test]
    fn accelerates_and_brakes_at_any_refresh_rate() {
        for hz in [30.0, 60.0, 120.0, 144.0] {
            let (mut speed, mut remaining, mut speeds) = (0.0, 160.0, Vec::new());
            for _ in 0..(2.0 * hz) as usize {
                let (s, d) = walk_step(speed, 120.0, remaining, 1.0 / hz);
                speed = s;
                speeds.push(s);
                remaining -= d;
                if remaining == 0.0 {
                    break;
                }
            }
            let max = speeds.iter().copied().fold(0.0, f64::max);
            assert_eq!(remaining, 0.0, "{hz} Hz sampai tujuan");
            assert!(speeds[0] < 20.0 && speeds[speeds.len() - 1] < 20.0 && max == 120.0);
        }
    }
}
