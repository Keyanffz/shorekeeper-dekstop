"""Balasan Indonesia lokal untuk keluaran PCM mono pet."""

import re
import subprocess
import sys

SMALL = "nol satu dua tiga empat lima enam tujuh delapan sembilan sepuluh sebelas".split()


def number(n):
    if n < 12:
        return SMALL[n]
    if n < 20:
        return SMALL[n - 10] + " belas"
    if n < 100:
        tens, rest = divmod(n, 10)
        start = SMALL[tens] + " puluh"
    else:
        hundreds, rest = divmod(n, 100)
        start = "seratus" if hundreds == 1 else SMALL[hundreds] + " ratus"
    return start + (" " + number(rest) if rest else "")


def clock(match):
    hour, minute = map(int, match.groups())
    if not minute:
        return "pukul " + number(hour) + " tepat"
    return f"pukul {number(hour)} lewat {number(minute)} menit"


def spoken(text):
    text = re.sub(r"\bpukul\s+([01]?\d|2[0-3])[.:]([0-5]\d)\b", clock, text, flags=re.I)
    text = re.sub(r"\b(\d{1,3})\s+(?=jam\b|menit\b|detik\b)", lambda m: number(int(m[1])) + " ", text)
    text = re.sub(r"\bShorekeeper\b", "Syor Kiper", text, flags=re.I)
    return " ".join(text.split())


def synthesize(tts, style, text):
    import numpy as np

    text = spoken(text)
    _, unsupported = tts.model.text_processor.validate_text(text)
    text = text.translate({ord(c): " " for c in unsupported}).strip()
    if not text:
        return b""
    wave, _ = tts.synthesize(text, style, lang="id",
                             total_steps=10, speed=1.0, silence_duration=0.24)
    peak = float(np.max(np.abs(wave)))
    if not np.isfinite(peak) or peak < 0.001:
        return b""
    wave *= min(2.0, 0.88 / peak)
    # Pertahankan laju sampel yang dipakai rodio dan sinkronisasi bibir.
    return subprocess.run([
        "/usr/bin/ffmpeg", "-v", "error", "-f", "f32le", "-ar", str(tts.sample_rate),
        "-ac", "1", "-i", "pipe:0", "-ar", "22050", "-f", "s16le", "pipe:1",
    ], input=wave.astype("<f4", copy=False).tobytes(), check=True, stdout=subprocess.PIPE).stdout


def serve(source, output, generate):
    for line in source:
        pcm = generate(line.decode("utf-8").rstrip("\n"))
        output.write(len(pcm).to_bytes(4, "little"))
        output.write(pcm)
        output.flush()


def main():
    from supertonic import TTS

    tts = TTS(model_dir=sys.argv[1], auto_download=False,
              intra_op_num_threads=4, inter_op_num_threads=1)
    style = tts.get_voice_style("F3")
    if sys.argv[2:] == ["--worker"]:
        serve(sys.stdin.buffer, sys.stdout.buffer, lambda text: synthesize(tts, style, text))
    else:
        sys.stdout.buffer.write(synthesize(tts, style, sys.stdin.buffer.read().decode("utf-8")))


if __name__ == "__main__":
    main()
