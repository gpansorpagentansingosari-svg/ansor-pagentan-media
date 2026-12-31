class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
export const raw = s => new Raw(String(s));
export const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const show = v => v == null || v === false || v === true ? '' : v instanceof Raw ? v.s : Array.isArray(v) ? v.map(show).join('') : esc(v);
// Semua nilai di dalam html`...` otomatis di-escape, kecuali hasil html`` lain.
export const html = (s, ...v) => new Raw(s.reduce((a, x, i) => a + show(v[i - 1]) + x));

const TZ = 'Asia/Jakarta';
const f = o => new Intl.DateTimeFormat('id-ID', { timeZone: TZ, ...o });
const day = f({ day: 'numeric', month: 'short', year: 'numeric' }), time = f({ hour: '2-digit', minute: '2-digit' });
const long = f({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
export const today = () => long.format(new Date());
export const fullDate = t => `${long.format(t)}, ${time.format(t)} WIB`;
export function ago(t) {
  const m = Math.floor((Date.now() - t) / 6e4);
  return m < 1 ? 'Baru saja' : m < 60 ? `${m} menit lalu` : m < 1440 ? `${Math.floor(m / 60)} jam lalu` : m < 10080 ? `${Math.floor(m / 1440)} hari lalu` : day.format(t);
}
export const num = n => new Intl.NumberFormat('id-ID', { notation: n > 9999 ? 'compact' : 'standard' }).format(n);

const P = {
  news: 'M4 5h13v14H6a2 2 0 0 1-2-2zM17 9h3v8a2 2 0 0 1-2 2h-1M7 9h7M7 13h7M7 16h4', pen: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5', building: 'M5 21V8l7-4 7 4v13M3 21h18M9 11h.01M15 11h.01M9 15h.01M15 15h.01M12 21v-4',
  help: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 17h.01', mail: 'M3 6h18v12H3zM3 7l9 7 9-7', clock: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 7v5l3 2',
  target: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z', org: 'M9 3h6v5H9zM3 16h6v5H3zM15 16h6v5h-6zM12 8v4M6 16v-4h12v4', menu: 'M4 7h16M4 12h16M4 17h16', login: 'M14 4h5v16h-5M4 12h11M11 8l4 4-4 4',
  down: 'M6 9l6 6 6-6', up: 'M12 20V5M6 11l6-6 6 6', next: 'M9 5l7 7-7 7', play: 'M8 5l11 7-11 7z', moon: 'M20 14A8 8 0 0 1 10 4a8 8 0 1 0 10 10z',
  bell: 'M6 17V11a6 6 0 0 1 12 0v6l2 2H4zM10 22h4',
  home: 'M4 11l8-7 8 7v9h-5v-6H9v6H4z', search: 'M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM16 16l5 5', plus: 'M12 5v14M5 12h14',
  save: 'M6 4h12v17l-6-4.5L6 21z', user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.500-6 8-6s8 2 8 6',
  heart: 'M12 20S4 15 4 9.200A4.200 4.200 0 0 1 12 7a4.200 4.200 0 0 1 8 2.200C20 15 12 20 12 20z', chat: 'M4 5h16v11H10l-5 4v-4H4z',
  share: 'M12 15V3M8 7l4-4 4 4M5 12v8h14v-8', photo: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9h.01', flag: 'M6 21V4h12l-3 4 3 4H6',
  list: 'M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01', quote: 'M5 7h5v5c0 3-2 5-4 5M14 7h5v5c0 3-2 5-4 5', head: 'M6 5v14M18 5v14M6 12h12',
  link: 'M10 14a4 4 0 0 0 6 0l3-3a4 4 0 0 0-6-6l-1 1M14 10a4 4 0 0 0-6 0l-3 3a4 4 0 0 0 6 6l1-1', video: 'M4 6h16v12H4zM10 9l5 3-5 3z', back: 'M15 5l-7 7 7 7', edit: 'M4 20l1-5L16 4l4 4L9 19z',
};
export const icon = n => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${P[n]}"/></svg>`);
