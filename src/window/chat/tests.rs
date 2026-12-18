mod latency;
mod wake;
use super::countdown::duration_text;
use super::*;

#[test]
fn rounds_remaining_time_up() {
    assert_eq!(
        duration_text(Duration::from_millis(60001)),
        "1 menit 1 detik"
    );
    assert_eq!(duration_text(Duration::from_secs(1500)), "25 menit");
}

#[test]
#[ignore = "perlu display GTK terpisah"]
fn chat_input_timer_and_clear() {
    gtk::init().expect("GTK");
    gtk::Settings::default()
        .expect("pengaturan GTK")
        .set_gtk_enable_animations(false);
    let alarms = Rc::new(std::cell::Cell::new(0));
    let counter = alarms.clone();
    let played = Rc::new(std::cell::Cell::new(0));
    let received = played.clone();
    let chat = Chat::new(false, move |event| {
        if matches!(event, Event::Alarm) {
            counter.set(counter.get() + 1)
        }
        if let Event::Speech(pcm) = event {
            received.set(pcm.len());
        }
        true
    });
    assert_eq!(
        chat.voice.style.get(),
        crate::assistant::speech::Style::Natural
    );
    chat.voice.read.set_active(true);
    assert!(!chat.english_voice());
    chat.voice.read.set_active(false);
    chat.show();
    check_tail_playback(&chat, &played);
    let send = |text: &str| {
        chat.entry.set_text(text);
        chat.entry.emit_activate();
        assert_eq!(chat.entry.text(), "");
    };
    let history = || {
        chat.buffer
            .text(&chat.buffer.start_iter(), &chat.buffer.end_iter(), false)
            .expect("riwayat")
            .to_string()
    };
    send("panggil aku <Key>");
    assert!(history().contains("<Key>"));
    assert_eq!(chat.memory.borrow().name(), "<Key>");
    chat.model
        .borrow()
        .as_ref()
        .unwrap()
        .remember("Belajar bahasa Jepang", "Oke")
        .unwrap();
    send("Terakhir kita bahas apa?");
    assert!(history().contains("Belajar bahasa Jepang"));
    send("tambah 5 menit");
    assert!(history().contains("Belum ada timer aktif"));
    send("timer 5 menit");
    assert!(chat.controls.row.is_visible());
    chat.controls.pause.emit_clicked();
    assert!(chat.remaining().starts_with("Timer dijeda"));
    send("tambah 1 menit dan 30 detik");
    assert_eq!(
        chat.remaining(),
        "Timer dijeda. Sisa waktu 6 menit 30 detik."
    );
    let before = chat.remaining();
    send("kurangi 7 menit");
    send("tambah 24 jam");
    assert_eq!(chat.remaining(), before);
    send("lanjut timer");
    send("kurangi 30 detik");
    assert_eq!(chat.remaining(), "Sisa waktu 6 menit.");
    assert_eq!(chat.controls.pause.label().as_deref(), Some("Jeda"));
    send("timer 1 jam");
    assert!(history().contains("Masih ada timer"));
    send("batal timer");
    assert!(chat.timer.borrow().is_none());
    assert!(!chat.controls.row.is_visible());
    send("timer 1 menit");
    chat.controls.cancel.emit_clicked();
    assert!(chat.timer.borrow().is_none());
    send("ingatkan 1 detik Minum air");
    send("tambah 1 menit");
    send("jeda timer");
    let waiting = chat.remaining();
    glib::MainContext::default().block_on(glib::timeout_future(Duration::from_millis(1100)));
    assert_eq!(alarms.get(), 0);
    assert_eq!(chat.remaining(), waiting);
    send("kurangi 59 detik");
    assert_eq!(chat.remaining(), "Timer dijeda. Sisa waktu 2 detik.");
    chat.controls.pause.emit_clicked();
    send("kurangi 1 detik");
    glib::MainContext::default().block_on(glib::timeout_future(Duration::from_millis(1150)));
    assert_eq!(alarms.get(), 1);
    assert!(history().contains("Pengingat\nMinum air"));
    assert!(chat.timer.borrow().is_none());
    chat.entry.set_text("hapus chat");
    chat.send.emit_clicked();
    assert!(!history().contains("<Key>"));
    assert!(chat.last_reply.borrow().is_empty());
    assert!(chat.conversation.borrow().name().is_empty());
    assert!(chat.memory.borrow().name().is_empty());
    assert!(
        chat.memory
            .borrow()
            .last_question(Provider::Gemini)
            .is_none()
    );
    send("mode dasar");
    assert!(chat.model.borrow().is_none());
    send("hapus chat");
    assert!(chat.model.borrow().is_none());
    let context = glib::MainContext::default();
    let stream = r#"{"result":"Balasan <b>uji</b>"}"#;
    let child = gio::Subprocess::newv(
        &["/usr/bin/printf".as_ref(), "%s".as_ref(), stream.as_ref()],
        gio::SubprocessFlags::STDOUT_PIPE,
    )
    .expect("balasan uji");
    context.block_on(chat.receive(child, "Coba jawab"));
    assert!(history().contains("Balasan <b>uji</b>"));
    send("ulangi");
    assert_eq!(history().matches("Balasan <b>uji</b>").count(), 2);
    let child = gio::Subprocess::newv(
        &["/usr/bin/sleep".as_ref(), "5".as_ref()],
        gio::SubprocessFlags::STDOUT_PIPE,
    )
    .expect("proses uji");
    let button = chat.send.clone();
    glib::timeout_add_local_once(Duration::from_millis(50), move || button.emit_clicked());
    context.block_on(chat.receive(child, "Hentikan"));
    assert!(history().contains("Jawaban dihentikan."));
    chat.send.set_sensitive(true);
    if std::env::var("SHOREKEEPER_TEST_AI").as_deref() == Ok("1") {
        if std::env::var_os("SHOREKEEPER_TEST_CLAUDE").is_some() {
            send("pakai Claude");
        } else {
            send("mode ai");
        }
        assert!(chat.model.borrow().is_some());
        if std::env::var_os("SHOREKEEPER_TEST_SPEECH").is_some() {
            chat.voice.read.set_active(true);
            assert!(!chat.english_voice());
        }
        send("Kasih aku satu tips singkat supaya fokus belajar.");
        let start = Instant::now();
        while chat.send.label().as_deref() != Some("Kirim") || !chat.send.is_sensitive() {
            assert!(start.elapsed() < Duration::from_secs(65));
            context.block_on(glib::timeout_future(Duration::from_millis(50)));
        }
        let log = history();
        let (_, answer) = log.rsplit_once("Shorekeeper\n").expect("jawaban");
        println!("Balasan {:?} dalam {:?}", answer.trim(), start.elapsed());
        assert!(
            !answer.trim().is_empty()
                && !answer.contains("belum menjawab")
                && !answer.contains("gagal dijalankan")
                && !answer.contains("terputus")
        );
    }
    chat.accept_transcript("Hapus chat ?");
    assert!(!chat.entry.text().is_empty());
    if std::env::var_os("SHOREKEEPER_TEST_SPEECH").is_some() {
        chat.voice.read.set_active(true);
        played.set(0);
        chat.accept_transcript("Halo.");
        let start = Instant::now();
        while played.get() == 0 {
            assert!(
                start.elapsed() < Duration::from_secs(20),
                "suara belum diterima"
            );
            context.block_on(glib::timeout_future(Duration::from_millis(50)));
        }
        println!(
            "Audio balasan {} byte dalam {:?}",
            played.get(),
            start.elapsed()
        );
    }
    if std::env::var_os("SHOREKEEPER_TEST_SPEECH").is_some()
        && crate::assistant::speech::has_supertonic()
    {
        chat.playback_ended();
        played.set(0);
        let start = Instant::now();
        chat.speak("Coba kerjakan satu soal dulu. Setelah itu istirahat sebentar, lalu lanjutkan ke soal berikutnya.", true);
        while played.get() == 0 {
            assert!(start.elapsed() < Duration::from_secs(20));
            context.block_on(glib::timeout_future(Duration::from_millis(20)));
        }
        let first = start.elapsed();
        assert!(chat.voice.tail.borrow().is_some());
        while chat.voice.speaking.borrow().is_some() {
            assert!(start.elapsed() < Duration::from_secs(40));
            context.block_on(glib::timeout_future(Duration::from_millis(20)));
        }
        println!(
            "Kalimat pertama siap {first:?}, seluruh balasan {:?}",
            start.elapsed()
        );
        played.set(0);
        chat.playback_ended();
        assert!(played.get() > 0);
        chat.playback_ended();
    }
    if std::env::var("PIPEWIRE_REMOTE").as_deref() == Ok("sk-test-private") {
        chat.entry.set_text("");
        chat.voice.read.set_active(true);
        played.set(0);
        chat.voice.mic.emit_clicked();
        assert_eq!(chat.voice.mic.label().as_deref(), Some("Selesai"));
        // Tidak ada klik Selesai. Rekaman harus berhenti sendiri.
        assert!(
            crate::assistant::speech::root()
                .join("wake/silero_vad.onnx")
                .is_file()
        );
        let start = Instant::now();
        while played.get() == 0 {
            assert!(
                start.elapsed() < Duration::from_secs(45),
                "Belum ada balasan: {}",
                history()
            );
            context.block_on(glib::timeout_future(Duration::from_millis(60)));
        }
        let log = history();
        let (_, last) = log.rsplit_once("Kamu\n").expect("pesan suara");
        println!("Percakapan uji: {last}");
        assert!(last.to_lowercase().contains("jam berapa"));
        assert!(last.contains("Sekarang pukul"));
        chat.voice.mic.emit_clicked();
        chat.window.hide();
        assert!(chat.entry.is_sensitive());
        assert_eq!(chat.voice.mic.label().as_deref(), Some("Bicara"));
    }
    chat.window.hide();
    gtk::gdk::Display::default().expect("display").sync();
    glib::MainContext::default().block_on(glib::timeout_future(Duration::from_millis(100)));
}

fn check_tail_playback(chat: &Rc<Chat>, played: &std::cell::Cell<usize>) {
    use playback::Tail;
    let second = glib::Bytes::from_static(&[0, 0, 1, 0]);
    for ready_first in [true, false] {
        chat.wake.direct.set(true);
        chat.wake.playing.set(true);
        chat.voice.tail.replace(Some(Tail::Generating));
        played.set(0);
        if ready_first {
            chat.finish_speech(Some(second.clone()));
            assert_eq!(played.get(), 0);
            chat.playback_ended();
        } else {
            chat.playback_ended();
            assert!(chat.wake.direct.get());
            chat.finish_speech(Some(second.clone()));
        }
        assert_eq!(played.get(), 4);
        assert!(chat.wake.direct.get());
        chat.playback_ended();
        assert!(!chat.wake.direct.get());
    }
    chat.voice.tail.replace(Some(Tail::Ready(second)));
    chat.quiet();
    assert!(chat.voice.tail.borrow().is_none());
    played.set(0);
}
