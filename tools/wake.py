"""Pengenal panggilan lokal. Hanya ucapan sesudah panggilan keluar lewat stdout."""
from base64 import b64encode
from collections import deque
import os
from pathlib import Path
import select
import subprocess
import sys

import numpy as np


def detector(folder):
    import sherpa_onnx

    files = {key: str(next(folder.glob(key + "-*.onnx")))
             for key in ("encoder", "decoder", "joiner")}
    return sherpa_onnx.KeywordSpotter(
        **files, tokens=str(folder / "tokens.txt"), num_threads=1,
        keywords_file=str(Path(__file__).with_name("keywords.txt")),
        keywords_threshold=0.055, keywords_score=2.6, num_trailing_blanks=1)


def frames(mic):
    # 40 ms PCM mono. EOF pada stdin berarti pet sudah berhenti.
    block = bytearray()
    while True:
        ready, _, _ = select.select([mic, sys.stdin], [], [], 10)
        if sys.stdin in ready:
            if os.read(sys.stdin.fileno(), 1) != b"1":
                return
            yield None
            continue
        if not ready:
            return
        data = os.read(mic.fileno(), 1280 - len(block))
        if not data:
            return
        block.extend(data)
        if len(block) == 1280:
            yield bytes(block)
            block.clear()


def samples(frame):
    return np.frombuffer(frame, dtype="<i2").astype(np.float32) / 32768


def energy(x):
    return float(np.sqrt(np.mean(x * x)))


def voice_detector(folder):
    model = folder / "silero_vad.onnx"
    if not model.is_file():
        return None
    try:
        import sherpa_onnx
        config = sherpa_onnx.VadModelConfig()
        config.silero_vad.model = str(model)
        config.silero_vad.threshold = 0.4
        config.silero_vad.min_speech_duration = 0.13
        config.silero_vad.min_silence_duration = 0.56
        config.silero_vad.max_speech_duration = 26
        return sherpa_onnx.VoiceActivityDetector(config, buffer_size_in_seconds=30)
    except (ImportError, RuntimeError, ValueError, AttributeError):
        return None


def capture(source, threshold, emit, vad=None):
    # VAD baru memastikan awal ucapan setelah beberapa bingkai.
    before = deque(maxlen=12 if vad is not None else 6)
    audio = []
    voiced = quiet = 0
    peak = previous = 0
    for index, frame in enumerate(source):
        if frame is None:  # Tombol Selesai
            return b"".join(audio or before) or None
        x = samples(frame)
        level = energy(x)
        peak = max(peak, level)
        if index % 3 == 2:
            meter = min(5, 1 + int(np.log2(peak / threshold))) if peak >= threshold else 0
            if meter != previous:
                emit(f"level {meter}")
                previous = meter
            peak = 0
        if vad is not None:
            vad.accept_waveform(x)
            if audio:
                audio.append(frame)
            else:
                before.append(frame)
                if vad.is_speech_detected() or not vad.empty():
                    audio.extend(before)
                elif index >= 149:
                    return None
            if not vad.empty() or len(audio) >= 625:
                return b"".join(audio)
            continue
        if not audio:
            before.append(frame)
            if level < threshold:
                if index >= 150:
                    return None
                continue
            audio.extend(before)
        else:
            audio.append(frame)
        if level >= threshold:
            voiced += 1
            quiet = 0
        else:
            quiet += 1
        if quiet >= 17 or len(audio) >= 625:
            if voiced >= 5:
                return b"".join(audio)
            if index >= 150:
                return None
            audio.clear()
            before.clear()
            voiced = quiet = 0
    return None


def take_turn(source, emit, ambient, vad=None):
    # Abaikan sisa bunyi pengeras suara dan ukur derau latar.
    for _ in range(4):
        frame = next(source, None)
        if frame is None:
            return None
        if len(ambient) < 4:
            ambient.append(energy(samples(frame)))
    if vad is not None:
        vad.reset()
    emit("listening")
    floor = float(np.percentile(ambient, 15))
    return capture(source, min(0.035, max(0.002, floor * 2.4)), emit, vad)


def gated(source, ambient):
    # Sisakan 400 ms sebelum bunyi agar suku kata awal tidak terpotong.
    before = deque(maxlen=10)
    quiet = 0
    for tick, frame in enumerate(source):
        x = samples(frame)
        level = energy(x)
        ambient.append(level)
        quiet = quiet + 1 if level < 0.0008 else 0
        if quiet >= 30:
            before.append((tick, x))
            continue
        if before:
            first = True
            while before:
                age, saved = before.popleft()
                yield age, saved, first
                first = False
        if 0.001 < level < 0.04:
            x *= min(6, 0.04 / level)
        yield tick, x, False


def listen(load_detector, source, emit, follow=False, vad=None):
    if follow:
        audio = take_turn(source, emit, [], vad)
        if audio:
            return audio
    spotter = load_detector()
    stream = spotter.create_stream()
    ambient = deque(maxlen=125)
    halo_until = -1
    for tick, x, reset in gated(source, ambient):
        if tick == 0:
            emit("waiting")
        if reset:
            stream = spotter.create_stream()
        stream.accept_waveform(16000, x)
        while spotter.is_ready(stream):
            spotter.decode_stream(stream)
            word = spotter.get_result(stream)
            if not word:
                continue
            # Jangan reset setelah halo, awal nama bisa sudah masuk buffer.
            if word == "halo":
                halo_until = tick + 60
                continue
            if word != "shorekeeper" and not (word == "name" and tick <= halo_until):
                continue
            halo_until = -1
            emit("greeting")
            # Buang bunyi salam sampai pemutar menandai akhir audio.
            for discarded in source:
                if discarded is None:
                    break
            else:
                return None
            audio = take_turn(source, emit, ambient, vad)
            if audio:
                return audio
            stream = spotter.create_stream()
            emit("waiting")
            break
    return None


def main():
    mode = sys.argv[2]
    folder = Path(sys.argv[1])
    vad = voice_detector(folder)
    command = ["/usr/bin/pw-record", "--raw", "--rate=16000",
               "--channels=1", "--format=s16", "-"]
    with subprocess.Popen(command, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE) as mic:
        try:
            source = frames(mic.stdout)
            if mode == "manual":
                audio = capture(source, 0.004, lambda _: None, vad)
            else:
                audio = listen(lambda: detector(folder), source, print, mode == "follow", vad)
        finally:
            mic.terminate()
    if audio:
        print("audio " + b64encode(audio).decode("ascii"))


if __name__ == "__main__":
    main()
