# Shorekeeper Pet

Desktop pet 3D Shorekeeper (Wuthering Waves) untuk Hyprland. Pet berdiri di atas semua jendela, bisa dicolek, dicubit, dielus, diseret, dan bereaksi terhadap ketikan, game, dokumen, musik, baterai, serta notifikasi. Hanya untuk dipakai sendiri: model dan suara milik Kuro Games tidak ikut repo.

## Kebutuhan

- Arch Linux + Hyprland (IPC `$XDG_RUNTIME_DIR/hypr/<signature>/.socket.sock`).
- Paket sistem: `gtk3`, `webkit2gtk-4.1`, `gtk-layer-shell`, `alsa-lib` (lewat `pipewire-alsa`), `rust`, `nodejs`, `npm`.
- Aset lokal (tidak di git): `build/shorekeeper.glb`, `build/shading/`, dan klip opsional di `suara/` (lihat `suara/BACA.txt`). Klip harus Vorbis (`.ogg`), FLAC, MP3, atau WAV PCM; Opus dan WAV ADPCM tidak didukung rodio dan dilewati dengan pesan di stderr.

## Build dan jalankan

```bash
npm install
cargo build --release
target/release/shorekeeper-pet
```

Menjalankan lagi saat pet tampil = menyembunyikannya. `SUPER + P` dan aplikasi "Shorekeeper" di launcher memanggil binary yang sama. Klik kanan karakter untuk **Tetap di tempat** dan **Suara**.

Opsi:

- `--fps`: catat jumlah frame yang digambar tiap detik ke konsol.
- `--snapshot out.png [tinggi] [tudung 1/0]`: simpan render canvas pet ke PNG lalu keluar.

Mencoba halaman di browser tanpa Rust: `npm run dev`, buka `http://127.0.0.1:8000/web/`.

## Struktur

```
src/        backend Rust (lihat tabel modul di AGENTS.md)
web/        halaman three.js: core, rendering, model, animation, physics, interaction, effects, audio
tools/      cek-rig.mjs, render-pose.mjs, check-size.mjs, dev-server.mjs
tools/blender/  convert_pmx.py, render_obj.py (butuh Blender, opsional)
build/      GLB dan shading hasil konversi (tidak di git)
model-resmi/, suara/   aset asli (tidak di git, jangan diubah)
```

`tools/blender/*.py` tetap Python karena berjalan di dalam Blender (API `bpy` dan addon MMD Tools); tidak ada padanan Rust untuk impor PMX dengan morph dan shading MMD. Keduanya hanya dipakai saat mengonversi ulang model, bukan saat pet berjalan.

## Menambah animasi

1. Tulis pose murni di `web/animation/pose.js` (gerak badan) atau `gestures.js` (reaksi singkat badan atas). Fungsi menerima parameter dan mengubah objek pose, tanpa DOM.
2. Panggil dari `web/animation/body.js`; ekspresi wajah dari `web/animation/face.js` dengan `hold('nama', detik)` dan `lvl('nama')`.
3. Cek di `tools/cek-rig.mjs`, lalu render bentuknya: `node tools/render-pose.mjs out/` dan `blender -b --factory-startup --python tools/blender/render_obj.py -- out/`.

## Menambah fitur

- Pemicu dari desktop: sumber di `src/desktop/`, keputusan di `src/app/pet/desktop.rs`, panggilan baru di `Call` (`src/web/bridge.rs`) dan `web/core/bridge.js`.
- Gerak jendela: `src/movement/` dengan tes di `movement/tests.rs`.
- Pesan baru dari halaman: varian `Message` di `src/web/bridge.rs` dan penanganannya di `src/app/pet/messages.rs`.

## Pengujian

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build --release
PATH=/usr/bin:$PATH npm run cek
PATH=/usr/bin:$PATH npm run cek:ukuran
```

## Troubleshooting

- **Pet tidak muncul**: jalankan binary dari terminal dan baca baris `pet:`. "Hyprland IPC tidak bisa dihubungi" = bukan sesi Hyprland atau `HYPRLAND_INSTANCE_SIGNATURE` kosong.
- **Layar putih/hitam sekilas**: pastikan `layer_rule` `no_anim` untuk namespace `shorekeeper-pet` ada di `custom.lua`.
- **Tidak ada suara**: cek `pactl list sink-inputs` saat ada efek (nama `PipeWire ALSA [shorekeeper-pet]`). Pesan "perangkat audio tidak tersedia" = ALSA/PipeWire tidak terbuka.
- **Tidak bereaksi ke musik**: pemutar harus mendaftar MPRIS (`org.mpris.MediaPlayer2.*`).
- **Pet kedua tidak mau tampil**: kunci di `$XDG_RUNTIME_DIR/shorekeeper-pet.lock` dipegang proses lain; `pgrep -af shorekeeper-pet`.
- **Animasi 60 FPS di monitor 144 Hz**: batas WebKitGTK 2.54 (GTK3). Fisika jendela tetap mengikuti frame clock monitor dan kecepatan animasi memakai delta time.

## Rollback ke versi Python

Versi Python ada di commit `f6868a1` dan backup `../shorekeeper-backup-2026-12-12/` (termasuk `launcher/` berisi `.desktop`, `custom.lua`, dan state lama).

```bash
git checkout f6868a1 -- pet.py activity.py web tools package.json
```

Folder baru hasil migrasi (`src/`, `web/core/` dan teman-temannya, `tools/blender/`) tidak ikut terhapus oleh perintah itu; versi Python tidak memakainya, jadi boleh dibiarkan atau dihapus manual.

Lalu kembalikan `Exec=` di `~/.local/share/applications/shorekeeper-pet.desktop` dan baris `SUPER + P` di `~/.config/hypr/config/custom.lua` ke `python '<folder>/pet.py'` (salinan aslinya di `launcher/` backup). File pengaturan `~/.local/state/shorekeeper-pet.json` dibaca kedua versi.
