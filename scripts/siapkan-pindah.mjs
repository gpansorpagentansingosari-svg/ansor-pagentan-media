// Pakai: npm run siapkan-pindah
// Membuat salinan database dan foto yang utuh di data/pindah, aman dijalankan saat situs menyala.
import { cpSync, mkdirSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DATA, MEDIA, run } from '../src/db.mjs';
const tujuan = join(DATA, 'pindah');
rmSync(tujuan, { recursive: true, force: true });
mkdirSync(tujuan);
await run('VACUUM INTO ?', join(tujuan, 'berita.db'));
cpSync(MEDIA, join(tujuan, 'media'), { recursive: true });
console.log(`Siap: ${tujuan}\nBerisi database dan ${readdirSync(MEDIA).length} foto. Jangan dibagikan: ada data akun dan token bot di dalamnya.`);
