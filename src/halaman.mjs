// Halaman tetap yang isinya diatur admin. Format: "# Judul", "- daftar", baris kosong untuk paragraf baru.
import { html, raw } from './html.mjs';

export const HALAMAN = {
  'sejarah': { path: '/profil/sejarah', title: 'Sejarah', icon: 'clock', hint: 'Ceritakan kapan dan bagaimana organisasi ini berdiri.' },
  'visi-misi': { path: '/profil/visi-misi', title: 'Visi & Misi', icon: 'target', hint: '# Visi\nTulis visi di sini.\n\n# Misi\n- Misi pertama\n- Misi kedua' },
  'struktur-organisasi': { path: '/profil/struktur-organisasi', title: 'Struktur Organisasi', icon: 'org', hint: '' },
  'badan-lembaga': { path: '/badan-lembaga', title: 'Badan & Lembaga', icon: 'building', hint: '# Nama lembaga\nTugas dan kegiatannya.', cards: true },
  'faq': { path: '/faq', title: 'FAQ', icon: 'help', hint: '# Bagaimana cara mengirim berita?\nTulis jawabannya di sini.', faq: true },
  'hubungi-kami': { path: '/hubungi-kami', title: 'Hubungi Kami', icon: 'mail', hint: '# Alamat\nAlamat sekretariat\n\n# Kontak\nEmail, nomor telepon, dan tautan media sosial' },
};
const inline = s => raw(String(html`${s}`).replace(/(https?:\/\/(?:&#38;|(?!&#)[^\s])+)|([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/g, (m, u, e) => u ? `<a href="${u}" rel="noopener" target="_blank">${u}</a>` : `<a href="mailto:${e}">${e}</a>`));
const body = lines => {
  const out = [];
  for (const para of lines.join('\n').split(/\n\s*\n/)) {
    let li = [], p = [];
    const flush = () => { if (p.length) out.push(html`<p class="ktext">${inline(p.join('\n'))}</p>`); if (li.length) out.push(html`<ul>${li.map(x => html`<li>${inline(x)}</li>`)}</ul>`); p = []; li = []; };
    for (const l of para.split('\n')) { const m = /^\s*[-•]\s+(.*)/.exec(l); if (m) { if (p.length) flush(); li.push(m[1]); } else if (l.trim()) { if (li.length) flush(); p.push(l.trim()); } }
    flush();
  }
  return out;
};
export function renderHalaman(text, { cards, faq } = {}) {
  const parts = [{ h: '', l: [] }];
  for (const l of text.split(/\r?\n/)) { const m = /^#+\s*(.+)/.exec(l); if (m) parts.push({ h: m[1], l: [] }); else parts.at(-1).l.push(l); }
  const [intro, ...secs] = parts;
  return html`<div class="prose">${body(intro.l)}</div>${faq ? html`<div class="faq">${secs.map(s => html`<details><summary>${s.h}</summary><div class="prose">${body(s.l)}</div></details>`)}</div>` : cards ? html`<div class="kartu">${secs.map(s => html`<section><h2>${s.h}</h2>${body(s.l)}</section>`)}</div>` : html`<div class="prose">${secs.map(s => html`<h2>${s.h}</h2>${body(s.l)}`)}</div>`}`;
}
