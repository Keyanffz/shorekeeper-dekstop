# Shorekeeper Pet

Shorekeeper dari *Wuthering Waves* berjalan di desktop kamu sebagai karakter 3D. Kamu bisa mengelus kepalanya, mencubit pipinya, atau menyeretnya ke sisi layar. Saat kamu berhenti memakai mouse dan keyboard, dia bisa mencondongkan badan dengan penasaran, mengamati telapak tangan, atau menutup mulut saat menguap. Tatapannya tidak mengikuti kursor.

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

Tempel satu baris ini di PowerShell biasa, lalu tekan Enter. Installer terbaru akan terbuka setelah unduhan berhasil.

```powershell
$f="$env:TEMP\Shorekeeper-$(New-Guid).exe"; iwr 'https://github.com/Keyanffz/shorekeeper-dekstop/releases/latest/download/Shorekeeper-Pet-Setup-x64.exe' -UseBasicParsing -OutFile $f -ErrorAction Stop; Start-Process $f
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
- **Klik tangan** untuk melambai, **usap kepala** untuk mengelus, atau **klik dua kali kepala** untuk memasang dan melepas tudung. Usap sekitar satu detik saat dia berdiri diam lalu lepaskan. Dia akan menaruh tangan di dada dan menunduk sebentar.
- **Klik dan tarik pipi** untuk mencubit. Klik pet saat tidur untuk membangunkannya.
- **Klik kanan → Gerakan** untuk memanggil kupu-kupu, menari, memberi hormat, melakukan peregangan, atau melambai.
- **Tetap di tempat** menjaga pet di posisinya. **Gerak santai** mengatur gestur spontan. Kamu bisa menyalakan keduanya, atau mematikan gerak santai dan tetap menggunakan menu Gerakan.

Saat tetap di tempat, pet bisa menoleh, menarik napas, atau menyambut kupu-kupu sambil kamu bekerja. Gestur pertama bisa muncul setelah sekitar tujuh detik. Saat pet bebas berjalan, gestur santai menunggu setidaknya tujuh detik tanpa aktivitas.

### Ngobrol di Hyprland

Coba bilang atau ketik `semangatin aku` untuk melihat Shorekeeper mengangkat kepalan tangan dua kali, atau `makasih ya` untuk mendapat balasan dengan tangan di dada. Saat menyimak, dia mencondongkan tubuh begitu mendengar suara dan mengangguk saat kamu berhenti sejenak. Saat pet membacakan jawaban, tekanan suara mengatur kapan tangannya bergerak.

Klik kanan pet, pilih **Ngobrol**, lalu ketik pesan dan tekan **Enter**. **Esc** menyembunyikan chat. Mode dasar mengenali sapaan dan perintah sederhana. Coba `panggil aku Key`, `jam berapa`, `fokus 25 menit` atau `ingetin aku minum air 10 menit lagi`.

Untuk meminta gerakan lewat teks atau suara, coba “panggil kupu-kupu”, “ayo menari”, “beri hormat”, “peregangan”, atau “dadah”. Pet mengenali perintah ini secara lokal.

**Tanpa membuka chat**. Klik kanan pet, centang **Suara** dan **Halo Shorekeeper**. Jendela chat boleh terbuka atau tertutup. Saat ikon mikrofon muncul, ucapkan “Halo Shorekeeper” (ha-lo syor-ki-per). Tunggu pet selesai menyapa dan muncul **Mendengarkan**, ajukan satu pertanyaan lalu beri jeda sebentar. Panggil lagi setelah ikon mikrofon kembali. Kalau tidak ada pertanyaan selama enam detik, pet kembali menunggu.

**Ngobrol beberapa kali**. Setelah disapa, bilang “mode percakapan”, “lanjut bicara”, atau “mode ngobrol”. Bilang “ulangi” untuk mengulang jawaban terakhir tanpa menjalankan ulang perintah. Kamu juga bisa klik kanan pet dan pilih **Ngobrol langsung** untuk melewati kata panggil. Tunggu tulisan **Mendengarkan** setiap kali mau bicara. Batang kecil menunjukkan kuatnya suara yang masuk, bukan hasil pengenalan kata. Sesi berakhir saat kamu bilang “cukup”, memilih **Akhiri obrolan suara**, atau tidak mulai bicara selama sekitar enam detik. Setelah itu mikrofon kembali ke mode kata panggil. Matikan **Halo Shorekeeper** untuk berhenti mendeteksi. Saat sesi berlangsung, suara orang di sekitar juga bisa terbaca.

Perintah timer menerima angka dan ejaan, misalnya “fokus dua puluh lima menit”, “ingatkan aku minum air setengah jam lagi”, atau “timer sepuluh detik”.

Saat fitur aktif, mikrofon menyala untuk mendeteksi panggilan secara lokal. Whisper menerima ucapan saat giliranmu bicara setelah sapaan, saat sesi percakapan, atau melalui tombol Bicara. Teksnya masuk ke riwayat chat sesi ini. Mode panggil berhenti saat pet dijeda, merekam lewat tombol **Bicara**, menjawab, atau saat **Suara** atau **Halo Shorekeeper** dinonaktifkan. Untuk instalasi baru, fitur ini mati secara bawaan. Pasang `sherpa-onnx` di venv suara dan ekstrak `tokens.txt`, encoder dan joiner int8, serta decoder chunk-8 dari [Zipformer zh-en 3M](https://github.com/k2-fsa/sherpa-onnx/releases/download/kws-models/sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20.tar.bz2) ke subfolder `speech/wake/`.

Saat pet dibuka, Whisper mengenali ucapan bahasa Indonesia, Supertonic 3 menyapa “Halo, ada apa?” dan pet meminta AI menjawab dalam bahasa Indonesia. Jika [Amy medium](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/amy/medium) dan konfigurasi JSON-nya terpasang, kamu bisa memilih suara Inggris untuk sesi ini. Pengenalan ucapan tetap memakai bahasa Indonesia.

**Suara Indonesia** dan **suara natural** memakai preset F3 tanpa perubahan nada. Pet membaca jam seperti “pukul sembilan lewat lima menit”. Teks di chat tetap sama. **Suara ceria**, **suara normal** dan **suara Inggris** memakai Piper selama sesi tersebut.

Untuk memasang ulang suara bawaan, buat lingkungan Python `speech/venv-supertonic` dengan paket `supertonic==1.3.1`. Simpan folder `onnx/`, `voice_styles/F3.json`, `config.json` dan lisensi dari [arsip Supertonic 3](https://huggingface.co/supertone-oss-archive/supertonic-3/tree/aafc6e32416a594460b32413efc49d7fe4ce6d46) di `speech/supertonic-3/`. Skrip `tools/dubbing.py` berjalan offline. FFmpeg mengonversi audio 44.100 Hz ke 22.050 Hz untuk pemutar dan gerakan bibir. Jika berkas mesin atau model utama belum lengkap, pet memakai Piper Indonesia.

Untuk ngobrol lewat suara di jendela chat, centang **Bacakan** agar jawaban dibacakan. Klik **Bicara** lalu ucapkan pesan. Dengan [Silero VAD](https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx) di `speech/wake/silero_vad.onnx` dan `sherpa-onnx` di venv suara, pet mengirim otomatis setelah mendeteksi akhir ucapan. Bila tidak ada ucapan selama enam detik, pet berhenti menunggu. Batas rekaman 25 detik. Klik **Selesai** untuk mengirim lebih awal atau saat model deteksi jeda belum dipasang. Tekan **Esc** saat merekam untuk membatalkan. Rekaman diproses di memori. Whisper mengubah ucapan menjadi teks, lalu chat memprosesnya seperti pesan ketik. Pet membacakan hingga 600 karakter awal jawaban. Hapus centang **Bacakan** untuk menghentikan suara.

Fitur suara memakai `pw-record` dari PipeWire. Folder `~/.local/share/shorekeeper-pet/speech/` memuat `usr/bin/whisper-cli`, pustaka di `usr/lib`, [ggml-small-q5_1.bin](https://huggingface.co/ggerganov/whisper.cpp/tree/main), `venv/bin/piper` dari paket Python `piper-tts`, serta [model suara Indonesia dan konfigurasi JSON](https://huggingface.co/rhasspy/piper-voices/tree/main/id/id_ID/news_tts/medium) bernama `id_ID-news_tts-medium.onnx` dan `id_ID-news_tts-medium.onnx.json`.

Untuk sesi belajar, coba bilang atau ketik `pasang timer selama satu jam setengah` atau `ingatkan aku Kumpulkan Tugas 1 jam 15 menit lagi`. Saat timer berjalan atau dijeda, coba `tambah 5 menit`, `kurangi 1 menit 30 detik` atau `berapa menit lagi?`. Pet memproses perintah ini secara lokal dan menyebutkan sisa waktu. Kalau kamu mengubah durasi saat jeda, timer tetap dijeda sampai kamu bilang `lanjut timer`.

Satu timer bisa aktif selama 1 detik sampai 24 jam. Sisa waktu muncul di sudut pet dan di chat. Gunakan tombol **Jeda**, **Lanjut**, **Batalkan** atau perintah `sisa waktu`, `jeda timer`, `lanjut timer`, `batal timer`. Saat chat tidak aktif, isi pengingat muncul di notifikasi desktop. Menutup pet menghentikan timer dan mengosongkan tampilan chat. Memori AI dan nama panggilan tetap tersimpan di laptop.

### Pilihan AI online di Linux

Obrolan bebas memakai **Gemini 4 Hydrogen Low** lewat `~/.local/bin/agy` saat pet dibuka. Bilang **pakai Claude** untuk beralih ke Claude Haiku lewat `~/.local/bin/claude`, **pakai Gemini** untuk kembali, atau **mode dasar** untuk mematikan AI online selama sesi ini. **Mode AI** memilih Gemini. Login terlebih dahulu melalui CLI masing-masing. Percakapan memakai kuota akun. Jika penyedia gagal, pet tidak meneruskan pesan ke layanan lain.

### Memori percakapan

Bilang `panggil aku Key` untuk menyimpan nama panggilan. Coba `terakhir kita bahas apa?` untuk mendengar pesan terakhirmu yang dijawab AI pilihanmu. Perintah ini membaca memori lokal. Untuk melanjutkan topik lama, sebutkan kata kuncinya, misalnya “Lanjut soal tugas statistika kemarin”.

Pet menyimpan nama dan hingga 50 pasang pesan dan balasan sukses per penyedia dalam `$XDG_STATE_HOME/shorekeeper-pet/memory.json` (biasanya `~/.local/state/shorekeeper-pet/memory.json`). Berkas ini berupa teks JSON tanpa enkripsi dengan izin 0600. Batas per pasangan 512 karakter pertanyaan dan 800 karakter jawaban. Pet tidak menyimpan rekaman suara, perintah timer atau jawaban yang dibatalkan di sana.

Pet mengirim nama panggilan, bahasa jawaban, pesan baru, tiga percakapan terbaru dan maksimal dua percakapan lama yang cocok berdasarkan kata ke penyedia pilihanmu. Gemini dan Claude memiliki riwayat terpisah. Keduanya menggunakan nama panggilan yang sama. Memilih mode dasar menghentikan pemakaian AI online tanpa menghapus memori. Ketik `hapus chat` untuk menghapus riwayat kedua penyedia dan nama di laptop. Timer tetap berjalan. CLI dan penyedia dapat menyimpan riwayat sendiri.

### Waktu respons

Saat Gemini aktif, pet menyiapkan proses agy ketika mulai mendengar suara atau saat ketikan mencapai delapan karakter. Proses ini bisa menghubungi layanan untuk inisialisasi. Teks baru dikirim setelah pet menyaring perintah lokal. Pet menutup proses yang tidak dipakai setelah 15 detik. Klik **Berhenti** untuk membatalkan permintaan AI. Batas tunggu jawaban 32 detik.

Whisper memakai empat thread dan memilih satu kandidat transkrip. Supertonic bisa disiapkan sambil menunggu jawaban, lalu digunakan ulang hingga 120 detik setelah pemakaian terakhir. Jika jawaban AI cukup panjang, pet mulai membaca kalimat pertama sambil menyiapkan sisanya. Mikrofon menunggu sampai semua bagian selesai.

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

Di Hyprland, tambahkan `--fps` untuk melihat jumlah frame per detik atau `--snapshot out.png [tinggi] [tudung 1/0] [pose]` untuk menyimpan satu gambar saat pet belum berjalan. Pilihan pose meliputi `butterfly`, `dance`, `bow`, dan `stretch`. Contoh perintah lengkapnya `target/release/shorekeeper-pet --snapshot contoh.png 660 0 butterfly`.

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
