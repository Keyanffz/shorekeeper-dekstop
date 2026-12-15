use super::*;

fn client(address: &str, class: &str, fullscreen: i32) -> Client {
    Client {
        address: address.into(),
        class: class.into(),
        fullscreen,
        ..Client::default()
    }
}

fn kbd(n: u64) -> Counters {
    Counters::from([(PathBuf::from("kbd"), n)])
}

#[test]
fn cues_follow_the_old_timeline() {
    let app = client("editor", "code", 0);
    let game = Client {
        initial_class: "steam_app_123".into(),
        ..client("game", "", 2)
    };
    let reader = client("pdf", "org.kde.okular", 0);
    let mut a = Activity::default();
    assert_eq!(a.cue(Some(&app), kbd(1000), 0.0, false), None);
    assert_eq!(
        a.cue(Some(&app), kbd(1002), 1.0, false),
        None,
        "satu rentetan belum cukup"
    );
    assert_eq!(a.cue(Some(&app), kbd(1007), 1.5, false), Some(Cue::Typing));
    assert_eq!(
        a.cue(Some(&app), kbd(1010), 2.0, false),
        None,
        "jeda antarreaksi"
    );
    assert_eq!(
        a.cue(Some(&game), Counters::new(), 3.0, true),
        None,
        "jeda selama game fullscreen"
    );
    assert_eq!(
        a.cue(Some(&app), Counters::new(), 8.0, false),
        Some(Cue::Game),
        "semangat setelah fullscreen"
    );
    assert_eq!(a.cue(Some(&reader), Counters::new(), 10.0, false), None);
    assert_eq!(
        a.cue(Some(&reader), Counters::new(), 13.0, false),
        Some(Cue::Reading)
    );
    assert_eq!(a.cue(Some(&game), Counters::new(), 15.0, false), None);
    assert_eq!(
        a.cue(Some(&game), Counters::new(), 18.0, false),
        Some(Cue::Game),
        "game terlihat"
    );
    let new_device = Counters::from([(PathBuf::from("baru"), 25000)]);
    assert_eq!(
        a.cue(Some(&app), new_device, 20.0, false),
        None,
        "keyboard baru tidak memicu ketikan"
    );
}

#[test]
fn no_focused_window_means_no_cue() {
    let mut a = Activity::default();
    assert_eq!(a.cue(None, kbd(0), 0.0, false), None);
    assert_eq!(a.cue(None, kbd(50), 0.5, false), None);
    assert_eq!(
        a.cue(Some(&client("", "code", 0)), kbd(100), 1.0, false),
        None
    );
}

#[test]
fn recognises_games_and_readers() {
    let games = [
        "steam_app_1085660",
        "client-win64-shipping.exe",
        "-win64-shipping",
        "minecraft",
        "minecraft* 1.21.4",
        "minecraft 1.20",
        "wuthering waves",
        "gamescope",
    ];
    for class in games {
        assert_eq!(
            app_activity(&client("a", class, 0)),
            Some(Cue::Game),
            "{class}"
        );
    }
    let others = [
        "steam_app_",
        "steam_app_x1",
        "minecraft launcher",
        "minecraftx",
        "code",
        "kitty",
    ];
    for class in others {
        assert_eq!(app_activity(&client("a", class, 0)), None, "{class}");
    }
    assert_eq!(app_activity(&client("a", "Zathura", 0)), Some(Cue::Reading));
    let tagged = Client {
        tags: vec!["game".into()],
        ..client("a", "kitty", 0)
    };
    assert_eq!(app_activity(&tagged), Some(Cue::Game));
}

#[test]
fn counters_sum_per_cpu_values_and_skip_missing_files() {
    let dir = std::env::temp_dir().join(format!("shorekeeper-counts-{}", std::process::id()));
    fs::create_dir_all(&dir).expect("folder");
    let (irq, usb) = (dir.join("per_cpu_count"), dir.join("urbnum"));
    fs::write(&irq, "3,0,4,10\n").expect("tulis");
    fs::write(&usb, "42\n").expect("tulis");
    let c = counts(&[irq.clone(), usb.clone(), dir.join("tidak-ada")]);
    assert_eq!(
        (c.get(&irq), c.get(&usb), c.len()),
        (Some(&17), Some(&42), 2)
    );
    assert!(
        keyboard_counters(&dir.join("tidak-ada")).is_empty(),
        "sysfs tidak ada"
    );
}

#[test]
fn reads_low_word_of_capability_bitmap() {
    let dir = std::env::temp_dir().join(format!("shorekeeper-caps-{}", std::process::id()));
    fs::create_dir_all(&dir).expect("folder");
    let caps = dir.join("key");
    fs::write(&caps, "1 0 0 fffffffffffffffe\n").expect("tulis");
    let word = read_hex_word(&caps).expect("terbaca");
    assert!(KEYBOARD_KEYS.iter().all(|k| word & (1 << k) != 0));
}

#[test]
fn input_is_independent_of_typing_gestures() {
    let mut activity = Activity::default();
    for (count, paused, expected) in [
        (10, false, false),
        (11, false, true),
        (11, false, false),
        (14, true, false),
    ] {
        assert_eq!(activity.cue(None, kbd(count), 0.0, paused), None);
        assert_eq!(activity.had_input(), expected);
    }
}
