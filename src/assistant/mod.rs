mod timer;
use timer::timer;
pub mod memory;
mod model;
pub mod speech;

pub use model::{Model, Provider};
use std::time::Duration;

#[derive(Debug, PartialEq)]
pub enum Action {
    Reply(String),
    Start(Duration, String),
    Adjust(i64),
    Cancel,
    Remaining,
    Repeat,
    Recall,
    Perform(&'static str, String),
    Pause(bool),
    Clear,
    Ask,
    Mode(Option<Provider>),
    Style(speech::Style),
}

#[derive(Default)]
pub struct Conversation {
    name: String,
    listening: bool,
}

pub const HELP: &str = "Bilang ‘mode percakapan’ untuk melanjutkan tanpa mengulang panggilan. Bilang ‘ulangi’ untuk mendengar jawaban terakhir atau ‘cukup’ untuk selesai. Coba ketik ‘panggil aku Key’, ‘jam berapa’, ‘fokus 25 menit’, atau ‘ingatkan 10 menit minum air’. Ketik ‘sisa waktu’ untuk mengecek timer, ‘tambah 5 menit’ atau ‘kurangi 1 menit’ untuk mengubah durasi, ‘jeda timer’, ‘lanjut timer’, ‘batal timer’ untuk mengaturnya, ‘terakhir kita bahas apa’ untuk mengingat topik, atau ketik ‘hapus chat’ untuk menghapus memori lokal.";

impl Conversation {
    pub fn with_name(name: String) -> Self {
        Self {
            name,
            listening: false,
        }
    }

    pub fn respond(&mut self, input: &str, clock: &str, ai: bool) -> Action {
        let text = input.trim().trim_end_matches(['.', '?', '!']).trim();
        let lower = text.to_ascii_lowercase();
        let command = lower.strip_prefix("halo, ").unwrap_or(&lower);
        let original = &text[text.len() - command.len()..];
        if let Some(action) = timer::adjustment(command) {
            return action;
        }
        let name = if self.name.is_empty() {
            "Rover"
        } else {
            &self.name
        };
        let reply = match command {
            "dadah" | "lambaikan tangan" | "coba melambai" | "melambai" =>
                return Action::Perform("wave", "Hai, aku di sini!".into()),
            "kupu-kupu" | "kupu kupu" | "panggil kupu-kupu" | "panggil kupu kupu" | "tunjukkan kupu-kupu" =>
                return Action::Perform("butterfly", "Lihat, ada yang datang.".into()),
            "membungkuk" | "beri hormat" | "salam hormat" =>
                return Action::Perform("bow", "Salam hangat untukmu.".into()),
            "peregangan" | "ayo peregangan" | "regangkan badan" =>
                return Action::Perform("stretch", "Yuk, regangkan badan sebentar.".into()),
            "menari" | "coba menari" | "ayo menari" | "joget" =>
                return Action::Perform("dance", "Ikuti iramanya, ya.".into()),
            "suara inggris" | "suara amy" | "suara emi" | "pakai suara inggris" => return Action::Style(speech::Style::Amy),
            "suara indonesia" | "suara natural" | "bahasa indonesia" | "pakai bahasa indonesia" | "suara perempuan" | "pakai suara indonesia" | "suara lembut" | "pakai suara lembut" => return Action::Style(speech::Style::Natural),
            "suara ceria" | "pakai suara ceria" => return Action::Style(speech::Style::Bright),
            "suara normal" | "pakai suara normal" => return Action::Style(speech::Style::Normal),
            "mode dasar" => return Action::Mode(None),
            "pakai claude" | "pakai cloud" | "mode claude" | "gunakan claude" => return Action::Mode(Some(Provider::Claude)),
            "mode ai" | "pakai gemini" | "mode gemini" | "gunakan gemini" => return Action::Mode(Some(Provider::Gemini)),
            "hapus chat" if lower == "hapus chat" => return Action::Clear,
            "bantu" | "bantuan" | "help" => HELP.into(),
            "kamu bisa ngomong" | "bisa ngomong" | "kamu bisa bicara" | "bisa bicara" | "bisa ngobrol pakai suara" =>
                "Bisa. Klik kanan pet, aktifkan Suara dan Halo Shorekeeper. Panggil Halo Shorekeeper, lalu tunggu aku selesai menyapa sebelum bertanya. Di chat kamu bisa pakai tombol Bicara dan Selesai.".into(),
            "kamu bisa apa" | "apa saja yang bisa kamu buat" | "apa saja yang bisa kamu lakukan" | "apa yang bisa kamu lakukan" | "kamu bisa apa saja" =>
                "Aku bisa ngobrol, bantu menjelaskan materi, bikin draf tulisan, dan pasang pengingat. Aku belum bisa membuat gambar atau mengendalikan aplikasi. Ketik ‘bantuan’ untuk contoh perintah.".into(),
            _ if lower.contains("gambar") && ["buat","bikin","hasilkan","generate"].iter().any(|word|lower.contains(word)) && !lower.contains("prompt") =>
                "Aku belum bisa menghasilkan gambar di sini. Aku bisa membantumu menulis deskripsi atau prompt gambar.".into(),
            "jam" | "jam berapa" | "sekarang jam berapa" | "jam berapa sekarang" => {
                format!("Sekarang pukul {clock}.")
            }
            "terakhir kita bahas apa" | "tadi kita bahas apa" | "terakhir kita ngobrol apa" | "obrolan terakhir" => return Action::Recall,
            "ulangi" | "ulang lagi" | "ulangi jawaban" | "ulangi jawaban terakhir" => return Action::Repeat,
            "jeda timer" | "jeda waktu" | "jeda fokus" | "pause timer" => return Action::Pause(true),
            "lanjut timer" | "lanjutkan timer" | "lanjut fokus" | "lanjutkan waktu" => return Action::Pause(false),
            "sisa waktu" | "sisa berapa" | "berapa menit lagi" | "tinggal berapa menit" | "cek timer" | "timer" => return Action::Remaining,
            "batal timer" | "batalkan timer" | "batal pengingat" => return Action::Cancel,
            "fokus" => {
                return Action::Start(
                    Duration::from_secs(1500),
                    "Waktunya istirahat sebentar.".into(),
                );
            }
            "nama aku siapa" | "siapa namaku" | "namaku siapa" => {
                format!("Aku memanggilmu {name}.")
            }
            _ if lower.starts_with("panggil aku ") || lower.starts_with("namaku ") => {
                let start = if lower.starts_with("namaku ") {
                    "namaku ".len()
                } else {
                    "panggil aku ".len()
                };
                let new_name = text[start..].trim();
                if new_name.chars().count() > 32 {
                    "Pakai nama panggilan yang lebih pendek, ya. Maksimal 32 karakter.".into()
                } else {
                    self.name = new_name.to_owned();
                    format!("Oke, aku panggil kamu {new_name}.")
                }
            }
            _ if command.starts_with("pasang timer ") || command.starts_with("set timer ") => {
                return timer(original.split_once(' ').map_or("", |(_, rest)| rest));
            }
            _ if command.starts_with("fokus ")
                || command.starts_with("timer ")
                || command.starts_with("ingatkan ")
                || command.starts_with("ingetin ") =>
            {
                return timer(original);
            }
            "halo" | "hai" | "hi" | "halo bro" | "pagi" | "malam" | "hei" => {
                format!("Hai, {name}. Gimana harimu?")
            }
            "siapa kamu" | "kamu siapa" => {
                "Aku Shorekeeper. Aku bisa nemenin kamu belajar dan mengingatkanmu buat istirahat."
                    .into()
            }
            "makasih" | "makasih ya" | "terima kasih" | "thanks" =>
                return Action::Perform("grateful", format!("Sama-sama, {name}.")),
            "semangatin aku" | "semangati aku" | "kasih aku semangat" | "beri aku semangat" =>
                return Action::Perform("cheer", "Mulai dari satu langkah kecil, ya. Aku temani.".into()),
            "apa kabar" | "gimana kabarmu" => "Aku baik. Kamu sendiri gimana?".into(),
            "baik" | "baik banget" | "aku baik" => {
                "Senang dengarnya. Ada yang mau kamu kerjakan hari ini?".into()
            }
            _ if ai => return Action::Ask,
            _ if lower.split_whitespace().any(|w| {
                matches!(
                    w,
                    "capek" | "lelah" | "sedih" | "pusing" | "curhat" | "bingung"
                )
            }) =>
            {
                self.listening = true;
                format!("Aku di sini, {name}. Mau cerita apa yang paling berat hari ini?")
            }
            _ if self.listening => {
                self.listening = false;
                "Makasih sudah cerita. Kalau kamu butuh jeda, ketik ‘timer 5 menit’. Aku akan ingatkan saat waktunya habis.".into()
            }
            _ => {
                "Aku belum paham. Ketik ‘bantuan’ untuk melihat yang bisa kulakukan di mode dasar."
                    .into()
            }
        };
        Action::Reply(reply)
    }

    pub fn name(&self) -> &str {
        &self.name
    }
}

#[cfg(test)]
mod tests;
