// Kategori tambahan buatan pengguna. Tiap akun menyimpan 3 yang terbaru; kategori bawaan tetap milik semua.
import { get, all, run, tx, CATEGORIES, BAWAAN } from './db.mjs';

const MAKS = 3;
const bentuk = slug => ({ slug, name: CATEGORIES[slug] ?? slug });
export const punya = async userId => (await all('SELECT k.slug, k.name FROM kategori_akun a JOIN kategori k ON k.slug=a.slug WHERE a.user_id=? ORDER BY a.urut DESC', userId)).map(k => ({ slug: k.slug, name: k.name }));
// Pilihan saat menulis: bawaan, milik akun, dan kategori yang sedang dipakai berita itu.
export function pilihan(mine, dipakai) {
  const lain = dipakai && Object.hasOwn(CATEGORIES, dipakai) && !BAWAAN.includes(dipakai) && !mine.some(k => k.slug === dipakai) ? [bentuk(dipakai)] : [];
  return { umum: [...BAWAAN.map(bentuk), ...lain], mine };
}
// Menu pembaca: kategori tambahan muncul setelah punya berita terbit, atau bila milik pengguna yang sedang masuk.
export async function menu(mine) {
  const terbit = await all(`SELECT k.slug, k.name FROM kategori k JOIN articles a ON a.category=k.slug JOIN users u ON u.id=a.author_id WHERE a.status='published' AND u.blocked=0 GROUP BY k.slug, k.name ORDER BY max(a.published) DESC LIMIT 12`);
  return [...new Map([...BAWAAN.filter(k => k !== 'opini').map(bentuk), ...mine, ...terbit].map(k => [k.slug, { slug: k.slug, name: k.name }])).values()];
}
export async function tambah(userId, teks) {
  const name = String(teks ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (!/^[\p{L}\p{N}][\p{L}\p{M}\p{N} &-]{1,23}$/u.test(name)) throw new Error('Nama kategori 2 sampai 24 huruf atau angka');
  const slug = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (slug.length < 2) throw new Error('Nama kategori perlu memakai huruf latin atau angka');
  if (BAWAAN.includes(slug)) return { slug, mine: await punya(userId) };
  return tx(async () => {
    await run('INSERT INTO kategori VALUES(?,?) ON CONFLICT DO NOTHING', slug, name);
    CATEGORIES[slug] = (await get('SELECT name FROM kategori WHERE slug=?', slug)).name;
    await run('INSERT INTO kategori_akun VALUES(?1,?2,(SELECT coalesce(max(urut),0)+1 FROM kategori_akun WHERE user_id=?1)) ON CONFLICT(user_id, slug) DO UPDATE SET urut=excluded.urut', userId, slug);
    for (const k of (await punya(userId)).slice(MAKS)) await lepas(userId, k.slug);
    return { slug, mine: await punya(userId) };
  });
}
export const lepas = (userId, slug) => tx(async () => {
  await run('DELETE FROM kategori_akun WHERE user_id=? AND slug=?', userId, slug);
  if (BAWAAN.includes(slug) || await get('SELECT 1 x FROM kategori_akun WHERE slug=?', slug) || await get('SELECT 1 x FROM articles WHERE category=?', slug)) return;
  await run('DELETE FROM kategori WHERE slug=?', slug);
  delete CATEGORIES[slug];
});
