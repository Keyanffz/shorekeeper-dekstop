# AGENTS.md

Aturan kerja agen untuk desktop pet Shorekeeper (Hyprland). Cara build, menjalankan, dan troubleshooting ada di `README.md`.

## Arsitektur

Dua proses dalam satu aplikasi:

- **Rust (`src/`)**: jendela layer-shell GTK3 + WebKitGTK 4.1, gerak jendela (gravitasi, jalan, lantai), desktop (Hyprland IPC, D-Bus, sysfs), audio (rodio), dan penyimpanan pengaturan.
- **Halaman (`web/`)**: three.js r187 + WebGL. Semua animasi badan, wajah, fisika kain, dan shader. Aset disajikan lewat skema `pet://` (tanpa server HTTP).

Protokol keduanya didefinisikan di satu tempat: `src/web/bridge.rs` (enum `Message` dan `Call`) dan `web/core/bridge.js` (`window.pet`). Ubah keduanya bersamaan, dan tambah tes di `bridge.rs`.

### Modul Rust

| Modul | Tanggung jawab |
|---|---|
| `main.rs` | argumen CLI, panggil `app::run` |
| `app/mod.rs` | siklus hidup: kunci instans, buat jendela dan halaman, sambungkan timer dan pengamat |
| `app/pet/` | keadaan pet di main loop: `mod.rs` (posisi, frame, simpan), `desktop.rs`, `drag.rs`, `sound.rs`, `messages.rs` |
| `movement/` | logika gerak murni tanpa GTK: `floor.rs` (lantai), `walk.rs`, `mod.rs` (`Motion`), `tests.rs` |
| `window/` | jendela layer-shell, `position.rs` (geometri murni), `menu.rs` (klik kanan) |
| `desktop/` | `hyprland.rs` (IPC), `activity.rs` (isyarat aktivitas), `battery.rs`, `music.rs` (MPRIS), `notifications.rs`, `mod.rs` (thread pengamat) |
| `audio/` | rodio: aliran dibuka hanya saat ada suara; `clips.rs` memilih klip `suara/` |
| `web/` | WebView, `assets.rs` (skema `pet://` + daftar izin), `bridge.rs` |
| `settings.rs`, `instance.rs`, `channel.rs`, `random.rs`, `config.rs` | pengaturan JSON, satu instans, kanal thread → main loop, acak, konstanta |

### Modul JS (`web/`)

| Folder | Isi |
|---|---|
| `core/` | `state.js` (keadaan bersama + `hold`/`lvl`), `loop.js` (render hanya saat ada perubahan), `bridge.js`, `character.js` (muat model), `native.js`, `math.js` |
| `rendering/` | renderer dan kamera, material MMD, `mmd-shader.js` (GLSL), shading, `mask.js` (area klik) |
| `model/` | `parts.js` (nama material/morph), `model.js` (setup GLB) |
| `animation/` | `pose.js` (pose murni), `bones.js`, `body.js`, `gaze.js`, `face.js`, `gestures.js`, `idle.js` |
| `physics/` | `springs.js` (spring bone kain dan rambut) |
| `interaction/` | `pointer.js` (colek, cubit, elus, seret, tudung), `ray.js` |
| `effects/` | `particles.js` (kupu-kupu, tanda `!` dan `♪`) |
| `audio/` | `sound.js` (efek sintetis WebAudio + permintaan klip) |

Modul yang dipakai `tools/` (model, animation/pose, bones, gestures, physics) tidak boleh menyentuh DOM atau `window`.

## Lokasi menambah fitur

- Reaksi baru terhadap desktop: sumber data di `src/desktop/`, keputusan di `app/pet/desktop.rs`, panggilan baru di `Call` + `web/core/bridge.js`.
- Gerak jendela baru: `src/movement/` dengan tes di `movement/tests.rs`.
- Animasi badan baru: fungsi pose murni di `web/animation/pose.js` atau `gestures.js`, dipanggil dari `body.js`; cek di `tools/cek-rig.mjs`.
- Ekspresi wajah: target morph di `web/animation/face.js`, nama morph di `model/parts.js`.
- Interaksi klik: `web/interaction/pointer.js`.

## Standar kode

- Komentar bahasa Indonesia, singkat, hanya untuk alasan yang tidak terlihat dari kode. Identifier bahasa Inggris.
- Rust: idiomatik, error eksplisit (`Result`), tanpa `unwrap()`/`expect()` di kode non-tes, tanpa `unsafe` kecuali satu `kill()` di `instance.rs`. Tanpa global mutable state; keadaan main loop ada di `Pet` (`Rc<RefCell<_>>`).
- Logika yang bisa dites dipisah dari GTK (lihat `movement/`, `window/position.rs`, `desktop/activity.rs`).
- JS: ES module, tanpa import melingkar (modul bangun loop lewat `core/state.js` `wake()`), keadaan bersama hanya di `core/state.js`.

## Ukuran file dan fungsi

- `main.rs` sekitar 100 baris. File biasa 100–250 baris; di atas 300 dievaluasi; di atas 500 wajib dipecah per tanggung jawab.
- Fungsi idealnya satu tanggung jawab; di atas 40–60 baris dievaluasi.
- Jangan memadatkan kode demi batas baris. Cek: `npm run cek:ukuran` (gagal kalau ada file > 500 baris).

## Dependency

- Rust: gtk 0.18, gtk-layer-shell 0.8, webkit2gtk 2.0 (v2_40), javascriptcore-rs, serde/serde_json, rodio, libc. Pakai `gtk::gio` untuk D-Bus dan `gtk::glib` untuk timer/base64 sebelum menambah crate.
- JS: hanya `three`. Tool Node hanya memakai modul bawaan Node.
- Dependency baru harus punya alasan teknis yang tidak bisa dipenuhi stdlib atau dependency yang ada.

## Pengujian

Wajib lolos sebelum selesai:

```
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build --release
PATH=/usr/bin:$PATH npm run cek
PATH=/usr/bin:$PATH npm run cek:ukuran
```

`/usr/local/bin/node` masih v20; pakai `PATH=/usr/bin:$PATH`. Cek tampilan tanpa screenshot layar: `target/release/shorekeeper-pet --snapshot out.png [tinggi] [tudung 1/0]` (menolak jalan selama pet tampil).

## Performa

- Render hanya saat ada nilai yang berubah (`core/loop.js`); diam = 0 frame. Jangan tambah loop yang berdetak terus.
- Animasi memakai delta time; fisika Rust mengikuti frame clock GTK selama bergerak dan 10 Hz saat diam.
- I/O berkala (Hyprland clients, keyboard, baterai) di thread `desktop`; main loop hanya menerima `Snapshot`.
- Event-driven lebih dulu (D-Bus untuk musik dan notifikasi). Jangan memanggil subprocess berulang.
- Kirim panggilan ke halaman hanya saat nilainya berubah.
- Render tetap di NVIDIA. Jangan memindahkan ke iGPU Intel.
- Klaim performa harus disertai angka ukur (`--fps`, CPU/PSS/VRAM).

## Batasan aset dan sistem

- Jangan ubah, hapus, commit, atau unggah `model-resmi/`, `suara/`, `build/`, dan file model apa pun. Lisensi Kuro hanya untuk pemakaian pribadi.
- Jangan matikan sandbox WebKit. Skema `pet://` hanya boleh membaca folder di `ALLOWED` (`src/web/assets.rs`).
- Shortcut ada di `~/.config/hypr/config/custom.lua` dan launcher di `~/.local/share/applications/shorekeeper-pet.desktop`. Backup dulu sebelum mengubah. Jangan buat autostart tanpa diminta.
- Pengaturan pengguna: `~/.local/state/shorekeeper-pet.json` (format kompatibel versi Python). Jangan hapus.
- Commit hanya kalau Key minta, tanpa atribusi AI.
