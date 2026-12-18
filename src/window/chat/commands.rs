use super::*;

impl Chat {
    pub(super) fn process(self: &Rc<Self>, input: String) {
        self.append("Kamu", &input);
        if self.session_command(&input) {
            self.discard_ai();
            return;
        }
        let clock = glib::DateTime::now_local()
            .and_then(|now| now.format("%H.%M"))
            .map(|s| s.to_string())
            .unwrap_or_default();
        let action =
            self.conversation
                .borrow_mut()
                .respond(&input, &clock, self.model.borrow().is_some());
        let saved = self
            .memory
            .borrow_mut()
            .set_name(self.conversation.borrow().name());
        if saved.is_err() {
            self.append("Memori", "Nama belum tersimpan di laptop.");
        }
        if action != Action::Ask {
            self.discard_ai();
        }
        match action {
            Action::Reply(text) => self.reply(&text),
            Action::Start(duration, msg) => self.start_timer(duration, msg),
            Action::Perform(kind, text) => {
                self.perform(kind);
                self.reply(&text);
            }
            Action::Recall => self.recall(),
            Action::Repeat => {
                let last = self.last_reply.borrow().clone();
                if last.is_empty() {
                    self.reply("Belum ada jawaban yang bisa kuulangi.");
                } else {
                    self.append("Shorekeeper", &last);
                    (self.react)(Event::Reply);
                    self.speak(&last, self.last_ai.get());
                }
            }
            Action::Adjust(delta) => self.reply(&self.adjust_timer(delta)),
            Action::Remaining => self.reply(&self.remaining()),
            Action::Cancel => self.reply(self.cancel_timer()),
            Action::Pause(pause) => self.reply(self.change_timer(pause)),
            Action::Clear if self.wake.direct.get() => {
                self.reply("Untuk menghapus riwayat, ketik hapus chat di jendela obrolan.")
            }
            Action::Clear => {
                self.buffer.set_text("");
                let cleared = self.memory.borrow_mut().clear().is_ok();
                self.conversation.replace(Conversation::default());
                self.reply(if cleared {
                    "Riwayat lokal dan nama panggilan sudah dihapus."
                } else {
                    "Chat sesi ini sudah kosong, tapi berkas memori di laptop gagal dihapus."
                });
                self.last_reply.take();
            }
            Action::Mode(provider) => {
                self.model
                    .replace(provider.map(|p| Model::new(p, self.memory.clone())));
                self.status();
                self.reply(match provider {
                    Some(Provider::Claude) => "Claude aktif. Obrolan bebas dikirim ke Claude.",
                    Some(Provider::Gemini) => "Gemini dipilih. Obrolan bebas dikirim ke Gemini.",
                    None => "Mode dasar aktif. Pesan berikutnya diproses di aplikasi.",
                });
            }
            Action::Style(style) => {
                if style == crate::assistant::speech::Style::Amy
                    && !crate::assistant::speech::has_amy()
                {
                    self.reply("Model suara Amy belum terpasang.");
                    return;
                }
                self.voice.style.set(style);
                self.voice.read.set_active(true);
                self.reply("Hai, aku di sini. Gimana kedengarannya sekarang?");
            }
            Action::Ask => self.ask(input),
        }
    }
}
