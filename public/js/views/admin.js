// Administrator pages: overview, catalogue management and sales reports (SRS FR-11, FR-12).
import { h, svg, empty, coverUrl, money, moneyShort, dateFmt, duration, fieldError, clearFieldOnInput, toast, plural } from '../ui.js';
import { get, post, put, del, qs, api } from '../api.js';
import { navigate, render } from '../router.js';

function subnav(active) {
  return h('nav', { class: 'subnav', 'aria-label': 'Administration' },
    [['/admin', 'Overview'], ['/admin/catalogue', 'Catalogue'], ['/admin/reports', 'Sales reports']].map(([p, t]) =>
      h('a', { href: '#' + p, class: active === p ? 'on' : '', 'aria-current': active === p ? 'page' : null }, t)));
}

// ------------------------------------------------------------------ overview
export async function adminHome() {
  const s = await get('/admin/summary');
  const stat = (label, value) => h('div', { class: 'stat' }, h('p', { class: 'stat-n' }, value), h('p', { class: 'muted' }, label));
  return h('div', { class: 'page' }, h('h1', null, 'Administration'), subnav('/admin'),
    h('div', { class: 'stats' },
      stat('Songs on sale', s.songs), stat('Albums on sale', s.albums), stat('Customers', s.customers),
      stat('Orders', s.orders), stat('Revenue (with GST)', money(s.revenue))),
    h('div', { class: 'actions' },
      h('a', { class: 'btn', href: '#/admin/catalogue' }, 'Manage the catalogue'),
      h('a', { class: 'btn ghost', href: '#/admin/reports' }, 'View sales reports')));
}

// ------------------------------------------------------------------ catalogue
export async function adminCatalogue({ query }) {
  const [cat, genres] = await Promise.all([get('/admin/catalogue'), get('/genres')]);
  const tab = query.tab === 'albums' ? 'albums' : 'songs';
  const panel = h('div', { class: 'admin-form-slot' });

  const input = (name, label, attrs = {}) => h('label', { class: 'field' }, h('span', null, label), h('input', { name, ...attrs }));

  function songForm(song) {
    const editing = !!song;
    const dur = h('input', { type: 'hidden', name: 'duration', value: song ? song.duration_sec : 0 });
    const audio = h('input', { type: 'file', name: 'audio', accept: 'audio/mpeg,.mp3' });
    audio.addEventListener('change', () => {
      const f = audio.files[0];
      if (!f) return;
      const a = new Audio(URL.createObjectURL(f));
      a.addEventListener('loadedmetadata', () => { dur.value = Math.round(a.duration) || 0; URL.revokeObjectURL(a.src); });
    });
    const form = h('form', { class: 'panel', novalidate: true },
      h('h2', null, editing ? `Edit "${song.title}"` : 'Add a song'),
      h('div', { class: 'row' },
        input('title', 'Title', { type: 'text', maxlength: 150, value: song ? song.title : '' }),
        input('artist', 'Artist', { type: 'text', maxlength: 120, value: song ? song.artist : '' })),
      h('div', { class: 'row' },
        h('label', { class: 'field' }, h('span', null, 'Genre'),
          h('input', { name: 'genre', type: 'text', list: 'genre-list', maxlength: 40, value: song ? song.genre : '' }),
          h('datalist', { id: 'genre-list' }, genres.map((g) => h('option', { value: g })))),
        input('price', 'Price in rupees (before GST)', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal', value: song ? song.price : '' })),
      h('label', { class: 'field' }, h('span', null, 'Album (optional)'),
        h('select', { name: 'album_id' }, h('option', { value: '' }, 'None: sold as a single'),
          cat.albums.map((a) => h('option', { value: a.id, selected: song && song.album_id === a.id }, `${a.title}  (${a.artist})`)))),
      h('label', { class: 'field' }, h('span', null, editing ? 'Replace the MP3 (leave empty to keep the current file)' : 'MP3 file (up to 20 MB)'), audio),
      h('label', { class: 'field' }, h('span', null, 'Cover image, JPG or PNG (optional)'), h('input', { type: 'file', name: 'cover', accept: 'image/jpeg,image/png' })),
      dur,
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'submit' }, editing ? 'Save changes' : 'Add song'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => panel.replaceChildren() }, 'Cancel')));
    clearFieldOnInput(form);
    form.addEventListener('submit', (e) => submit(e, form, editing ? `/admin/songs/${song.id}` : '/admin/songs', editing));
    return form;
  }

  function albumForm(album) {
    const editing = !!album;
    const form = h('form', { class: 'panel', novalidate: true },
      h('h2', null, editing ? `Edit "${album.title}"` : 'Add an album'),
      h('div', { class: 'row' },
        input('title', 'Title', { type: 'text', maxlength: 150, value: album ? album.title : '' }),
        input('artist', 'Artist', { type: 'text', maxlength: 120, value: album ? album.artist : '' })),
      h('div', { class: 'row' },
        h('label', { class: 'field' }, h('span', null, 'Genre'),
          h('input', { name: 'genre', type: 'text', list: 'genre-list', maxlength: 40, value: album ? album.genre : '' }),
          h('datalist', { id: 'genre-list' }, genres.map((g) => h('option', { value: g })))),
        input('price', 'Price in rupees (before GST)', { type: 'number', min: 0, step: '0.01', inputmode: 'decimal', value: album ? album.price : '' })),
      h('label', { class: 'field' }, h('span', null, 'Cover image, JPG or PNG (optional)'), h('input', { type: 'file', name: 'cover', accept: 'image/jpeg,image/png' })),
      h('p', { class: 'hint' }, 'To put songs in this album, edit each song and choose the album.'),
      h('div', { class: 'actions' },
        h('button', { class: 'btn', type: 'submit' }, editing ? 'Save changes' : 'Add album'),
        h('button', { class: 'btn ghost', type: 'button', onclick: () => panel.replaceChildren() }, 'Cancel')));
    clearFieldOnInput(form);
    form.addEventListener('submit', (e) => submit(e, form, editing ? `/admin/albums/${album.id}` : '/admin/albums', editing));
    return form;
  }

  async function submit(e, form, url, editing) {
    e.preventDefault();
    fieldError(form, null, null);
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      const fd = new FormData(form);
      for (const [k, v] of [...fd.entries()]) if (v instanceof File && v.size === 0) fd.delete(k);   // nothing chosen
      const r = await api(editing ? 'PUT' : 'POST', url, fd);
      toast(r.message);
      render();
    } catch (err) {
      fieldError(form, err.field, err.message);
      if (!err.field) toast(err.message, 'error');
    } finally { btn.disabled = false; }
  }

  function open(form) { panel.replaceChildren(form); form.scrollIntoView({ behavior: 'smooth', block: 'start' }); form.querySelector('input').focus({ preventScroll: true }); }

  async function remove(kind, item) {
    const what = kind === 'songs' ? 'song' : 'album';
    if (!confirm(`Delete the ${what} "${item.title}"?\n\nIf customers have already bought it, it is taken off sale instead and they keep their copy.`)) return;
    try { const r = await del(`/admin/${kind}/${item.id}`); toast(r.message); render(); } catch (e) { toast(e.message, 'error'); }
  }

  async function putOnSale(kind, item) {
    const fd = new FormData();
    for (const k of ['title', 'artist', 'genre', 'price']) fd.append(k, item[k]);
    if (kind === 'songs') fd.append('album_id', item.album_id ?? '');
    fd.append('active', '1');
    try { const r = await api('PUT', `/admin/${kind}/${item.id}`, fd); toast(r.message); render(); } catch (e) { toast(e.message, 'error'); }
  }

  const status = (i) => (i.is_active ? h('span', { class: 'pill ok' }, 'On sale') : h('span', { class: 'pill warn' }, 'Off sale'));
  const actions = (kind, item, formFn) => h('td', { class: 'actions-cell' },
    h('button', { class: 'btn ghost small', type: 'button', onclick: () => open(formFn(item)) }, 'Edit'),
    !item.is_active && h('button', { class: 'btn ghost small', type: 'button', onclick: () => putOnSale(kind, item) }, 'Put on sale'),
    h('button', { class: 'btn danger small', type: 'button', onclick: () => remove(kind, item) }, 'Delete'));

  const songsTable = h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, ['', 'Title', 'Artist', 'Genre', 'Album', 'Price', 'Length', 'Status', ''].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', null, cat.songs.map((s) => h('tr', null,
      h('td', null, h('img', { class: 'thumb', src: coverUrl(s.cover), alt: `Cover of ${s.title}`, loading: 'lazy', decoding: 'async', width: 40, height: 40 })),
      h('td', null, h('strong', null, s.title)), h('td', null, s.artist), h('td', null, s.genre), h('td', null, s.album_title || '–'),
      h('td', { class: 'num' }, moneyShort(s.price)), h('td', null, duration(s.duration_sec)), h('td', null, status(s)),
      actions('songs', s, songForm))))));

  const albumsTable = h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
    h('thead', null, h('tr', null, ['', 'Title', 'Artist', 'Genre', 'Songs', 'Price', 'Status', ''].map((t) => h('th', { scope: 'col' }, t)))),
    h('tbody', null, cat.albums.map((a) => h('tr', null,
      h('td', null, h('img', { class: 'thumb', src: coverUrl(a.cover), alt: `Cover of ${a.title}`, loading: 'lazy', decoding: 'async', width: 40, height: 40 })),
      h('td', null, h('strong', null, a.title)), h('td', null, a.artist), h('td', null, a.genre), h('td', null, a.song_count),
      h('td', { class: 'num' }, moneyShort(a.price)), h('td', null, status(a)),
      actions('albums', a, albumForm))))));

  return h('div', { class: 'page' }, h('h1', null, 'Catalogue'), subnav('/admin/catalogue'),
    h('div', { class: 'toolbar' },
      h('div', { class: 'tabs', role: 'tablist' },
        [['songs', `Songs (${cat.songs.length})`], ['albums', `Albums (${cat.albums.length})`]].map(([v, t]) =>
          h('button', { type: 'button', role: 'tab', class: tab === v ? 'on' : '', 'aria-selected': tab === v ? 'true' : 'false', onclick: () => navigate('/admin/catalogue', { tab: v }) }, t))),
      h('button', { class: 'btn', type: 'button', onclick: () => open(tab === 'songs' ? songForm() : albumForm()) }, tab === 'songs' ? 'Add a song' : 'Add an album')),
    panel,
    tab === 'songs' ? (cat.songs.length ? songsTable : empty('No songs yet', 'Add the first song to the catalogue.')) : (cat.albums.length ? albumsTable : empty('No albums yet', 'Add the first album.')));
}

// ------------------------------------------------------------------ reports
const iso = (d) => d.toISOString().slice(0, 10);

function revenueChart(daily, from, to) {
  const byDate = new Map(daily.map((d) => [d.date, d]));
  const days = [];
  for (let t = Date.parse(from + 'T00:00:00Z'); t <= Date.parse(to + 'T00:00:00Z') && days.length < 93; t += 86400000) days.push(iso(new Date(t)));
  const W = 760, H = 240, L = 52, B = 30, T = 12, R = 8;
  const max = Math.max(1, ...daily.map((d) => d.revenue));
  const nice = Math.pow(10, Math.floor(Math.log10(max)));
  const top = Math.ceil(max / nice) * nice;
  const bw = (W - L - R) / days.length;
  const kids = [];
  for (let i = 0; i <= 4; i++) {
    const y = T + (H - T - B) * (1 - i / 4);
    kids.push(svg('line', { x1: L, x2: W - R, y1: y, y2: y, class: 'grid-line' }));
    kids.push(svg('text', { x: L - 8, y: y + 4, class: 'axis', 'text-anchor': 'end' }, `₹${Math.round((top * i) / 4)}`));
  }
  const every = Math.ceil(days.length / 8);
  days.forEach((d, i) => {
    const row = byDate.get(d);
    const v = row ? row.revenue : 0;
    const bh = ((H - T - B) * v) / top;
    const x = L + i * bw;
    if (v > 0) {
      const rect = svg('rect', { x: x + bw * 0.15, y: H - B - bh, width: Math.max(2, bw * 0.7), height: bh, class: 'bar', rx: 2 });
      rect.append(svg('title', null, `${dateFmt(d)}: ${money(v)} from ${plural(row.orders, 'order')}`));
      kids.push(rect);
    }
    if (i % every === 0) kids.push(svg('text', { x: x + bw / 2, y: H - 10, class: 'axis', 'text-anchor': 'middle' }, new Date(d + 'T00:00:00Z').toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' })));
  });
  return svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': 'Revenue per day' }, ...kids);
}

export async function adminReports({ query }) {
  const today = new Date(Date.now() + 5.5 * 3600000);
  const from = query.from || iso(new Date(today.getTime() - 29 * 86400000));
  const to = query.to || iso(today);

  const f = h('input', { type: 'date', name: 'from', value: from });
  const t = h('input', { type: 'date', name: 'to', value: to });
  const form = h('form', { class: 'inline-form', novalidate: true },
    h('label', { class: 'field inline' }, h('span', null, 'From'), f),
    h('label', { class: 'field inline' }, h('span', null, 'To'), t),
    h('button', { class: 'btn', type: 'submit' }, 'Show report'));
  form.addEventListener('submit', (e) => { e.preventDefault(); navigate('/admin/reports', { from: f.value, to: t.value }); });

  let rep;
  try { rep = await get('/admin/reports' + qs({ from, to })); }
  catch (e) { return h('div', { class: 'page' }, h('h1', null, 'Sales reports'), subnav('/admin/reports'), form, h('div', { class: 'notice error', role: 'alert' }, e.message)); }

  const head = h('div', { class: 'page' }, h('h1', null, 'Sales reports'), subnav('/admin/reports'), form);
  if (rep.summary.orders === 0) {
    head.append(empty('No sales in this period', `There were no orders between ${dateFmt(rep.from)} and ${dateFmt(rep.to)}. Try a wider date range.`));
    return head;
  }
  const s = rep.summary;
  const stat = (label, value) => h('div', { class: 'stat' }, h('p', { class: 'stat-n' }, value), h('p', { class: 'muted' }, label));
  const topTable = (rows, label) => rows.length
    ? h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, [label, 'Artist', 'Sold', 'Revenue'].map((x, i) => h('th', { scope: 'col', class: i > 1 ? 'num' : '' }, x)))),
      h('tbody', null, rows.map((r) => h('tr', null, h('td', null, h('strong', null, r.title)), h('td', null, r.artist), h('td', { class: 'num' }, r.units), h('td', { class: 'num' }, money(r.revenue)))))))
    : h('p', { class: 'muted' }, 'None sold in this period.');

  head.append(
    h('div', { class: 'stats' },
      stat('Total revenue (with GST)', money(s.revenue)), stat('Net sales', money(s.net)), stat('GST collected', money(s.tax)),
      stat('Orders', s.orders), stat('Items sold', s.items), stat('Average order', money(s.revenue / s.orders))),
    h('section', { class: 'band' }, h('h2', null, 'Revenue by day'), revenueChart(rep.daily, rep.from, rep.to)),
    h('section', { class: 'band' }, h('h2', null, 'Sales by date'),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', null, h('tr', null, ['Date', 'Orders', 'Revenue'].map((x, i) => h('th', { scope: 'col', class: i ? 'num' : '' }, x)))),
        h('tbody', null, rep.daily.map((d) => h('tr', null, h('td', null, dateFmt(d.date)), h('td', { class: 'num' }, d.orders), h('td', { class: 'num' }, money(d.revenue)))))))),
    h('section', { class: 'band' }, h('h2', null, 'Top-selling songs'), topTable(rep.top_songs, 'Song')),
    h('section', { class: 'band' }, h('h2', null, 'Top-selling albums'), topTable(rep.top_albums, 'Album')));
  return head;
}
