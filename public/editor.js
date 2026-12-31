import { toast, call, upload } from './app.js';
const $ = s => document.querySelector(s);
const cats = JSON.parse($('#kategori').textContent), data = JSON.parse($('#data').textContent);
const form = $('#editor'), ed = $('#tulisan'), title = $('#judul'), lead = $('#ringkas'), caption = $('#caption'), status = $('#status');
const live = data.status === 'published';
let id = data.id, cover = '', dirty = false, busy = 0, sending = false;
let key = `tulisan:${form.dataset.user}:${id || 'baru'}`;
const el = (t, p = {}, ...kids) => { const n = Object.assign(document.createElement(t), p); n.append(...kids); return n; };

/* Isi editor <-> blok */
const isBlock = n => /^(P|DIV|H[1-6]|BLOCKQUOTE|UL|OL|FIGURE|SECTION|ARTICLE)$/.test(n.nodeName);
function runs(node, st = {}, out = []) {
  for (const n of node.childNodes) {
    if (n.nodeType === 3) { const s = n.data.replace(/\u200b/g, '').replace(/[\u00a0\n]/g, ' '); if (s) out.push({ s, ...st }); }
    else if (n.nodeName === 'BR') out.push({ s: '\n' });
    else if (n.nodeType === 1) {
      const x = { ...st }, w = n.style?.fontWeight;
      if (/^(B|STRONG)$/.test(n.nodeName) || w === 'bold' || +w >= 600) x.b = 1;
      if (/^(I|EM)$/.test(n.nodeName) || n.style?.fontStyle === 'italic') x.i = 1;
      if (n.nodeName === 'A') x.a = n.getAttribute('href');
      runs(n, x, out);
    }
  }
  return out;
}
function read(root = ed, out = []) {
  let loose = null;
  const flush = () => { if (loose) push('p', loose); loose = null; };
  const push = (t, node) => { const r = runs(node); while (r.length && r.at(-1).s === '\n') r.pop(); if (r.some(x => x.s.trim())) out.push({ t, r }); };
  for (const n of root.childNodes) {
    if (!isBlock(n)) { (loose ||= el('p')).append(n.cloneNode(true)); continue; }
    flush();
    if (n.nodeName === 'FIGURE') out.push(n.dataset.yt ? { t: 'yt', id: n.dataset.yt } : { t: 'img', src: n.dataset.src, cap: n.querySelector('input').value });
    else if (/^[UO]L$/.test(n.nodeName)) for (const li of n.querySelectorAll('li')) push(n.nodeName === 'UL' ? 'li' : 'ol', li);
    else if ([...n.children].some(isBlock)) read(n, out);
    else push(/^H/.test(n.nodeName) ? 'h' : n.nodeName === 'BLOCKQUOTE' ? 'q' : 'p', n);
  }
  flush();
  return out;
}
function fill(node, r) {
  for (const x of r) {
    let n = document.createDocumentFragment();
    x.s.split('\n').forEach((s, i) => { if (i) n.append(el('br')); n.append(s); });
    if (x.b) n = el('b', {}, n);
    if (x.i) n = el('i', {}, n);
    if (x.a) n = el('a', { href: x.a }, n);
    node.append(n);
  }
  return node;
}
function figure(b) {
  const f = el('figure', { contentEditable: 'false' }), del = el('button', { type: 'button', textContent: 'Hapus', onclick: () => { f.remove(); changed(); } });
  if (b.t === 'yt') { f.dataset.yt = b.id; f.append(el('div', { className: 'video' }, el('iframe', { src: `https://www.youtube-nocookie.com/embed/${b.id}`, title: 'Video YouTube' })), del); }
  else { f.dataset.src = b.src; f.append(el('img', { src: b.src, alt: '' }), el('input', { value: b.cap || '', placeholder: 'Keterangan foto', maxLength: 300 }), del); }
  return f;
}
function write(blocks) {
  ed.replaceChildren();
  let ul;
  for (const b of blocks) {
    if (b.t === 'li' || b.t === 'ol') { const tag = b.t === 'li' ? 'UL' : 'OL'; if (ul?.nodeName !== tag) ed.append(ul = el(tag)); ul.append(fill(el('li'), b.r)); continue; }
    ul = null;
    ed.append(b.r ? fill(el({ h: 'h2', q: 'blockquote', p: 'p' }[b.t]), b.r) : figure(b));
  }
  if (!ed.lastChild || ed.lastChild.nodeName === 'FIGURE') ed.append(el('p', {}, el('br')));
}

/* Keadaan, pratinjau, simpan otomatis */
const state = action => ({ id, action, title: title.value.trim(), lead: lead.value.trim(), category: $('[name=category]:checked')?.value, cover, caption: caption.value.trim(), blocks: read() });
function setCover(url) {
  cover = url || '';
  $('#gambar-sampul').hidden = !cover; if (cover) $('#gambar-sampul').src = cover; else $('#gambar-sampul').removeAttribute('src');
  $('#drop').classList.toggle('has', !!cover); $('#ket-sampul').hidden = !cover;
}
function load(d) {
  title.value = d.title || ''; lead.value = d.lead || ''; caption.value = d.caption || ''; setCover(d.cover);
  for (const r of document.querySelectorAll('[name=category]')) r.checked = r.value === d.category;
  write(d.blocks || []); paint();
}
function paint() {
  title.style.height = 'auto'; title.style.height = title.scrollHeight + 'px';
  const s = state();
  ed.classList.toggle('kosong', !s.blocks.length && !ed.querySelector('ul,ol,h2,blockquote'));
  $('#p-title').textContent = s.title || 'Judul berita';
  $('#p-cat').textContent = cats[s.category] || 'Kategori';
  $('#p-lead').textContent = s.lead || s.blocks.find(b => b.t === 'p')?.r.map(x => x.s).join('').slice(0, 170) || 'Ringkasan akan muncul di sini.';
  $('#p-pic').replaceChildren(cover ? el('img', { src: cover, alt: '' }) : el('span', { className: 'nocover', textContent: cats[s.category] || 'Foto' }));
  return s;
}
let timer;
function keep() {
  clearTimeout(timer);
  if (!dirty || sending) return;
  try { localStorage.setItem(key, JSON.stringify({ at: Date.now(), ...state() })); status.textContent = 'Tersimpan di perangkat ini'; } catch { status.textContent = 'Belum tersimpan. Tekan Simpan draf.'; }
}
function changed() { dirty = true; paint(); status.textContent = 'Menyimpan…'; clearTimeout(timer); timer = setTimeout(keep, 600); }
form.addEventListener('input', e => { if (!['file', 'url'].includes(e.target.type) && e.target.id !== 'nama-kategori') changed(); });
addEventListener('pagehide', keep);
document.addEventListener('visibilitychange', () => document.hidden && keep());

let saved = null;
try { saved = JSON.parse(localStorage.getItem(key)); } catch { /* catatan rusak diabaikan */ }
const fresh = !id && (data.title || data.cover);
if (saved && saved.at > (data.updated || 0)) {
  // Judul atau foto yang baru dipilih di beranda tetap dipakai di atas tulisan lama.
  load(fresh ? { ...saved, title: data.title || saved.title, cover: data.cover || saved.cover } : saved);
  $('#pulih').hidden = false; dirty = true;
} else { load(data); dirty = !!fresh; }
if (fresh) history.replaceState(null, '', '/tulis');
$('#buang').onclick = () => { if (!confirm('Buang tulisan yang dipulihkan?')) return; clearTimeout(timer); localStorage.removeItem(key); dirty = false; load(id ? data : { blocks: [] }); $('#pulih').hidden = true; status.textContent = 'Mulai menulis'; };

/* Foto */
async function send(file) {
  const p = $('.progress');
  busy++; p.hidden = false; p.textContent = 'Menyiapkan foto…';
  try { return await upload(file, n => p.textContent = n < 100 ? `Mengunggah ${n}%` : 'Hampir selesai…'); } finally { if (!--busy) p.hidden = true; }
}
async function useCover(file) { try { setCover(await send(file)); changed(); } catch (e) { toast(e.message); } }
let range = null;
document.addEventListener('selectionchange', () => { const s = getSelection(); if (s.rangeCount && ed.contains(s.anchorNode)) range = s.getRangeAt(0).cloneRange(); });
const back = () => { ed.focus(); if (range && ed.contains(range.startContainer)) { const s = getSelection(); s.removeAllRanges(); s.addRange(range); } };
function place(fig) {
  let n = range && ed.contains(range.startContainer) ? range.startContainer : null;
  while (n && n.parentNode !== ed) n = n === ed ? null : n.parentNode;
  if (n) n.after(fig); else ed.append(fig);
  if (n?.nodeName === 'P' && !n.textContent.trim()) n.remove();
  if (!fig.nextSibling || fig.nextSibling.nodeName === 'FIGURE') fig.after(el('p', {}, el('br')));
  range = document.createRange(); range.setStart(fig.nextSibling, 0); range.collapse(true);
  changed(); back();
}
async function insert(files) { toast('Mengunggah foto…'); for (const f of files) try { place(figure({ t: 'img', src: await send(f) })); } catch (e) { toast(e.message); } }
$('#sampul').onchange = e => { const f = e.target.files[0]; if (f) useCover(f); e.target.value = ''; };
$('#sisip').onchange = e => { const f = [...e.target.files]; e.target.value = ''; insert(f); };
$('#hapus-sampul').onclick = () => { setCover(''); caption.value = ''; changed(); };
const pics = dt => [...(dt?.files || [])].filter(f => f.type.startsWith('image/'));
form.addEventListener('dragover', e => { if (![...e.dataTransfer.types].includes('Files')) return; e.preventDefault(); $('#drop').classList.toggle('over', !ed.contains(e.target)); });
form.addEventListener('dragleave', () => $('#drop').classList.remove('over'));
form.addEventListener('drop', e => {
  if (![...e.dataTransfer.types].includes('Files')) return;
  e.preventDefault(); $('#drop').classList.remove('over');
  const f = pics(e.dataTransfer);
  if (!f.length) return toast('Berkas harus berupa foto');
  if (ed.contains(e.target) || cover) insert(f); else { useCover(f[0]); if (f[1]) insert(f.slice(1)); }
});

/* Tempel & tautan */
const yt = s => /^(?:https?:\/\/)?(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:\S*&)?v=|shorts\/|live\/|embed\/)|youtu\.be\/)([\w-]{11})(?:[?&#]\S*)?$/.exec(s.trim())?.[1];
document.addEventListener('paste', e => {
  const f = pics(e.clipboardData);
  if (f.length) { e.preventDefault(); return cover || ed.contains(e.target) ? insert(f) : useCover(f[0]); }
  if (!ed.contains(e.target) || e.target.nodeName === 'INPUT') return;
  e.preventDefault();
  const t = e.clipboardData.getData('text/plain'), v = yt(t);
  if (v) return place(figure({ t: 'yt', id: v }));
  const lines = t.split(/\r?\n/).filter(s => s.trim());
  if (lines.length < 2) document.execCommand('insertText', false, lines[0] || '');
  else { const box = el('div'); for (const s of lines) box.append(el('p', { textContent: s })); document.execCommand('insertHTML', false, box.innerHTML); }
});
document.execCommand('defaultParagraphSeparator', false, 'p');
$('.keys').addEventListener('mousedown', e => e.target.closest('button') && e.preventDefault());
$('.keys').addEventListener('click', e => {
  const c = e.target.closest('button')?.dataset.cmd;
  if (!c) return;
  if (c === 'link' || c === 'video') { const t = $('#tautan'); t.hidden = !t.hidden; if (!t.hidden) $('#alamat').focus(); return; }
  back();
  if (c === 'h2' || c === 'blockquote') { const on = document.queryCommandValue('formatBlock').toLowerCase() === c; document.execCommand('formatBlock', false, on ? 'p' : c); } else document.execCommand(c);
  changed();
});
function attach() {
  let u = $('#alamat').value.trim();
  const v = yt(u);
  if (!v && !/^https?:\/\//i.test(u)) u = 'https://' + u;
  if (!v && !(URL.canParse(u) && new URL(u).hostname.includes('.'))) return toast('Alamat tautan belum benar');
  $('#alamat').value = ''; $('#tautan').hidden = true;
  if (v) return place(figure({ t: 'yt', id: v }));
  back();
  if (getSelection().isCollapsed) { const a = el('a', { href: u, textContent: u }); document.execCommand('insertHTML', false, a.outerHTML + '&nbsp;'); } else document.execCommand('createLink', false, u);
  changed();
}
$('#pasang').onclick = attach;
$('#alamat').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); attach(); } };
title.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); ed.focus(); } };
ed.addEventListener('keydown', e => { if (e.target.nodeName === 'INPUT' && e.key === 'Enter') e.preventDefault(); });
// Enter di akhir subjudul atau kutipan kembali ke paragraf biasa.
ed.addEventListener('keyup', e => { if (e.key !== 'Enter' || e.shiftKey) return; const v = document.queryCommandValue('formatBlock').toLowerCase(); const n = getSelection().anchorNode; if ((v === 'blockquote' || v === 'h2') && !n?.textContent.trim()) document.execCommand('formatBlock', false, 'p'); });

/* Kategori baru */
const kotak = $('#isi-kategori'), baru = $('#kategori-baru'), namaKat = $('#nama-kategori');
baru.onclick = () => { kotak.hidden = !kotak.hidden; baru.setAttribute('aria-expanded', String(!kotak.hidden)); if (!kotak.hidden) namaKat.focus(); };
async function tambahKategori() {
  const b = $('#simpan-kategori');
  if (!namaKat.value.trim()) return namaKat.focus();
  b.disabled = true;
  try {
    const { slug, mine } = await call('/api/kategori', { name: namaKat.value });
    document.querySelectorAll('.chips .milik').forEach(n => n.remove());
    for (const k of mine) {
      cats[k.slug] = k.name;
      if (!document.querySelector(`[name=category][value="${k.slug}"]`)) baru.before(el('label', { className: 'milik' }, el('input', { type: 'radio', name: 'category', value: k.slug }), el('span', { textContent: k.name })));
    }
    document.querySelector(`[name=category][value="${slug}"]`).checked = true;
    namaKat.value = ''; baru.click(); $('fieldset').classList.remove('salah'); changed();
  } catch (x) { toast(x.message); }
  b.disabled = false;
}
$('#simpan-kategori').onclick = tambahKategori;
namaKat.onkeydown = x => { if (x.key === 'Enter') { x.preventDefault(); tambahKategori(); } };

/* Kirim */
async function submit(action) {
  if (sending) return;
  if (busy) return toast('Tunggu sampai foto selesai diunggah');
  const s = state(action);
  if (action === 'publish') {
    $('fieldset').classList.remove('salah');
    if (s.title.length < 8) { title.focus(); return toast('Tulis judul dulu, minimal 8 karakter'); }
    if (s.blocks.filter(b => b.r).flatMap(b => b.r).reduce((n, x) => n + x.s.trim().length, 0) < 30) { ed.focus(); return toast('Isi berita masih terlalu pendek'); }
    if (!s.category) { $('fieldset').classList.add('salah'); $('.opts').scrollIntoView({ block: 'start' }); return toast('Pilih satu kategori'); }
  }
  keep(); sending = true;
  for (const b of form.querySelectorAll('.wbar button')) b.disabled = true;
  status.textContent = 'Mengirim…';
  try {
    const r = await call('/api/artikel', s);
    clearTimeout(timer); localStorage.removeItem(key); dirty = false;
    if (action === 'publish') return location.href = `${r.url}?terbit=${r.status}`;
    if (!id) { id = r.id; key = `tulisan:${form.dataset.user}:${id}`; history.replaceState(null, '', `/tulis/${id}`); }
    status.textContent = 'Draf tersimpan di akun'; $('#pulih').hidden = true;
  } catch (e) { status.textContent = 'Belum terkirim. Tulisan aman di perangkat ini.'; toast(e.code === 401 ? 'Sesi habis. Masuk lagi, tulisan Anda tetap tersimpan.' : e.message); }
  sending = false;
  for (const b of form.querySelectorAll('.wbar button')) b.disabled = false;
}
form.addEventListener('submit', e => { e.preventDefault(); submit('publish'); });
$('#draf')?.addEventListener('click', () => submit('draft'));
