import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';

const dir = mkdtempSync(join(tmpdir(), 'berita-'));
process.env.DATA_DIR = dir;
// Server Telegram tiruan: mencatat pesan keluar dan mengirim pembaruan buatan.
const KEY = '123:' + 'a'.repeat(35), sent = [], inbox = [];
let uidTg = 0, wake = () => {}, hook = null, antre = Promise.resolve();
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const fake = createServer(async (req, res) => {
  if (req.url.startsWith('/file/')) return res.end(PNG);
  let raw = ''; for await (const x of req) raw += x.toString('latin1');
  const [, key, method] = /^\/bot([^/]+)\/(\w+)/.exec(req.url), ok = result => res.end(JSON.stringify({ ok: true, result }));
  if (key !== KEY) { res.statusCode = 401; return res.end('{"ok":false,"description":"Unauthorized"}'); }
  if (method === 'getMe') return ok({ username: 'uji_bot' });
  if (method === 'getFile') return ok({ file_path: 'foto.png' });
  if (method === 'getUpdates') { if (!inbox.length) await new Promise(r => { wake = r; req.socket.on('close', r); }); return ok(inbox.splice(0)); }
  if (method === 'setWebhook') hook = JSON.parse(raw);
  if (method === 'deleteWebhook') hook = null;
  sent.push({ method, ...(raw[0] === '{' ? JSON.parse(Buffer.from(raw, 'latin1').toString()) : {}) });
  ok({ message_id: 1 });
});
await new Promise(r => fake.listen(0, r));
// Google tiruan: membalas token berisi identitas yang diatur tes.
const GID = 'uji.apps.googleusercontent.com';
let klaim = {}, terima;
const goog = createServer(async (req, res) => { let b = ''; for await (const x of req) b += x; terima = new URLSearchParams(b); res.end(JSON.stringify({ id_token: `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: GID, exp: Date.now() / 1000 + 600, email_verified: true, ...klaim })).toString('base64url')}.x` })); });
await new Promise(r => goog.listen(0, r));
process.env.GOOGLE_TOKEN_URL = `http://localhost:${goog.address().port}`;
process.env.TELEGRAM_API = `http://localhost:${fake.address().port}`;
const until = async f => { for (let i = 0; i < 200; i++) { const x = f(); if (x) return x; await new Promise(r => setTimeout(r, 15)); } throw new Error('Tidak ada balasan: ' + JSON.stringify(sent.at(-1))); };
const WEBHOOK = !!process.env.VERCEL;
const push = u => {
  u = { update_id: ++uidTg, ...u };
  if (!WEBHOOK) { inbox.push(u); return wake(); }
  // Seperti Telegram dengan max_connections 1: satu per satu, dan kadang mengulang kiriman yang sama.
  for (let i = 0; i < 2; i++) antre = antre.then(async () => assert.equal((await fetch(base + '/api/telegram', { method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': hook.secret_token }, body: JSON.stringify(u) })).status, 200));
};
const msg = (chat, o) => push({ message: { chat: { id: chat, type: 'private' }, ...o } });
const tekan = (chat, data) => push({ callback_query: { id: 'q', data, message: { message_id: 1, chat: { id: chat, type: 'private' } } } });
const tombol = m => m.reply_markup.inline_keyboard.flat().map(b => b.callback_data);
const { server } = await import('../server.mjs');
const { stop } = await import('../src/telegram.mjs');
const { get, run, tutup } = await import('../src/db.mjs');
await new Promise(r => server.listen(0, r));
const base = `http://localhost:${server.address().port}`;
after(() => { goog.close(); goog.closeAllConnections(); stop(); fake.close(); fake.closeAllConnections(); server.close(); server.closeAllConnections(); tutup().catch(() => {}); globalThis.bongkar?.(); rmSync(dir, { recursive: true, force: true }); });

function client() {
  let cookie = '';
  return async (path, body, method = body ? 'POST' : 'GET', headers = {}) => {
    const r = await fetch(base + path, { method, redirect: 'manual', headers: { cookie, ...headers }, body: body && (Buffer.isBuffer(body) ? body : JSON.stringify(body)) });
    const c = r.headers.get('set-cookie')?.split(';')[0]; if (c) cookie = [...cookie.split('; ').filter(x => x && x.split('=')[0] !== c.split('=')[0]), c].join('; ');
    const t = await r.text(); let j; try { j = JSON.parse(t); } catch {}
    return { code: r.status, t, j, h: r.headers };
  };
}
const admin = client(), ani = client(), tamu = client();
const isi = [{ t: 'p', r: [{ s: 'Warga bergotong royong membersihkan sungai sejak pagi hari.' }] }];
const berita = o => ({ action: 'publish', title: 'Warga bersihkan sungai', category: 'daerah', blocks: isi, ...o });

test('halaman publik bisa dibuka', async () => {
  for (const p of ['/', '/kategori/daerah', '/cari?q=kereta', '/berita/contoh-kereta', '/penulis/contoh_sari', '/masuk', '/daftar', '/tentang', '/rss.xml', '/sitemap.xml', '/robots.txt', '/app.css', '/editor.js']) assert.equal((await tamu(p)).code, 200, p);
  assert.match((await tamu('/cari?q=kereta')).t, /Kereta pagi/);
  assert.equal((await tamu('/kategori/constructor')).code, 404);
  for (const p of ['/tulis', '/akun', '/redaksi']) assert.equal((await tamu(p)).code, 302, p);
});
test('akun pertama admin, berikutnya penulis', async () => {
  assert.equal((await admin('/api/daftar', { username: 'bos', name: 'Bos Redaksi', password: 'uji-coba-123' })).code, 200);
  assert.equal((await ani('/api/daftar', { username: 'ani', name: 'Ani', password: 'uji-coba-456' })).code, 200);
  assert.equal((await tamu('/api/daftar', { username: 'ANI', name: 'Palsu', password: 'uji-coba-456' })).code, 400);
  assert.equal((await admin('/redaksi')).code, 200);
  assert.equal((await ani('/redaksi')).code, 403);
  assert.equal((await tamu('/api/masuk', { username: 'ani', password: 'salah' })).code, 400);
});
test('berita penulis baru menunggu tinjauan lalu terbit', async () => {
  const r = await ani('/api/artikel', berita());
  assert.equal(r.j.status, 'review');
  assert.equal((await tamu(r.j.url)).code, 404);
  assert.equal((await ani(r.j.url)).code, 200);
  assert.equal((await ani(`/api/redaksi/artikel/${r.j.id}`, { aksi: 'terbit' })).code, 403);
  assert.equal((await admin(`/api/redaksi/artikel/${r.j.id}`, { aksi: 'terbit' })).code, 200);
  assert.equal((await tamu(r.j.url)).code, 200);
  const e = await ani('/api/artikel', berita({ id: r.j.id, title: 'Judul yang diganti' }));
  assert.deepEqual([e.j.status, e.j.url], ['review', r.j.url]);
});
test('minta perbaikan menyimpan catatan saat draf disimpan', async () => {
  const r = await ani('/api/artikel', berita());
  await admin(`/api/redaksi/artikel/${r.j.id}`, { aksi: 'tolak', note: 'Tambah narasumber' });
  await ani('/api/artikel', berita({ id: r.j.id, action: 'draft' }));
  assert.match((await ani('/akun')).t, /Tambah narasumber/);
});
test('isi berbahaya dibersihkan', async () => {
  const r = await admin('/api/artikel', berita({ title: '<script>alert(1)</script> judul', cover: 'https://jahat.example/x.png', blocks: [...isi, { t: 'p', r: [{ s: '<img src=x onerror=alert(1)>', a: 'javascript:alert(1)' }] }, { t: 'yt', id: '"><script>' }] }));
  const { t } = await tamu(r.j.url);
  assert.ok(!t.includes('<script>alert') && !t.includes('<img src=x') && !t.includes('href="javascript') && !t.includes('jahat.example'));
});
test('ringkasan otomatis memakai paragraf pertama dan tidak diulang', async () => {
  const r = await admin('/api/artikel', berita({ blocks: [...isi, { t: 'p', r: [{ s: 'Paragraf kedua.' }] }] }));
  const { t } = await tamu(r.j.url);
  assert.ok(!t.includes('<p class="lead">'));
  assert.match(t, /name="description" content="Warga bergotong royong membersihkan sungai sejak pagi hari\."/);
});
test('orang lain tidak bisa mengubah berita', async () => {
  const r = await admin('/api/artikel', berita());
  assert.equal((await ani('/api/artikel', berita({ id: r.j.id }))).code, 404);
  assert.equal((await ani(`/api/artikel/${r.j.id}`, null, 'DELETE')).code, 404);
  assert.equal((await ani(`/tulis/${r.j.id}`)).code, 404);
});
test('unggah hanya menerima gambar', async () => {
  assert.equal((await ani('/api/upload', Buffer.from('<svg onload=alert(1)>'))).code, 400);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
  const r = await ani('/api/upload', png);
  assert.equal((await tamu(r.j.url)).h.get('content-type'), 'image/png');
  assert.equal((await tamu('/api/upload', png)).code, 401);
  assert.equal((await tamu('/media/..%2fberita.db')).code, 404);
});
test('permintaan lintas situs ditolak dan pengalihan aman', async () => {
  for (const origin of ['https://jahat.example', 'null']) assert.equal((await admin('/api/artikel', berita(), 'POST', { origin })).code, 403);
  assert.equal((await admin('/masuk?lanjut=//jahat.example')).h.get('location'), '/');
});
test('suka, simpan, komentar, laporan, blokir, hapus contoh', async () => {
  const id = (await admin('/api/artikel', berita())).j.id;
  assert.deepEqual((await ani(`/api/artikel/${id}/suka`, {})).j, { on: true, count: 1 });
  assert.deepEqual((await ani(`/api/artikel/${id}/suka`, {})).j, { on: false, count: 0 });
  assert.equal((await ani(`/api/artikel/${id}/simpan`, {})).j.on, true);
  assert.match((await ani('/tersimpan')).t, /Warga bersihkan sungai/);
  assert.match((await ani(`/api/artikel/${id}/komentar`, { text: '<b>halo</b>' })).j.html, /&#60;b&#62;halo/);
  assert.equal((await ani(`/api/artikel/${id}/lapor`, { reason: 'Keliru' })).code, 200);
  assert.match((await admin('/redaksi')).t, /Keliru/);
  await admin('/api/redaksi/user/5', { aksi: 'blokir' });
  assert.equal((await ani('/akun')).code, 302);
  assert.equal((await admin('/api/redaksi/hapus-contoh', {})).code, 200);
  assert.equal((await tamu('/berita/contoh-kereta')).code, 404);
});

test('Telegram: hubungkan, notifikasi, setujui, minta perbaikan', async () => {
  const budi = client();
  await budi('/api/daftar', { username: 'budi', name: 'Budi', password: 'uji-coba-789' });
  assert.equal((await budi('/api/redaksi/telegram', { token: KEY })).code, 403);
  assert.equal((await budi('/api/redaksi/jumlah')).code, 403);
  assert.equal((await admin('/api/redaksi/telegram', { token: '123:' + 'b'.repeat(35) })).code, 400);
  assert.equal((await admin('/api/redaksi/telegram', { token: KEY })).code, 200);
  const { t } = await admin('/redaksi');
  assert.ok(!t.includes(KEY));
  if (WEBHOOK) {
    assert.equal(hook.url, base + '/api/telegram'); assert.ok(!t.includes(hook.secret_token));
    for (const h of [{}, { 'x-telegram-bot-api-secret-token': 'salah' }]) assert.equal((await tamu('/api/telegram', { update_id: 1 }, 'POST', h)).code, 403);
  }
  msg(7, { text: '/start ' + /start=([0-9a-f]{32})/.exec(t)[1] });
  await until(() => sent.find(s => s.chat_id === 7 && /Terhubung/.test(s.text)));

  const n = (await admin('/api/redaksi/jumlah')).j.n;
  const r = await budi('/api/artikel', berita({ title: 'Kabar dari Budi' }));
  assert.equal((await admin('/api/redaksi/jumlah')).j.n, n + 1);
  const m = await until(() => sent.find(s => /Kabar dari Budi/.test(s.text)));
  const [setuju, minta] = tombol(m);
  await new Promise(x => setTimeout(x, 5));
  await budi('/api/artikel', berita({ id: r.j.id, title: 'Kabar yang diganti' }));
  tekan(99, setuju); tekan(7, setuju);
  await until(() => sent.find(s => /Isi sudah berubah/.test(s.text)));
  assert.equal((await tamu(r.j.url)).code, 404, 'versi yang belum dilihat tidak boleh terbit');
  tekan(7, minta); await until(() => sent.find(s => /perlu diperbaiki/.test(s.text)));
  msg(7, { text: 'Tambah nama narasumber' }); await until(() => sent.find(s => /Catatan terkirim/.test(s.text)));
  assert.match((await budi('/akun')).t, /Tambah nama narasumber/);
  const z = await budi('/api/artikel', berita({ title: 'Kabar untuk ditolak' }));
  const tolak = tombol(await until(() => sent.find(s => /Kabar untuk ditolak/.test(s.text)))).at(-1);
  tekan(7, tolak); const yakin = await until(() => sent.find(s => s.method === 'editMessageReplyMarkup' && tombol(s).some(x => x.startsWith('y:'))));
  assert.match((await budi('/akun')).t, new RegExp(`/tulis/${z.j.id}"`), 'belum ditolak sebelum dikonfirmasi');
  tekan(7, tombol(yakin)[0]); await until(() => sent.find(s => /Berita ditolak/.test(s.text)));
  assert.equal((await budi(`/tulis/${z.j.id}`)).code, 403);
  sent.length = 0;
  const b = await budi('/api/artikel', berita({ id: r.j.id, title: 'Kabar versi akhir' }));
  tekan(7, tombol(await until(() => sent.find(s => /Kabar versi akhir/.test(s.text))))[0]);
  await until(() => sent.find(s => /Sudah terbit/.test(s.text)));
  assert.equal((await tamu(b.j.url)).code, 200);
});
test('Telegram: admin mengirim album lalu menerbitkan', async () => {
  sent.length = 0;
  const f = [{ file_id: 'x' }];
  msg(55, { text: 'Judul dari orang asing\nIsi yang cukup panjang untuk sebuah berita baru.' });
  msg(7, { photo: f, media_group_id: 'g', caption: 'Panen raya di desa\nPetani mulai memanen padi sejak pagi hari tadi.\n- Sawah utara' });
  msg(7, { photo: f, media_group_id: 'g' });
  const m = await until(() => sent.find(s => /Pilih kategori/.test(s.text)));
  tekan(7, tombol(m).find(x => x.endsWith(':ekonomi')));
  const k = await until(() => sent.find(s => /Kategori: Ekonomi/.test(s.text)));
  tekan(7, tombol(k)[0]); tekan(7, tombol(k)[0]);
  await until(() => sent.find(s => /Sudah terbit/.test(s.text)) && sent.find(s => s.text === 'Sudah diproses'));
  const { t } = await tamu('/kategori/ekonomi');
  const { t: isiBerita } = await tamu(/\/berita\/panen-raya-di-desa-\w+/.exec(t)[0]);
  assert.equal(new Set(isiBerita.match(/\/media\/[\w-]+\.png/g)).size, 2);
  assert.match(isiBerita, /<li>Sawah utara/);
  assert.ok(!(await tamu('/cari?q=orang+asing')).t.includes('Judul dari orang asing'));
  assert.equal((await admin('/api/redaksi/telegram/putus', {})).code, 200);
});

test('menu baru dan halaman yang diatur admin', async () => {
  for (const p of ['/berita', '/tulisan', '/video', '/profil/sejarah', '/profil/visi-misi', '/profil/struktur-organisasi', '/badan-lembaga', '/faq', '/hubungi-kami']) assert.equal((await tamu(p)).code, 200, p);
  const budi = client(); await budi('/api/masuk', { username: 'budi', password: 'uji-coba-789' });
  assert.equal((await budi('/api/redaksi/halaman/faq', { text: 'x' })).code, 403);
  assert.equal((await budi('/redaksi/halaman/faq')).code, 403);
  await admin('/api/redaksi/halaman/faq', { text: '# Cara kirim?\nBuka https://contoh.com/?a=1&b=2 <script>x</script>\n- satu' });
  const { t } = await tamu('/faq');
  assert.match(t, /<summary>Cara kirim\?<\/summary>/); assert.match(t, /href="https:\/\/contoh.com\/\?a=1&#38;b=2"/); assert.match(t, /<li>satu/);
  assert.ok(!t.includes('<script>x'));
});
test('Google: aktif setelah admin berhasil, lalu daftar dan masuk', async () => {
  const mulai = async (k, q = '') => { const r = await k('/google/mulai' + q); return new URL(r.h.get('location'), base).searchParams; };
  const kembali = async (k, q, data) => { klaim = { nonce: q.get('nonce'), ...data }; return k(`/google/kembali?code=abc&state=${q.get('state')}`); };
  const bos = { sub: '1', email: 'bos@gmail.com', name: 'Bos' }, dina = { sub: '2', email: 'dina@gmail.com', name: 'Dina Ayu' };
  assert.equal((await tamu('/google/mulai')).code, 404);
  assert.equal((await admin('/api/redaksi/google', { id: 'salah', secret: 'rahasia-uji-coba' })).code, 400);
  assert.equal((await admin('/api/redaksi/google', { id: GID, secret: 'rahasia-uji-coba' })).code, 200);
  assert.ok(!(await admin('/redaksi')).t.includes('rahasia-uji-coba'));
  assert.match((await tamu('/masuk')).t, /Kata sandi/, 'kata sandi tetap ada sampai Google terbukti jalan');
  let q = await mulai(admin, '?hubungkan=1');
  assert.equal((await kembali(admin, q, bos)).h.get('location'), '/redaksi#google');
  assert.equal(terima.get('redirect_uri'), base + '/google/kembali'); assert.ok(terima.get('code_verifier'));

  assert.match((await tamu('/masuk')).t, /Lanjutkan dengan Google/);
  assert.equal((await tamu('/api/daftar', { username: 'baru', name: 'Baru', password: 'uji-coba-000' })).code, 400);
  assert.equal((await client()('/api/masuk', { username: 'bos', password: 'uji-coba-123' })).code, 400);

  const a = client(); q = await mulai(a, '?lanjut=/tulis');
  assert.equal((await kembali(client(), q, dina)).code, 400, 'peramban lain tidak boleh memakai sesi ini');
  for (const buruk of [{ nonce: 'lain' }, { aud: 'lain' }, { email_verified: false }, { exp: 1 }]) { q = await mulai(a); assert.equal((await kembali(a, q, { ...dina, ...buruk })).code, 400); }
  q = await mulai(a, '?lanjut=/tulis');
  assert.equal((await kembali(a, q, dina)).h.get('location'), '/tulis');
  assert.equal((await kembali(a, q, dina)).code, 400, 'kode tidak bisa dipakai ulang');
  assert.equal((await a('/api/artikel', berita())).j.status, 'review');
  assert.match((await a('/akun')).t, /dina@gmail.com/);
  assert.equal((await a('/redaksi')).code, 403);
  assert.ok(!(await tamu('/penulis/dina_ayu')).t.includes('dina@gmail.com'));
  const b = client(); await kembali(b, await mulai(b), dina);
  assert.equal((await get("SELECT count(*) n FROM users WHERE name='Dina Ayu'")).n, 1);

  const budi = client(); // akun lama: kata sandi sekali, lalu Google
  assert.equal((await budi('/api/masuk', { username: 'budi', password: 'uji-coba-789' })).code, 200);
  assert.equal((await kembali(budi, await mulai(budi, '?hubungkan=1'), dina)).code, 400, 'Google milik orang lain');
  assert.equal((await kembali(budi, await mulai(budi, '?hubungkan=1'), { sub: '3', email: 'budi@gmail.com', name: 'Budi' })).h.get('location'), '/akun');
  assert.equal((await client()('/api/masuk', { username: 'budi', password: 'uji-coba-789' })).code, 400);
});

test('struktur organisasi berfoto', async () => {
  const { pindahkan } = await import('../src/pengurus.mjs');
  const { muat, setSetting, hapusSetting } = await import('../src/db.mjs');
  await hapusSetting('pengurus_siap'); await setSetting('p_struktur-organisasi', '#Ketua\nAhmad Contoh');
  await muat(); await pindahkan(); await pindahkan();
  let t = (await tamu('/profil/struktur-organisasi')).t;
  assert.equal(t.match(/<h2>Ahmad Contoh/g).length, 1); assert.match(t, /jabatan">Ketua/);
  const url = (await admin('/api/upload', PNG)).j.url;
  assert.equal((await tamu('/api/redaksi/pengurus', { name: 'Penyusup', jabatan: 'Ketua' })).code, 401);
  assert.equal((await tamu('/redaksi/pengurus/1')).code, 302);
  assert.equal((await admin('/api/redaksi/pengurus', { name: 'Tanpa Jabatan' })).code, 400);
  assert.equal((await admin('/api/redaksi/pengurus', { name: '<b>Siti</b>', jabatan: 'Sekretaris', foto: url, bio: 'Masa bakti uji' })).code, 200);
  await admin('/api/redaksi/pengurus/2/geser', { arah: -1 });
  t = (await tamu('/profil/struktur-organisasi')).t;
  assert.ok(t.includes(url) && t.includes('Masa bakti uji') && !t.includes('<b>Siti'));
  assert.ok(t.indexOf('Siti') < t.indexOf('Ahmad Contoh'));
  await admin('/api/redaksi/pengurus', { id: 2, name: 'Siti Baru', jabatan: 'Sekretaris', foto: 'https://jahat.example/x.png' });
  assert.ok(!(await tamu('/profil/struktur-organisasi')).t.includes('jahat.example'));
  await admin('/api/redaksi/pengurus/2/hapus', {});
  assert.ok(!(await tamu('/profil/struktur-organisasi')).t.includes('Siti Baru'));
  assert.equal((await admin('/redaksi/halaman/struktur-organisasi')).code, 200);
});

test('kategori tambahan: 3 terbaru per akun, berita lama tetap utuh', async () => {
  assert.equal((await tamu('/api/kategori', { name: 'Kaderisasi' })).code, 401);
  for (const name of ['', 'x', '<b>jahat</b>', 'a'.repeat(30)]) assert.equal((await admin('/api/kategori', { name })).code, 400, name);
  assert.equal((await admin('/api/kategori', { name: 'Daerah' })).j.mine.length, 0);
  assert.equal((await admin('/api/kategori', { name: 'Kaderisasi' })).j.slug, 'kaderisasi');
  const r = await admin('/api/artikel', berita({ category: 'kaderisasi' }));
  assert.match((await tamu('/berita')).t, /kategori\/kaderisasi/);
  await admin('/api/kategori', { name: 'Constructor' });
  assert.ok(!(await tamu('/berita')).t.includes('kategori/constructor'), 'belum ada beritanya');
  await admin('/api/kategori', { name: 'Banser' });
  assert.deepEqual((await admin('/api/kategori', { name: 'Majelis Dzikir' })).j.mine.map(k => k.slug), ['majelis-dzikir', 'banser', 'constructor']);
  assert.equal((await tamu('/kategori/kaderisasi')).code, 200);
  assert.match((await tamu(r.j.url)).t, />Kaderisasi</);
  assert.match((await admin(`/tulis/${r.j.id}`)).t, /value="kaderisasi"/);
  assert.ok(!(await admin('/tulis')).t.includes('value="kaderisasi"'));
  await admin('/api/kategori/constructor/lepas', {});
  assert.equal((await tamu('/kategori/constructor')).code, 404);
});
test('nama dua baris dan email redaksi', async () => {
  assert.equal((await admin('/api/redaksi/pengaturan', { name: 'Satu', email: 'bukan email' })).code, 400);
  assert.equal((await admin('/api/redaksi/pengaturan', { name: ' Satu Dua \r\nTiga  Media', email: 'uji@contoh.com' })).code, 200);
  const { t } = await tamu('/hubungi-kami');
  assert.match(t, /<title>Hubungi Kami \| Satu Dua Tiga Media<\/title>/); assert.match(t, /baris2">Tiga Media/); assert.match(t, /mailto:uji@contoh.com/);
});

test('permintaan bersamaan tidak merusak data', async () => {
  const kode = await Promise.all(Array.from({ length: 6 }, () => admin('/api/artikel', berita({ title: 'Berita bersamaan' }))));
  assert.equal(new Set(kode.map(r => r.j.url)).size, 6);
  const id = kode[0].j.id;
  assert.ok((await Promise.all(Array.from({ length: 8 }, () => admin(`/api/artikel/${id}/suka`, {})))).every(r => r.code === 200));
  const coba = await Promise.all(Array.from({ length: 12 }, () => client()('/api/masuk', { username: 'tidak_ada', password: 'salah-semua' })));
  assert.deepEqual([400, 429].map(k => coba.filter(r => r.code === k).length), [8, 4], 'batas percobaan masuk');
  for (const p of ['/tulis/999999999999999', '/berita/%00', '/penulis/BOS', '/cari?q=%00']) assert.ok((await admin(p)).code < 500, p);
  assert.equal((await admin('/api/artikel', berita({ id: 'abc' }))).code, 404);
  assert.equal((await admin('/api/artikel', berita({ blocks: [{ t: 'p', r: [{ s: 'Isi dengan karakter nol \0 yang cukup panjang untuk terbit.' }] }] }))).code, 200);
});
test('masuk bersamaan lewat transaksi yang gagal tetap aman', async () => {
  const { tx } = await import('../src/db.mjs');
  await assert.rejects(tx(async () => { await run("INSERT INTO kategori VALUES('batal','Batal')"); throw new Error('sengaja'); }));
  assert.equal(await get("SELECT 1 x FROM kategori WHERE slug='batal'"), undefined);
  assert.equal((await tamu('/api/sehat')).j.ok, true);
});

test('tolak berita: keputusan akhir yang bisa dibatalkan redaksi', async () => {
  const cici = client(); // akun kata sandi baru tidak bisa dibuat selama Google aktif, jadi pakai sesi langsung
  const { startSession } = await import('../src/auth.mjs');
  const id = (await get("INSERT INTO users(username,name,created) VALUES('cici','Cici',1) RETURNING id")).id;
  const h = { cookie: (await startSession(id)).split(';')[0] };
  const kirim = (p, b) => cici(p, b, b ? 'POST' : 'GET', h);
  const r = await kirim('/api/artikel', berita({ title: 'Berita yang akan ditolak' })), api = `/api/redaksi/artikel/${r.j.id}`;
  assert.equal((await kirim(api, { aksi: 'tolak-akhir' })).code, 403);
  assert.match((await admin('/redaksi')).t, /value="tolak-akhir"/);
  assert.equal((await admin(api, { aksi: 'tolak-akhir', note: 'Bukan <b>berita</b>' })).code, 200);
  assert.equal((await admin(api, { aksi: 'tolak-akhir' })).code, 400);
  assert.equal((await tamu(r.j.url)).code, 404);
  const { t } = await kirim('/akun');
  assert.match(t, /Ditolak/); assert.match(t, /Alasan: Bukan &#60;b&#62;/); assert.ok(!t.includes(`/tulis/${r.j.id}`));
  assert.equal((await kirim(`/tulis/${r.j.id}`)).code, 403);
  for (const action of ['publish', 'draft']) assert.equal((await kirim('/api/artikel', berita({ id: r.j.id, action }))).code, 400);
  assert.match((await admin('/redaksi')).t, /Batalkan penolakan/);
  assert.equal((await admin(api, { aksi: 'batal-tolak' })).code, 200);
  assert.equal((await admin(api, { aksi: 'terbit' })).code, 200);
  assert.equal((await tamu(r.j.url)).code, 200);
});
