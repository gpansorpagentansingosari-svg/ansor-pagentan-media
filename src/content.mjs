// Isi artikel disimpan sebagai daftar blok, bukan HTML, sehingga tidak ada celah menyisipkan skrip.
import { html, raw } from './html.mjs';

export const isImage = s => typeof s === 'string' && /^\/(media|contoh)\/[\w-]+\.(jpg|png|webp|gif|svg)$/.test(s);
export const safeUrl = s => { try { const u = new URL(s); return ['http:', 'https:', 'mailto:'].includes(u.protocol) ? u.href : null; } catch { return null; } };
const str = (s, n) => String(s ?? '').replace(/[\u0000-\u0009\u000b-\u001f]/g, '').slice(0, n);

export function cleanBlocks(input) {
  if (!Array.isArray(input)) return [];
  const out = [];
  for (const b of input.slice(0, 600)) {
    if (!b || typeof b !== 'object') continue;
    if (b.t === 'img') { if (isImage(b.src)) out.push({ t: 'img', src: b.src, cap: str(b.cap, 300) }); continue; }
    if (b.t === 'yt') { if (/^[\w-]{11}$/.test(b.id)) out.push({ t: 'yt', id: b.id }); continue; }
    if (!['p', 'h', 'q', 'li', 'ol'].includes(b.t) || !Array.isArray(b.r)) continue;
    const r = b.r.slice(0, 400).map(x => {
      const o = { s: str(x?.s, 20000) };
      if (x?.b) o.b = 1;
      if (x?.i) o.i = 1;
      const a = x?.a && safeUrl(String(x.a));
      if (a) o.a = a;
      return o;
    }).filter(x => x.s);
    if (r.some(x => x.s.trim())) out.push({ t: b.t, r });
  }
  return out;
}

export const plain = blocks => blocks.map(b => b.r ? b.r.map(x => x.s).join('') : b.cap || '').filter(Boolean).join('\n');
export const autoLead = blocks => {
  const s = plain(blocks.filter(b => b.t === 'p').slice(0, 1)).replace(/\s+/g, ' ').trim();
  return s.length <= 170 ? s : s.slice(0, 170).replace(/\s+\S*$/, '') + '…';
};
export const minutes = blocks => Math.max(1, Math.round(plain(blocks).split(/\s+/).length / 200));

const runs = r => r.map(x => {
  let h = raw(String(html`${x.s}`).replace(/\n/g, '<br>'));
  if (x.b) h = html`<strong>${h}</strong>`;
  if (x.i) h = html`<em>${h}</em>`;
  if (x.a) h = html`<a href="${x.a}" rel="noopener nofollow ugc" target="_blank">${h}</a>`;
  return h;
});

export function renderBlocks(blocks) {
  const out = [];
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.t === 'li' || b.t === 'ol') {
      const items = [];
      for (; blocks[i]?.t === b.t; i++) items.push(html`<li>${runs(blocks[i].r)}</li>`);
      i--;
      out.push(b.t === 'li' ? html`<ul>${items}</ul>` : html`<ol>${items}</ol>`);
    } else if (b.t === 'img') out.push(html`<figure><img src="${b.src}" alt="${b.cap}" loading="lazy">${b.cap && html`<figcaption>${b.cap}</figcaption>`}</figure>`);
    else if (b.t === 'yt') out.push(html`<div class="video"><iframe src="https://www.youtube-nocookie.com/embed/${b.id}" title="Video YouTube" loading="lazy" allowfullscreen></iframe></div>`);
    else if (b.t === 'h') out.push(html`<h2>${runs(b.r)}</h2>`);
    else if (b.t === 'q') out.push(html`<blockquote>${runs(b.r)}</blockquote>`);
    else out.push(html`<p>${runs(b.r)}</p>`);
  }
  return out;
}
