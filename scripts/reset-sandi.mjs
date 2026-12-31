// Pakai: npm run reset-sandi -- namapengguna
import { randomBytes } from 'node:crypto';
import { get, run, tutup } from '../src/db.mjs';
import { hashPassword } from '../src/auth.mjs';
const u = await get('SELECT id, username FROM users WHERE username=? AND sample=0', (process.argv[2] ?? '').toLowerCase());
if (!u) { console.error('Nama pengguna tidak ditemukan.'); process.exit(1); }
const pass = randomBytes(9).toString('base64url');
await run('UPDATE users SET pass=? WHERE id=?', await hashPassword(pass), u.id);
await run('DELETE FROM sessions WHERE user_id=?', u.id);
console.log(`Kata sandi baru untuk ${u.username}: ${pass}\nSegera ganti setelah masuk.`);
await tutup();
