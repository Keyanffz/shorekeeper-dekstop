import io
import unittest

from dubbing import serve, spoken


class DubbingTest(unittest.TestCase):
    def test_clock(self):
        self.assertEqual(spoken("Sekarang pukul 09.05."), "Sekarang pukul sembilan lewat lima menit.")
        self.assertEqual(spoken("pukul 11:00"), "pukul sebelas tepat")
        self.assertEqual(spoken("versi 1.23"), "versi 1.23")

    def test_timer(self):
        self.assertEqual(spoken("Sisa 25 menit 12 detik."), "Sisa dua puluh lima menit dua belas detik.")
        self.assertEqual(spoken("120 menit"), "seratus dua puluh menit")

    def test_name(self):
        self.assertEqual(spoken("Halo, Shorekeeper!"), "Halo, Syor Kiper!")

    def test_worker_frames_binary_audio_and_empty_response(self):
        source = io.BytesIO("Halo…\n\nDua\n".encode())
        output = io.BytesIO()
        serve(source, output, {"Halo…": b"\x00\x0a", "": b"", "Dua": b"1234"}.__getitem__)
        output.seek(0)
        for expected in (b"\x00\x0a", b"", b"1234"):
            size = int.from_bytes(output.read(4), "little")
            self.assertEqual(output.read(size), expected)
        self.assertEqual(output.read(), b"")
