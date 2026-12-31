import { createServer } from 'node:http';
import { stat } from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { join, extname } from 'node:path';
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { get, all, run, tx, setting, setSetting, muat, siapkanTabel, bersihkanLama, CATEGORIES, PG, VERCEL, SITUS } from './src/db.mjs';
import { simpanFoto, bacaFoto, JENIS } from './src/berkas.mjs';
import { hashPassword, checkPassword, startSession, endSession, cookie, currentUser, limited } from './src/auth.mjs';
import { cleanBlocks, autoLead, plain, isImage } from './src/content.mjs';
import { esc } from './src/html.mjs';
import * as V from './src/views.mjs';
import * as T from './src/telegram.mjs';
import * as G from './src/google.mjs';
import { HALAMAN } from './src/halaman.mjs';
import * as K from './src/kategori.mjs';
import * as P from './src/pengurus.mjs';
import { seed } from './src/seed.mjs';

// Vercel membatasi unggahan 4,5 MB. Foto dari browser sudah dikecilkan, jadi jauh di bawahnya.
const PROXY = VERCEL || process.env.TRUST_PROXY === '1', PER = 9, MAX_IMG = (VERCEL ? 4 : 8) * 1024 * 1024;
const PUBLIC = join(import.meta.dirname, 'public');
const MIME = { '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.svg': 'image/svg+xml' };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' blob: data:; frame-src https://www.youtube-nocookie.com; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

class Stop extends Error { constructor(code, msg, to) { super(msg); this.code = code; this.to = to; } }
const bad = m => { throw new Stop(400, m); };
const text = (v, max) => String(v ?? '').trim().slice(0, max);

const SEL = `SELECT a.*, u.name author, u.username, u.avatar, (SELECT count(*) FROM likes WHERE article_id=a.id) likes, (SELECT count(*) FROM comments WHERE article_id=a.id) comments,
 EXISTS(SELECT 1 FROM likes WHERE article_id=a.id AND user_id=?1) liked, EXISTS(SELECT 1 FROM saves WHERE article_id=a.id AND user_id=?1) saved FROM articles a JOIN users u ON u.id=a.author_id `;
const LIVE = `a.status='published' AND u.blocked=0`;
const NEWS = LIVE + ` AND a.category<>'opini'`, VIDEO = LIVE + ` AND a.body LIKE '%"t":"yt"%'`;
const bil = v => Number.isSafeInteger(+v) ? +v : -1;
const uid = c => c.user?.id ?? 0;
async function list(c, where, order, params = [], pg = 1, per = PER) {
  const r = await all(`${SEL} WHERE ${where} ORDER BY ${order} LIMIT ${per + 1} OFFSET ${(pg - 1) * per}`, uid(c), ...params);
  const out = r.slice(0, per);
  out.more = r.length > per;
  if (per === PER) out.pages = Math.ceil((await get(`SELECT count(*) n FROM articles a JOIN users u ON u.id=a.author_id WHERE CAST(?1 AS BIGINT) IS NOT NULL AND ${where}`, uid(c), ...params)).n / per);
  return out;
}
const popular = c => list(c, LIVE + ' AND a.published>?2', 'a.views DESC, a.published DESC', [Date.now() - 30 * 864e5], 1, 5);
const page = c => Math.min(1000, Math.max(1, parseInt(c.q.get('hal')) || 1));
const next = c => { const n = c.q.get('lanjut') || '/'; return /^\/(?![/\\])[^\\\s]*$/.test(n) ? n : '/'; };
const need = c => { if (!c.user) throw new Stop(401, 'Silakan masuk dulu', `/masuk?lanjut=${encodeURIComponent(c.path + c.search)}`); return c.user; };
const admin = c => { if (need(c).role !== 'admin') throw new Stop(403, 'Halaman ini khusus redaksi'); return c.user; };
const missing = () => { throw new Stop(404, 'Halaman tidak ditemukan'); };
const owned = async (c, id) => { need(c); const a = await get('SELECT * FROM articles WHERE id=?', bil(id)); if (!a || (a.author_id !== c.user.id && c.user.role !== 'admin')) missing(); return a; };
const liveArticle = async id => await get(`SELECT a.id, a.author_id FROM articles a JOIN users u ON u.id=a.author_id WHERE a.id=? AND ${LIVE}`, bil(id)) || missing();
// Beberapa pembacaan sekaligus: { nama: janji } menjadi { nama: hasil }.
const semua = async o => { const v = await Promise.all(Object.values(o)); return Object.fromEntries(Object.keys(o).map((k, i) => [k, v[i]])); };
const slugify = s => s.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80).replace(/-$/, '') || 'berita';

const pages = [
  [/^\/$/, async c => {
    const pg = page(c);
    return V.home(c, { pg, ...await semua({ slides: list(c, LIVE, 'a.pinned DESC, a.published DESC', [], 1, 5), feed: list(c, NEWS, 'a.published DESC', [], pg), popular: popular(c), videos: list(c, VIDEO, 'a.published DESC', [], 1, 3), essays: list(c, LIVE + ` AND a.category='opini'`, 'a.published DESC', [], 1, 4) }) });
  }],
  [/^\/berita$/, async c => V.listing(c, { title: 'Berita', active: 'berita', kategori: true, pg: page(c), base: c.path, ...await semua({ popular: popular(c), list: list(c, NEWS, 'a.published DESC', [], page(c))  }) })],
  [/^\/tulisan$/, async c => V.listing(c, { title: 'Tulisan', active: 'opini', pg: page(c), base: c.path, ...await semua({ popular: popular(c), list: list(c, LIVE + ` AND a.category='opini'`, 'a.published DESC', [], page(c))  }) })],
  [/^\/video$/, async c => V.listing(c, { title: 'Video', active: 'video', pg: page(c), base: c.path, ...await semua({ popular: popular(c), list: list(c, VIDEO, 'a.published DESC', [], page(c))  }) })],
  ...Object.entries(HALAMAN).map(([k, h]) => [new RegExp(`^${h.path}$`), async c => k === 'struktur-organisasi' ? V.struktur(c, await P.daftar()) : V.halaman(c, k)]),
  [/^\/redaksi\/halaman\/([\w-]+)$/, async (c, k) => { admin(c); if (!Object.hasOwn(HALAMAN, k)) missing(); return k === 'struktur-organisasi' ? V.aturStruktur(c, await P.daftar()) : V.suntingHalaman(c, k); }],
  [/^\/redaksi\/pengurus\/(\d{1,15})$/, async (c, id) => { admin(c); return V.suntingPengurus(c, await P.satu(bil(id)) || missing()); }],
  [/^\/google\/mulai$/, async c => {
    if (!G.ready()) missing();
    const link = c.q.get('hubungkan') ? need(c).id : 0;
    if (link && !G.active() && c.user.role !== 'admin') throw new Stop(403, 'Masuk dengan Google belum diaktifkan');
    if (!link && !G.active()) missing();
    if (!link && c.user) throw new Stop(302, '', next(c));
    if (await limited('google' + c.ip, 30, 9e5)) throw new Stop(429, 'Terlalu banyak percobaan. Tunggu 15 menit.');
    throw new Stop(302, '', await G.begin(c, { next: next(c), link }));
  }],
  [/^\/google\/kembali$/, async c => {
    let p;
    try { p = await G.finish(c); } catch (e) { bad(e.message); }
    const owner = await G.bySub(p.sub);
    if (p.link) {
      if (c.user?.id !== p.link) bad('Sesi masuk sudah berganti. Coba lagi.');
      if (owner && owner.id !== p.link) bad('Akun Google ini sudah dipakai akun lain di situs ini');
      await G.link(p.link, p);
      if (!G.active() && c.user.role === 'admin') { await setSetting('g_on', '1'); throw new Stop(302, '', '/redaksi#google'); }
      throw new Stop(302, '', '/akun');
    }
    if (!G.active()) missing();
    if (owner?.blocked) throw new Stop(403, 'Akun ini diblokir redaksi');
    let id = owner?.id;
    if (!id) {
      if (await limited('daftar' + c.ip, 10, 36e5)) throw new Stop(429, 'Terlalu banyak pendaftaran. Coba lagi nanti.');
      id = await tx(async () => {
        const base = p.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 16) || 'penulis';
        let username = base.length < 3 ? base + '_id' : base;
        while (await get('SELECT 1 x FROM users WHERE username=?', username)) username = `${base}_${randomBytes(3).toString('hex')}`;
        const n = (await get('INSERT INTO users(username,name,created) VALUES(?,?,?) RETURNING id', username, p.name.length < 2 ? 'Penulis' : p.name, Date.now())).id;
        await G.link(n, p);
        return n;
      });
    }
    c.cookie = await startSession(id, c.secure);
    throw new Stop(302, '', p.next);
  }],
  [/^\/kategori\/([\w-]+)$/, async (c, k) => { if (!Object.hasOwn(CATEGORIES, k)) missing(); return V.listing(c, { title: CATEGORIES[k], active: k, kategori: k !== 'opini', pg: page(c), base: c.path, ...await semua({ popular: popular(c), list: list(c, LIVE + ' AND a.category=?2', 'a.published DESC', [k], page(c)) }) }); }],
  [/^\/cari$/, async c => {
    const q = text(c.q.get('q'), 80), like = '%' + q.toLowerCase().replace(/[\\%_]/g, '\\$&') + '%';
    return V.searchPage(c, { q, pg: page(c), ...await semua({ popular: popular(c), list: q ? list(c, LIVE + ` AND a.search LIKE ?2 ESCAPE '\\'`, 'a.published DESC', [like], page(c)) : [] }) });
  }],
  [/^\/berita\/([\w-]+)$/, async (c, slug) => {
    const a = await get(`${SEL} WHERE a.slug=?2`, uid(c), slug);
    const mine = a && c.user && (c.user.id === a.author_id || c.user.role === 'admin');
    if (!a || (!mine && (a.status !== 'published' || (await get('SELECT blocked FROM users WHERE id=?', a.author_id)).blocked))) missing();
    const { ks, lain } = await semua({ ks: all('SELECT k.*, u.name, u.username, u.avatar FROM comments k JOIN users u ON u.id=k.user_id WHERE k.article_id=? AND u.blocked=0 ORDER BY k.id DESC LIMIT 200', a.id), lain: list(c, LIVE + ' AND a.category=?2 AND a.id<>?3', 'a.published DESC', [a.category, a.id], 1, 3) });
    return V.article(c, a, ks, lain);
  }],
  [/^\/penulis\/(\w+)$/, async (c, name) => {
    const author = await get('SELECT * FROM users WHERE username=? AND blocked=0', name.toLowerCase()) || missing();
    return V.authorPage(c, { author, pg: page(c), count: (await get(`SELECT count(*) n FROM articles WHERE author_id=? AND status='published'`, author.id)).n, list: await list(c, LIVE + ' AND a.author_id=?2', 'a.published DESC', [author.id], page(c)) });
  }],
  [/^\/tersimpan$/, async c => { need(c); return V.listing(c, { title: 'Tersimpan', active: 'simpan', pg: page(c), base: c.path, list: await list(c, LIVE + ' AND a.id IN (SELECT article_id FROM saves WHERE user_id=?1)', '(SELECT at FROM saves WHERE article_id=a.id AND user_id=?1) DESC', [], page(c)) }); }],
  [/^\/(masuk|daftar)$/, async (c, m) => { if (c.user) throw new Stop(302, '', next(c)); if (G.active()) return c.q.get('akun') === 'lama' ? V.auth(c, 'masuk', '/google/mulai?hubungkan=1', false, true) : V.authGoogle(c, next(c)); return V.auth(c, m, next(c), !await get('SELECT 1 x FROM users WHERE sample=0 LIMIT 1')); }],
  [/^\/tulis$/, c => { need(c); const s = c.q.get('sampul'); return V.editor(c, null, { title: text(c.q.get('judul'), 140), cover: isImage(s) ? s : '' }); }],
  [/^\/tulis\/(\d{1,15})$/, async (c, id) => { const a = await owned(c, id); if (a.status === 'ditolak' && c.user.role !== 'admin') throw new Stop(403, 'Berita ini ditolak redaksi'); return V.editor(c, a); }],
  [/^\/akun$/, async c => { need(c); return V.account(c, await all(`${SEL} WHERE a.author_id=?1 ORDER BY a.updated DESC LIMIT 200`, c.user.id), { active: G.active(), can: G.active() || (G.ready() && c.user.role === 'admin'), link: await G.linkOf(c.user.id) }); }],
  [/^\/redaksi$/, async c => { admin(c); return V.desk(c, { google: { ready: G.ready(), active: G.active(), redirect: G.redirectUri(c) }, ...await semua({ telegram: T.status(c.user, c.origin), queue: all(`${SEL} WHERE a.status='review' AND u.blocked=0 ORDER BY a.updated LIMIT 100`, uid(c)), ditolak: all(`${SEL} WHERE a.status='ditolak' ORDER BY a.updated DESC LIMIT 20`, uid(c)), live: list(c, LIVE, 'a.pinned DESC, a.published DESC', [], 1, 30),
    users: all('SELECT u.*, g.email FROM users u LEFT JOIN google g ON g.user_id=u.id WHERE u.sample=0 ORDER BY u.id DESC LIMIT 200'), samples: get('SELECT count(*) n FROM articles WHERE sample=1').then(r => r.n), pengurus: P.daftar().then(l => l.length),
    reports: all('SELECT r.*, a.title, a.slug, u.name FROM reports r JOIN articles a ON a.id=r.article_id JOIN users u ON u.id=r.user_id ORDER BY r.id LIMIT 100') }) }); }],
  [/^\/tentang$/, c => V.about(c)],
];

const feedItems = c => list(c, LIVE + ' AND a.sample=0', 'a.published DESC', [], 1, 50);
const texts = {
  '/rss.xml': async c => ['application/rss+xml', `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(setting('name'))}</title><link>${esc(c.origin)}</link><description>${esc(setting('tagline'))}</description><language>id</language>${(await feedItems(c)).map(a => `<item><title>${esc(a.title)}</title><link>${esc(c.origin)}/berita/${a.slug}</link><guid>${esc(c.origin)}/berita/${a.slug}</guid><pubDate>${new Date(a.published).toUTCString()}</pubDate><category>${esc(CATEGORIES[a.category])}</category><description>${esc(a.lead)}</description></item>`).join('')}</channel></rss>`],
  '/sitemap.xml': async c => ['application/xml', `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${esc(c.origin)}/</loc></url>${(await all(`SELECT a.slug, a.updated FROM articles a JOIN users u ON u.id=a.author_id WHERE ${LIVE} AND a.sample=0 ORDER BY a.published DESC LIMIT 40000`)).map(a => `<url><loc>${esc(c.origin)}/berita/${a.slug}</loc><lastmod>${new Date(a.updated).toISOString()}</lastmod></url>`).join('')}</urlset>`],
  '/robots.txt': c => ['text/plain', `User-agent: *\nDisallow: /redaksi\nDisallow: /akun\nDisallow: /tulis\nDisallow: /api/\nDisallow: /google/\nSitemap: ${c.origin}/sitemap.xml\n`],
};

const toggle = async (c, table, id) => {
  need(c); await liveArticle(id);
  const on = !(await run(`DELETE FROM ${table} WHERE user_id=? AND article_id=?`, c.user.id, +id)).changes;
  if (on) await (table === 'saves' ? run('INSERT INTO saves VALUES(?,?,?) ON CONFLICT DO NOTHING', c.user.id, +id, Date.now()) : run('INSERT INTO likes VALUES(?,?) ON CONFLICT DO NOTHING', c.user.id, +id));
  return { on, count: (await get(`SELECT count(*) n FROM ${table} WHERE article_id=?`, +id)).n };
};
const goodPass = p => { p = String(p ?? ''); if (p.length < 8 || p.length > 200) bad('Kata sandi minimal 8 karakter'); return p; };
const sniff = b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpg' : b.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex')) ? 'png' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'webp' : /^GIF8[79]a/.test(b.toString('latin1', 0, 6)) ? 'gif' : null;

async function saveArticle(c, b) {
  need(c);
  const { id, slug, status, kabari } = await tx(() => tulisArtikel(c, b));
  // Admin diberi tahu saat ada kiriman untuk ditinjau atau penulis tepercaya menerbitkan berita baru.
  if (kabari && !await limited('notif' + id, 6, 36e5)) {
    const kirim = T.notify(id).catch(e => console.error('Telegram:', e.message));
    if (VERCEL) await kirim; // server berhenti begitu jawaban terkirim, jadi notifikasi harus selesai dulu
  }
  return { id, url: `/berita/${slug}`, status };
}
async function tulisArtikel(c, b) {
  const old = b.id ? await owned(c, b.id) : null, publish = b.action === 'publish';
  const title = text(b.title, 140).replace(/\s+/g, ' '), blocks = cleanBlocks(b.blocks), body = JSON.stringify(blocks);
  const category = Object.hasOwn(CATEGORIES, String(b.category)) ? b.category : null;
  if (old?.status === 'ditolak' && c.user.role !== 'admin') bad('Berita ini ditolak redaksi dan tidak bisa dikirim ulang');
  if (body.length > 400000) bad('Tulisan terlalu panjang');
  if (publish) {
    if (title.length < 8) bad('Judul minimal 8 karakter');
    if (!category) bad('Pilih kategori');
    if (plain(blocks).trim().length < 30) bad('Isi berita masih terlalu pendek');
  } else if (old?.status === 'published') bad('Berita ini sudah terbit. Pakai tombol kirim untuk menyimpan perubahan.');
  const direct = c.user.role === 'admin' || c.user.trusted;
  const status = publish ? (direct ? 'published' : 'review') : ['rejected', 'ditolak'].includes(old?.status) ? old.status : 'draft', now = Date.now();
  const lead = text(b.lead, 220) || autoLead(blocks), cover = isImage(b.cover) ? b.cover : '';
  const search = [title, lead, plain(blocks), CATEGORIES[category] || ''].join(' ').toLowerCase().slice(0, 60000);
  const published = old?.published ?? (status === 'published' ? now : null);
  let id = old?.id, slug = old?.slug;
  // Alamat mengikuti judul sampai berita terbit, lalu tetap supaya tautan yang sudah dibagikan tidak putus.
  if (!old || !old.published) slug = `${slugify(title)}-${old ? old.slug.split('-').at(-1) : randomBytes(5).toString('hex')}`;
  if (old) await run(`UPDATE articles SET slug=?,title=?,lead=?,category=?,cover=?,caption=?,body=?,search=?,status=?,note=CASE WHEN ? IN ('rejected','ditolak') THEN note ELSE '' END,updated=?,published=? WHERE id=?`, slug, title, lead, category || 'daerah', cover, text(b.caption, 300), body, search, status, status, now, published, id);
  else {
    if (await limited('tulis' + c.user.id, 60, 36e5)) throw new Stop(429, 'Terlalu banyak tulisan baru dalam satu jam.');
    id = (await get('INSERT INTO articles(slug,title,lead,category,cover,caption,body,search,author_id,status,created,updated,published) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) RETURNING id', slug, title, lead, category || 'daerah', cover, text(b.caption, 300), body, search, c.user.id, status, now, now, published)).id;
  }
  return { id, slug, status, kabari: c.user.role !== 'admin' && (status === 'review' || (status === 'published' && !old?.published)) };
}
async function moderate(id, b) {
  const a = await get('SELECT * FROM articles WHERE id=?', bil(id)) || missing(), now = Date.now();
  if (b.aksi === 'terbit') await run(`UPDATE articles SET status='published', note='', published=coalesce(published,?), updated=CASE WHEN published IS NULL THEN ? ELSE updated END WHERE id=?`, now, now, a.id);
  else if (b.aksi === 'tolak') await run(`UPDATE articles SET status='rejected', note=?, pinned=0 WHERE id=?`, text(b.note, 500), a.id);
  // Minta perbaikan (rejected) boleh dikirim ulang; ditolak adalah keputusan akhir sampai redaksi membatalkannya.
  else if (b.aksi === 'tolak-akhir') { if (!(await run(`UPDATE articles SET status='ditolak', note=?, pinned=0, updated=? WHERE id=? AND status='review'`, text(b.note, 500), now, a.id)).changes) bad('Berita ini sudah tidak menunggu tinjauan'); }
  else if (b.aksi === 'batal-tolak') { if (!(await run(`UPDATE articles SET status='review', note='', updated=? WHERE id=? AND status='ditolak'`, now, a.id)).changes) bad('Berita ini sudah diproses'); }
  else if (b.aksi === 'tarik') await run(`UPDATE articles SET status='rejected', note='Berita ditarik redaksi.', pinned=0 WHERE id=?`, a.id);
  else if (b.aksi === 'pin') await tx(async () => { await run('UPDATE articles SET pinned=0'); if (!a.pinned) await run('UPDATE articles SET pinned=1 WHERE id=?', a.id); });
  else bad('Aksi tidak dikenal');
  return {};
}
async function storeImage(b) {
  const ext = sniff(b);
  if (b.length > MAX_IMG || !ext) bad('Berkas harus berupa foto JPG, PNG, WebP, atau GIF');
  const name = `${Date.now().toString(36)}-${randomBytes(8).toString('hex')}.${ext}`;
  await simpanFoto(name, b);
  return `/media/${name}`;
}
T.init({ save: (user, b) => saveArticle({ user }, b), moderate, storeImage });
const waiting = async () => (await get(`SELECT count(*) n FROM articles a JOIN users u ON u.id=a.author_id WHERE a.status='review' AND u.blocked=0`)).n;

const api = [
  ['POST', /^\/api\/daftar$/, async (c, b) => {
    if (G.active()) bad('Pendaftaran sekarang lewat akun Google');
    if (await limited('daftar' + c.ip, 10, 36e5)) throw new Stop(429, 'Terlalu banyak pendaftaran. Coba lagi nanti.');
    const username = text(b.username, 24).toLowerCase(), name = text(b.name, 60);
    if (!/^[a-z0-9_]{3,24}$/.test(username)) bad('Nama pengguna 3 sampai 24 karakter: huruf, angka, atau garis bawah');
    if (name.length < 2) bad('Isi nama lengkap');
    const pass = await hashPassword(goodPass(b.password));
    const id = await tx(async () => {
      if (await get('SELECT 1 x FROM users WHERE username=?', username)) bad('Nama pengguna sudah dipakai');
      const first = !await get('SELECT 1 x FROM users WHERE sample=0 LIMIT 1');
      return (await get('INSERT INTO users(username,name,pass,role,trusted,created) VALUES(?,?,?,?,?,?) RETURNING id', username, name, pass, first ? 'admin' : 'penulis', first ? 1 : 0, Date.now())).id;
    });
    c.cookie = await startSession(id, c.secure);
    return {};
  }],
  ['POST', /^\/api\/masuk$/, async (c, b) => {
    const username = text(b.username, 24).toLowerCase();
    if (await limited('masuk' + c.ip, 30, 9e5) || await limited('akun' + c.ip + username, 8, 9e5)) throw new Stop(429, 'Terlalu banyak percobaan. Tunggu 15 menit.');
    const u = await get('SELECT * FROM users WHERE username=?', username);
    if (!await checkPassword(String(b.password ?? '').slice(0, 200), u?.pass)) bad('Nama pengguna atau kata sandi salah');
    if (u.blocked) throw new Stop(403, 'Akun ini diblokir redaksi');
    if (G.active() && await G.linkOf(u.id)) bad('Akun ini sudah memakai Google. Masuk dengan tombol Google.');
    c.cookie = await startSession(u.id, c.secure);
    return {};
  }],
  ['POST', /^\/api\/keluar$/, async c => { await endSession(c.req); c.cookie = cookie('', 0, c.secure); return {}; }],
  ['POST', /^\/api\/sandi$/, async (c, b) => {
    need(c);
    if (await limited('sandi' + c.user.id, 8, 9e5)) throw new Stop(429, 'Terlalu banyak percobaan. Tunggu 15 menit.');
    if (!await checkPassword(String(b.old ?? '').slice(0, 200), c.user.pass)) bad('Kata sandi sekarang salah');
    await run('UPDATE users SET pass=? WHERE id=?', await hashPassword(goodPass(b.password)), c.user.id);
    await run('DELETE FROM sessions WHERE user_id=?', c.user.id);
    c.cookie = await startSession(c.user.id, c.secure);
    return {};
  }],
  ['POST', /^\/api\/profil$/, async (c, b) => {
    need(c);
    const name = text(b.name, 60);
    if (name.length < 2) bad('Isi nama lengkap');
    await run('UPDATE users SET name=?, bio=?, avatar=? WHERE id=?', name, text(b.bio, 240), isImage(b.avatar) ? b.avatar : '', c.user.id);
    return {};
  }],
  ['POST', /^\/api\/artikel$/, saveArticle],
  ['DELETE', /^\/api\/artikel\/(\d{1,15})$/, async (c, b, id) => { await run('DELETE FROM articles WHERE id=?', (await owned(c, id)).id); return {}; }],
  ['POST', /^\/api\/artikel\/(\d{1,15})\/suka$/, (c, b, id) => toggle(c, 'likes', id)],
  ['POST', /^\/api\/artikel\/(\d{1,15})\/simpan$/, (c, b, id) => toggle(c, 'saves', id)],
  ['POST', /^\/api\/artikel\/(\d{1,15})\/lihat$/, async (c, b, id) => { const a = await liveArticle(id); if (!await limited('lihat' + c.ip + ':' + a.id, 1, 18e5)) await run('UPDATE articles SET views=views+1 WHERE id=?', a.id); return {}; }],
  ['POST', /^\/api\/artikel\/(\d{1,15})\/komentar$/, async (c, b, id) => {
    need(c); await liveArticle(id);
    const t = text(b.text, 1500);
    if (!t) bad('Komentar masih kosong');
    if (await limited('komentar' + c.user.id, 12, 6e5)) throw new Stop(429, 'Pelan-pelan. Coba lagi beberapa menit lagi.');
    const k = (await get('INSERT INTO comments(article_id,user_id,text,created) VALUES(?,?,?,?) RETURNING id', +id, c.user.id, t, Date.now())).id;
    return { html: String(V.comment(c, { ...c.user, id: k, user_id: c.user.id, text: t, created: Date.now() })) };
  }],
  ['DELETE', /^\/api\/komentar\/(\d{1,15})$/, async (c, b, id) => { need(c); const k = await get('SELECT user_id FROM comments WHERE id=?', bil(id)); if (!k || (k.user_id !== c.user.id && c.user.role !== 'admin')) missing(); await run('DELETE FROM comments WHERE id=?', +id); return {}; }],
  ['POST', /^\/api\/artikel\/(\d{1,15})\/lapor$/, async (c, b, id) => { need(c); await liveArticle(id); const r = text(b.reason, 500); if (!r) bad('Tulis alasannya'); await run('INSERT INTO reports(article_id,user_id,reason,created) VALUES(?,?,?,?) ON CONFLICT(article_id, user_id) DO UPDATE SET reason=excluded.reason', +id, c.user.id, r, Date.now()); return { message: 'Laporan terkirim ke redaksi' }; }],
  ['POST', /^\/api\/redaksi\/artikel\/(\d{1,15})$/, (c, b, id) => { admin(c); return moderate(id, b); }],
  ['POST', /^\/api\/redaksi\/user\/(\d{1,15})$/, async (c, b, id) => {
    admin(c); id = bil(id);
    if (id === c.user.id) bad('Tidak bisa mengubah akun sendiri');
    if (!await get('SELECT 1 x FROM users WHERE id=?', id)) missing();
    if (b.aksi === 'percaya') await run('UPDATE users SET trusted=1-trusted WHERE id=?', id);
    else if (b.aksi === 'admin') await run(`UPDATE users SET role=CASE role WHEN 'admin' THEN 'penulis' ELSE 'admin' END WHERE id=?`, id);
    else if (b.aksi === 'blokir') { await run('UPDATE users SET blocked=1-blocked WHERE id=?', id); await run('DELETE FROM sessions WHERE user_id=?', id); }
    else bad('Aksi tidak dikenal');
    return {};
  }],
  ['POST', /^\/api\/redaksi\/laporan\/(\d{1,15})$/, async (c, b, id) => { admin(c); await run('DELETE FROM reports WHERE id=?', bil(id)); return {}; }],
  ['POST', /^\/api\/redaksi\/pengaturan$/, async (c, b) => { admin(c); const name = String(b.name ?? '').split(/\r?\n/).map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 2).join('\n').slice(0, 60); if (!name) bad('Isi nama media');
    const email = text(b.email, 120); if (email && !/^[\w.+-]+@[\w-]+(\.[\w-]+)+$/.test(email)) bad('Alamat email belum benar');
    if (b.email !== undefined) await setSetting('email', email);
    await setSetting('name', name); if (b.logo !== undefined) await setSetting('logo', isImage(b.logo) ? b.logo : ''); await setSetting('tagline', text(b.tagline, 120)); await setSetting('about', text(b.about, 8000)); return {}; }],
  ['POST', /^\/api\/redaksi\/google$/, async (c, b) => { admin(c); try { await G.configure(text(b.id, 200), text(b.secret, 200)); } catch (e) { bad(e.message); } return {}; }],
  ['POST', /^\/api\/redaksi\/halaman\/([\w-]+)$/, async (c, b, k) => { admin(c); if (!Object.hasOwn(HALAMAN, k)) missing(); await setSetting('p_' + k, text(b.text, 30000)); return {}; }],
  ['POST', /^\/api\/kategori$/, async (c, b) => {
    need(c);
    if (await limited('kategori' + c.user.id, 20, 36e5)) throw new Stop(429, 'Terlalu banyak kategori baru. Coba lagi nanti.');
    try { return await K.tambah(c.user.id, b.name); } catch (e) { bad(e.message); }
  }],
  ['POST', /^\/api\/kategori\/([\w-]+)\/lepas$/, async (c, b, k) => { need(c); await K.lepas(c.user.id, k); return {}; }],
  ['POST', /^\/api\/redaksi\/pengurus$/, async (c, b) => {
    admin(c);
    const name = text(b.name, 80), jabatan = text(b.jabatan, 80);
    if (name.length < 2) bad('Isi nama lengkap');
    if (!jabatan) bad('Isi jabatan');
    if (b.id && !await P.satu(bil(b.id))) missing();
    await P.simpan({ id: b.id && bil(b.id), name, jabatan, foto: isImage(b.foto) ? b.foto : '', bio: text(b.bio, 3000) });
    return {};
  }],
  ['POST', /^\/api\/redaksi\/pengurus\/(\d{1,15})\/geser$/, async (c, b, id) => { admin(c); await P.geser(id, +b.arah); return {}; }],
  ['POST', /^\/api\/redaksi\/pengurus\/(\d{1,15})\/hapus$/, async (c, b, id) => { admin(c); await P.hapus(bil(id)); return {}; }],
  ['GET', /^\/api\/redaksi\/jumlah$/, async c => { admin(c); return { n: await waiting() }; }],
  ['POST', /^\/api\/redaksi\/telegram$/, async (c, b) => { admin(c); try { await T.connect(text(b.token, 200), c.origin); } catch (e) { bad(e.message); } return {}; }],
  ['POST', /^\/api\/redaksi\/telegram\/lepas$/, async c => { admin(c); await T.unlink(c.user.id); return {}; }],
  ['POST', /^\/api\/redaksi\/telegram\/putus$/, async c => { admin(c); await T.disconnect(); return {}; }],
  ['POST', /^\/api\/redaksi\/hapus-contoh$/, async c => { admin(c); await tx(async () => { await run('DELETE FROM articles WHERE sample=1'); await run('DELETE FROM users WHERE sample=1'); }); return {}; }],
  // Kiriman dari Telegram, dan pemeriksaan harian dari Vercel yang juga menjaga database gratis Supabase tetap aktif.
  ['POST', /^\/api\/telegram$/, async (c, b) => { if (!await T.terima(c.req.headers['x-telegram-bot-api-secret-token'], b)) throw new Stop(403, 'Permintaan ditolak'); return {}; }],
  ['GET', /^\/api\/sehat$/, async () => { await bersihkanLama(); return { ok: true }; }],
];

async function readBody(req, max) {
  if (+req.headers['content-length'] > max) throw new Stop(413, 'Ukuran terlalu besar');
  const parts = [];
  let n = 0;
  for await (const p of req) { if ((n += p.length) > max) throw new Stop(413, 'Ukuran terlalu besar'); parts.push(p); }
  return Buffer.concat(parts);
}

async function file(c, res, path) {
  const s = await stat(path).catch(() => null);
  if (!s?.isFile()) missing();
  const etag = `"${s.size}-${Math.floor(s.mtimeMs)}"`;
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('ETag', etag);
  if (c.req.headers['if-none-match'] === etag) return res.writeHead(304).end();
  res.writeHead(200, { 'Content-Type': MIME[extname(path)], 'Content-Length': s.size });
  if (c.req.method === 'HEAD') return res.end();
  createReadStream(path).on('error', () => res.destroy()).pipe(res);
}

async function foto(c, res, nama) {
  const isi = await bacaFoto(nama) || missing();
  // Nama foto acak dan isinya tidak pernah berubah, jadi boleh disimpan lama oleh browser dan CDN.
  res.writeHead(200, { 'Content-Type': JENIS[extname(nama).slice(1)], 'Content-Length': isi.length, 'Cache-Control': 'public, max-age=31536000, s-maxage=31536000, immutable' }).end(c.req.method === 'HEAD' ? undefined : isi);
}

let siap;
const mulai = () => siap ??= (async () => { await siapkanTabel(); await muat(); await seed(); await P.pindahkan(); })().catch(e => { siap = null; throw e; });

export async function handle(req, res) {
  const isApi = req.url.startsWith('/api/');
  const c = { req, path: '/', search: '', origin: '', q: new URLSearchParams(), menu: [], mine: [] };
  const send = (code, type, body, extra = {}) => { if (c.cookie) extra['Set-Cookie'] = c.cookie; res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'private, no-cache', ...extra }).end(req.method === 'HEAD' ? undefined : String(body)); };
  try {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Content-Security-Policy', CSP);
    c.secure = PROXY && req.headers['x-forwarded-proto'] === 'https';
    c.ip = (PROXY && String(req.headers['x-forwarded-for'] || '').split(',').at(-1).trim()) || req.socket.remoteAddress;
    c.origin = SITUS || `${c.secure ? 'https' : 'http'}://${req.headers.host || 'localhost'}`;
    let u;
    try { u = new URL(req.url, 'http://x'); } catch { throw new Stop(400, 'Alamat tidak valid'); }
    c.path = u.pathname; c.search = u.search; c.q = u.searchParams;

    if (!isApi) {
      if (!['GET', 'HEAD'].includes(req.method)) throw new Stop(405, 'Metode tidak didukung');
      let m;
      if (m = /^\/media\/([\w-]+\.(?:jpg|png|webp|gif))$/.exec(c.path)) return await foto(c, res, m[1]);
      if (m = /^\/((?:contoh\/)?[\w-]+\.(?:css|js|svg))$/.exec(c.path)) return await file(c, res, join(PUBLIC, m[1]));
      await mulai(); await muat();
      if (texts[c.path]) return send(200, ...await texts[c.path](c));
      c.user = await currentUser(req);
      c.mine = c.user ? await K.punya(c.user.id) : [];
      c.gelap = /(?:^|;\s*)tema=gelap/.test(req.headers.cookie || '');
      Object.assign(c, await semua({ menu: K.menu(c.mine), waiting: c.user?.role === 'admin' ? waiting() : 0 }));
      for (const [re, fn] of pages) if (m = re.exec(c.path)) return send(200, 'text/html', await fn(c, ...m.slice(1)));
      missing();
    }

    // Tolak permintaan tulis yang datang dari situs lain (CSRF).
    const from = req.headers.origin, site = req.headers['sec-fetch-site'];
    if ((site && site !== 'same-origin') || (from && (!URL.canParse(from) || new URL(from).host !== req.headers.host))) throw new Stop(403, 'Permintaan ditolak');
    await mulai(); await muat();
    c.user = await currentUser(req);
    if (req.method === 'POST' && c.path === '/api/upload') {
      need(c);
      if (await limited('upload' + c.user.id, 120, 36e5)) throw new Stop(429, 'Terlalu banyak unggahan. Coba lagi nanti.');
      return send(200, 'application/json', JSON.stringify({ url: await storeImage(await readBody(req, MAX_IMG)) }));
    }
    for (const [method, re, fn] of api) {
      const m = method === req.method && re.exec(c.path);
      if (!m) continue;
      let b = {};
      const buf = await readBody(req, 1024 * 1024);
      if (buf.length) { try { b = JSON.parse(buf); } catch { bad('Data tidak valid'); } }
      if (!b || typeof b !== 'object') bad('Data tidak valid');
      return send(200, 'application/json', JSON.stringify(await fn(c, b, ...m.slice(1))));
    }
    missing();
  } catch (e) {
    const known = e instanceof Stop;
    if (!known) console.error(e);
    if (res.headersSent) return res.destroy();
    const code = known ? e.code : 500, msg = known ? e.message : 'Ada gangguan di server. Coba lagi sebentar.';
    if (code === 413) res.setHeader('Connection', 'close');
    if (isApi) return send(code, 'application/json', JSON.stringify({ error: msg }));
    if (known && e.to) return send(302, 'text/plain', '', { Location: e.to });
    send(code, 'text/html', V.problem(c, msg, code === 404 ? 'Berita mungkin sudah dihapus, atau alamatnya salah ketik.' : 'Silakan kembali ke beranda.'));
  }
}

export const server = createServer(handle);
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await mulai();
  T.start();
  const port = +process.env.PORT || 3000;
  // Bawaan hanya bisa dibuka dari komputer ini. Isi HOST=0.0.0.0 saat dipasang di hosting.
  server.listen(port, process.env.HOST || '127.0.0.1', () => console.log(`Website berita berjalan di http://localhost:${port}`));
}
