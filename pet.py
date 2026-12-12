#!/usr/bin/env python3
"""Desktop pet Shorekeeper: web/ di jendela layer-shell kecil di atas semua jendela.

python pet.py          nyalakan; kalau sudah nyala, matikan (shortcut SUPER+P)
Klik kanan di karakter untuk memilih Tetap di tempat atau Suara.
python pet.py --cek    cek logika tanpa layar
python pet.py --snapshot out.png [tinggi] [tudung 1/0]   simpan render canvas pet ke PNG (alat cek tampilan, bukan screenshot layar)
"""
import base64
import ctypes
import fcntl
import glob
import json
import math
import os
import random
import re
import signal
import socket
import subprocess
import sys
import threading
import time
from activity import Activity, counts, keyboard_counters
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.abspath(__file__))
NS = 'shorekeeper-pet'
SERVED = ('/web/', '/build/shorekeeper.glb', '/build/shading/', '/node_modules/three/')
ASPECT = 0.68  # lebar/tinggi jendela: badan penuh, rok, dan tangan yang melambai muat
HEIGHT_MIN, HEIGHT_MAX, HEIGHT_START = 200, 1000, 420
GRAVITY = 2600  # px/s²
LOW_BATTERY = 20  # persen
HOP = 0.25  # tinggi lompatan kaget saat notifikasi, kali tinggi pet
VOICE_DIR, VOICE_EXT = os.path.join(ROOT, 'suara'), ('.ogg', '.wav', '.flac', '.mp3')  # klip ucapan, lihat suara/BACA.txt
PIDFILE = os.path.join(os.environ.get('XDG_RUNTIME_DIR', '/tmp'), 'shorekeeper-pet.pid')
LOCKFILE = os.path.join(os.environ.get('XDG_RUNTIME_DIR', '/tmp'), 'shorekeeper-pet.lock')
STATE = os.path.join(os.environ.get('XDG_STATE_HOME', os.path.expanduser('~/.local/state')), 'shorekeeper-pet.json')
SOCK = os.path.join(os.environ.get('XDG_RUNTIME_DIR', ''), 'hypr',
                    os.environ.get('HYPRLAND_INSTANCE_SIGNATURE', ''), '.socket.sock')


def hypr(cmd):
    with socket.socket(socket.AF_UNIX) as s:
        s.connect(SOCK)
        s.sendall(cmd.encode())
        return b''.join(iter(lambda: s.recv(65536), b'')).decode()


def cursor_pos():
    x, y = (float(v) for v in hypr('cursorpos').split(','))
    return x, y


def logical_size(mon):
    return round(mon['width'] / mon['scale']), round(mon['height'] / mon['scale'])


def visible_clients(mon, clients):
    ws = {mon['activeWorkspace']['name'], mon['specialWorkspace']['name']} - {''}
    return [c for c in clients if c['mapped'] and not c['hidden'] and c['workspace']['name'] in ws]


# Lapisan Top tertutup app fullscreen, jadi render dijeda; begitu juga saat layar mati.
def paused(mon, clients):
    return not mon.get('dpmsStatus', True) or any(c['fullscreen'] >= 2 for c in visible_clients(mon, clients))


def floor_lines(mon, clients, h):
    """Lantai (y, x0, x1, alamat jendela) di koordinat monitor: dasar layar dan atap jendela yang muat untuk pet."""
    sw, sh = logical_size(mon)
    lines = [(sh, 0, sw, None)]
    for c in visible_clients(mon, clients):
        top, x0 = c['at'][1] - mon['y'], c['at'][0] - mon['x']
        if c['fullscreen'] == 0 and top - h >= 0:
            lines.append((top, x0, x0 + c['size'][0], c['address']))
    return lines


def support(lines, cx, bottom):
    return next((l for l in lines if l[1] <= cx <= l[2] and abs(bottom - l[0]) <= 3), None)


def landing(lines, cx, prev_bottom, bottom):
    """Lantai teratas yang dilewati kaki saat jatuh dari prev_bottom ke bottom."""
    hits = [l for l in lines if l[1] <= cx <= l[2] and prev_bottom - 1 <= l[0] <= bottom]
    return min(hits, key=lambda l: l[0], default=None)


def walk_range(line, w):
    """Rentang titik tengah pet di lantai ini: di dasar layar seluruh badan tetap di layar, di atap jendela kaki tetap di atap."""
    margin = w / 2 if line[3] is None else w * 0.2
    return line[1] + margin, line[2] - margin


def choose_walk(cx, lo, hi, rnd):
    """(arah, tujuan titik tengah) jalan berikutnya, atau None kalau lantainya terlalu sempit."""
    if hi - lo < 40:
        return None
    d = rnd.choice((-1, 1))
    if (d > 0 and hi - cx < 40) or (d < 0 and cx - lo < 40):
        d = -d
    return d, max(lo, min(hi, cx + d * rnd.uniform(80, 400)))


def walk_step(speed, cruise, remaining, dt):
    # Rem sebelum tepi supaya kaki dan jendela berhenti di titik yang sama.
    accel = cruise / 0.28
    speed = min(cruise, speed + accel * dt, math.sqrt(2 * accel * remaining))
    return speed, min(remaining, speed * dt)


def clamp_pos(x, y, h, screen):
    w = round(h * ASPECT)
    return max(0, min(screen[0] - w, x)), max(0, min(screen[1] - h, y))


def window_top(y, h, seat_offset):
    # y + h tetap garis lantai untuk gravitasi, zoom, dan posisi tersimpan.
    return round(y + h * seat_offset)


def zoomed(x, y, h, direction, screen):
    """Satu langkah zoom (direction < 0 = besar) dengan titik tengah bawah (kaki) tetap."""
    nh = max(HEIGHT_MIN, min(HEIGHT_MAX, round(h * 1.1 if direction < 0 else h / 1.1)))
    nx = x + (round(h * ASPECT) - round(nh * ASPECT)) // 2
    return (*clamp_pos(nx, y + h - nh, nh, screen), nh)


def battery_low():
    for bat in glob.glob('/sys/class/power_supply/BAT*'):
        try:
            with open(f'{bat}/status') as s, open(f'{bat}/capacity') as c:
                return s.read().strip() == 'Discharging' and int(c.read()) <= LOW_BATTERY
        except (OSError, ValueError):
            pass
    return False


def load_state(path, screen):
    """Pulihkan posisi dan pilihan pet. File lama tetap memakai gerak otomatis."""
    try:
        with open(path) as f:
            s = json.load(f)
        h = max(HEIGHT_MIN, min(HEIGHT_MAX, int(s['h'])))
        return (*clamp_pos(float(s['x']), float(s['y']), h, screen), h, bool(s.get('veil', True)), bool(s.get('sound', True)), bool(s.get('stay', False)))
    except (OSError, ValueError, KeyError, TypeError):
        h = HEIGHT_START
        return float(screen[0] - round(h * ASPECT) - 40), float(screen[1] - h), h, True, True, False


def save_state(path, x, y, h, veil, sound=True, stay=False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    with open(path + '.tmp', 'w') as f:
        json.dump({'x': round(x), 'y': round(y), 'h': h, 'veil': veil, 'sound': sound, 'stay': stay}, f)
    os.replace(path + '.tmp', path)


def running_pid(path=PIDFILE):
    try:
        with open(path) as f:
            pid = int(f.read())
        with open(f'/proc/{pid}/cmdline', 'rb') as f:
            return pid if b'pet.py' in f.read() else None
    except (OSError, ValueError):
        return None


def single_instance(lock_path=LOCKFILE, pid_path=PIDFILE, wait=3.0, kill=os.kill):
    """Kunci yang dipegang selama pet hidup, jadi tidak pernah ada dua pet. None = jangan jalan:
    pet lain sedang tampil (lalu disembunyikan) atau tidak selesai menutup dalam `wait` detik."""
    lock = open(lock_path, 'w')
    deadline = time.time() + wait
    while True:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return lock
        except BlockingIOError:
            pid = running_pid(pid_path)
            if pid or time.time() > deadline:
                if pid:
                    kill(pid, signal.SIGTERM)
                lock.close()
                return None
            time.sleep(0.05)  # pet lama sedang memudar keluar (pidfile sudah dilepas): tunggu, lalu tampil


def die_with_parent():
    ctypes.CDLL('libc.so.6').prctl(1, signal.SIGTERM)  # PR_SET_PDEATHSIG


def voice_files(name, folder=VOICE_DIR):
    """Klip untuk kejadian `name`: <name>.ogg, <name>-2.wav, <name>_hai.mp3, dst. (bukan <name>ku.ogg)."""
    try:
        names = os.listdir(folder)
    except OSError:
        return []
    return sorted(os.path.join(folder, f) for f in names if f.lower().endswith(VOICE_EXT)
                  and re.fullmatch(rf'{re.escape(name)}([-_ ].*)?', os.path.splitext(f)[0]))


def play_pcm(pcm, rate):
    """Putar PCM s16le mono dari halaman. WebAudio WebKitGTK tidak bisa membuka perangkat audio, jadi halaman
    merender suaranya offline dan pet.py yang memutar (satu paplay per suara; dicampur PipeWire)."""
    try:
        p = subprocess.Popen(['paplay', '--raw', f'--rate={int(rate)}', '--channels=1', '--format=s16le',
                              f'--client-name={NS}'], stdin=subprocess.PIPE, stdout=subprocess.DEVNULL,
                             stderr=subprocess.DEVNULL, preexec_fn=die_with_parent)
    except OSError:
        return
    threading.Thread(target=p.communicate, args=(pcm,), daemon=True).start()


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.split('?')[0].startswith(SERVED):
            super().do_GET()
        else:
            self.send_error(404)

    def log_message(self, *args):
        pass


def main(snapshot=None):
    lock = single_instance(wait=0 if snapshot else 3.0, kill=(lambda *_: None) if snapshot else os.kill)
    if not lock:
        if snapshot:
            sys.exit('pet sedang tampil; sembunyikan dulu (Super+P) sebelum --snapshot')
        return
    if not snapshot:
        with open(PIDFILE, 'w') as f:
            f.write(str(os.getpid()))

    srv = ThreadingHTTPServer(('127.0.0.1', 0), partial(Handler, directory=ROOT))
    threading.Thread(target=srv.serve_forever, daemon=True).start()

    import cairo
    import gi
    gi.require_version('Gtk', '3.0')
    gi.require_version('Gdk', '3.0')
    gi.require_version('GtkLayerShell', '0.1')
    gi.require_version('WebKit2', '4.1')
    gi.require_foreign('cairo')
    from gi.repository import Gdk, Gio, GLib, GLibUnix, Gtk, GtkLayerShell, WebKit2

    mon = next(m for m in json.loads(hypr('j/monitors')) if m['focused'])
    screen = logical_size(mon)
    x, y, h, veil, sound, stay = load_state(STATE, screen)
    if snapshot:
        h = int(snapshot[1])
        x, y, veil, sound = float(screen[0] - round(h * ASPECT) - 10), float(screen[1] - h), snapshot[2] != '0', False
    st = {'mon': mon, 'screen': screen, 'clients': [], 'h': h, 'x': x, 'y': y, 'veil': veil, 'sound': sound, 'stay': stay, 'paused': None, 'cur': None, 'abs': None, 'drag': None, 'mode': 'idle', 'dir': 0,
          'vy': 0.0, 'walk_speed': 0.0, 'floor': None, 'target': 0, 'wait': 6.0, 'speed': 0.5 / 1.76, 'asleep': False, 'seat_offset': 0.0, 'ready': False, 'pending_hop': False, 'talking': None}
    rnd = random.Random()

    win = Gtk.Window(title=NS)
    GtkLayerShell.init_for_window(win)
    GtkLayerShell.set_namespace(win, NS)
    GtkLayerShell.set_layer(win, GtkLayerShell.Layer.TOP)
    GtkLayerShell.set_keyboard_mode(win, GtkLayerShell.KeyboardMode.NONE)
    GtkLayerShell.set_exclusive_zone(win, -1)  # margin dihitung dari tepi layar, bukan dari bawah bar
    GtkLayerShell.set_anchor(win, GtkLayerShell.Edge.TOP, True)
    GtkLayerShell.set_anchor(win, GtkLayerShell.Edge.LEFT, True)
    win.set_visual(win.get_screen().get_rgba_visual())
    win.set_app_paintable(True)

    # Kosongkan jendela jadi transparan sebelum WebKit sempat menggambar, supaya tidak ada kotak hitam/putih sekilas.
    def clear(_w, cr):
        cr.set_operator(cairo.OPERATOR_CLEAR)
        cr.paint()
        cr.set_operator(cairo.OPERATOR_OVER)
        return False

    win.connect('draw', clear)

    def place_top():
        GtkLayerShell.set_margin(win, GtkLayerShell.Edge.TOP, window_top(st['y'], st['h'], st['seat_offset']))

    def place(report=True):
        pos, prev = (round(st['x']), round(st['y'])), st.get('placed')
        if report and prev and pos != prev:
            pace = st['walk_speed'] / (st['speed'] * st['h'])
            js(f'window.pet?.moved({pos[0] - prev[0]}, {pos[1] - prev[1]}, {pace:.3f})')
        st['placed'] = pos
        GtkLayerShell.set_margin(win, GtkLayerShell.Edge.LEFT, round(st['x']))
        place_top()
        if st.get('placed_height') != st['h']:
            st['placed_height'] = st['h']
            w = round(st['h'] * ASPECT)
            win.set_size_request(w, st['h'])
            win.resize(w, st['h'])

    view = WebKit2.WebView()
    view.set_background_color(Gdk.RGBA(0, 0, 0, 0))
    view.get_settings().set_enable_write_console_messages_to_stdout(True)

    def js(code):
        view.evaluate_javascript(code, -1, None, None, None, None, None)

    frame_callback = 0
    last_tick = time.monotonic()

    def motion_frame(_win, _clock):
        nonlocal frame_callback
        if st['mode'] == 'idle' or st['paused'] or st['drag']:
            frame_callback = 0
            return False
        tick()
        return True

    def follow_frames():
        nonlocal frame_callback, last_tick
        if not frame_callback and st['mode'] != 'idle' and not st['paused'] and not st['drag']:
            last_tick = time.monotonic()
            frame_callback = win.add_tick_callback(motion_frame)

    def set_mode(mode, direction=0):
        if (mode, direction) != (st['mode'], st['dir']):
            st['mode'], st['dir'] = mode, direction
            st['walk_speed'] = 0.0
            follow_frames()
            print(f'pet: {mode} {direction}', flush=True)
            js(f'window.pet?.motion("{mode}", {direction})')

    def save():
        if snapshot:
            return
        try:
            save_state(STATE, st['x'], st['y'], st['h'], st['veil'], st['sound'], st['stay'])
        except OSError:
            pass

    def rest(lo=8, hi=25):
        set_mode('idle')
        st['wait'] = rnd.uniform(lo, hi)
        save()

    # Lompat kaget: kecepatan awal ke atas supaya puncaknya HOP × tinggi pet, lalu jatuh dan mendarat seperti biasa.
    def hop():
        if not st['stay'] and st['paused'] is False and not st['drag'] and st['mode'] != 'fall':
            st['vy'], st['floor'] = -math.sqrt(2 * GRAVITY * HOP * st['h']), None
            set_mode('fall')

    # Satu klip ucapan sekaligus (notifikasi memotong yang sedang bicara); halaman menggerakkan mulut selama diputar.
    def say(name, vol):
        files = voice_files(name)
        if not files or (st['talking'] and name != 'notif'):
            return
        if st['talking']:
            st['talking'].terminate()
        try:
            p = subprocess.Popen(['paplay', f'--volume={round(65536 * max(0.0, min(1.0, vol)))}', f'--client-name={NS}',
                                  rnd.choice(files)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                                 preexec_fn=die_with_parent)
        except OSError:
            return
        st['talking'] = p
        js('window.pet?.talk(true)')

        def finish():
            if st['talking'] is p:
                st['talking'] = None
                js('window.pet?.talk(false)')
            return False

        threading.Thread(target=lambda: (p.wait(), GLib.idle_add(finish)), daemon=True).start()

    def drag_tick():
        d = st['drag']
        if not d:
            return False
        try:
            cx, cy = cursor_pos()
        except (OSError, ValueError):
            return True
        st['x'], st['y'] = clamp_pos(d[2] + round(cx - d[0]), d[3] + round(cy - d[1]), st['h'], st['screen'])
        place()
        return True

    # Gerak jendela: jatuh dengan gravitasi, mendarat di dasar layar atau atap jendela, ikut terbawa jendela
    # tempatnya berdiri, dan sesekali jalan ke kiri/kanan. Animasinya di halaman (window.pet.motion).
    def tick():
        nonlocal last_tick
        now = time.monotonic()
        dt = min(now - last_tick, 0.15)
        last_tick = now
        if st['paused'] is not False or st['drag']:
            return True
        h = st['h']
        w = round(h * ASPECT)
        lines = floor_lines(st['mon'], st['clients'], h)
        previous_floor = st['floor']
        moved = next((line for line in lines if previous_floor and previous_floor[3]
                      and line[3] == previous_floor[3] and line != previous_floor), None)
        if moved:
            st['x'] += moved[1] - previous_floor[1]
            st['y'] += moved[0] - previous_floor[0]
        cx, bottom = st['x'] + w / 2, st['y'] + h
        if st['mode'] == 'fall':
            dy = st['vy'] * dt + 0.5 * GRAVITY * dt * dt
            st['vy'] += GRAVITY * dt
            land = landing(lines, cx, bottom, bottom + dy) if dy > 0 else None
            st['y'] = land[0] - h if land else st['y'] + dy
            if land:
                strength = max(0.16, min(1.0, st['vy'] / (3 * h)))
                st['vy'], st['floor'] = 0.0, land
                rest(3, 8)
                js(f'window.pet?.land({strength:.3f})')
            place()
            return True
        st['floor'] = f = support(lines, cx, bottom)
        if not f:
            st['pending_hop'] = False
            st['vy'] = 0.0
            set_mode('fall')
        elif st['mode'] == 'walk':
            lo, hi = walk_range(f, w)
            end = min(st['target'], hi) if st['dir'] > 0 else max(st['target'], lo)
            remaining = max(0, (end - cx) * st['dir'])
            speed, step = walk_step(st['walk_speed'], st['speed'] * h, remaining, dt)
            st['walk_speed'] = speed
            st['x'] += st['dir'] * step
            if step >= remaining:
                rest()
            place()
        elif moved:
            place()
        elif not st['stay'] and not st['asleep'] and not st['seat_offset']:
            st['wait'] -= dt
            nxt = choose_walk(cx, *walk_range(f, w), rnd) if st['wait'] <= 0 else None
            if nxt:
                st['target'] = nxt[1]
                set_mode('walk', nxt[0])
            elif st['wait'] <= 0:
                rest()
        return True

    def idle_tick():
        if not frame_callback:
            if st['mode'] == 'idle':
                tick()
            else:
                follow_frames()
        return True

    def settings_menu(_view, menu, _event, _hit):
        menu.remove_all()
        if st['mode'] == 'walk':
            rest()

        def toggle(action, _param):
            nonlocal activity
            key = action.get_name()
            st[key] = not st[key]
            action.set_state(GLib.Variant('b', st[key]))
            if key == 'stay':
                activity = Activity()
                st['pending_hop'] = False
                if st['mode'] == 'walk':
                    rest()
            js(f'window.pet?.{key}({str(st[key]).lower()})')
            save()

        for key, label in [('stay', 'Tetap di tempat'), ('sound', 'Suara')]:
            action = Gio.SimpleAction.new_stateful(key, None, GLib.Variant('b', st[key]))
            action.connect('activate', toggle)
            menu.append(WebKit2.ContextMenuItem.new_from_gaction(action, label, None))
        return False

    view.connect('context-menu', settings_menu)

    def on_message(_ucm, value):
        v = value.get_js_value() if hasattr(value, 'get_js_value') else value
        m = json.loads(v.to_json(0))
        if m['type'] == 'drag':
            st['drag'] = None
            if m['on']:
                try:
                    cx, cy = cursor_pos()
                except (OSError, ValueError):
                    return
                rest()
                st['floor'] = None
                st['drag'] = (cx, cy, round(st['x']), round(st['y']))
                GLib.timeout_add(16, drag_tick)
        elif m['type'] == 'zoom':
            st['x'], st['y'], st['h'] = zoomed(round(st['x']), round(st['y']), st['h'], m['dir'], st['screen'])
            place(report=False)
            save()
        elif m['type'] in ('veil', 'sound'):
            st[m['type']] = m['on']
            save()
        elif m['type'] == 'audio' and not snapshot:
            play_pcm(base64.b64decode(m['pcm']), m['rate'])
        elif m['type'] == 'voice' and not snapshot:
            say(m['name'], m.get('vol', 1))
        elif m['type'] == 'mask':
            r = m['rects']
            rects = [cairo.RectangleInt(*(round(n) for n in r[i:i + 4])) for i in range(0, len(r), 4)]
            win.input_shape_combine_region(cairo.Region(rects))
        elif m['type'] == 'seat':
            st['seat_offset'] = m['offset']
            place_top()
            if not m['offset'] and st['pending_hop']:
                st['pending_hop'] = False
                hop()
        elif m['type'] == 'gait':
            st['ready'] = True
            st['speed'] = m['mps'] / m['viewH']
            # Menu bisa berubah saat model masih dimuat.
            js(f'window.pet.stay({str(st["stay"]).lower()}); window.pet.sound({str(st["sound"]).lower()}, false)')
            if st['mode'] != 'idle':
                js(f'window.pet.motion("{st["mode"]}", {st["dir"]})')
        elif m['type'] == 'touch' and st['mode'] == 'walk':
            rest(6, 15)
        elif m['type'] == 'snapshot':
            with open(snapshot[0], 'wb') as f:
                f.write(base64.b64decode(m['png'].split(',', 1)[1]))
            Gtk.main_quit()
        elif m['type'] == 'sleep':
            st['asleep'] = m['on']
            print('pet: tidur' if m['on'] else 'pet: bangun', flush=True)
            if m['on'] and st['mode'] == 'walk':
                rest()

    ucm = view.get_user_content_manager()
    ucm.register_script_message_handler('pet')
    ucm.connect('script-message-received::pet', on_message)
    view.load_uri(f'http://127.0.0.1:{srv.server_address[1]}/web/?veil={int(st["veil"])}&sound={int(st["sound"])}&stay={int(st["stay"])}')
    win.add(view)
    win.connect('destroy', Gtk.main_quit)
    place()
    win.show_all()

    activity = Activity()
    counter_paths, next_scan = set(), 0.0

    # Status dikirim ulang tiap cek, karena window.pet baru ada setelah model selesai dimuat.
    def check():
        nonlocal activity, counter_paths, next_scan
        try:
            layers = json.loads(hypr('j/layers'))
            name = next((n for n, v in layers.items() for ls in v['levels'].values() for l in ls
                         if l['namespace'] == NS), None)
            monitors = json.loads(hypr('j/monitors'))
            mon = next((m for m in monitors if m['name'] == name), None)
            clients = json.loads(hypr('j/clients'))
        except (OSError, ValueError):
            return True
        if not mon:
            return True
        st['mon'], st['screen'], st['clients'] = mon, logical_size(mon), clients
        p = paused(mon, clients)
        js(f'window.pet?.pause({str(p).lower()})')
        if st['ready'] and not snapshot and not st['stay']:
            now = time.monotonic()
            if now >= next_scan:
                counter_paths, next_scan = keyboard_counters(), now + 30
            focused = next((m for m in monitors if m['focused']), mon)
            client = next((c for c in visible_clients(focused, clients)
                           if c.get('focusHistoryID') == 0 and c.get('monitor') == focused.get('id')), {})
            cue = activity.cue(client, counts(counter_paths) if not p else {}, now, p)
            if cue and not st['drag'] and st['mode'] != 'fall':
                if st['mode'] == 'walk':
                    rest()
                st['wait'] = max(4.0, st['wait'])
                js(f'window.pet?.activity("{cue}")')
        if p != st['paused']:
            st['paused'] = p
            print('pet: jeda' if p else 'pet: aktif', flush=True)
        return True

    def cursor():
        if st['paused'] is False:
            try:
                cx, cy = cursor_pos()
            except (OSError, ValueError):
                return True
            # Posisi relatif ikut berubah saat pet berjalan; yang dihitung "pengguna aktif" hanya gerak kursor di layar.
            pos = (cx - st['mon']['x'] - round(st['x']), cy - st['mon']['y'] - window_top(st['y'], st['h'], st['seat_offset']))
            moved = (cx, cy) != st['abs']
            if pos != st['cur'] or moved:
                st['cur'], st['abs'] = pos, (cx, cy)
                js(f'window.pet?.cursor({pos[0]}, {pos[1]}, {str(moved).lower()})')
        return True

    def music():
        try:
            r = subprocess.run(['playerctl', 'status'], capture_output=True, text=True, timeout=1)
            js(f'window.pet?.music({str(r.stdout.strip() == "Playing").lower()})')
        except (OSError, subprocess.TimeoutExpired):
            pass
        return True

    def battery():
        js(f'window.pet?.battery({str(battery_low()).lower()})')
        return True

    # Notifikasi masuk = panggilan Notify di session bus; dbus-monitor ikut mati kalau pet.py mati.
    def on_dbus(src, _cond):
        line = src.readline()
        if not line:
            return False
        if b'member=Notify' in line:
            print('pet: notifikasi', flush=True)
            js('window.pet?.notify()')
            if st['seat_offset'] and not st['stay']:
                st['pending_hop'] = True
            else:
                hop()
        return True

    try:
        mon_proc = subprocess.Popen(
            ['dbus-monitor', "type='method_call',interface='org.freedesktop.Notifications',member='Notify'"],
            stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0, preexec_fn=die_with_parent)
        GLib.io_add_watch(mon_proc.stdout, GLib.PRIORITY_DEFAULT, GLib.IO_IN | GLib.IO_HUP, on_dbus)
    except OSError:
        pass

    if snapshot:
        st['wait'] = 1e9
        GLib.timeout_add_seconds(6, lambda: js('window.pet?.snapshot()'))
    GLib.timeout_add(500, check)
    GLib.timeout_add(50, cursor)
    GLib.timeout_add(100, idle_tick)
    GLib.timeout_add_seconds(2, music)
    GLib.timeout_add_seconds(5, battery)
    # Disembunyikan (Super+P / launcher lagi): simpan posisi, lepas pidfile supaya bisa langsung dimunculkan lagi,
    # lalu tunggu halaman memudar sebelum keluar.
    def on_term():
        save()
        try:
            os.remove(PIDFILE)
        except OSError:
            pass
        js('window.pet?.bye()')
        GLib.timeout_add(350, Gtk.main_quit)
        return False

    GLibUnix.signal_add(GLib.PRIORITY_HIGH, signal.SIGTERM, on_term)
    signal.signal(signal.SIGINT, signal.SIG_DFL)
    Gtk.main()


def cek():
    mon = {'name': 'm', 'x': 0, 'y': 0, 'width': 1920, 'height': 1080, 'scale': 1, 'dpmsStatus': True,
           'activeWorkspace': {'name': '1'}, 'specialWorkspace': {'name': ''}}

    def win(fs=0, ws='1', at=(0, 0), size=(100, 100), addr='0x1'):
        return {'fullscreen': fs, 'workspace': {'name': ws}, 'mapped': True, 'hidden': False,
                'at': list(at), 'size': list(size), 'address': addr}

    assert not paused(mon, [win(0), win(1)]), 'jendela biasa dan maximize tidak menjeda'
    assert paused(mon, [win(0), win(2)]), 'app fullscreen menjeda'
    assert not paused(mon, [win(2, ws='3')]), 'fullscreen di workspace lain'
    assert paused({**mon, 'dpmsStatus': False}, [])

    app = {'address': 'editor', 'class': 'code'}
    game = {'address': 'game', 'initialClass': 'steam_app_123', 'fullscreen': 2}
    reader = {'address': 'pdf', 'class': 'org.kde.okular'}
    activity = Activity()
    assert activity.cue(app, {'kbd': 1000}, 0, False) is None
    assert activity.cue(app, {'kbd': 1002}, 1, False) is None
    assert activity.cue(app, {'kbd': 1007}, 1.5, False) == 'typing'
    assert activity.cue(app, {'kbd': 1010}, 2, False) is None, 'jeda antarreaksi'
    assert activity.cue(game, {}, 3, True) is None, 'jeda selama game fullscreen'
    assert activity.cue(app, {}, 8, False) == 'game', 'semangat setelah fullscreen'
    assert activity.cue(reader, {}, 10, False) is None
    assert activity.cue(reader, {}, 13, False) == 'reading'
    assert activity.cue(game, {}, 15, False) is None
    assert activity.cue(game, {}, 18, False) == 'game', 'game terlihat'
    assert activity.cue(app, {'baru': 25000}, 20, False) is None, 'keyboard baru tidak memicu ketikan'

    screen = (1920, 1080)
    x, y, h = zoomed(1000, 600, 400, -1, screen)
    assert h == 440 and y + h == 1000, 'membesar, kaki tetap'
    assert abs((x + h * ASPECT / 2) - (1000 + 400 * ASPECT / 2)) <= 1, 'tengah tetap'
    assert zoomed(0, 0, HEIGHT_MAX, -1, screen)[2] == HEIGHT_MAX
    assert zoomed(0, 0, HEIGHT_MIN, 1, screen)[2] == HEIGHT_MIN
    assert clamp_pos(5000, -50, 400, screen) == (1920 - round(400 * ASPECT), 0), 'tidak keluar layar'

    tiled = win(at=(6, 58), size=(948, 1016), addr='tile')
    floating = win(at=(600, 600), size=(500, 300), addr='float')
    lines = floor_lines(mon, [tiled, floating, win(ws='2', at=(0, 700), size=(1920, 10), addr='lain')], 400)
    assert [l[3] for l in lines] == [None, 'float'], 'atap jendela tile (terlalu tinggi) dan workspace lain diabaikan'
    assert support(lines, 800, 600)[3] == 'float' and support(lines, 300, 600) is None
    assert support(lines, 300, 1080)[3] is None, 'berdiri di dasar layar'
    assert landing(lines, 800, 100, 650)[3] == 'float', 'jatuh mendarat di atap jendela mengambang'
    assert landing(lines, 300, 100, 1100)[3] is None and landing(lines, 300, 100, 500) is None
    for line in lines:
        y = line[0] - 400
        for offset in (0, 0.12, 0.38, 0.12, 0):
            top = window_top(y, 400, offset)
            assert abs(top + 400 * (1 - offset) - line[0]) <= 0.5, 'pantat tepat di tepi'
            assert support(lines, 800, y + 400) == line, 'tumpuan tetap saat jendela turun dan naik'
        assert window_top(y, 400, 0) == y, 'bangun kembali ke posisi berdiri'
    lo, hi = walk_range(lines[1], 272)
    assert lo == 600 + 272 * 0.2 and hi == 1100 - 272 * 0.2
    rnd = random.Random(1)
    for _ in range(50):
        d, target = choose_walk(1800, 136, 1784, rnd)
        assert d == -1 and 136 <= target < 1800, 'di ujung kanan selalu berbalik ke kiri'
    assert choose_walk(500, 480, 510, rnd) is None, 'lantai terlalu sempit'

    for hz in (30, 60, 144):
        speed, remaining, speeds = 0, 160, []
        for _ in range(2 * hz):
            speed, distance = walk_step(speed, 120, remaining, 1 / hz)
            speeds.append(speed)
            remaining -= distance
            if remaining == 0:
                break
        assert remaining == 0 and speeds[0] < 20 and speeds[-1] < 20 and max(speeds) == 120, 'jalan dan rem sampai tujuan'

    import tempfile
    with tempfile.TemporaryDirectory() as d:
        lock_path, pid_path, killed = os.path.join(d, 'l'), os.path.join(d, 'p'), []
        first = single_instance(lock_path, pid_path)
        assert first, 'kunci bebas: boleh jalan'
        t = time.time()
        assert single_instance(lock_path, pid_path, wait=0.2) is None and time.time() - t >= 0.2, 'pet lama menutup: tunggu, lalu menyerah'
        with open(pid_path, 'w') as f:
            f.write(str(os.getpid()))
        assert single_instance(lock_path, pid_path, kill=lambda pid, sig: killed.append(pid)) is None and killed == [os.getpid()], \
            'pet tampil: disembunyikan, tidak membuat pet kedua'
        first.close()
        assert single_instance(lock_path, pid_path), 'setelah pet lama keluar: boleh jalan'

        path = os.path.join(d, 'state', 'pet.json')
        assert load_state(path, screen) == (1920 - round(HEIGHT_START * ASPECT) - 40, 1080 - HEIGHT_START, HEIGHT_START, True, True, False)
        save_state(path, 700.4, 300.6, 500, False, False, True)
        assert load_state(path, screen) == (700, 301, 500, False, False, True), 'posisi, ukuran, tudung, suara dipulihkan'
        with open(path, 'w') as f:
            json.dump({'x': 1, 'y': 2, 'h': 300, 'veil': True}, f)
        assert load_state(path, screen)[4:] == (True, False), 'file lama tanpa kunci suara: suara nyala'
        save_state(path, 5000, 5000, 5000, True)
        assert load_state(path, screen) == (1920 - round(HEIGHT_MAX * ASPECT), 1080 - HEIGHT_MAX, HEIGHT_MAX, True, True, False), 'ditarik masuk layar'
        with open(path, 'w') as f:
            f.write('{rusak')
        assert load_state(path, screen)[2] == HEIGHT_START, 'file rusak = posisi awal'

        for f in ('pipi.ogg', 'pipi-2.WAV', 'pipi_hihi.mp3', 'pipiku.ogg', 'pipi.txt', 'cubit.ogg'):
            open(os.path.join(d, f), 'w').close()
        assert [os.path.basename(f) for f in voice_files('pipi', d)] == ['pipi-2.WAV', 'pipi.ogg', 'pipi_hihi.mp3'], 'klip per kejadian'
        assert voice_files('elus', d) == [] and voice_files('pipi', os.path.join(d, 'tidak-ada')) == []
    print('cek OK')


if __name__ == '__main__':
    if sys.argv[1:] == ['--cek']:
        cek()
    elif sys.argv[1:2] == ['--snapshot']:
        main(snapshot=(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else 900, sys.argv[4] if len(sys.argv) > 4 else '1'))
    else:
        main()
