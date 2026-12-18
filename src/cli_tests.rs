use super::*;

fn args(list: &[&str]) -> Vec<String> {
    list.iter().map(|s| s.to_string()).collect()
}

#[test]
fn parses_command_line() {
    assert!(matches!(parse(&[]), Ok(Mode::Toggle { fps: false })));
    assert!(matches!(
        parse(&args(&["--fps"])),
        Ok(Mode::Toggle { fps: true })
    ));
    assert!(matches!(
        parse(&args(&["--snapshot", "a.png"])),
        Ok(Mode::Snapshot {
            height: 900,
            veil: true,
            ..
        })
    ));
    let shot = parse(&args(&["--snapshot", "a.png", "600", "0", "dance"]));
    let Ok(Mode::Snapshot {
        height, veil, pose, ..
    }) = shot
    else {
        panic!("snapshot")
    };
    assert_eq!((height, veil, pose), (600, false, Some("dance")));
    assert!(parse(&args(&["--snapshot", "a.png", "600", "0", "asing"])).is_err());
    assert!(parse(&args(&["--snapshot", "a.png", "x"])).is_err());
    assert!(parse(&args(&["--cek"])).is_err());
}
