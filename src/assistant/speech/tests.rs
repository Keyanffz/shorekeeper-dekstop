use super::*;

#[test]
#[ignore = "perlu model suara lokal dan ffmpeg"]
fn voice_round_trip() {
    glib::MainContext::new().block_on(async {
        let voice = speaker(Style::Natural).expect("mesin suara");
        let raw = synthesize(&voice, "Halo, sekarang jam berapa?")
            .await
            .expect("suara");
        let raw = Style::Natural.apply(&raw).await.expect("audio Indonesia");
        let args = [
            "/usr/bin/ffmpeg",
            "-loglevel",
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
        let convert = gio::Subprocess::newv(
            &args.map(std::ffi::OsStr::new),
            gio::SubprocessFlags::STDIN_PIPE | gio::SubprocessFlags::STDOUT_PIPE,
        )
        .expect("ffmpeg");
        let (pcm, _) = convert
            .communicate_future(Some(&raw))
            .await
            .expect("konversi");
        let text = transcribe(&pcm.expect("PCM")).await.expect("Whisper");
        println!("Transkrip uji: {text}");
        assert!(text.to_lowercase().contains("jam berapa"));
    });
}

#[test]
fn repeated_transcript() {
    assert_eq!(
        single_sentence("Jam berapa? Jam berapa? Jam berapa?"),
        "Jam berapa?"
    );
    assert_eq!(
        single_sentence("Jam berapa? Apa kabar?"),
        "Jam berapa? Apa kabar?"
    );
}

#[test]
fn rejects_silence_and_encodes_mono() {
    assert!(wav(&[0; 16000]).is_none());
    assert!(wav(&[255; 100]).is_none());
    let pcm = [1000i16.to_le_bytes(); 8000].concat();
    let data = wav(&pcm).expect("WAV");
    assert_eq!(&data[24..28], &16000u32.to_le_bytes());
    assert_eq!(&data[44..], pcm);
}
