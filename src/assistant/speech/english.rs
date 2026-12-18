// Hanya terjemahkan jawaban lokal yang dikenal. Teks lain tetap memakai suara Indonesia.
pub(super) fn line(text: &str) -> Option<String> {
    let fixed = match text {
        "Claude aktif. Obrolan bebas dikirim ke Claude." => "You're now chatting with Claude.",
        "Gemini dipilih. Obrolan bebas dikirim ke Gemini." => "You're now chatting with Gemini.",
        "Mode dasar aktif. Pesan berikutnya diproses di aplikasi." => "Offline mode is on.",
        "Halo, ada apa?" => "Hello. What's on your mind?",
        "Hai, aku di sini. Gimana kedengarannya sekarang?" => "I'm right here. How do I sound?",
        "Hai, aku di sini!" => "Hi, I'm right here!",
        "Lihat, ada yang datang." => "Look. A butterfly came to visit us.",
        "Salam hangat untukmu." => "It's a pleasure to see you.",
        "Yuk, regangkan badan sebentar." => "Let's stretch for a moment.",
        "Mulai dari satu langkah kecil, ya. Aku temani." => {
            "Start with one small step. I'll stay with you."
        }
        "Ikuti iramanya, ya." => "Come dance with me.",
        "Aku baik. Kamu sendiri gimana?" => "I'm doing well. How about you?",
        "Senang dengarnya. Ada yang mau kamu kerjakan hari ini?" => {
            "Glad to hear it. What shall we do today?"
        }
        "Aku Shorekeeper. Aku bisa nemenin kamu belajar dan mengingatkanmu buat istirahat." => {
            "I'm the Shorekeeper. I'll keep you company while you study, and remind you to rest."
        }
        "Aku dengarkan. Kamu bisa lanjut tanpa memanggilku lagi. Bilang cukup untuk selesai." => {
            "I'm listening. You can keep talking. Say cukup when you're done."
        }
        "Baik. Panggil aku lagi kapan saja." => "Of course. Call me whenever you need me.",
        "Aku belum dengar jelas. Coba panggil aku lagi, ya." => {
            "I didn't catch that. Please call me again."
        }
        "Timer sudah kubatalkan." => "I've cancelled the timer.",
        "Belum ada timer aktif." => "There's no active timer.",
        "Timer sudah dijeda." | "Timer dijeda." => "The timer is paused.",
        "Timer masih berjalan." | "Timer dilanjutkan." => "The timer is running.",
        "Masih ada timer. Bilang ‘sisa waktu’ atau ‘batal timer’ dulu, ya." => {
            "There's already a timer running. Check or cancel it first."
        }
        "Aku bisa ngobrol, bantu menjelaskan materi, bikin draf tulisan, dan pasang pengingat. Aku belum bisa membuat gambar atau mengendalikan aplikasi. Ketik ‘bantuan’ untuk contoh perintah." => {
            "I can chat, explain things, help you write, or set reminders. I can't draw pictures or control your apps."
        }
        "Aku belum bisa menghasilkan gambar di sini. Aku bisa membantumu menulis deskripsi atau prompt gambar." => {
            "I can't create images here, but I can help you write an image prompt."
        }
        _ => return variable_line(text),
    };
    Some(fixed.to_owned())
}

fn variable_line(text: &str) -> Option<String> {
    for (prefix, suffix, before, after) in [
        ("Hai, ", ". Gimana harimu?", "Hi, ", ". How was your day?"),
        ("Sama-sama, ", ".", "You're welcome, ", "."),
        ("Aku memanggilmu ", ".", "I call you ", "."),
        ("Oke, aku panggil kamu ", ".", "I'll call you ", "."),
    ] {
        if let Some(value) = text
            .strip_prefix(prefix)
            .and_then(|s| s.strip_suffix(suffix))
        {
            return Some(format!("{before}{value}{after}"));
        }
    }
    if let Some(clock) = text.strip_prefix("Sekarang pukul ") {
        let clock = clock.strip_suffix('.')?.replace('.', ":");
        return Some(format!("It's {clock}."));
    }
    for (prefix, suffix, lead) in [
        (
            "Aku ingatkan dalam ",
            ". Biarkan pet tetap aktif, ya.",
            "I'll remind you in",
        ),
        ("Sisa waktu ", ".", "Time left,"),
        ("Timer dijeda. Sisa waktu ", ".", "Timer paused. Time left,"),
    ] {
        if let Some(value) = text
            .strip_prefix(prefix)
            .and_then(|s| s.strip_suffix(suffix))
        {
            let mut parts = value.split_whitespace();
            let mut units = Vec::new();
            while let Some(number) = parts.next() {
                let count = number.parse::<u64>().ok()?;
                let unit = match parts.next()? {
                    "jam" => "hour",
                    "menit" => "minute",
                    "detik" => "second",
                    _ => return None,
                };
                let plural = if count == 1 { "" } else { "s" };
                units.push(format!("{count} {unit}{plural}"));
            }
            let duration = units.join(" and ");
            return Some(format!("{lead} {duration}."));
        }
    }
    None
}

// Model kadang mengikuti bahasa penanya meski diminta menjawab dalam bahasa Inggris.
pub(super) fn sounds_indonesian(text: &str) -> bool {
    let mut score = 0;
    for word in text.split(|c: char| !c.is_alphabetic()).take(100) {
        match word.to_ascii_lowercase().as_str() {
            "aku" | "kamu" | "saya" | "tidak" | "bisa" | "dengan" | "untuk" | "dan" | "yang"
            | "dari" | "kita" | "adalah" | "jangan" | "mau" | "ini" | "itu" | "coba"
            | "berikut" | "baik" | "tentu" | "iya" | "belajar" | "saja" => score += 1,
            "you" | "the" | "and" | "to" | "a" | "can" | "for" | "your" | "is" | "i" | "let"
            | "it" | "of" | "in" | "my" | "with" | "we" => score -= 1,
            _ => {}
        }
    }
    score > 0
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn language_fallback() {
        assert!(sounds_indonesian("Pastikan kamu minum air dan istirahat."));
        assert!(!sounds_indonesian(
            "You can say ‘aku mau belajar’ in Indonesian."
        ));
        assert!(!sounds_indonesian("Good morning, Rover!"));
    }

    #[test]
    fn local_lines_preserve_names_and_time() {
        assert_eq!(
            line("Hai, Key. Gimana harimu?").as_deref(),
            Some("Hi, Key. How was your day?")
        );
        assert_eq!(
            line("Sekarang pukul 09.15.").as_deref(),
            Some("It's 09:15.")
        );
        assert_eq!(
            line("Sisa waktu 25 menit.").as_deref(),
            Some("Time left, 25 minutes.")
        );
        assert_eq!(
            line("Sisa waktu 1 menit 2 detik.").as_deref(),
            Some("Time left, 1 minute and 2 seconds.")
        );
        assert_eq!(line("Pesan lain"), None);
    }
}
