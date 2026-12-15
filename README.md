# Shorekeeper Pet

Shorekeeper dari *Wuthering Waves* berjalan di desktop kamu sebagai karakter 3D. Kamu bisa mengelus kepalanya, mencubit pipinya, atau menyeretnya ke sisi layar. Saat kamu berhenti memakai mouse dan keyboard, dia bisa menggaruk kepala, meregangkan lengan, atau mengamati telapak tangannya. Tatapannya tidak mengikuti kursor.

**[Instal di Windows x64](#windows-x64)** · **[Instal di Arch Linux dengan Hyprland](#arch-linux-dengan-hyprland)** · [Kontrol](#kontrol) · [Bantuan](#kalau-pet-tidak-muncul) · [Untuk pengembang](#untuk-pengembang)

> **Siapkan model sebelum mulai.** Repositori dan installer tidak menyertakan model, tekstur, atau suara Kuro Games. Kamu bisa memasang aplikasi tanpa model, tetapi pet baru bisa tampil setelah kamu menyediakan model Shorekeeper yang kompatibel. Gunakan hanya aset yang boleh kamu pakai secara pribadi.

## Siapkan aset

Kalau kamu sudah punya folder proyek lama, cari `build/shorekeeper.glb`. Untuk pindah komputer, cukup salin folder `build` dan, jika ada, `suara` ke satu folder pribadi. Contoh susunannya seperti ini.

```text
AsetShorekeeper/
├── build/
│   ├── shorekeeper.glb     ← model wajib
│   └── shading/            ← opsional
│       ├── shading.json
│       └── toon0.png       ← contoh tekstur yang dirujuk shading.json
└── suara/                  ← opsional
    ├── muncul.ogg
    └── pipi-2.ogg
```

Gunakan **GLB 2 dengan tekstur tertanam** dan susunan tulang, mesh, serta material tudung yang sesuai dengan Shorekeeper. Mengganti nama model lain menjadi `shorekeeper.glb` tidak membuatnya kompatibel. Tanpa paket shading, aplikasi memakai tekstur dasar model.

Kalau kamu punya model PMX beserta teksturnya, lihat [Konversi PMX ke GLB](#konversi-pmx-ke-glb). Kalau sudah punya GLB yang cocok, lewati tahap konversi.

## Windows x64

### 1. Unduh dan buka installer

**Pilih salah satu cara.** Installer sudah menyertakan Electron dan Three.js. Kamu tidak perlu memasang Node.js, Rust, atau Git.

**Lewat browser**

[Unduh Shorekeeper-Pet-Setup-x64.exe](https://github.com/Keyanffz/shorekeeper-dekstop/releases/latest/download/Shorekeeper-Pet-Setup-x64.exe), lalu buka file tersebut. Kamu juga bisa memilih file `.exe` di [Releases → Assets](https://github.com/Keyanffz/shorekeeper-dekstop/releases). Pilihan **Code → Download ZIP** dan **Source code** hanya berisi kode sumber.

**Lewat PowerShell**

Buka PowerShell biasa, salin **seluruh blok** berikut sekaligus, lalu tekan Enter. Perintah ini mengunduh dan membuka installer terbaru. Jika unduhan gagal, perintah berhenti.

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

Installer belum ditandatangani secara digital. Pastikan sumber unduhan cocok dengan repositori ini sebelum melanjutkan.

### 2. Pasang dan tampilkan pet

1. Gunakan lokasi bawaan atau pilih folder kosong. Pisahkan folder instalasi dari folder aset pribadi.
2. Selesaikan pemasangan, lalu buka **Shorekeeper Pet** dari desktop atau menu Start.
3. Klik **Pilih folder proyek** dan pilih **`AsetShorekeeper`** dari contoh di atas. Pilih folder yang memuat `build`, bukan folder `build` itu sendiri. Kalau hanya punya satu file GLB, buka tab **Model → Tambah model**.
4. Periksa pratinjau. Pilih **Aktifkan** jika model belum aktif, lalu klik **Tampilkan pet**.

Tutup jendela koleksi agar hanya pet yang terlihat. Untuk membuka koleksi lagi, klik kanan pet dan pilih **Kelola aset**, atau buka lagi pintasan aplikasi. Pilih **Keluar** untuk menutup keduanya.

### Koleksi dan pembaruan

Aplikasi menyalin aset ke `%APPDATA%\Shorekeeper Pet\collection`. Gunakan **Impor folder proyek** untuk menambah koleksi. **Ganti file** dan **Hapus** hanya mengubah salinan di koleksi. Kamu juga bisa menambah paket shading atau memilih pemicu klip suara lewat tab masing-masing.

Untuk memperbarui aplikasi, pilih **Keluar**, lalu jalankan installer terbaru di lokasi instalasi sebelumnya. Untuk mencopotnya, cari **Shorekeeper Pet** di pengaturan aplikasi Windows. Koleksi dan pengaturan tetap tersimpan.

## Arch Linux dengan Hyprland

Versi Linux berjalan di sesi **Hyprland** dan memakai GTK3, WebKitGTK, serta Rust. Windows memakai batas bawah area kerja monitor sebagai lantai. Di Hyprland, pet juga bisa berdiri di atas jendela dan bereaksi terhadap ketikan, aplikasi tertentu, musik, serta notifikasi.

### 1. Pasang paket

Buka terminal di dalam sesi Hyprland. Jalankan perintah berikut pada sistem Arch yang sudah diperbarui.

```bash
sudo pacman -S --needed base-devel git rust nodejs npm gtk3 webkit2gtk-4.1 gtk-layer-shell alsa-lib
```

Proyek memerlukan Rust 1.89 atau lebih baru. Jika kamu sudah memakai `rustup` dengan Rust dan Cargo yang sesuai, hapus `rust` dari perintah di atas. Jika kamu memakai PipeWire, pastikan `pipewire-alsa` tersedia untuk audio.

### 2. Ambil kode dan buat aplikasi

Jalankan sebagai pengguna biasa. Perintah ini membuat folder `shorekeeper-pet` di direktori terminal saat ini.

```bash
git clone https://github.com/Keyanffz/shorekeeper-dekstop.git shorekeeper-pet
cd shorekeeper-pet
npm ci
cargo build --release
```

### 3. Salin aset dan jalankan

Salin folder `build` dari [contoh aset](#siapkan-aset) ke dalam `shorekeeper-pet`, sejajar dengan `Cargo.toml`. Salin juga `suara` jika kamu ingin memakai klip suara. Kalau hanya punya GLB yang kompatibel, buat folder `build` dan simpan model dengan nama `shorekeeper.glb`.

Dari folder `shorekeeper-pet`, jalankan blok ini untuk mengecek lokasi model dan membuka aplikasi.

```bash
if [ -f build/shorekeeper.glb ]; then
    ./target/release/shorekeeper-pet
else
    echo "Model belum ditemukan di $PWD/build/shorekeeper.glb"
fi
```

Untuk menutup pet, jalankan `./target/release/shorekeeper-pet` lagi dari terminal lain di folder proyek. Aplikasi menyimpan pengaturan di `~/.local/state/shorekeeper-pet.json` atau di `$XDG_STATE_HOME` jika kamu mengaturnya.

**Pintasan opsional.** Jika ingin memakai `SUPER + P`, atur Hyprland agar menjalankan jalur lengkap yang dihasilkan oleh `realpath ./target/release/shorekeeper-pet`. Proses build tidak memasang pintasan, launcher, atau autostart.

Simpan folder proyek karena aplikasi membaca `web/`, `node_modules/`, dan aset dari sana. Kalau kamu memindahkan proyek setelah build, jalankan `SHOREKEEPER_ROOT="$PWD" ./target/release/shorekeeper-pet` dari lokasi barunya.

### Klip suara pribadi di Linux

Kamu juga bisa menyimpan klip di `~/.local/share/shorekeeper-pet/voices/` (atau `$XDG_DATA_HOME/shorekeeper-pet/voices/`). Letakkan file seperti `muncul.ogg` dan `pipi-2.ogg` langsung di sana. Untuk setiap interaksi, aplikasi mencari klip di `suara/` proyek terlebih dahulu. Jika tidak ada yang cocok, aplikasi memakai klip pribadi.

### Memperbarui versi Linux

Tutup pet terlebih dahulu. Dari folder proyek, jalankan perintah berikut, lalu buka pet lagi seperti pada langkah 3.

```bash
git pull --ff-only
npm ci
cargo build --release
```

## Kontrol

- **Seret badan** untuk memindahkan pet. **Gulir** di atas karakter untuk mengubah ukurannya.
- **Klik tangan** untuk melambai, **usap kepala** untuk mengelus, atau **klik dua kali kepala** untuk memasang dan melepas tudung.
- **Klik dan tarik pipi** untuk mencubit. Klik pet saat tidur untuk membangunkannya.
- **Klik kanan** untuk mengatur **Suara** dan **Tetap di tempat**. Nonaktifkan **Tetap di tempat** agar pet bisa berjalan dan melakukan gerakan santai.

Pet mulai memilih gerakan santai setelah setidaknya tujuh detik tanpa aktivitas, saat sedang berdiri dan tidak sibuk dengan reaksi lain. Gerakannya bergantian dengan jeda acak.

## Kalau pet tidak muncul

**Windows membuka koleksi, tetapi tombol Tampilkan pet tidak aktif.** Pastikan tab **Model** memuat model aktif. Label **Hanya pratinjau** berarti aplikasi bisa menampilkan GLB di koleksi, tetapi susunan modelnya tidak cocok untuk animasi pet.

**Windows gagal mengimpor folder.** Periksa apakah folder yang kamu pilih memuat `build\shorekeeper.glb`. Hasil ekstraksi ZIP kode sumber tidak memuat aset. Jika unduhan PowerShell gagal, buka [halaman rilis](https://github.com/Keyanffz/shorekeeper-dekstop/releases) dan cari file `.exe` di bagian **Assets**.

**Arch menampilkan pesan Hyprland IPC tidak bisa dihubungi.** Jalankan aplikasi dari terminal di sesi Hyprland sebagai pengguna biasa. Cek apakah `echo "$HYPRLAND_INSTANCE_SIGNATURE"` menghasilkan nilai. Jika pet langsung menghilang, cek `pgrep -af shorekeeper-pet` karena menjalankan aplikasi dua kali akan menutup pet yang sudah aktif.

**Arch gagal memuat karakter.** Dari folder proyek, jalankan `ls build/shorekeeper.glb node_modules/three/build/three.module.js`. Perhatikan huruf besar dan kecil pada nama file. Jika Three.js belum ada, jalankan `npm ci`. Untuk memeriksa kecocokan model dengan rig proyek, jalankan `npm run cek`.

**Suara karakter tidak terdengar.** Pastikan **Suara** aktif dan klip punya pemicu yang sesuai. Contohnya, `muncul.ogg` diputar saat pet muncul dan `pipi-2.ogg` saat pipi disentuh. Linux mendukung OGG Vorbis, FLAC, MP3, dan WAV PCM. Jika musik tidak memicu reaksi di Hyprland, cek apakah pemutar mendukung MPRIS.

## Konversi PMX ke GLB

Langkah opsional ini memerlukan kode sumber, Blender, dan ekstensi MMD Tools. Di Windows, unduh kode sumber lewat **Code → Download ZIP** dan ekstrak sebelum membuka PowerShell di folder proyek. Pertahankan susunan folder tekstur di samping PMX. Dari folder proyek, ganti jalur PMX di bawah dengan lokasi file milikmu. Gunakan folder keluaran baru agar hasil konversi lama tetap aman.

```bash
blender -b --factory-startup --python tools/blender/convert_pmx.py -- "/lokasi/model.pmx" "$PWD/AsetShorekeeper/build/shorekeeper.glb"
```

Di PowerShell, gunakan jalur Windows untuk PMX dan pastikan perintah `blender` tersedia. Skrip menghasilkan GLB dan folder `shading`. Di Windows, impor `AsetShorekeeper`. Di Arch, salin folder `build` hasil konversi ke folder proyek. Simpan hasil konversi untuk pemakaian pribadi.

## Untuk pengembang

### Isi repositori

- [src/](src/) berisi aplikasi Rust untuk Hyprland, termasuk gerak jendela, audio, dan pengaturan.
- [windows/](windows/) berisi aplikasi Electron, pengelola koleksi, installer NSIS, dan tes Windows.
- [web/](web/) berisi renderer Three.js, animasi, interaksi, serta fisika rambut dan kain yang dipakai kedua platform.
- [tools/](tools/) berisi skrip konversi Blender, pemeriksaan model, dan alat build.

Untuk melihat halaman 3D tanpa integrasi desktop, jalankan `npm run dev` dan buka [pratinjau lokal](http://127.0.0.1:8000/web/). Model dan Three.js tetap diperlukan.

Di Hyprland, tambahkan `--fps` untuk melihat jumlah frame per detik atau `--snapshot out.png [tinggi] [tudung 1/0]` untuk menyimpan satu gambar saat pet belum berjalan.

### Membuat installer Windows

Jalankan dari root proyek dengan Node.js 24 atau lebih baru, npm, curl, NSIS 3 (`makensis`), serta `unzip` di Linux atau `tar.exe` di Windows. Skrip mencari NSIS di Program Files (x86), Program Files, lalu PATH. Untuk lokasi lain, atur `MAKENSIS` ke jalur lengkap `makensis.exe`. Di PowerShell, gunakan `npm.cmd` bila eksekusi `npm.ps1` diblokir. NSIS portabel juga bisa memakai `NSISDIR` untuk direktori berisi Include, Stubs, dan Plugins.

```sh
npm ci
npm run cek:windows
npm run build:windows
```

Skrip mengunduh Electron Windows x64 ke `target/windows/`, memeriksa SHA-256, lalu mengemas kode dari `windows/`, `web/` dan modul Three.js yang dipakai. Hasilnya ada di `target/windows/Shorekeeper-Pet-Setup-x64.exe`.

[GitHub Actions](https://github.com/Keyanffz/shorekeeper-dekstop/actions/workflows/windows.yml) membangun, memasang, menguji isi paket, dan mencopot aplikasi di Windows setiap kali ada push ke `main` atau saat **Run workflow** dipilih. Push tag versi seperti `v2.0.0` juga menerbitkan installer ke GitHub Releases setelah pengujian berhasil. Transparansi jendela, klik tembus, dan audio masih perlu diuji manual.

### Menambah animasi

1. Tulis pose murni di `web/animation/pose.js` (gerak badan), `gestures.js` (reaksi desktop), atau `fidgets.js` (gerakan santai). Fungsi menerima parameter dan mengubah objek pose, tanpa DOM.
2. Panggil fungsi itu dari `web/animation/body.js`. Atur ekspresi wajah di `web/animation/face.js` dengan `hold('nama', detik)` dan `lvl('nama')`.
3. Cek di `tools/cek-rig.mjs`, lalu periksa hasil render dengan `node tools/render-pose.mjs out/` dan `blender -b --factory-startup --python tools/blender/render_obj.py -- out/`.

### Menambah fitur

- Tambahkan sumber aktivitas desktop di `src/desktop/`, keputusan di `src/app/pet/desktop.rs`, panggilan baru di `Call` (`src/web/bridge.rs`) dan `web/core/bridge.js`.
- Atur gerak jendela di `src/movement/` dan tulis tes di `src/movement/tests.rs`.
- Tambahkan varian `Message` untuk pesan baru dari halaman di `src/web/bridge.rs` dan penanganannya di `src/app/pet/messages.rs`.

### Pengujian

Jalankan dari folder proyek setelah `npm ci`. Hanya `npm run cek` yang membutuhkan model lokal.

```bash
cargo fmt --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test
cargo build --release
PATH=/usr/bin:$PATH npm run cek
PATH=/usr/bin:$PATH npm run cek:ukuran
PATH=/usr/bin:$PATH npm run cek:windows
```

### Versi Python lama

Untuk menelusuri versi sebelum migrasi ke Rust, lihat [kode Python di commit f6868a1](https://github.com/Keyanffz/shorekeeper-dekstop/tree/f6868a1) dan [catatan rollback lama](https://github.com/Keyanffz/shorekeeper-dekstop/blob/ecb0653/README.md#rollback-ke-versi-python). Lokasi cadangan dan pintasan di catatan itu khusus untuk mesin pengembang.
