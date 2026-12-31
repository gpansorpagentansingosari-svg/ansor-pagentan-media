// Bot Telegram untuk admin: notifikasi kiriman, persetujuan, dan kirim berita.
// Di komputer: bertanya terus ke Telegram (long polling), jadi tidak perlu alamat publik.
// Di Vercel: Telegram yang mengirim ke /api/telegram (webhook), karena server tidak menyala terus.
import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { get, all, run, setting, setSetting, hapusSetting, tx, ingat, ambil, lihat, lupakan, CATEGORIES, SITUS, VERCEL } from './db.mjs';
import { bacaFoto } from './berkas.mjs';
import { pilihan, punya } from './kategori.mjs';
import { plain } from './content.mjs';

const API = process.env.TELEGRAM_API || 'https://api.telegram.org';
const MAX = 8 * 1024 * 1024;
let ops, loop = null, problem = '';
const HARI = 864e5, HOOK = VERCEL || process.env.TELEGRAM_WEBHOOK === '1';
const token = () => setting('tg_token') || '';

async function tg(method, body, { signal, key = token() } = {}) {
  const form = body instanceof FormData;
  const r = await fetch(`${API}/bot${key}/${method}`, { method: 'POST', signal: signal ?? AbortSignal.timeout(30000), headers: form ? {} : { 'Content-Type': 'application/json' }, body: form ? body : JSON.stringify(body || {}) });
  const d = await r.json().catch(() => ({}));
  if (!d.ok) throw Object.assign(new Error(d.description || 'Telegram menolak permintaan'), { code: r.status });
  return d.result;
}
const say = (chat, text, keys) => tg('sendMessage', { chat_id: chat, text: text.slice(0, 4096), link_preview_options: { is_disabled: true }, ...(keys && { reply_markup: { inline_keyboard: keys } }) });
const btn = (text, data) => ({ text, callback_data: data });
const siteLink = slug => /^https:\/\//.test(SITUS) ? `${SITUS}/berita/${slug}` : '';
const log = e => console.error('Telegram:', e.message);

/* Dipakai halaman redaksi */
export async function status(user, origin) {
  const bot = token() && setting('tg_bot');
  if (!bot) return { bot: '' };
  if (HOOK) await pasangHook(origin).catch(e => { problem = 'Webhook belum terpasang: ' + e.message; log(e); });
  const linked = !!await get('SELECT 1 x FROM telegram WHERE user_id=?', user.id);
  let code = '';
  if (!linked) {
    await ingat('tgkode:' + (code = randomBytes(16).toString('hex')), { user: user.id }, 30 * 6e4);
  }
  return { bot, linked, code, problem };
}
// Alamat situs berganti atau bot baru dipindahkan: webhook didaftarkan ulang saat admin membuka Meja redaksi.
async function pasangHook(origin, key = token()) {
  const url = `${SITUS || origin}/api/telegram`, tanda = createHash('sha256').update(`${key} ${url}`).digest('hex');
  if (setting('tg_hook') === tanda && setting('tg_rahasia')) { problem = ''; return; }
  const rahasia = randomBytes(32).toString('hex');
  await setSetting('tg_rahasia', rahasia); // disimpan dulu: Telegram bisa langsung mengirim
  await tg('setWebhook', { url, secret_token: rahasia, max_connections: 1, allowed_updates: ['message', 'callback_query'] }, { key });
  await setSetting('tg_hook', tanda);
  problem = '';
}
export async function terima(rahasia, u) {
  const a = Buffer.from(String(rahasia || '')), b = Buffer.from(setting('tg_rahasia') || '');
  if (!HOOK || !token() || !b.length || a.length !== b.length || !timingSafeEqual(a, b)) return false;
  // Telegram mengulang kiriman bila jawaban terlambat; tiap kiriman cukup diproses sekali.
  if (Number.isSafeInteger(u?.update_id) && (await run('INSERT INTO sementara(k,sampai) VALUES(?,?) ON CONFLICT DO NOTHING', 'tgu:' + u.update_id, Date.now() + HARI)).changes) await proses(u);
  return true;
}
async function proses(u) {
  try { await update(u); } catch (e) {
    log(e);
    const chat = u.message?.chat.id ?? u.callback_query?.message?.chat.id;
    if (chat && await person(chat).catch(() => null)) await say(chat, 'Gagal diproses. Coba kirim lagi.').catch(() => {});
  }
}
export async function connect(key, origin) {
  if (!/^\d+:[\w-]{30,}$/.test(key)) throw new Error('Token tidak sesuai format dari BotFather');
  let me;
  try { me = await tg('getMe', {}, { key }); } catch (e) { throw new Error([401, 404].includes(e.code) ? 'Token ditolak Telegram. Salin ulang dari BotFather.' : 'Telegram tidak bisa dihubungi. Periksa internet lalu coba lagi.'); }
  stop();
  if (me.username !== setting('tg_bot')) { await run('DELETE FROM telegram'); await setSetting('tg_offset', '0'); }
  if (HOOK) try { await pasangHook(origin, key); } catch { throw new Error('Telegram menolak alamat situs. Pastikan situs memakai https.'); }
  else await tg('deleteWebhook', {}, { key }).catch(log);
  await setSetting('tg_token', key); await setSetting('tg_bot', me.username);
  start();
}
export async function disconnect() {
  stop();
  if (HOOK) await tg('deleteWebhook').catch(log);
  await run('DELETE FROM telegram'); await hapusSetting('tg_token', 'tg_bot', 'tg_offset', 'tg_hook', 'tg_rahasia');
}
export const unlink = id => run('DELETE FROM telegram WHERE user_id=?', id);
export const init = o => { ops = o; };

export function stop() { loop?.abort(); loop = null; problem = ''; }
export function start() {
  if (HOOK || loop || !token()) return;
  const me = loop = new AbortController();
  (async () => {
    while (!me.signal.aborted) {
      try {
        const list = await tg('getUpdates', { offset: +(setting('tg_offset') || 0), timeout: 50, allowed_updates: ['message', 'callback_query'] }, { signal: AbortSignal.any([me.signal, AbortSignal.timeout(65000)]) });
        problem = '';
        for (const u of list) {
          if (me.signal.aborted) return;
          await setSetting('tg_offset', String(u.update_id + 1)); // dicatat dulu supaya berita tidak terkirim ganda
          await proses(u);
        }
      } catch (e) {
        if (me.signal.aborted) return;
        if (e.name !== 'TimeoutError') { problem = e.code === 401 ? 'Token sudah tidak berlaku. Sambungkan ulang bot.' : e.code === 409 ? 'Bot ini sedang dipakai program lain.' : 'Telegram belum bisa dihubungi. Dicoba lagi otomatis.'; log(e); }
        if (e.code === 401) { if (loop === me) loop = null; return; }
        await new Promise(r => { const t = setTimeout(r, 5000); me.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
      }
    }
  })();
}

/* Notifikasi */
const person = chat => get(`SELECT u.* FROM telegram t JOIN users u ON u.id=t.user_id WHERE t.chat=? AND u.role='admin' AND u.blocked=0`, chat);
const article = id => get('SELECT a.*, u.name author FROM articles a JOIN users u ON u.id=a.author_id WHERE a.id=?', +id);

async function sendArticle(chat, a) {
  const file = /^\/media\/([\w-]+\.(jpg|png|webp))$/.exec(a.cover);
  const gambar = file && await bacaFoto(file[1]).catch(e => { log(e); return null; });
  if (gambar) try {
    const f = new FormData();
    f.set('chat_id', String(chat)); f.set('photo', new Blob([gambar]), 'foto.' + file[2]);
    await tg('sendPhoto', f);
  } catch (e) { log(e); }
  const blocks = JSON.parse(a.body), text = plain(blocks), extra = blocks.filter(b => b.t === 'img' || b.t === 'yt').length, wait = a.status === 'review';
  const links = [...new Set(blocks.flatMap(b => b.r || []).map(x => x.a).filter(Boolean))].slice(0, 5);
  const more = [text.length > 2800 && 'Teks dipotong. Baca lengkapnya di Meja redaksi.', extra && `Ada ${extra} foto atau video lain di dalam berita. Lihat di situs.`, links.length && `Tautan: ${links.map(l => l.slice(0, 120)).join(', ')}`].filter(Boolean).join('\n');
  await say(chat, `${wait ? 'Kiriman baru menunggu tinjauan' : 'Berita baru terbit'}\n${a.author}, ${CATEGORIES[a.category]}\n\n${a.title}\n\n${text.slice(0, 2800)}${more ? '\n\n' + more : ''}${!wait && siteLink(a.slug) ? '\n\n' + siteLink(a.slug) : ''}`,
    wait ? [[btn('Terbitkan', `a:${a.id}:${a.updated}`), btn('Minta perbaikan', `n:${a.id}`)], [btn('Tolak', `x:${a.id}:${a.updated}`)]] : undefined);
}
export async function notify(id) {
  if (!token()) return;
  const a = await article(id);
  if (a) for (const t of await all(`SELECT t.chat FROM telegram t JOIN users u ON u.id=t.user_id WHERE u.role='admin' AND u.blocked=0`)) await sendArticle(t.chat, a).catch(log);
}

/* Pesan masuk */
const HELP = 'Cara kirim berita:\n1. Kirim foto dengan keterangan, atau kirim teks saja.\n2. Baris pertama menjadi judul, baris berikutnya menjadi isi.\n3. Pilih kategori, lalu tekan Terbitkan.\n\nKeterangan foto di Telegram terbatas 1.024 huruf. Untuk berita panjang, kirim fotonya dulu tanpa keterangan, lalu kirim teksnya.\n\n/batal membuang foto yang belum dipakai.';
const picks = async (id, user) => { const p = pilihan(await punya(user.id)), b = [...p.umum, ...p.mine].map(k => btn(k.name, `k:${id}:${k.slug}`)), rows = []; while (b.length) rows.push(b.splice(0, 3)); return [...rows, [btn('Hapus draf', `h:${id}`)]]; };
const YT = /^https?:\/\/(?:(?:www\.|m\.)?youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|live\/)|youtu\.be\/)([\w-]{11})(?:[?&#]\S*)?$/;
const toBlock = s => { const v = YT.exec(s); return v ? { t: 'yt', id: v[1] } : /^[-•] /.test(s) ? { t: 'li', r: [{ s: s.slice(2) }] } : { t: 'p', r: [{ s }] }; };
const payload = (a, o) => ({ id: a.id, title: a.title, category: a.category, cover: a.cover, caption: a.caption, blocks: JSON.parse(a.body), ...o });

async function photo(sizes) {
  const p = sizes.filter(s => !s.file_size || s.file_size <= MAX).at(-1), f = await tg('getFile', { file_id: p.file_id });
  const r = await fetch(`${API}/file/bot${token()}/${f.file_path}`, { signal: AbortSignal.timeout(60000) });
  if (!r.ok || +r.headers.get('content-length') > MAX) throw new Error('Foto gagal diambil');
  return ops.storeImage(Buffer.from(await r.arrayBuffer()));
}

async function update(u) {
  if (u.callback_query) return press(u.callback_query);
  const m = u.message;
  if (!m || m.chat.type !== 'private') return;
  const chat = m.chat.id, text = (m.text ?? m.caption ?? '').trim();
  const code = /^\/start ([0-9a-f]{32})$/.exec(text)?.[1];
  if (code) {
    const c = await ambil('tgkode:' + code);
    if (!c || !await get(`SELECT 1 x FROM users WHERE id=? AND role='admin' AND blocked=0`, c.user)) return say(chat, 'Kode sudah tidak berlaku. Buka lagi Meja redaksi untuk kode baru.');
    await tx(async () => { await run('DELETE FROM telegram WHERE chat=? OR user_id=?', chat, c.user); await run('INSERT INTO telegram VALUES(?,?)', c.user, chat); });
    return say(chat, `Terhubung dengan ${setting('name')}. Kiriman berita baru akan muncul di sini.\n\n${HELP}`);
  }
  const user = await person(chat), FOTO = 'tgfoto:' + chat, CATATAN = 'tgcatatan:' + chat;
  if (!user) return text.startsWith('/start') ? say(chat, 'Bot ini khusus admin. Hubungkan lewat Meja redaksi di situs.') : undefined;
  if (/^\/(start|bantuan|help)\b/.test(text)) return say(chat, HELP);
  if (/^\/batal\b/.test(text)) { await lupakan(FOTO); await lupakan(CATATAN); return say(chat, 'Dibatalkan.'); }

  const id = m.text && await ambil(CATATAN);
  if (id) {
    const a = await article(id);
    if (a?.status !== 'review') return say(chat, 'Berita ini sudah tidak menunggu tinjauan.');
    await ops.moderate(id, { aksi: 'tolak', note: text });
    return say(chat, `Catatan terkirim ke ${a.author}.`);
  }
  if (!m.photo && !m.text) return say(chat, m.document?.mime_type?.startsWith('image/') ? 'Kirim gambar sebagai foto, bukan sebagai berkas.' : 'Yang bisa diterima hanya teks dan foto.');

  const g = m.media_group_id && `${chat}:${m.media_group_id}`, simpanan = async () => await lihat(FOTO) || [];
  const src = m.photo && await photo(m.photo);
  if (src && !text) {
    const album = g && await lihat('tgalbum:' + g), a = album && await article(album);
    if (a?.status === 'draft') { await ops.save(user, payload(a, { action: 'draft', ...(a.cover ? { blocks: [...JSON.parse(a.body), { t: 'img', src }] } : { cover: src }) })); return; }
    await ingat(FOTO, [...await simpanan(), src].slice(-20), HARI);
    if (g && await lihat('tgkabar:' + g)) return;
    if (g) await ingat('tgkabar:' + g, 1, HARI);
    return say(chat, 'Foto diterima. Sekarang kirim judul di baris pertama dan isi berita di baris berikutnya.');
  }
  const lines = text.split('\n').map(s => s.trim()).filter(Boolean), title = lines.shift() || '';
  const pics = [...await simpanan(), ...(src ? [src] : [])];
  if (title.length < 8 || title.length > 140 || lines.join('').length < 30) {
    if (src) await ingat(FOTO, pics.slice(-20), HARI);
    return say(chat, `${title.length > 140 ? 'Baris pertama terlalu panjang untuk judul (maksimal 140 huruf).' : 'Judul minimal 8 huruf dan isi minimal 30 huruf.'} Tulis judul di baris pertama, lalu isi berita di baris berikutnya.${pics.length ? ' Fotonya sudah tersimpan, cukup kirim teksnya.' : ''}`);
  }
  await lupakan(FOTO);
  const r = await ops.save(user, { action: 'draft', title, cover: pics[0], blocks: [...lines.map(toBlock), ...pics.slice(1).map(s => ({ t: 'img', src: s }))] });
  if (g) await ingat('tgalbum:' + g, r.id, HARI);
  return say(chat, `Draf tersimpan: ${title}\n\nPilih kategori:`, await picks(r.id, user));
}

async function press(q) {
  const chat = q.message?.chat.id, user = chat && q.message.chat.type === 'private' && await person(chat);
  const done = t => tg('answerCallbackQuery', { callback_query_id: q.id, ...(t && { text: t }) }).catch(log);
  if (!user) return done('Khusus admin');
  const [act, id, arg] = String(q.data).split(':'), a = await article(id);
  const change = (text, keys = []) => tg('editMessageText', { chat_id: chat, message_id: q.message.message_id, text, reply_markup: { inline_keyboard: keys } }).catch(log);
  const clear = () => tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }).catch(log);
  if (!a) { await done('Berita sudah dihapus'); return clear(); }

  if (['a', 'n', 'x', 'y', 'b'].includes(act)) {
    if (a.status !== 'review') { await done('Sudah diproses'); return clear(); }
    if (act === 'n') { await ingat('tgcatatan:' + chat, a.id, HARI); await done(); return say(chat, `Apa yang perlu diperbaiki dari “${a.title}”? Balas dengan catatan untuk penulis, atau /batal.`); }
    const tombol = keys => tg('editMessageReplyMarkup', { chat_id: chat, message_id: q.message.message_id, reply_markup: { inline_keyboard: keys } }).catch(log);
    if (act === 'x') { await done(); return tombol([[btn('Ya, tolak berita ini', `y:${a.id}:${arg}`)], [btn('Batal', `b:${a.id}:${arg}`)]]); }
    if (act === 'b') { await done('Dibatalkan'); return tombol([[btn('Terbitkan', `a:${a.id}:${arg}`), btn('Minta perbaikan', `n:${a.id}`)], [btn('Tolak', `x:${a.id}:${arg}`)]]); }
    // Penulis bisa mengubah isi setelah notifikasi dikirim; jangan terbitkan versi yang belum dilihat admin.
    const kini = await tx(async () => { const x = await article(id); if (x?.status === 'review' && +arg === x.updated) { await ops.moderate(x.id, { aksi: act === 'y' ? 'tolak-akhir' : 'terbit' }); return null; } return x || a; });
    if (kini) { await done('Isi sudah berubah, periksa versi terbaru'); await clear(); return sendArticle(chat, kini); }
    if (act === 'y') { await done('Ditolak'); await clear(); return say(chat, `Berita ditolak: ${a.title}\nBisa dibatalkan dari Meja redaksi di situs.`); }
    await done('Terbit'); await clear();
    return say(chat, `Sudah terbit: ${a.title}${siteLink(a.slug) ? '\n' + siteLink(a.slug) : ''}`);
  }
  if (a.author_id !== user.id || a.status !== 'draft') { await done('Sudah diproses'); return clear(); }
  if (act === 'k' && Object.hasOwn(CATEGORIES, arg)) {
    await ops.save(user, payload(a, { action: 'draft', category: arg }));
    await done(CATEGORIES[arg]);
    return change(`${a.title}\nKategori: ${CATEGORIES[arg]}`, [[btn('Terbitkan', `t:${a.id}`), btn('Ganti kategori', `g:${a.id}`)], [btn('Simpan sebagai draf', `s:${a.id}`), btn('Hapus draf', `h:${a.id}`)]]);
  }
  if (act === 'g') { await done(); return change(`${a.title}\n\nPilih kategori:`, await picks(a.id, user)); }
  if (act === 's') { await done('Tersimpan'); return change(`Draf tersimpan: ${a.title}\nLanjutkan di situs, menu Akun.`); }
  if (act === 'h') { await run('DELETE FROM articles WHERE id=?', a.id); await done('Dihapus'); return change(`Draf dihapus: ${a.title}`); }
  if (act === 't') {
    const r = await ops.save(user, payload(a, { action: 'publish' })), slug = r.url.split('/').at(-1);
    await done('Terbit');
    return change(`Sudah terbit: ${a.title}${siteLink(slug) ? '\n' + siteLink(slug) : ''}`);
  }
  return done();
}
