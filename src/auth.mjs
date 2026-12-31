import { randomBytes, scrypt, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { get, run, bersihkanLama } from './db.mjs';

const kdf = promisify(scrypt);
const DAYS30 = 30 * 864e5;
const sha = s => createHash('sha256').update(s).digest('hex');

export async function hashPassword(p) {
  const salt = randomBytes(16);
  return salt.toString('hex') + ':' + (await kdf(p, salt, 64)).toString('hex');
}
const DUMMY = await hashPassword(randomBytes(12).toString('hex'));
export async function checkPassword(p, stored) {
  // Tetap menghitung walau akun tidak ada, supaya lamanya respons tidak membocorkan nama pengguna.
  const [salt, key] = (stored || DUMMY).split(':');
  const ok = timingSafeEqual(await kdf(p, Buffer.from(salt, 'hex'), 64), Buffer.from(key, 'hex'));
  return ok && !!stored;
}

export async function startSession(userId, secure) {
  const token = randomBytes(32).toString('base64url');
  await run('DELETE FROM sessions WHERE expires<?', Date.now());
  await run('INSERT INTO sessions VALUES(?,?,?)', sha(token), userId, Date.now() + DAYS30);
  return cookie(token, DAYS30 / 1000, secure);
}
export const cookie = (v, age, secure) => `sid=${v}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure ? '; Secure' : ''}`;
const tokenOf = req => /(?:^|;\s*)sid=([\w-]+)/.exec(req.headers.cookie || '')?.[1];

export async function currentUser(req) {
  const t = tokenOf(req);
  return t ? get(`SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=? AND s.expires>? AND u.blocked=0`, sha(t), Date.now()) : undefined;
}
export async function endSession(req) {
  const t = tokenOf(req);
  if (t) await run('DELETE FROM sessions WHERE token=?', sha(t));
}

// Dicatat di database supaya tetap berlaku walau server dimulai ulang atau berjalan di beberapa tempat.
export async function limited(key, max, ms) {
  const now = Date.now();
  if (Math.random() < .01) await bersihkanLama();
  const r = await get(`INSERT INTO sementara(k,n,sampai) VALUES(?1,1,?2) ON CONFLICT(k) DO UPDATE SET n=CASE WHEN sementara.sampai<?3 THEN 1 ELSE sementara.n+1 END, sampai=CASE WHEN sementara.sampai<?3 THEN excluded.sampai ELSE sementara.sampai END RETURNING n`, 'batas:' + sha(key), now + ms, now);
  return r.n > max;
}
