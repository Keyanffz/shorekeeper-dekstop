"""Uji alur mikrofon tanpa perangkat, model, atau rekaman pengguna."""
import unittest

from wake import capture, gated, listen


SILENCE = bytes(1280)
VOICE = (1500).to_bytes(2, "little") * 640
ECHO = (2500).to_bytes(2, "little") * 640


class Trigger:
    def __init__(self, words):
        self.words = iter(words)

    def create_stream(self):
        return self

    def accept_waveform(self, rate, samples):
        self.ready = True

    def is_ready(self, stream):
        return self.ready

    def decode_stream(self, stream):
        self.ready = False

    def get_result(self, stream):
        return next(self.words, "")


class WakeTest(unittest.TestCase):
    def run_audio(self, words, frames, follow=False):
        events = []
        audio = listen(lambda: Trigger(words), iter(frames), events.append, follow)
        return events, audio

    def test_vad_follow_up_ignores_continuous_background(self):
        class Detector:
            def reset(self):
                self.count = 0

            def accept_waveform(self, x):
                self.count += 1

            def is_speech_detected(self):
                return 16 <= self.count < 48

            def empty(self):
                return self.count < 48

        vad = Detector()
        for _ in range(2):
            events = []
            source = iter([SILENCE] * 4 + [ECHO] * 12 + [VOICE] * 20 + [ECHO] * 150)
            audio = listen(lambda: self.fail("model panggil dimuat"), source, events.append, True, vad)
            self.assertEqual(events[0], "listening")
            self.assertIn(VOICE * 20, audio)
            self.assertEqual(vad.count, 48)

    def test_finish_button_does_not_wait_for_silence(self):
        source = iter([VOICE] * 9 + [None] + [ECHO] * 10)
        self.assertEqual(capture(source, .002, lambda _: None), VOICE * 9)
        self.assertEqual(next(source), ECHO)

    def test_short_pause_keeps_both_phrases(self):
        phrase = [VOICE] * 15 + [SILENCE] * 9 + [VOICE] * 20
        source = iter(phrase + [SILENCE] * 30)
        self.assertTrue(capture(source, .002, lambda _: None).startswith(b"".join(phrase)))

    def test_quiet_gap_keeps_onset(self):
        frames = [SILENCE] * 500 + [VOICE] * 5
        active = list(gated(frames, []))
        self.assertEqual(len(active), 29 + 10 + 5)
        self.assertEqual([i for i, _, reset in active if reset], [490])
        self.assertEqual([i for i, samples, _ in active if samples.any()], list(range(500, 505)))

    def test_follow_up_skips_keyword_model(self):
        frames = [SILENCE] * 10 + [VOICE] * 15 + [SILENCE] * 30
        audio = listen(lambda: self.fail("model dimuat"), iter(frames), lambda _: None, True)
        self.assertIn(VOICE, audio)

    def test_wait_for_end_of_greeting(self):
        frames = [SILENCE] * 2 + [ECHO] * 40 + [None] + [ECHO] * 4
        frames += [SILENCE] * 10 + [VOICE] * 17 + [SILENCE] * 30
        events, audio = self.run_audio(["halo", "name"], frames)
        self.assertEqual(events[:3], ["waiting", "greeting", "listening"])
        self.assertNotIn(ECHO, audio)
        self.assertIn(VOICE, audio)
        self.assertIn("level 0", events)

    def test_single_word_and_long_gap_do_not_trigger(self):
        for words in (["halo"], ["name"], ["halo"] + [""] * 70 + ["name"]):
            self.assertEqual(self.run_audio(words, [VOICE] * 90), (["waiting"], None))

    def test_follow_up_and_timeout(self):
        events, audio = self.run_audio([], [SILENCE] * 180, True)
        self.assertEqual(events, ["listening", "waiting"])
        self.assertIsNone(audio)
        frames = [SILENCE] * 10 + [VOICE] * 20 + [SILENCE] * 30
        events, audio = self.run_audio([], frames, True)
        self.assertEqual(events[0], "listening")
        self.assertNotIn("greeting", events)
        self.assertIn(VOICE, audio)

    def test_short_noise_and_maximum_length(self):
        frames = [SILENCE] * 10 + [VOICE] * 2 + [SILENCE] * 160
        self.assertIsNone(self.run_audio([], frames, True)[1])
        audio = self.run_audio([], [SILENCE] * 10 + [VOICE] * 700, True)[1]
        self.assertEqual(len(audio), 25 * 16000 * 2)


if __name__ == "__main__":
    unittest.main()
