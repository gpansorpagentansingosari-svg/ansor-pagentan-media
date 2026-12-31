// Pakai: npm run pindah-supabase
// Menyalin database dan foto dari folder data ke Supabase. Data di komputer hanya dibaca, tidak diubah.
// Alamat dan kunci Supabase dibaca dari berkas .env.supabase.
import { DatabaseSync } from 'node:sqlite';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const berhenti = m => { console.error('\nGagal: ' + m); process.exit(1); };
for (const k of ['POSTGRES_URL', 'SUPABASE_URL', 'SUPABASE_SECRET_KEY']) if (!process.env[k] || /GANTI/.test(process.env[k])) berhenti(`${k} di .env.supabase belum diisi.`);
if (!URL.canParse(process.env.POSTGRES_URL) || !/^https?:/.test(process.env.SUPABASE_URL)) berhenti('Alamat tidak valid. Salin ulang POSTGRES_URL dan SUPABASE_URL dari Supabase.');
const { DATA, MEDIA, DAFTAR_TABEL, get, run, tx, tutup, siapkanTabel } = await import('../src/db.mjs');
const { simpanFoto, siapkanEmber } = await import('../src/berkas.mjs');
const asal = join(DATA, 'berita.db');
if (!existsSync(asal)) berhenti(`${asal} tidak ditemukan.`);

try {
  console.log('Menyiapkan tabel di Supabase...');
  await siapkanTabel();
  if (!process.argv.includes('--timpa') && await get('SELECT 1 x FROM users WHERE sample=0 LIMIT 1')) throw new Error('Supabase sudah berisi akun. Untuk mengganti SELURUH isinya dengan data di komputer ini, jalankan: npm run pindah-supabase -- --timpa');

  await siapkanEmber();
  const foto = existsSync(MEDIA) ? readdirSync(MEDIA).filter(n => /^[\w-]+\.(jpg|png|webp|gif)$/.test(n)) : [];
  for (const [i, n] of foto.entries()) { await simpanFoto(n, readFileSync(join(MEDIA, n)), true); console.log(`Foto ${i + 1}/${foto.length}`); }

  const db = new DatabaseSync(asal, { readOnly: true }), jumlah = {};
  const ada = new Set(db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(t => t.name));
  // Tidak dibawa: sesi masuk dan catatan sementara. Webhook bot didaftarkan ulang di alamat baru.
  const lewati = ['sessions', 'sementara'], lokal = ['tg_offset', 'tg_hook', 'tg_rahasia', 'skema'];
  db.exec('BEGIN'); // satu potret utuh walau situs di komputer sedang dipakai
  await tx(async () => {
    for (const t of [...DAFTAR_TABEL].reverse()) await run(t === 'settings' ? `DELETE FROM settings WHERE k<>'skema'` : `DELETE FROM ${t}`);
    for (const t of DAFTAR_TABEL) {
      if (lewati.includes(t) || !ada.has(t)) continue;
      const baris = db.prepare(`SELECT * FROM ${t}`).all().filter(b => t !== 'settings' || !lokal.includes(b.k));
      for (const b of baris) {
        if (t === 'users') b.username = b.username.toLowerCase();
        const kol = Object.keys(b);
        await run(`INSERT INTO ${t}(${kol.join(',')}) VALUES(${kol.map(() => '?').join(',')})`, ...Object.values(b));
      }
      jumlah[t] = baris.length;
    }
    // Nomor berikutnya dilanjutkan dari data lama.
    for (const t of ['users', 'articles', 'comments', 'reports', 'pengurus']) await get(`SELECT setval(pg_get_serial_sequence('${t}','id'), (SELECT coalesce(max(id),0)+1 FROM ${t}), false)`);
    for (const [t, n] of Object.entries(jumlah)) { const m = (await get(`SELECT count(*) n FROM ${t}${t === 'settings' ? ` WHERE k<>'skema'` : ''}`)).n; if (m !== n) throw new Error(`Jumlah ${t} tidak cocok: ${m} dari ${n}`); }
  });
  db.close();
  console.log(`\nSelesai: ${jumlah.articles} berita, ${jumlah.users} akun, ${jumlah.pengurus || 0} pengurus, ${foto.length} foto.\nSemua orang perlu masuk ulang di alamat baru.`);
} catch (e) { process.exitCode = 1; console.error('\nGagal: ' + (e.code === '28P01' ? 'Kata sandi database salah.' : e.code === 'ENOTFOUND' ? 'Alamat database tidak ditemukan. Salin ulang POSTGRES_URL.' : e.message)); }
await tutup();
