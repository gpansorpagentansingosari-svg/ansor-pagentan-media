// Pintu masuk di Vercel. Di komputer, situs dijalankan lewat server.mjs.
process.env.VERCEL ||= '1';

// Variabel yang salah isi disebutkan namanya di layar; nilainya tidak pernah ditampilkan.
const env = k => (process.env[k] || '').trim();
function periksa() {
  const salah = [], url = (k, pola, contoh) => { if (!env(k)) salah.push(`${k} belum diisi`); else if (!pola.test(env(k)) || !URL.canParse(env(k))) salah.push(`${k} tidak sesuai. Isinya harus diawali ${contoh}`); };
  url('POSTGRES_URL', /^postgres(ql)?:\/\//, 'postgresql://');
  url('SUPABASE_URL', /^https?:\/\//, 'https://');
  if (!env('SUPABASE_SECRET_KEY') && !env('SUPABASE_SERVICE_ROLE_KEY')) salah.push('SUPABASE_SECRET_KEY belum diisi');
  if (/YOUR-PASSWORD/.test(env('POSTGRES_URL'))) salah.push('POSTGRES_URL masih memuat [YOUR-PASSWORD]. Ganti dengan kata sandi database');
  return salah;
}
let handle, salah = periksa();
if (!salah.length) try { ({ handle } = await import('../server.mjs')); } catch (e) { console.error(e); salah = ['Situs gagal dinyalakan. Rinciannya ada di menu Logs di Vercel']; }
if (salah.length) console.error('Pengaturan belum lengkap:', salah.join('; '));

export default handle || ((req, res) => res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
  .end(`Situs belum siap.\n\n- ${salah.join('\n- ')}\n\nPerbaiki di Vercel: Settings > Environment Variables, lalu Deployments > Redeploy.\n`));
