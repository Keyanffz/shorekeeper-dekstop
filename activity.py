"""Isyarat aktivitas lokal untuk animasi Shorekeeper."""
import re
from pathlib import Path


def keyboard_counters():
    """Hanya penghitung transfer perangkat. Receiver campuran mouse dilewati."""
    keyboards, mice = set(), set()
    for device in Path('/sys/class/input').glob('event*/device'):
        try:
            parents = device.resolve().parents
            usb = next((p / 'urbnum' for p in parents if (p / 'urbnum').is_file()), None)
            rel = int((device / 'capabilities/rel').read_text().strip(), 16)
            if usb and rel & 3:
                mice.add(usb)
            keys = int(''.join((device / 'capabilities/key').read_text().split()), 16)
            if not all(keys & (1 << k) for k in (16, 30, 44, 57)):
                continue
            if usb:
                keyboards.add(usb)
            elif any(p.name == 'i8042' for p in parents):
                irq = Path('/sys/kernel/irq/1')
                if (irq / 'actions').read_text().strip() == 'i8042':
                    keyboards.add(irq / 'per_cpu_count')
        except (OSError, ValueError):
            continue
    return keyboards - mice


def counts(paths):
    result = {}
    for path in paths:
        try:
            result[path] = sum(map(int, path.read_text().strip().split(',')))
        except (OSError, ValueError):
            pass
    return result


def app_activity(client):
    classes = [client.get(k, '').lower() for k in ('class', 'initialClass')]
    if 'game' in client.get('tags', []) or any(
        c == 'gamescope' or re.fullmatch(r'steam_app_\d+|.*-win64-shipping(?:\.exe)?|minecraft(?:\*? \d.*)?|wuthering waves', c)
        for c in classes
    ):
        return 'game'
    if any(c.rsplit('.', 1)[-1] in ('okular', 'evince', 'papers', 'zathura') for c in classes):
        return 'reading'
    return ''


class Activity:
    def __init__(self):
        self.previous = {}
        self.last_input = float('-inf')
        self.app = None
        self.since = 0
        self.next_cue = 0
        self.hidden_game = False

    def cue(self, client, counters, now, paused):
        kind = app_activity(client)
        delta = sum(max(0, n - self.previous.get(path, n)) for path, n in counters.items())
        self.previous = counters
        if paused:
            self.hidden_game |= kind == 'game' and client.get('fullscreen', 0) >= 2
            self.last_input = float('-inf')
            self.app = None
            return None
        app = client.get('address')
        if app != self.app:
            self.app, self.since = app, now
            self.next_cue = min(self.next_cue, now + 1.5)
            self.last_input = float('-inf')
        if self.hidden_game:
            self.hidden_game = False
            self.next_cue = now + 10
            return 'game'
        if not app:
            return None
        if not kind and delta >= 2:
            # Dua sampel berdekatan membedakan rentetan ketikan dari satu pintasan.
            if now - self.last_input <= 1.2:
                kind = 'typing'
            self.last_input = now
        if not kind or now < self.next_cue or (kind != 'typing' and now - self.since < 2):
            return None
        self.next_cue = now + {'typing': 10, 'game': 28, 'reading': 38}[kind]
        return kind
