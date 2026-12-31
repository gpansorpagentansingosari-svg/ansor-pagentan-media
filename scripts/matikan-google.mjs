// Darurat: kembali ke masuk dengan kata sandi bila pengaturan Google bermasalah.
import { setSetting, tutup } from '../src/db.mjs';
await setSetting('g_on', '0');
console.log('Masuk dengan kata sandi aktif lagi. Bila perlu: npm run reset-sandi -- namapengguna');
await tutup();
