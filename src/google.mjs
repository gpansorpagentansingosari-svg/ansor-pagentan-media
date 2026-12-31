// Masuk dengan akun Google (OAuth 2.0, kode otorisasi + PKCE).
import { randomBytes, createHash } from 'node:crypto';
import { get, run, setting, setSetting, ingat, ambil } from './db.mjs';

const AUTH = process.env.GOOGLE_AUTH_URL || 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN = process.env.GOOGLE_TOKEN_URL || 'https://oauth2.googleapis.com/token';
const rnd = () => randomBytes(32).toString('base64url');

export const ready = () => !!(setting('g_id') && setting('g_secret'));
// Baru menjadi satu-satunya cara masuk setelah seorang admin berhasil mencobanya, supaya admin tidak terkunci.
export const active = () => ready() && setting('g_on') === '1';
export const linkOf = id => get('SELECT * FROM google WHERE user_id=?', id);
export const bySub = sub => get('SELECT u.* FROM google g JOIN users u ON u.id=g.user_id WHERE g.sub=?', sub);
export const redirectUri = c => `${c.origin}/google/kembali`;

export async function configure(id, secret) {
  if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(id)) throw new Error('Client ID harus berakhiran .apps.googleusercontent.com');
  if (!/^[\w-]{10,200}$/.test(secret)) throw new Error('Client secret tidak sesuai format');
  await setSetting('g_id', id); await setSetting('g_secret', secret); await setSetting('g_on', '0');
}
export async function link(userId, p) {
  await run('INSERT INTO google VALUES(?,?,?) ON CONFLICT(user_id) DO UPDATE SET sub=excluded.sub, email=excluded.email', userId, p.sub, p.email);
}

export async function begin(c, { next, link }) {
  const state = rnd(), verifier = rnd(), nonce = rnd();
  await ingat('google:' + state, { verifier, nonce, next, link }, 6e5);
  c.cookie = `gs=${state}; Path=/google; HttpOnly; SameSite=Lax; Max-Age=600${c.secure ? '; Secure' : ''}`;
  return `${AUTH}?${new URLSearchParams({ client_id: setting('g_id'), redirect_uri: redirectUri(c), response_type: 'code', scope: 'openid email profile', state, nonce, prompt: 'select_account', code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256' })}`;
}

export async function finish(c) {
  const state = c.q.get('state') || '', s = /^[\w-]{20,}$/.test(state) ? await ambil('google:' + state) : null;
  if (!s || /(?:^|;\s*)gs=([\w-]+)/.exec(c.req.headers.cookie || '')?.[1] !== state) throw new Error('Sesi masuk sudah kedaluwarsa. Coba lagi.');
  if (!c.q.get('code')) throw new Error('Masuk dengan Google dibatalkan.');
  let d;
  try {
    const r = await fetch(TOKEN, { method: 'POST', signal: AbortSignal.timeout(20000), body: new URLSearchParams({ code: c.q.get('code'), client_id: setting('g_id'), client_secret: setting('g_secret'), redirect_uri: redirectUri(c), grant_type: 'authorization_code', code_verifier: s.verifier }) });
    d = await r.json();
  } catch { throw new Error('Google tidak bisa dihubungi. Coba lagi.'); }
  if (d.error === 'invalid_client') throw new Error('Client secret Google salah. Periksa di Meja redaksi.');
  let p;
  // Token diterima langsung dari Google lewat HTTPS, jadi cukup memeriksa isinya.
  try { p = JSON.parse(Buffer.from(d.id_token.split('.')[1], 'base64url')); } catch { throw new Error('Google menolak permintaan masuk. Coba lagi.'); }
  if (!['https://accounts.google.com', 'accounts.google.com'].includes(p.iss) || p.aud !== setting('g_id') || p.nonce !== s.nonce || !(p.exp * 1000 > Date.now()) || !p.sub) throw new Error('Jawaban Google tidak valid. Coba lagi.');
  if (p.email_verified !== true || !p.email) throw new Error('Email akun Google ini belum terverifikasi.');
  return { sub: String(p.sub), email: String(p.email).slice(0, 200), name: String(p.name || 'Penulis').trim().slice(0, 60), next: s.next, link: s.link };
}
