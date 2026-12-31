// Satu antarmuka, dua tempat penyimpanan:
// - di komputer: SQLite di folder data
// - online (POSTGRES_URL terisi): Postgres milik Supabase
import { AsyncLocalStorage } from 'node:async_hooks';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

export const PG = !!process.env.POSTGRES_URL;
export const VERCEL = !!process.env.VERCEL;
export const DATA = resolve(process.env.DATA_DIR || 'data');
export const MEDIA = join(DATA, 'media');
// Alamat resmi situs. Di Vercel terisi sendiri bila SITE_URL kosong.
export const SITUS = (process.env.SITE_URL || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : '')).replace(/\/$/, '');

const TABEL = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY, username TEXT UNIQUE COLLATE NOCASE NOT NULL, name TEXT NOT NULL,
  pass TEXT, bio TEXT DEFAULT '', avatar TEXT DEFAULT '', role TEXT DEFAULT 'penulis',
  trusted INTEGER DEFAULT 0, blocked INTEGER DEFAULT 0, sample INTEGER DEFAULT 0, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE, expires INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS articles(
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, lead TEXT DEFAULT '', category TEXT NOT NULL,
  cover TEXT DEFAULT '', caption TEXT DEFAULT '', body TEXT NOT NULL, search TEXT DEFAULT '',
  author_id INTEGER NOT NULL REFERENCES users ON DELETE CASCADE,
  status TEXT NOT NULL, note TEXT DEFAULT '', pinned INTEGER DEFAULT 0, views INTEGER DEFAULT 0, sample INTEGER DEFAULT 0,
  created INTEGER NOT NULL, updated INTEGER NOT NULL, published INTEGER);
CREATE INDEX IF NOT EXISTS a_pub ON articles(status, published DESC);
CREATE TABLE IF NOT EXISTS likes(user_id INTEGER REFERENCES users ON DELETE CASCADE, article_id INTEGER REFERENCES articles ON DELETE CASCADE, PRIMARY KEY(user_id, article_id));
CREATE TABLE IF NOT EXISTS saves(user_id INTEGER REFERENCES users ON DELETE CASCADE, article_id INTEGER REFERENCES articles ON DELETE CASCADE, at INTEGER, PRIMARY KEY(user_id, article_id));
CREATE TABLE IF NOT EXISTS comments(id INTEGER PRIMARY KEY, article_id INTEGER REFERENCES articles ON DELETE CASCADE, user_id INTEGER REFERENCES users ON DELETE CASCADE, text TEXT NOT NULL, created INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reports(id INTEGER PRIMARY KEY, article_id INTEGER REFERENCES articles ON DELETE CASCADE, user_id INTEGER REFERENCES users ON DELETE CASCADE, reason TEXT NOT NULL, created INTEGER NOT NULL, UNIQUE(article_id, user_id));
CREATE TABLE IF NOT EXISTS settings(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS google(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE, sub TEXT UNIQUE NOT NULL, email TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS telegram(user_id INTEGER PRIMARY KEY REFERENCES users ON DELETE CASCADE, chat INTEGER UNIQUE NOT NULL);
CREATE TABLE IF NOT EXISTS pengurus(id INTEGER PRIMARY KEY, name TEXT NOT NULL, jabatan TEXT NOT NULL, foto TEXT DEFAULT '', bio TEXT DEFAULT '', urut INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS kategori(slug TEXT PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS kategori_akun(user_id INTEGER REFERENCES users ON DELETE CASCADE, slug TEXT REFERENCES kategori ON DELETE CASCADE, urut INTEGER NOT NULL, PRIMARY KEY(user_id, slug));
CREATE TABLE IF NOT EXISTS sementara(k TEXT PRIMARY KEY, v TEXT, n INTEGER NOT NULL DEFAULT 0, sampai INTEGER NOT NULL);`;
// Urutan ini aman untuk menyalin data: tabel induk lebih dulu.
export const DAFTAR_TABEL = [...TABEL.matchAll(/CREATE TABLE IF NOT EXISTS (\w+)/g)].map(m => m[1]);
const SKEMA = '1'; // naikkan bila TABEL berubah

const dalamTx = new AsyncLocalStorage();
export let get, all, run, tx, tutup, siapkanTabel;
if (VERCEL && !PG) throw new Error('POSTGRES_URL belum diisi. Tambahkan di Vercel, Settings > Environment Variables, lalu Redeploy.');

if (PG) {
  const { default: pg } = await import('pg');
  const { default: ca } = await import('./supabase-ca.mjs');
  pg.types.setTypeParser(20, Number); // bigint dan count(*); semua nilainya jauh di bawah 2^53
  const url = new URL(process.env.POSTGRES_URL.trim()), lokal = ['localhost', '127.0.0.1'].includes(url.hostname);
  url.search = ''; // pengaturan SSL ditentukan di bawah, bukan dari alamat
  const pool = new pg.Pool({ connectionString: url.href, ssl: lokal ? false : { ca }, max: +process.env.PG_MAKS || 4, idleTimeoutMillis: 10000, connectionTimeoutMillis: 10000 });
  pool.on('error', e => console.error('Database:', e.message));
  const terjemah = new Map();
  const sqlPg = s => { let t = terjemah.get(s); if (!t) { let n = 0; terjemah.set(s, t = s.replace(/\?(\d*)/g, (_, d) => '$' + (d || ++n))); } return t; };
  const nilai = v => typeof v === 'string' ? v.replaceAll('\0', '') : v;
  const kirim = (sql, a) => (dalamTx.getStore() || pool).query(sqlPg(sql), a.map(nilai));
  get = async (sql, ...a) => (await kirim(sql, a)).rows[0];
  all = async (sql, ...a) => (await kirim(sql, a)).rows;
  run = async (sql, ...a) => ({ changes: (await kirim(sql, a)).rowCount });
  tx = async fn => {
    if (dalamTx.getStore()) return fn();
    const k = await pool.connect();
    let rusak;
    try {
      await k.query('BEGIN');
      await k.query('SELECT pg_advisory_xact_lock(7274)'); // satu perubahan pada satu waktu, seperti SQLite
      const r = await dalamTx.run(k, fn);
      await k.query('COMMIT');
      return r;
    } catch (e) { await k.query('ROLLBACK').catch(x => { rusak = x; }); throw e; } finally { k.release(rusak); }
  };
  tutup = () => pool.end();
  siapkanTabel = async () => {
    if ((await get(`SELECT to_regclass('settings') ada`)).ada && (await get(`SELECT v FROM settings WHERE k='skema'`))?.v === SKEMA) return;
    await tx(async () => {
      const k = dalamTx.getStore();
      // Jangan menyentuh database milik aplikasi lain yang kebetulan memakai nama tabel sama.
      for (const t of DAFTAR_TABEL) if ((await get('SELECT to_regclass(?::text) ada', t)).ada && !(await get(`SELECT to_regclass('sementara') ada`)).ada) throw new Error(`Database ini sudah berisi tabel "${t}" milik aplikasi lain. Buat proyek Supabase baru khusus untuk situs ini.`);
      await k.query(TABEL.replaceAll('id INTEGER PRIMARY KEY,', 'id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY,').replaceAll(' COLLATE NOCASE', '').replace(/\bINTEGER\b/g, 'BIGINT'));
      // Supabase membuka tabel lewat API publik. RLS tanpa aturan menutupnya; situs masuk sebagai pemilik tabel.
      for (const t of DAFTAR_TABEL) await k.query(`ALTER TABLE ${t} ENABLE ROW LEVEL SECURITY`);
      await run(`INSERT INTO settings VALUES('skema',?) ON CONFLICT(k) DO UPDATE SET v=excluded.v`, SKEMA);
    });
  };
} else {
  mkdirSync(MEDIA, { recursive: true });
  const { DatabaseSync } = await import('node:sqlite');
  const db = new DatabaseSync(join(DATA, 'berita.db')), cache = new Map();
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=4000;');
  const st = sql => cache.get(sql) || (cache.set(sql, db.prepare(sql)), cache.get(sql));
  // Hanya ada satu sambungan, jadi perintah lain menunggu sampai transaksi yang berjalan selesai.
  let kunci = null;
  const giliran = async fn => { if (!dalamTx.getStore()) while (kunci) await kunci; return fn(); };
  get = (sql, ...a) => giliran(() => st(sql).get(...a));
  all = (sql, ...a) => giliran(() => st(sql).all(...a));
  run = (sql, ...a) => giliran(() => st(sql).run(...a));
  tx = async fn => {
    if (dalamTx.getStore()) return fn();
    while (kunci) await kunci;
    let lepas;
    kunci = new Promise(r => { lepas = r; });
    try {
      db.exec('BEGIN');
      try { const r = await dalamTx.run(true, fn); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; }
    } finally { kunci = null; lepas(); }
  };
  tutup = async () => db.close();
  siapkanTabel = async () => { db.exec(TABEL); };
}

/* Pengaturan dan kategori dimuat ulang di awal tiap permintaan, jadi tampilan bisa membacanya langsung. */
const DEFAULTS = {
  name: 'Lintas Kabar',
  tagline: 'Kabar dari warga, disunting redaksi',
  about: 'Media berita tempat warga bisa menulis kabar dari sekitarnya. Setiap kiriman penulis baru diperiksa redaksi sebelum terbit.',
};
export const CATEGORIES = {
  daerah: 'Daerah', nasional: 'Nasional', dunia: 'Dunia', ekonomi: 'Ekonomi', olahraga: 'Olahraga',
  teknologi: 'Teknologi', budaya: 'Budaya', 'gaya-hidup': 'Gaya hidup', opini: 'Opini',
};
export const BAWAAN = Object.keys(CATEGORIES);
let isi = new Map();
export async function muat() {
  const baru = new Map(), kat = new Set(BAWAAN);
  for (const r of await all(`SELECT 's' t, k, v FROM settings UNION ALL SELECT 'k' t, slug k, name v FROM kategori`)) {
    if (r.t === 's') baru.set(r.k, r.v);
    else if (!BAWAAN.includes(r.k)) { CATEGORIES[r.k] = r.v; kat.add(r.k); }
  }
  isi = baru;
  for (const k of Object.keys(CATEGORIES)) if (!kat.has(k)) delete CATEGORIES[k];
}
const mentah = k => isi.get(k) ?? DEFAULTS[k];
// Nama media boleh dua baris; di judul halaman dan pesan digabung menjadi satu baris.
export const setting = k => k === 'name' ? mentah(k).replace(/\s+/g, ' ') : mentah(k);
export const nameLines = () => mentah('name').split('\n');
export async function setSetting(k, v) {
  await run('INSERT INTO settings VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', k, v);
  isi.set(k, v);
}
export async function hapusSetting(...ks) { for (const k of ks) { await run('DELETE FROM settings WHERE k=?', k); isi.delete(k); } }

/* Catatan berumur pendek: batas percobaan, sesi Google, dan percakapan bot. */
export const ingat = (k, v, ms) => run('INSERT INTO sementara(k,v,sampai) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v, sampai=excluded.sampai', k, JSON.stringify(v), Date.now() + ms);
const buka = r => r && r.sampai > Date.now() ? JSON.parse(r.v) : undefined;
export const lihat = async k => buka(await get('SELECT v, sampai FROM sementara WHERE k=?', k));
// Membaca sekaligus menghapus, supaya kode sekali pakai tidak bisa dipakai dua kali.
export const ambil = async k => buka(await get('DELETE FROM sementara WHERE k=? RETURNING v, sampai', k));
export const lupakan = k => run('DELETE FROM sementara WHERE k=?', k);
export const bersihkanLama = () => run('DELETE FROM sementara WHERE sampai<?', Date.now());
