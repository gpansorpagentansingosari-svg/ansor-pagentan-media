// Susunan pengurus berfoto untuk halaman Struktur Organisasi.
import { get, all, run, tx, setting, setSetting } from './db.mjs';

// Sekali saja: tulisan lama "# Jabatan" + nama di bawahnya diubah menjadi kartu pengurus.
export async function pindahkan() {
  if (setting('pengurus_siap')) return;
  await tx(async () => {
    const lama = setting('p_struktur-organisasi') || '', sisa = [];
    let jabatan = '';
    for (const l of lama.split(/\r?\n/).map(s => s.trim()).filter(Boolean)) {
      const h = /^#+\s*(.+)/.exec(l);
      if (h) jabatan = h[1].slice(0, 80);
      else if (jabatan) await simpan({ name: l.replace(/^[-•]\s*/, '').slice(0, 80), jabatan });
      else sisa.push(l);
    }
    if (lama) { await setSetting('struktur_lama', lama); await setSetting('p_struktur-organisasi', sisa.join(' ').slice(0, 200)); }
    await setSetting('pengurus_siap', '1');
  });
}
export const daftar = () => all('SELECT * FROM pengurus ORDER BY urut, id');
export const satu = id => get('SELECT * FROM pengurus WHERE id=?', +id);
export async function simpan({ id, name, jabatan, foto = '', bio = '' }) {
  if (id) await run('UPDATE pengurus SET name=?, jabatan=?, foto=?, bio=? WHERE id=?', name, jabatan, foto, bio, +id);
  else await run('INSERT INTO pengurus(name,jabatan,foto,bio,urut) VALUES(?,?,?,?,(SELECT coalesce(max(urut),0)+1 FROM pengurus))', name, jabatan, foto, bio);
}
export const hapus = id => run('DELETE FROM pengurus WHERE id=?', +id);
export const geser = (id, arah) => tx(async () => {
  const l = await daftar(), i = l.findIndex(p => p.id === +id), j = i + (arah < 0 ? -1 : 1);
  if (i < 0 || !l[j]) return;
  [l[i], l[j]] = [l[j], l[i]];
  for (const [n, p] of l.entries()) await run('UPDATE pengurus SET urut=? WHERE id=?', n + 1, p.id);
});
