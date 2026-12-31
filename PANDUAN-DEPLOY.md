# Panduan memasang situs di Vercel + Supabase

Situs berjalan di **Vercel**. Berita, akun, dan foto disimpan di **Supabase**. Keduanya punya paket gratis yang cukup untuk situs sosial nonkomersial.

Kerjakan berurutan. **Data dipindahkan dulu (langkah 2) sebelum situs dipasang (langkah 4)**, karena di database kosong pendaftar pertama otomatis menjadi admin.

## 1. Buat proyek Supabase

1. Daftar di [supabase.com](https://supabase.com/dashboard), lalu pilih **New project**. Pakai proyek baru, jangan yang sudah dipakai aplikasi lain.
2. Region: **Oceania (Sydney)**, sama dengan `regions` di `vercel.json` (`syd1`). Kalau memakai Singapura, ganti isinya menjadi `sin1`.
3. Buat kata sandi database dari **huruf dan angka saja**, lalu simpan. Simbol sering membuat alamat database salah terbaca.
4. Tunggu sampai proyek siap, lalu catat tiga hal ini:

| Nama | Ada di mana |
|---|---|
| `POSTGRES_URL` | Tombol **Connect** → **Transaction pooler** (port 6543). Ganti `[YOUR-PASSWORD]` dengan kata sandi database |
| `SUPABASE_URL` | **Project Settings** → API, bagian Project URL, misalnya `https://abcd.supabase.co` |
| `SUPABASE_SECRET_KEY` | **Project Settings** → **API Keys** → Secret key, berawalan `sb_secret_` |

> `POSTGRES_URL` dan `SUPABASE_SECRET_KEY` membuka seluruh data situs. Jangan kirim lewat chat, jangan diunggah ke GitHub.

## 2. Pindahkan data dari komputer

Buka PowerShell di folder situs, lalu jalankan satu per satu.

```powershell
npm install
```

```powershell
Copy-Item contoh.env.supabase .env.supabase
```

```powershell
notepad .env.supabase
```

Ganti ketiga tulisan `GANTI` dengan nilai dari langkah 1, simpan, lalu:

```powershell
npm run pindah-supabase
```

Tunggu tulisan **Selesai** beserta jumlah berita, akun, dan foto. Tabel dan tempat foto dibuat otomatis. Data di komputer hanya dibaca, tidak diubah.

## 3. Unggah kode ke GitHub

1. Di [GitHub](https://github.com/new), buat repositori `ansor-pagentan-media`. Pilih **Private** dan jangan tambahkan README.
2. Jalankan:

```powershell
git init -b main
```

```powershell
git add .
```

```powershell
git status --short
```

3. **Periksa daftarnya.** Tidak boleh ada `data/` atau `.env.supabase`. Keduanya sudah dikecualikan otomatis.
4. Lanjutkan, dan ganti `NAMA_GITHUB` dengan akun Anda:

```powershell
git commit -m "Situs GP Ansor RA Pagentan Media"
```

```powershell
git remote add origin https://github.com/NAMA_GITHUB/ansor-pagentan-media.git
```

```powershell
git push -u origin main
```

## 4. Pasang di Vercel

1. Masuk ke [Vercel](https://vercel.com/new) dengan akun GitHub, lalu impor `ansor-pagentan-media`.
2. Biarkan pengaturan build apa adanya. Semuanya sudah ada di `vercel.json`.
3. Buka **Environment Variables** dan isi sebelum menekan Deploy:

| Nama | Isi |
|---|---|
| `POSTGRES_URL` | Sama dengan langkah 1 |
| `SUPABASE_URL` | Sama dengan langkah 1 |
| `SUPABASE_SECRET_KEY` | Sama dengan langkah 1 |
| `NODEJS_HELPERS` | `0` |

4. Tekan **Deploy**. Alamatnya nanti seperti `https://ansor-pagentan-media.vercel.app`.

Kalau variabel diubah belakangan, buka **Deployments** dan pilih **Redeploy** supaya berlaku.

## 5. Periksa setelah online

- [ ] Beranda, logo, dan foto berita tampil
- [ ] Bisa masuk dengan akun admin yang biasa. Semua orang perlu masuk ulang satu kali
- [ ] **Buka Meja redaksi satu kali.** Saat itulah bot Telegram pindah ke alamat baru
- [ ] Kirim berita uji lewat bot, dan terbitkan berita uji dengan foto dari HP
- [ ] Bagikan tautan berita ke WhatsApp dan lihat gambarnya

Sesudah bot pindah, bot di komputer berhenti bekerja. Itu wajar, karena satu bot hanya bisa dipakai satu tempat.

Situs di komputer dan situs online **datanya terpisah**. Setelah online, menulislah di situs online saja.

## 6. Domain sendiri (boleh dilewati)

1. Di Vercel, buka **Settings → Domains**, tambahkan domain, lalu ikuti catatan DNS yang ditampilkan.
2. Tambahkan variabel `SITE_URL`, misalnya `https://ansorpagentan.or.id`, tanpa garis miring di akhir. Lalu **Redeploy**.
3. Buka Meja redaksi satu kali supaya bot ikut memakai alamat baru.

## 7. Masuk dengan Gmail

Di Google Cloud Console, daftarkan **Authorized redirect URI** persis seperti yang tertulis di **Meja redaksi → Masuk dengan Google**, misalnya:

```
https://ansor-pagentan-media.vercel.app/google/kembali
```

Lalu tempel Client ID dan secret di halaman yang sama. Kalau domain berganti, alamat ini juga perlu diganti.

## Memperbarui situs

Setiap perubahan kode yang dikirim ke GitHub otomatis terpasang:

```powershell
git add .
```

```powershell
git commit -m "Perbarui situs"
```

```powershell
git push
```

## Batas paket gratis

Dicek 31 Desember 2026 dan bisa berubah.

| | Batas | Artinya |
|---|---|---|
| Database Supabase | 500 MB | Cukup untuk ribuan berita |
| Foto Supabase | 1 GB | Kira-kira 3.000 foto berukuran 300 KB |
| Data keluar Supabase | 5 GB per bulan | Foto juga disimpan di jaringan Vercel, jadi tidak selalu diambil ulang |
| Vercel Hobby | Pribadi atau nonkomersial | Kalau nanti memuat iklan berbayar, perlu paket Pro |

- **Supabase gratis dijeda setelah 1 minggu tidak aktif.** Situs memeriksa database sekali sehari supaya tetap aktif. Kalau tetap dijeda, buka Supabase dan tekan **Restore**.
- **Pencadangan harian otomatis hanya ada di paket Pro Supabase.** Unduh cadangan sendiri secara berkala.

## Kalau ada masalah

| Gejala | Yang diperiksa |
|---|---|
| PowerShell menolak menjalankan `npm` | Ketik `npm.cmd` sebagai gantinya, misalnya `npm.cmd install` |
| "Kata sandi database salah" | Isi `POSTGRES_URL`. Kata sandi bisa diganti di Supabase, Database Settings |
| "Supabase sudah berisi akun" | Data sudah pernah dipindahkan. Pesan itu memuat perintah untuk menimpanya; **seluruh isi online akan diganti** |
| "Tabel milik aplikasi lain" | Buat proyek Supabase baru khusus situs ini |
| Situs menampilkan "Situs belum siap" | Variabel yang disebut di layar. Perbaiki, lalu **Redeploy** |
| Situs menampilkan galat 500 | Buka **Logs** di Vercel. Biasanya ada variabel yang kosong atau salah |
| Semua foto tidak tampil | `SUPABASE_URL` dan `SUPABASE_SECRET_KEY` |
| Unggah foto atau menyimpan berita gagal | `NODEJS_HELPERS` harus `0`, lalu Redeploy |
| Bot diam | Buka Meja redaksi di situs online, lihat pesan di bagian Telegram |

## Sumber

- [Supabase: menyambung dari serverless](https://supabase.com/docs/guides/database/connecting-to-postgres)
- [Supabase: kunci API](https://supabase.com/docs/guides/api/api-keys) dan [harga](https://supabase.com/pricing)
- [Vercel: batas fungsi](https://vercel.com/docs/functions/limitations) dan [ketentuan Hobby](https://vercel.com/legal/terms)
- [Vercel: mematikan helper Node.js](https://vercel.com/docs/functions/runtimes/node-js/advanced-node-configuration)
