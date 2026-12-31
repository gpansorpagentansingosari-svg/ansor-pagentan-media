# Website media berita

Website berita dengan cara menulis seperti media sosial: pilih foto, tulis, terbitkan.

## Menjalankan di komputer

Klik dua kali `Jalankan.bat`, atau ketik `npm start`, lalu buka http://localhost:3000.
Perlu Node.js 22.13 atau lebih baru. Untuk dipakai di komputer, tidak ada paket lain yang perlu diinstal.

1. Buka **Daftar**. Akun pertama otomatis menjadi **admin**.
2. Buka **Akun**, lalu **Meja redaksi**. Ganti nama media, slogan, dan halaman tentang kami.
3. Tekan **Hapus semua contoh** bila sudah siap memakai berita sendiri.

## Peran

| Peran | Bisa apa |
| --- | --- |
| Penulis baru | Menulis; berita diperiksa redaksi sebelum terbit |
| Penulis dengan izin terbit langsung | Berita langsung tampil |
| Admin | Semua di atas, ditambah Meja redaksi |

Berita terbit yang disunting penulis baru akan turun dulu sampai disetujui lagi.

## Daftar dan masuk dengan Google

Selama belum diatur, situs memakai kata sandi. Untuk beralih:

1. Buka **Meja redaksi**, bagian **Masuk dengan Google**, lalu ikuti langkah di sana untuk membuat OAuth client.
2. Daftarkan redirect URI persis seperti yang tertulis di situs. Di komputer sendiri: `http://localhost:3000/google/kembali`. Setelah online, tambahkan `https://domain-anda/google/kembali`.
3. Simpan Client ID dan Client secret, lalu tekan **Hubungkan dan aktifkan**. Google baru berlaku untuk semua orang setelah langkah ini berhasil.
4. Di Google Cloud, terbitkan aplikasinya (Publish app). Selama berstatus Testing, hanya akun yang didaftarkan sebagai penguji yang bisa masuk.

Pemilik akun lama memilih **Punya akun lama dengan kata sandi?** di halaman masuk, lalu menghubungkan akun Google satu kali.
Kalau pengaturan Google bermasalah: `npm run matikan-google` mengaktifkan lagi kata sandi.

## Menu dan isi halaman

Sejarah, Visi & Misi, Struktur Organisasi, Badan & Lembaga, FAQ, dan Hubungi Kami diisi dari **Meja redaksi**, bagian **Isi halaman**.
Struktur Organisasi berupa kartu berfoto: tambah, sunting, hapus, dan urutkan pengurus dari tempat yang sama.
Setiap akun bisa membuat kategori sendiri saat menulis atau dari menu **Akun**. Yang disimpan 3 terbaru; berita yang memakai kategori lama tidak berubah. Pembaca melihat kategori tambahan setelah ada berita terbit di dalamnya.
Menu **Tulisan** berisi kategori Opini. Bagian **Video** berisi berita yang memuat video YouTube. Logo diganti di **Pengaturan**.

## Notifikasi dan Telegram

Lonceng di kepala situs menunjukkan jumlah kiriman yang menunggu tinjauan.

Untuk Telegram, buka **Meja redaksi**, bagian **Telegram**:

1. Buat bot lewat @BotFather (`/newbot`), lalu tempel tokennya.
2. Tekan **Hubungkan akun saya**, lalu **Start** di Telegram. Tiap admin melakukan langkah ini sendiri.

Admin bisa menyetujui kiriman dan mengirim berita: baris pertama menjadi judul, sisanya menjadi isi.
Di komputer, bot hanya bekerja selama server menyala. Di Vercel, bot selalu aktif. Isi `SITE_URL` supaya pesan bot memuat tautan berita.
Token bot dan kunci Google tersimpan di folder `data`, jadi simpan cadangannya di tempat aman. Kalau token bocor, cabut lewat @BotFather.

## Memasang di internet

Ikuti [PANDUAN-DEPLOY.md](PANDUAN-DEPLOY.md) untuk Vercel dan Supabase. Situs memakai Supabase bila `POSTGRES_URL` terisi, dan folder `data` bila kosong.

Untuk VPS atau hosting Node.js dengan penyimpanan permanen, situs juga bisa berjalan langsung dengan folder `data`:

| Variabel | Isi |
| --- | --- |
| `HOST` | `0.0.0.0` bila hosting memintanya; bawaan `127.0.0.1` |
| `PORT` | Bawaan `3000` |
| `SITE_URL` | Alamat situs, misalnya `https://contoh.com` |
| `TRUST_PROXY` | `1` bila di belakang proxy HTTPS. Proxy harus meneruskan `Host`, `X-Forwarded-For`, dan `X-Forwarded-Proto` |
| `DATA_DIR` | Folder data, bawaan `data` |
| `TANPA_CONTOH` | `1` supaya situs baru tidak diisi berita contoh |

Daftarkan akun admin **sebelum** alamat situs disebar, karena pendaftar pertama menjadi admin.

## Perawatan

- **Cadangan di komputer:** `npm run siapkan-pindah` membuat salinan utuh di `data/pindah`.
- **Lupa kata sandi:** `npm run reset-sandi -- namapengguna`
- **Tes otomatis:** `npm install`, lalu `npm test`. Semua tes dijalankan dua kali: dengan SQLite, dan dengan Postgres seperti di Supabase.

## Mengubah tampilan

- Warna: baris pertama `public/app.css`
- Menu: fungsi `menu` di `src/views.mjs`
- Kategori: `CATEGORIES` di `src/db.mjs`
- Halaman: `src/views.mjs`
- Halaman tulis: `public/editor.js`
