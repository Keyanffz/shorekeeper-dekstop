# Shorekeeper Pet

Desktop pet 3D Shorekeeper (Wuthering Waves) untuk Windows x64 dan Linux dengan Hyprland. Pet bisa dicolek, dicubit, dielus, dan diseret. Model dan suara hanya untuk pemakaian pribadi. Repo dan installer tidak menyertakan aset Kuro Games.

## Windows

[Unduh installer Windows x64](https://github.com/Keyanffz/shorekeeper-dekstop/releases/latest/download/Shorekeeper-Pet-Setup-x64.exe) atau pilih `Shorekeeper-Pet-Setup-x64.exe` di [Releases → Assets](https://github.com/Keyanffz/shorekeeper-dekstop/releases). **Code → Download ZIP** dan **Source code** hanya berisi kode sumber.

1. Jalankan `Shorekeeper-Pet-Setup-x64.exe`. Biarkan lokasi bawaan atau pilih folder kosong. Installer memasang pintasan di desktop dan menu Start. Electron dan Three.js sudah termasuk.
2. Saat aplikasi pertama kali terbuka, klik **Pilih folder proyek**. Folder hasil Download ZIP tidak berisi model. Pilih folder pribadi yang berisi `build/shorekeeper.glb`, `build/shading/` dan, bila ada, `suara/`. Kalau pindah dari Linux, cukup salin folder `build` dan `suara` ke satu folder pribadi di Windows. Jangan pilih folder instalasi sebagai sumber.
3. Periksa pratinjau, lalu klik **Tampilkan pet**. Tutup jendela koleksi untuk membiarkan pet berjalan. Klik kanan pet dan pilih **Kelola aset** untuk kembali. Membuka pintasan lagi juga membuka koleksi. Pilih **Keluar** untuk menutup keduanya.

### Instal lewat PowerShell

Kalau ingin memasang lewat PowerShell, jalankan seluruh blok sekaligus. Jika unduhan gagal, skrip berhenti sebelum membuka installer.

```powershell
try {
    $url = "https://github.com/Keyanffz/shorekeeper-dekstop/releases/latest/download/Shorekeeper-Pet-Setup-x64.exe"
    $file = Join-Path $env:TEMP ("Shorekeeper-" + [guid]::NewGuid() + ".exe")
    Invoke-WebRequest -Uri $url -OutFile $file -UseBasicParsing -ErrorAction Stop
    Start-Process -FilePath $file -ErrorAction Stop
} catch {
    throw "Gagal mengunduh atau membuka installer. $($_.Exception.Message)"
}
```

### Koleksi aset

Gunakan **Impor folder proyek** untuk menambah aset dari proyek lain, atau tambahkan satu jenis aset lewat tabnya. Impor menyalin file ke `%APPDATA%\Shorekeeper Pet\collection`. Impor ulang melewati isi yang sama dengan pemicu yang sama. **Ganti file** atau **Ganti paket** memperbarui salinan. **Hapus** meminta konfirmasi dan hanya menghapus salinan di koleksi. Uninstaller mempertahankan koleksi dan pengaturan.

- **Model** menerima GLB 2 dengan tekstur tertanam. Seret model untuk memutar pratinjau dan gulir untuk zoom. Pet perlu tulang, material tudung, dan susunan mesh yang cocok dengan Shorekeeper. Model lain hanya untuk pratinjau. PMX perlu dikonversi terlebih dahulu.
- **Shading** memakai satu folder berisi `shading.json` dan tekstur PNG atau WebP yang dirujuk. Pilih paket untuk melihat hasilnya pada model aktif. Nonaktifkan paket untuk memakai warna dasar model.
- **Suara** menerima OGG, WAV, FLAC dan MP3. Saat mengimpor proyek, nama seperti `pipi-2.ogg` menentukan pemicu sesuai `suara/BACA.txt`. Untuk nama lain, gunakan **Tambah klip suara** dan pilih pemicu. **Ubah klip** mengganti nama dan pemicu. Pet memilih acak bila satu pemicu punya beberapa klip aktif.

Windows memakai area kerja monitor sebagai lantai. Seret badan untuk memindahkan pet dan gulir untuk mengubah ukuran. Klik kanan untuk mengatur suara dan gerak otomatis. Fitur berdiri di atas jendela lain, reaksi aktivitas aplikasi, ketikan, musik, dan notifikasi sistem masih khusus Linux. Aplikasi tidak menambahkan autostart.

### Membuat installer Windows

Jalankan dari root proyek dengan Node.js 24 atau lebih baru, npm, curl, NSIS 3 (`makensis`), serta `unzip` di Linux atau `tar.exe` di Windows. Skrip mencari NSIS di Program Files (x86), Program Files, lalu PATH. Untuk lokasi lain, atur `MAKENSIS` ke jalur lengkap `makensis.exe`. Di PowerShell, gunakan `npm.cmd` bila eksekusi `npm.ps1` diblokir. NSIS portabel juga bisa memakai `NSISDIR` untuk direktori berisi Include, Stubs, dan Plugins.

```sh
npm ci
npm run cek:windows
npm run build:windows
```

Skrip mengunduh Electron Windows x64 ke `target/windows/`, memeriksa SHA-256, lalu mengemas kode dari `windows/`, `web/` dan modul Three.js yang dipakai. Hasilnya ada di `target/windows/Shorekeeper-Pet-Setup-x64.exe`. Installer belum ditandatangani. Periksa sumber unduhan sebelum menjalankan.

[GitHub Actions](https://github.com/Keyanffz/shorekeeper-dekstop/actions/workflows/windows.yml) membangun, memasang, menguji isi paket, dan mencopot aplikasi di Windows setiap kali ada push ke `main` atau saat **Run workflow** dipilih. Push tag versi seperti `v2.0.0` juga menerbitkan installer ke GitHub Releases setelah pengujian berhasil. Transparansi jendela, klik tembus, dan audio masih perlu diuji manual.

## Linux dengan Hyprland

### Kebutuhan

- Arch Linux + Hyprland (IPC `$XDG_RUNTIME_DIR/hypr/<signature>/.socket.sock`).
- Paket sistem: `gtk3`, `webkit2gtk-4.1`, `gtk-layer-shell`, `alsa-lib` (lewat `pipewire-alsa`), `rust`, `nodejs`, `npm`.
- Aset lokal (tidak di git): `build/shorekeeper.glb`, `build/shading/`, dan klip opsional di `suara/` (lihat `suara/BACA.txt`). Klip harus Vorbis (`.ogg`), FLAC, MP3, atau WAV PCM; Opus dan WAV ADPCM tidak didukung rodio dan dilewati dengan pesan di stderr.

### Build dan jalankan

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
windows/    aplikasi Windows, koleksi aset, UI, installer NSIS, dan tes Node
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
PATH=/usr/bin:$PATH npm run cek:windows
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
