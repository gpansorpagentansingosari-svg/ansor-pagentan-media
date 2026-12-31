// Tempat foto: folder data/media di komputer, atau Supabase Storage bila online.
// Alamat di situs selalu /media/nama, jadi berita tidak perlu diubah saat pindah.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { PG, MEDIA } from './db.mjs';

export const JENIS = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif' };
const EMBER = 'media';
const DASAR = (process.env.SUPABASE_URL || '').trim().replace(/\/(rest\/v1\/?)?$/, ''), KUNCI = (process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (PG && !(DASAR && KUNCI)) throw new Error('Isi SUPABASE_URL dan SUPABASE_SECRET_KEY untuk menyimpan foto');
// Kunci model lama berupa JWT dan perlu header Authorization; kunci sb_secret_ cukup apikey.
const kepala = { apikey: KUNCI, ...(KUNCI.startsWith('eyJ') && { Authorization: `Bearer ${KUNCI}` }) };
const minta = (jalur, o = {}) => fetch(`${DASAR}/storage/v1/${jalur}`, { signal: AbortSignal.timeout(30000), ...o, headers: { ...kepala, ...o.headers } });

export async function simpanFoto(nama, isi, timpa = false) {
  if (!PG) return writeFile(join(MEDIA, nama), isi, { flag: timpa ? 'w' : 'wx' });
  const r = await minta(`object/${EMBER}/${nama}`, { method: 'POST', body: isi, headers: { 'Content-Type': JENIS[nama.split('.').at(-1)], 'Cache-Control': 'max-age=31536000', ...(timpa && { 'x-upsert': 'true' }) } });
  if (!r.ok) throw new Error(`Supabase Storage ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
export async function bacaFoto(nama) {
  if (!PG) return readFile(join(MEDIA, nama)).catch(e => { if (e.code === 'ENOENT') return null; throw e; });
  const r = await minta(`object/${EMBER}/${nama}`);
  if (r.ok) return Buffer.from(await r.arrayBuffer());
  const pesan = (await r.text()).slice(0, 300);
  if (r.status === 404 || /not.?found/i.test(pesan)) return null;
  throw new Error(`Supabase Storage ${r.status}: ${pesan}`);
}
// Ember bersifat privat: foto hanya keluar lewat situs.
export async function siapkanEmber() {
  if ((await minta(`bucket/${EMBER}`)).ok) return;
  const r = await minta('bucket', { method: 'POST', body: JSON.stringify({ id: EMBER, name: EMBER, public: false }), headers: { 'Content-Type': 'application/json' } });
  if (!r.ok) throw new Error(`Supabase Storage ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
