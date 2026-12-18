use super::*;

impl Chat {
    pub(super) fn connect_preparation(self: &Rc<Self>) {
        let weak = Rc::downgrade(self);
        self.entry.connect_changed(move |entry| {
            if entry.text_length() == 8
                && entry.has_focus()
                && entry.is_sensitive()
                && let Some(chat) = weak.upgrade()
                && chat.send.is_sensitive()
                && chat.pending.borrow().is_none()
            {
                chat.prepare_ai();
            }
        });
    }

    pub(super) fn prepare_ai(self: &Rc<Self>) {
        if self.prepared.borrow().is_some()
            || !self
                .model
                .borrow()
                .as_ref()
                .is_some_and(|m| m.provider == Provider::Gemini)
        {
            return;
        }
        // Buka prosesnya saja. Teks baru dikirim setelah perintah lokal disaring.
        if let Some(child) = Model::launch(Provider::Gemini) {
            self.prepared.replace(Some(child.clone()));
            let weak = Rc::downgrade(self);
            glib::timeout_add_local_once(Duration::from_secs(15), move || {
                if let Some(chat) = weak.upgrade()
                    && chat.prepared.borrow().as_ref() == Some(&child)
                {
                    chat.discard_ai();
                }
            });
        }
    }

    pub(super) fn discard_ai(&self) {
        if let Some(child) = self.prepared.take() {
            child.force_exit();
        }
    }

    pub(super) fn recall(self: &Rc<Self>) {
        let Some(provider) = self.model.borrow().as_ref().map(|m| m.provider) else {
            self.reply("Pilih Gemini atau Claude untuk melihat topik terakhir di sana.");
            return;
        };
        let memory = self.memory.borrow();
        match memory.last_question(provider) {
            Some(question) => self.reply(&format!("Pesan terakhirmu ke AI, “{question}”")),
            None => self.reply("Belum ada obrolan yang tersimpan untuk AI ini."),
        }
    }

    pub(super) fn ask(self: &Rc<Self>, input: String) {
        let Some((provider, payload)) = self.model.borrow().as_ref().map(|m| {
            (
                m.provider,
                m.request(
                    self.conversation.borrow().name(),
                    &input,
                    self.english_voice(),
                ),
            )
        }) else {
            return;
        };
        let child = self
            .prepared
            .take()
            .filter(|c| provider == Provider::Gemini && c.identifier().is_some())
            .or_else(|| Model::launch(provider));
        let Some(child) = child else {
            self.reply("Aplikasi AI gagal dijalankan. Coba mode dasar.");
            return;
        };
        self.prewarm_voice();
        self.voice.mic.set_sensitive(false);
        self.send.set_sensitive(false);
        self.header.set_subtitle(Some("Sedang menjawab…"));
        let chat = self.clone();
        glib::MainContext::default().spawn_local(async move {
            if let Some(child) = Model::send(provider, child, payload).await {
                chat.receive(child, &input).await;
            } else {
                chat.reply("Aplikasi AI gagal dijalankan. Coba mode dasar.");
            }
            chat.voice.mic.set_sensitive(true);
            chat.send.set_label("Kirim");
            chat.send.set_sensitive(true);
            chat.status();
            chat.resume();
        });
    }

    pub(super) async fn receive(self: &Rc<Self>, child: gio::Subprocess, input: &str) {
        self.pending.replace(Some(child.clone()));
        self.send.set_label("Berhenti");
        self.send.set_sensitive(true);
        let watchdog = child.clone();
        let timeout = glib::timeout_add_local_once(Duration::from_secs(32), move || {
            watchdog.force_exit();
        });
        let answer = Model::read(&child).await;
        if glib::MainContext::default()
            .find_source_by_id(&timeout)
            .is_some()
        {
            timeout.remove();
        }
        if self.pending.take().is_none() {
            self.append("Shorekeeper", "Jawaban dihentikan.");
            self.playback_ended();
        } else if let Some(answer) = answer {
            self.append("Shorekeeper", &answer);
            (self.react)(Event::Reply);
            self.finish_answer(&answer, true);
            if let Some(model) = self.model.borrow().as_ref()
                && model.remember(input, &answer).is_err()
            {
                self.append("Memori", "Obrolan ini hanya tersimpan selama pet aktif.");
            }
        } else {
            let gemini = self
                .model
                .borrow()
                .as_ref()
                .is_some_and(|m| m.provider == Provider::Gemini);
            self.reply(if gemini {
                "Gemini belum menjawab. Cek akses akun atau bilang pakai Claude."
            } else {
                "Claude belum menjawab. Cek koneksi dan akses akun atau bilang mode dasar."
            });
        }
    }
}
