use super::Action;
use std::time::Duration;

fn digit(word: &str) -> Option<u64> {
    [
        "nol", "satu", "dua", "tiga", "empat", "lima", "enam", "tujuh", "delapan", "sembilan",
    ]
    .iter()
    .position(|d| word.eq_ignore_ascii_case(d))
    .map(|n| n as u64)
}

fn amount(words: &[&str]) -> Option<(u64, usize)> {
    let first = words.first()?.to_ascii_lowercase();
    match first.as_str() {
        "sepuluh" => return Some((10, 1)),
        "sebelas" => return Some((11, 1)),
        _ => {}
    }
    if let Ok(n) = first.parse() {
        return Some((n, 1));
    }
    let n = digit(&first)?;
    match words.get(1).map(|w| w.to_ascii_lowercase()).as_deref() {
        Some("belas") if n >= 2 => Some((10 + n, 2)),
        Some("puluh") if n >= 2 => match words.get(2).and_then(|w| digit(w)) {
            Some(extra) => Some((10 * n + extra, 3)),
            None => Some((10 * n, 2)),
        },
        _ => Some((n, 1)),
    }
}

fn component(words: &[&str]) -> Option<(u64, usize)> {
    let first = words.first()?.to_ascii_lowercase();
    match first.as_str() {
        "sejam" => return Some((3600, 1)),
        "semenit" => return Some((60, 1)),
        "seperempat" if words.get(1)?.eq_ignore_ascii_case("jam") => return Some((900, 2)),
        "setengah" if words.get(1)?.eq_ignore_ascii_case("jam") => return Some((1800, 2)),
        _ => {}
    }
    let (n, count) = amount(words)?;
    let unit = words.get(count).map(|s| s.to_ascii_lowercase());
    let factor = match unit.as_deref() {
        Some("detik") => 1,
        Some("menit") => 60,
        Some("jam") => 3600,
        _ => return None,
    };
    Some((n.saturating_mul(factor), count + 1))
}

fn duration(words: &[&str]) -> Option<(u64, usize)> {
    if let [single] = words
        && let Ok(minutes) = single.parse::<u64>()
    {
        return Some((minutes.saturating_mul(60), 1));
    }
    let (mut seconds, mut used) = component(words)?;
    while let Some(next) = words.get(used) {
        if next.eq_ignore_ascii_case("setengah")
            && (words[used - 1].eq_ignore_ascii_case("jam")
                || words[used - 1].eq_ignore_ascii_case("sejam"))
            && !words
                .get(used + 1)
                .is_some_and(|w| w.eq_ignore_ascii_case("jam"))
        {
            seconds = seconds.saturating_add(1800);
            used += 1;
            continue;
        }
        let start = used + usize::from(next.eq_ignore_ascii_case("dan"));
        let Some((extra, count)) = component(&words[start..]) else {
            break;
        };
        seconds = seconds.saturating_add(extra);
        used = start + count;
    }
    Some((seconds, used))
}

pub(super) fn adjustment(input: &str) -> Option<Action> {
    let mut parts = input.split_whitespace();
    let sign = match parts.next()? {
        "tambah" | "tambahkan" | "perpanjang" => 1,
        "kurangi" | "kurangin" | "potong" => -1,
        _ => return None,
    };
    let mut words: Vec<_> = parts.collect();
    let explicit = matches!(words.first(), Some(&"timer" | &"waktu" | &"fokus"));
    if explicit {
        words.remove(0);
    }
    if words.last() == Some(&"lagi") {
        words.pop();
    }
    if let Some((seconds, used)) = duration(&words)
        && used == words.len()
        && (explicit || used > 1 || words[0].parse::<u64>().is_err())
    {
        return Some(if (1..=86400).contains(&seconds) {
            Action::Adjust(sign * seconds as i64)
        } else {
            Action::Reply("Pilih durasi antara 1 detik dan 24 jam.".into())
        });
    }
    explicit.then(|| {
        Action::Reply(
            "Sebutkan durasinya, misalnya ‘tambah 5 menit’ atau ‘kurangi 30 detik’.".into(),
        )
    })
}

pub(super) fn timer(input: &str) -> Action {
    let mut parts = input.split_whitespace();
    let command = parts.next().unwrap_or_default().to_ascii_lowercase();
    let reminder = matches!(command.as_str(), "ingatkan" | "ingetin");
    let mut words: Vec<_> = parts.collect();
    if reminder && words.first().is_some_and(|w| w.eq_ignore_ascii_case("aku")) {
        words.remove(0);
    }
    if words
        .first()
        .is_some_and(|w| w.eq_ignore_ascii_case("selama"))
    {
        words.remove(0);
    }
    let candidates = if reminder { words.len() } else { 1 };
    let Some((at, seconds, len)) = (0..candidates)
        .find_map(|i| duration(&words[i..]).map(|(n, len)| (i, n, len)))
        .filter(|(_, n, _)| (1..=86400).contains(n))
    else {
        return Action::Reply(
            "Pilih durasi 1 detik sampai 24 jam. Contohnya ‘ingatkan lima menit lagi minum air’."
                .into(),
        );
    };
    let mut end = at + len;
    if words
        .get(end)
        .is_some_and(|w| w.eq_ignore_ascii_case("lagi"))
    {
        end += 1;
    }
    words.drain(at..end);
    let mut message = words.join(" ");
    if message.is_empty() {
        message = if command == "fokus" {
            "Sesi fokus selesai. Istirahat sebentar, ya."
        } else {
            "Waktunya sudah habis."
        }
        .into();
    }
    Action::Start(Duration::from_secs(seconds), message)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn compound_reminder_keeps_message() {
        for input in [
            "ingatkan aku Baca Bab 2 satu jam setengah lagi",
            "ingatkan sejam dan tiga puluh menit Baca Bab 2",
            "ingetin aku Baca Bab 2 1 jam 30 menit lagi",
            "ingatkan sejam setengah Baca Bab 2",
        ] {
            assert_eq!(
                timer(input),
                Action::Start(Duration::from_secs(5400), "Baca Bab 2".into())
            );
        }
        assert_eq!(timer("timer seperempat jam"), timer("timer 15 menit"));
        assert_eq!(
            timer("timer 1 jam 2 menit dan 3 detik"),
            timer("timer 3723 detik")
        );
        assert_eq!(
            timer("timer 23 jam 59 menit 60 detik"),
            timer("timer 24 jam")
        );
        for input in [
            "timer 24 jam 1 detik",
            "timer 1 jam 18446744073709551615 menit",
        ] {
            assert!(matches!(timer(input), Action::Reply(_)));
        }
    }

    #[test]
    fn spoken_time() {
        for (spoken, numeric) in [
            ("fokus dua puluh lima menit", "fokus 25 menit"),
            ("timer sebelas detik", "timer 11 detik"),
            ("timer lima belas menit", "timer 15 menit"),
            (
                "ingatkan aku minum air setengah jam lagi",
                "ingatkan 30 menit minum air",
            ),
            (
                "ingetin aku buka bab dua lima menit lagi",
                "ingatkan 5 menit buka bab dua",
            ),
            ("timer sejam", "timer 60 menit"),
        ] {
            assert_eq!(timer(spoken), timer(numeric));
            assert!(matches!(timer(spoken), Action::Start(..)));
        }
        assert!(matches!(
            timer("timer dua puluh lima jam"),
            Action::Reply(_)
        ));
    }
}
