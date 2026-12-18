use super::*;
use crate::assistant::speech;
use std::cell::Cell;

#[test]
#[ignore = "perlu GTK, model lokal, dan izin memakai kuota Gemini"]
fn spoken_reply_latency() {
    assert_eq!(std::env::var("SHOREKEEPER_TEST_AI").as_deref(), Ok("1"));
    gtk::init().expect("GTK");
    let context = glib::MainContext::default();
    context.block_on(async {
        let voice = speech::speaker(speech::Style::Natural).expect("model");
        let sample =
            speech::synthesize(&voice, "Kasih aku satu tips singkat supaya fokus belajar.")
                .await
                .expect("sampel");
        drop(voice);
        let args = [
            "/usr/bin/ffmpeg",
            "-v",
            "error",
            "-f",
            "s16le",
            "-ar",
            "22050",
            "-ac",
            "1",
            "-i",
            "pipe:0",
            "-ar",
            "16000",
            "-f",
            "s16le",
            "pipe:1",
        ];
        let converter = gio::Subprocess::newv(
            &args.map(std::ffi::OsStr::new),
            gio::SubprocessFlags::STDIN_PIPE | gio::SubprocessFlags::STDOUT_PIPE,
        )
        .expect("ffmpeg");
        let (pcm, _) = converter
            .communicate_future(Some(&sample))
            .await
            .expect("konversi");
        let pcm = pcm.expect("audio");
        let ready = Rc::new(Cell::new(None));
        let text_ready = Rc::new(Cell::new(None));
        let audio = ready.clone();
        let text = text_ready.clone();
        let chat = Chat::new(true, move |event| {
            match event {
                Event::Reply => text.set(Some(Instant::now())),
                Event::Speech(data) if !data.is_empty() => audio.set(Some(Instant::now())),
                _ => {}
            }
            true
        });
        chat.show();
        chat.prepare_ai();
        glib::timeout_future(Duration::from_secs_f64(pcm.len() as f64 / 32000.0)).await;
        let start = Instant::now();
        chat.prewarm_voice();
        let question = speech::transcribe(&pcm).await.expect("Whisper");
        println!("Transkrip {question:?} dalam {:?}", start.elapsed());
        assert!(question.to_lowercase().contains("belajar"));
        chat.wake.direct.set(true);
        chat.process(question);
        while ready.get().is_none() {
            assert!(start.elapsed() < Duration::from_secs(50));
            glib::timeout_future(Duration::from_millis(25)).await;
        }
        let text = text_ready.get().expect("balasan teks");
        let audio = ready.get().expect("suara");
        assert!(
            chat.memory
                .borrow()
                .last_question(Provider::Gemini)
                .is_some()
        );
        println!(
            "Teks setelah {:?}, dubbing {:?}, total sampai PCM {:?}",
            text - start,
            audio - text,
            audio - start
        );
        chat.window.hide();
    });
}
