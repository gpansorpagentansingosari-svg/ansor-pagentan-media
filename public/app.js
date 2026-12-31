const $ = (s, r = document) => r.querySelector(s);
let timer;
export function toast(msg) { const t = $('#toast'); t.textContent = msg; clearTimeout(timer); timer = setTimeout(() => t.textContent = '', 4000); }

export async function call(url, body, method = 'POST') {
  let r;
  try { r = await fetch(url, { method, headers: body ? { 'Content-Type': 'application/json' } : {}, body: body && JSON.stringify(body) }); } catch { throw new Error('Tidak ada koneksi. Periksa internet lalu coba lagi.'); }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || 'Gagal. Coba lagi.'), { code: r.status });
  return d;
}

// Foto dikecilkan di perangkat: unggah lebih cepat, dan data lokasi di dalam foto ikut terbuang.
async function shrink(file, max, png) {
  let bmp;
  try { bmp = await createImageBitmap(file); } catch { throw new Error('Foto ini tidak bisa dibaca. Coba format JPG atau PNG.'); }
  const k = Math.min(1, max / Math.max(bmp.width, bmp.height)), cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(bmp.width * k)); cv.height = Math.max(1, Math.round(bmp.height * k));
  const x = cv.getContext('2d');
  if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height); } x.drawImage(bmp, 0, 0, cv.width, cv.height); bmp.close();
  return new Promise((ok, no) => cv.toBlob(b => b ? ok(b) : no(new Error('Foto gagal diproses')), png ? 'image/png' : 'image/jpeg', .84));
}
export async function upload(file, onProgress, max = 1800, png = false) {
  const blob = await shrink(file, max, png);
  return new Promise((ok, no) => {
    const r = new XMLHttpRequest();
    r.open('POST', '/api/upload'); r.responseType = 'json';
    r.upload.onprogress = e => e.lengthComputable && onProgress?.(Math.round(e.loaded / e.total * 100));
    r.onload = () => r.status === 200 ? ok(r.response.url) : no(new Error(r.response?.error || 'Unggahan gagal'));
    r.onerror = () => no(new Error('Tidak ada koneksi. Periksa internet lalu coba lagi.'));
    r.send(blob);
  });
}
const login = () => location.href = '/masuk?lanjut=' + encodeURIComponent(location.pathname + location.search);
const fail = e => e.code === 401 ? login() : toast(e.message);
async function share(url, title) {
  url = new URL(url, location.origin).href;
  try { if (navigator.share) await navigator.share({ title, url }); else { await navigator.clipboard.writeText(url); toast('Tautan disalin'); } } catch (e) { if (e.name !== 'AbortError') toast(url); }
}

document.addEventListener('click', async e => {
  const b = e.target.closest('button');
  if (!b) return;
  const d = b.dataset;
  if (d.detail) return document.getElementById(d.detail).showModal();
  try {
    if (d.act === 'bagikan') return share(d.url, d.title);
    if (d.open) { const f = document.getElementById(d.open); f.hidden = !f.hidden; if (!f.hidden) $('textarea', f).focus(); return; }
    if (d.act) {
      b.disabled = true;
      const r = await call(`/api/artikel/${b.closest('.acts').dataset.id}/${d.act}`);
      b.setAttribute('aria-pressed', r.on);
      if (d.act === 'suka') $('b', b).textContent = r.count; else toast(r.on ? 'Disimpan. Buka lagi di Tersimpan.' : 'Dihapus dari Tersimpan');
    } else if (d.del) {
      if (!confirm('Hapus berita ini selamanya?')) return;
      await call('/api/artikel/' + d.del, null, 'DELETE'); b.closest('.line').remove(); toast('Berita dihapus');
    } else if (d.delComment) {
      if (!confirm('Hapus komentar ini?')) return;
      await call('/api/komentar/' + d.delComment, null, 'DELETE'); b.closest('li').remove();
    } else if (d.admin) {
      if (d.ask && !confirm(d.ask)) return;
      b.disabled = true; await call(d.admin, JSON.parse(d.body || '{}')); location.reload();
    } else if (b.id === 'keluar') { await call('/api/keluar'); location.href = '/'; }
  } catch (x) { fail(x); } finally { b.disabled = false; }
});

for (const f of document.querySelectorAll('form[data-api]')) f.addEventListener('submit', async e => {
  e.preventDefault();
  const err = $('.err', f), btn = (e.submitter || $('.btn.blue, .btn.merah', f));
  if (err) err.textContent = '';
  btn.disabled = true;
  try {
    const r = await call(f.dataset.api, Object.fromEntries(new FormData(f)));
    if (f.dataset.next) { const u = new URL(f.dataset.next, location.href); if (u.pathname === location.pathname && u.hash) { location.hash = u.hash; return location.reload(); } return location.href = u.href; }
    toast(r.message || f.dataset.done);
    if (f.id === 'lapor') f.hidden = true;
    for (const p of f.querySelectorAll('[type=password]')) p.value = '';
  } catch (x) { err ? err.textContent = x.message : toast(x.message); }
  btn.disabled = false;
});

$('#kirim-komentar')?.addEventListener('submit', async e => {
  e.preventDefault();
  const f = e.target, btn = $('button', f);
  btn.disabled = true;
  try { const r = await call(`/api/artikel/${f.dataset.article}/komentar`, { text: f.text.value }); $('#daftar-komentar').insertAdjacentHTML('afterbegin', r.html); f.reset(); } catch (x) { fail(x); }
  btn.disabled = false;
});

$('#foto-cepat')?.addEventListener('change', async e => {
  if (!e.target.files[0]) return;
  toast('Mengunggah foto…');
  try { location.href = '/tulis?' + new URLSearchParams({ sampul: await upload(e.target.files[0]), judul: $('#kabar').value }); } catch (x) { toast(x.message); }
});
for (const i of document.querySelectorAll('#ava, [data-pic]')) i.addEventListener('change', async () => {
  if (!i.files[0]) return;
  const kind = i.dataset.pic || 'avatar', btn = $('.btn.blue', i.form), old = $('.ava', i.parentNode);
  btn.disabled = true; toast('Mengunggah foto…');
  try {
    const url = await upload(i.files[0], null, kind === 'foto' ? 1000 : 400, kind === 'logo');
    old.replaceWith(Object.assign(new Image(), { src: url, className: old.className, alt: '' }));
    i.form.elements[kind].value = url; toast(`Foto siap. Tekan ${btn.textContent}.`);
  } catch (x) { toast(x.message); }
  btn.disabled = false;
});

const seen = $('[data-view]')?.dataset.view;
if (seen) call(`/api/artikel/${seen}/lihat`).catch(() => {});
const q = new URLSearchParams(location.search);
if (q.has('terbit')) { toast({ published: 'Berita sudah terbit. Bagikan sekarang!', review: 'Terkirim. Redaksi akan memeriksanya.' }[q.get('terbit')] || ''); history.replaceState(null, '', location.pathname); }

// Lonceng admin: cek kiriman baru tiap 30 detik selama halaman terlihat.
const bell = $('#antrean');
if (bell) {
  const judul = document.title;
  const show = n => { bell.textContent = n; bell.hidden = !n; bell.parentNode.setAttribute('aria-label', `Meja redaksi, ${n} menunggu tinjauan`); document.title = n ? `(${n}) ${judul}` : judul; };
  const check = async () => { if (document.hidden) return; try { const { n } = await call('/api/redaksi/jumlah', null, 'GET'); if (n > +bell.textContent) toast('Ada kiriman berita baru. Buka lonceng untuk meninjau.'); show(n); } catch { /* dicoba lagi nanti */ } };
  show(+bell.textContent); setInterval(check, 30000); document.addEventListener('visibilitychange', check);
}

// Berita utama bergeser otomatis; berhenti saat disentuh, difokus, atau bila pengguna memilih gerak minimal.
const rail = $('.slides');
if (rail) {
  const dots = [...document.querySelectorAll('.dots button')], calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let at = 0, hold = calm;
  const go = n => rail.scrollTo({ left: rail.children[n].offsetLeft - rail.offsetLeft, behavior: calm ? 'auto' : 'smooth' });
  dots.forEach((d, i) => d.onclick = () => { hold = true; go(i); });
  rail.addEventListener('scroll', () => { const n = Math.round(rail.scrollLeft / rail.clientWidth); if (n === at) return; at = n; dots.forEach((d, i) => i === n ? d.setAttribute('aria-current', 'true') : d.removeAttribute('aria-current')); }, { passive: true });
  for (const e of ['pointerenter', 'pointerdown', 'focusin', 'touchstart']) rail.addEventListener(e, () => hold = true, { passive: true });
  if (!calm) rail.addEventListener('pointerleave', () => hold = false);
  if (dots.length) setInterval(() => { if (!hold && !document.hidden) go((at + 1) % dots.length); }, 6000);
}
const naik = $('#keatas');
if (naik) { addEventListener('scroll', () => naik.hidden = scrollY < 700, { passive: true }); naik.onclick = () => scrollTo({ top: 0, behavior: 'smooth' }); }
$('#tema')?.addEventListener('click', () => { const dark = document.documentElement.dataset.theme !== 'dark'; document.cookie = `tema=${dark ? 'gelap' : 'terang'}; path=/; max-age=31536000; samesite=lax`; location.reload(); });
const menus = document.querySelectorAll('.sub, .burger');
document.addEventListener('click', e => menus.forEach(m => { if (!m.contains(e.target)) m.open = false; }));
document.addEventListener('keydown', e => { if (e.key === 'Escape') menus.forEach(m => { if (m.open) { m.open = false; m.firstElementChild.focus(); } }); });

$('#cari-pengurus')?.addEventListener('input', e => {
  const kata = e.target.value.trim().toLowerCase();
  let ada = 0;
  for (const a of document.querySelectorAll('.pengurus article')) ada += !(a.hidden = !a.dataset.cari.includes(kata));
  $('#tak-ada').hidden = ada > 0;
});
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });
