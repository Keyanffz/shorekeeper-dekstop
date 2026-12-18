use super::*;

#[test]
fn provider_commands_stay_local() {
    let mut c = Conversation::default();
    assert_eq!(
        c.respond("Pakai Claude!", "", true),
        Action::Mode(Some(Provider::Claude))
    );
    assert_eq!(
        c.respond("Pakai Gemini.", "", false),
        Action::Mode(Some(Provider::Gemini))
    );
    assert_eq!(c.respond("Mode dasar", "", true), Action::Mode(None));
}

#[test]
fn switch_voice_offline() {
    let mut c = Conversation::default();
    assert_eq!(
        c.respond("Suara Inggris!", "", false),
        Action::Style(speech::Style::Amy)
    );
    assert_eq!(
        c.respond("Suara Indonesia.", "", true),
        Action::Style(speech::Style::Natural)
    );
}

#[test]
fn offline_chat_remembers_only_this_session() {
    let mut c = Conversation::default();
    c.respond("Panggil aku Key", "", false);
    assert_eq!(c.name(), "Key");
    assert_eq!(
        c.respond("Hai!", "", false),
        Action::Reply("Hai, Key. Gimana harimu?".into())
    );
    assert_eq!(Conversation::default().name(), "");
    assert_eq!(
        c.respond("sekarang jam berapa?", "08.12", true),
        Action::Reply("Sekarang pukul 08.12.".into())
    );
    assert_eq!(
        c.respond("Hai!", "", true),
        Action::Reply("Hai, Key. Gimana harimu?".into())
    );
    assert_eq!(c.respond("bahas topik lain", "", true), Action::Ask);
}

#[test]
fn capabilities_are_answered_locally() {
    let mut c = Conversation::default();
    for question in [
        "apa saja yang bisa kamu buat?",
        "apakah kamu bisa membuatkan aku gambar?",
    ] {
        assert!(
            matches!(c.respond(question,"",true),Action::Reply(text) if text.contains("belum bisa"))
        );
    }
    assert_eq!(c.respond("bikin prompt gambar", "", true), Action::Ask);
}

#[test]
fn movement_commands_are_local() {
    let mut chat = Conversation::default();
    for (text, expected) in [
        ("Panggil kupu-kupu!", "butterfly"),
        ("dadah", "wave"),
        ("Makasih ya!", "grateful"),
        ("Semangatin aku.", "cheer"),
        ("Beri hormat", "bow"),
        ("ayo menari", "dance"),
        ("peregangan", "stretch"),
    ] {
        assert!(matches!(chat.respond(text,"",true), Action::Perform(kind,_) if kind == expected));
    }
    assert_eq!(
        chat.respond("jelaskan metamorfosis kupu-kupu", "", true),
        Action::Ask
    );
}

#[test]
fn controls_bypass_ai() {
    let mut chat = Conversation::default();
    assert_eq!(chat.respond("Jeda fokus.", "", true), Action::Pause(true));
    assert_eq!(
        chat.respond("Lanjut fokus!", "", true),
        Action::Pause(false)
    );
    assert_eq!(chat.respond("Ulangi.", "", true), Action::Repeat);
}

#[test]
fn natural_timer_commands_stay_local() {
    let mut chat = Conversation::default();
    for ai in [true, false] {
        for (input, expected) in [
            (
                "Halo, pasang timer selama dua menit Belajar JS!",
                timer("timer 120 detik Belajar JS"),
            ),
            ("Set timer semenit.", timer("timer 60 detik")),
            ("Tambah lima menit lagi.", Action::Adjust(300)),
            ("Perpanjang fokus setengah jam", Action::Adjust(1800)),
            ("Kurangi timer 1 menit 15 detik", Action::Adjust(-75)),
            ("Berapa menit lagi?", Action::Remaining),
        ] {
            assert_eq!(chat.respond(input, "", ai), expected);
        }
    }
    for input in [
        "tambah 2",
        "tambahkan 5 menit ke contoh ini",
        "potong paragraf terakhir",
    ] {
        assert_eq!(chat.respond(input, "", true), Action::Ask);
    }
    for input in ["tambah 0 menit", "kurangi timer 25 jam", "tambah timer"] {
        assert!(matches!(chat.respond(input, "", true), Action::Reply(_)));
    }
}

#[test]
fn timers_are_bounded_and_preserve_text() {
    assert_eq!(
        timer("ingatkan 2 menit Ambil Air"),
        Action::Start(Duration::from_secs(120), "Ambil Air".into())
    );
    assert_eq!(
        timer("ingetin aku Minum Air 2 menit lagi"),
        timer("ingatkan 2 menit Minum Air")
    );
    for bad in [
        "timer 0",
        "timer 25 jam",
        "timer 18446744073709551615 jam",
        "timer 1 minggu",
    ] {
        assert!(matches!(timer(bad), Action::Reply(_)));
    }
}
