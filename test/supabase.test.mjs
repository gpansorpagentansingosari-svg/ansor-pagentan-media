// Menjalankan semua tes situs sekali lagi dengan cara kerja online:
// Postgres (PGlite lewat protokol aslinya), Supabase Storage tiruan, dan webhook Telegram.
import { test } from 'node:test';
import { createServer } from 'node:http';

let PGlite, PGLiteSocketServer;
try { ({ PGlite } = await import('@electric-sql/pglite')); ({ PGLiteSocketServer } = await import('@electric-sql/pglite-socket')); } catch { /* alat uji belum dipasang */ }
if (!PGlite) test('mode Supabase', { skip: 'Jalankan npm install dulu' }, () => {});
else {
  const db = await PGlite.create(), sock = new PGLiteSocketServer({ db, port: 0, host: '127.0.0.1', maxConnections: 20 });
  await sock.start();
  const KUNCI = 'sb_secret_uji', isi = new Map();
  const simpan = createServer(async (req, res) => {
    const parts = []; for await (const p of req) parts.push(p);
    const nama = /^\/storage\/v1\/object\/media\/([\w.-]+)$/.exec(req.url)?.[1], balas = (c, o) => { res.statusCode = c; res.end(JSON.stringify(o)); };
    if (req.headers.apikey !== KUNCI || req.headers.authorization) return balas(403, { message: 'Unauthorized' });
    if (!nama) return balas(200, {});
    if (req.method === 'POST') { if (isi.has(nama) && !req.headers['x-upsert']) return balas(400, { error: 'Duplicate' }); isi.set(nama, Buffer.concat(parts)); return balas(200, { Key: nama }); }
    if (!isi.has(nama)) return balas(400, { statusCode: '404', error: 'not_found', message: 'Object not found' });
    res.end(isi.get(nama));
  });
  await new Promise(r => simpan.listen(0, r));
  Object.assign(process.env, { POSTGRES_URL: `postgresql://postgres:postgres@${sock.getServerConn()}/postgres?sslmode=require`, SUPABASE_URL: `http://localhost:${simpan.address().port}`, SUPABASE_SECRET_KEY: KUNCI, PG_MAKS: '1', /* PGlite hanya punya satu sesi; Postgres asli punya satu per sambungan */ VERCEL: '1', CONTOH: '1' });
  globalThis.bongkar = () => { simpan.close(); simpan.closeAllConnections(); sock.stop().then(() => db.close()).catch(() => {}); };
  await import('./situs.test.mjs');
}
