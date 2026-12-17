use super::*;

#[test]
#[ignore = "perlu Weston dan PipeWire privat dengan ucapan sintetis"]
fn wake_without_window() {
    assert_eq!(
        std::env::var("PIPEWIRE_REMOTE").as_deref(),
        Ok("sk-test-private")
    );
    gtk::init().expect("GTK");
    let events = Rc::new(RefCell::new(Vec::new()));
    let seen = events.clone();
    let peak = Rc::new(std::cell::Cell::new(0));
    let meter = peak.clone();
    let chat = Chat::new(true, move |event| {
        match event {
            Event::Mic(state) => seen.borrow_mut().push(state),
            Event::Level(n) => meter.set(meter.get().max(n)),
            Event::Speech(data) if !data.is_empty() => seen.borrow_mut().push("audio"),
            _ => {}
        }
        true
    });
    chat.entry.set_text("draf");
    chat.model.take();
    let visible = std::env::var_os("SHOREKEEPER_TEST_OPEN").is_some();
    chat.allow_wake(true);
    if visible {
        chat.show();
    }
    let context = glib::MainContext::default();
    let mut greeted = false;
    for _ in 0..400 {
        context.block_on(glib::timeout_future(Duration::from_millis(100)));
        if !greeted && events.borrow().contains(&"audio") {
            assert_eq!(*events.borrow(), ["waiting", "greeting", "audio"]);
            context.block_on(glib::timeout_future(Duration::from_millis(350)));
            assert!(!events.borrow().contains(&"listening"));
            chat.playback_ended();
            greeted = true;
        }
        if events.borrow().iter().filter(|e| **e == "audio").count() == 2
            || events.borrow().contains(&"failed")
        {
            break;
        }
    }
    assert_eq!(
        *events.borrow(),
        [
            "waiting",
            "greeting",
            "audio",
            "listening",
            "thinking",
            "audio"
        ]
    );
    let history = chat
        .buffer
        .text(&chat.buffer.start_iter(), &chat.buffer.end_iter(), false)
        .unwrap();
    assert!(history.contains("Sekarang pukul"), "{history}");
    assert!(peak.get() > 0 && peak.get() <= 5);
    assert_eq!(chat.window.is_visible(), visible);
    assert_eq!(chat.entry.text(), "draf");
    if visible {
        assert!(chat.session_command("Mode ngobrol!"));
        assert!(chat.session_active());
        for _ in 0..100 {
            context.block_on(glib::timeout_future(Duration::from_millis(100)));
            if events.borrow().len() >= 7 {
                break;
            }
        }
    }
    chat.playback_ended();
    for _ in 0..100 {
        context.block_on(glib::timeout_future(Duration::from_millis(100)));
        if events.borrow().last() == Some(&"waiting") {
            break;
        }
    }
    assert_eq!(events.borrow().last(), Some(&"waiting"));
    if visible {
        assert_eq!(&events.borrow()[6..], &["audio", "listening", "waiting"]);
        assert!(!chat.session_active());
    }
    chat.allow_wake(false);
    context.block_on(glib::timeout_future(Duration::from_millis(400)));
    assert_eq!(events.borrow().last(), Some(&"off"));
}
