use super::*;
use crate::assistant::speech;

pub(super) enum Tail {
    Generating,
    Ready(glib::Bytes),
}

// Pisahkan di akhir kalimat agar angka jam dan desimal tetap utuh.
fn first_sentence(text: &str) -> Option<(&str, &str)> {
    let mut count = 0;
    for (idx, c) in text.char_indices() {
        count += 1;
        if count < 22 || !matches!(c, '.' | '?' | '!') {
            continue;
        }
        let (first, rest) = text.split_at(idx + c.len_utf8());
        if rest.starts_with(char::is_whitespace) && rest.trim().chars().count() >= 12 {
            return Some((first, rest.trim()));
        }
    }
    None
}

impl Chat {
    pub(super) async fn generate(
        self: &Rc<Self>,
        worker: &mut speech::Speaker,
        text: &str,
        ai: bool,
    ) -> (Option<glib::Bytes>, bool) {
        let text: String = text.chars().take(600).collect();
        let split = if ai && worker.reusable {
            first_sentence(&text)
        } else {
            None
        };
        let mut pcm = speech::synthesize(worker, split.map_or(&text, |(head, _)| head)).await;
        if self.voice.speaking.borrow().as_ref() != Some(&worker.child) {
            return (None, false);
        }
        let mut pending = text.as_str();
        if let Some((_, rest)) = split
            && let Some(first) = pcm.take()
        {
            self.voice.tail.replace(Some(Tail::Generating));
            if !(self.react)(Event::Speech(first)) {
                self.voice.tail.take();
                return (None, false);
            }
            self.wake.playing.set(true);
            pending = rest;
            pcm = speech::synthesize(worker, pending).await;
        }
        let failed = worker.reusable && pcm.is_none();
        if failed
            && self.voice.speaking.borrow().as_ref() == Some(&worker.child)
            && let Ok(backup) = speech::speaker(speech::Style::Normal)
        {
            *worker = backup;
            self.voice.speaking.replace(Some(worker.child.clone()));
            pcm = speech::synthesize(worker, pending).await;
        }
        (pcm, failed)
    }

    pub(super) fn finish_speech(self: &Rc<Self>, pcm: Option<glib::Bytes>) {
        if self.voice.tail.take().is_some() && self.wake.playing.get() {
            if let Some(data) = pcm {
                self.voice.tail.replace(Some(Tail::Ready(data)));
            } else {
                self.append("Suara", "Sisa jawaban tidak bisa dibacakan.");
            }
            return;
        }
        self.play_answer(pcm);
    }

    pub(super) fn play_answer(self: &Rc<Self>, pcm: Option<glib::Bytes>) {
        self.wake.playing.set(true);
        if pcm.is_some_and(|data| (self.react)(Event::Speech(data))) {
            return;
        }
        self.voice.tail.take();
        self.playback_ended();
        self.append(
            "Suara",
            "Jawaban gagal dibacakan. Cek model suara dan keluaran audio.",
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn split_only_complete_phrases() {
        assert_eq!(first_sentence("Hai, Key. Gimana harimu?"), None);
        assert_eq!(first_sentence("Sekarang pukul 09.05."), None);
        assert_eq!(
            first_sentence("Mulai dari halaman 12.5 dulu. Setelah itu ambil jeda."),
            Some(("Mulai dari halaman 12.5 dulu.", "Setelah itu ambil jeda."))
        );
    }
}
