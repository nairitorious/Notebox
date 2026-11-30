// Small DOM helpers. Everything is built with createElement/textContent, never innerHTML,
// so text from the database can never inject markup.
const SVG_NS = 'http://www.w3.org/2000/svg';
const PROPS = new Set(['value', 'checked', 'disabled', 'selected', 'indeterminate']);

function append(el, kids) {
  for (const k of kids) {
    if (k === null || k === undefined || k === false) continue;
    if (Array.isArray(k)) append(el, k);
    else el.append(k instanceof Node ? k : document.createTextNode(String(k)));
  }
}

export function h(tag, attrs, ...kids) {
  const el = document.createElement(tag);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (PROPS.has(k)) el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
  }
  append(el, kids);
  return el;
}

export function svg(tag, attrs, ...kids) {
  const el = document.createElementNS(SVG_NS, tag);
  if (attrs) for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  for (const k of kids) if (k) el.append(k);
  return el;
}

const ICONS = {
  play: 'M8 5v14l11-7z',
  pause: 'M7 5h4v14H7zM13 5h4v14h-4z',
  stop: 'M6 6h12v12H6z',
  next: 'M6 5v14l9-7zM17 5h2v14h-2z',
  prev: 'M18 5v14l-9-7zM5 5h2v14H5z',
  cart: 'M3 4h2l2.4 11h10.2l2-8H6.2M9 20a1 1 0 100-2 1 1 0 000 2zM17 20a1 1 0 100-2 1 1 0 000 2z',
  search: 'M11 4a7 7 0 105.2 11.7l4 4 1.4-1.4-4-4A7 7 0 0011 4z',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  down: 'M12 4v11m0 0l-4-4m4 4l4-4M5 20h14',
  up: 'M12 20V9m0 0l-4 4m4-4l4 4',
  arrowup: 'M12 19V6m0 0l-5 5m5-5l5 5',
  arrowdown: 'M12 5v13m0 0l-5-5m5 5l5-5',
  close: 'M6 6l12 12M18 6L6 18',
  plus: 'M12 5v14M5 12h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
  check: 'M5 12l5 5L20 7',
  heart: 'M12 20.5l-1.4-1.3C5.4 14.5 2 11.4 2 7.6 2 4.5 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.5 22 7.6c0 3.8-3.4 6.9-8.6 11.6L12 20.5z',
  heartfill: 'M12 20.5l-1.4-1.3C5.4 14.5 2 11.4 2 7.6 2 4.5 4.4 2 7.5 2c1.7 0 3.4.8 4.5 2.1C13.1 2.8 14.8 2 16.5 2 19.6 2 22 4.5 22 7.6c0 3.8-3.4 6.9-8.6 11.6L12 20.5z',
};
const STROKED = new Set(['cart', 'search', 'trash', 'down', 'up', 'arrowup', 'arrowdown', 'close', 'plus', 'edit', 'check', 'heart']);

export function icon(name, size = 20) {
  const filled = !STROKED.has(name);
  return svg('svg', { viewBox: '0 0 24 24', width: size, height: size, 'aria-hidden': 'true', class: 'icon',
    fill: filled ? 'currentColor' : 'none', stroke: filled ? 'none' : 'currentColor', 'stroke-width': 2, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' },
  svg('path', { d: ICONS[name] }));
}

export function iconButton(name, label, onclick, extra = {}) {
  return h('button', { type: 'button', class: 'icon-btn ' + (extra.class || ''), 'aria-label': label, title: label, onclick, disabled: extra.disabled }, icon(name, extra.size || 20));
}

// ---------------------------------------------------------------- formatting
export const money = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const moneyShort = (n) => '₹' + Number(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const dateFmt = (v) => new Date(v).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
export const dateTimeFmt = (v) => new Date(v).toLocaleString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' });
export function relativeTime(v) {
  const sec = Math.max(0, Math.round((Date.now() - new Date(v).getTime()) / 1000));
  if (sec < 60) return 'just now';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} ${min === 1 ? 'minute' : 'minutes'} ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} ${hr === 1 ? 'hour' : 'hours'} ago`;
  const day = Math.floor(hr / 24);
  if (day === 1) return 'yesterday';
  if (day < 30) return `${day} days ago`;
  const mo = Math.floor(day / 30);
  if (mo < 12) return `${mo} ${mo === 1 ? 'month' : 'months'} ago`;
  return dateFmt(v);
}
export function duration(sec) {
  sec = Math.round(Number(sec) || 0);
  return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
}
export const coverUrl = (file) => (file ? `/covers/${file}` : '/covers/placeholder.svg');
export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;
export const METHODS = { card: 'Card', upi: 'UPI', netbanking: 'Net banking' };

// ---------------------------------------------------------------- toasts
export function toast(message, kindOrOpts = 'ok') {
  const opts = typeof kindOrOpts === 'string' ? { kind: kindOrOpts } : (kindOrOpts || {});
  const kind = opts.kind || 'ok';
  const box = document.getElementById('toasts');
  const t = h('div', { class: 'toast ' + kind }, h('span', null, message));
  const remove = () => {
    t.classList.add('out');
    setTimeout(() => t.remove(), 350);
  };
  if (opts.actionLabel && typeof opts.onAction === 'function') {
    const btn = h('button', {
      type: 'button',
      class: 'toast-action',
      onclick: async () => {
        btn.disabled = true;
        t.remove();
        await opts.onAction();
      },
    }, opts.actionLabel);
    t.append(btn);
  }
  box.append(t);
  const wait = opts.actionLabel ? 5500 : (kind === 'error' ? 6000 : 3500);
  setTimeout(remove, wait);
}

// ---------------------------------------------------------------- bits used on several pages
export function stars(avg, count) {
  const full = Math.round(Number(avg) || 0);
  const wrap = h('span', { class: 'stars', title: count ? `${avg} out of 5 from ${plural(count, 'rating')}` : 'No ratings yet' });
  for (let i = 1; i <= 5; i++) wrap.append(h('span', { class: i <= full ? 'on' : '', 'aria-hidden': 'true' }, '★'));
  wrap.append(h('span', { class: 'sr' }, count ? `${avg} out of 5` : 'No ratings yet'));
  if (count) wrap.append(h('span', { class: 'stars-n' }, ` ${avg} (${count})`));
  return wrap;
}

export function empty(title, text, action) {
  return h('div', { class: 'empty' }, h('h2', null, title), text && h('p', null, text), action);
}

export function link(href, text, cls) {
  return h('a', { href, class: cls }, text);
}

export function fieldError(form, field, message) {
  form.querySelectorAll('.field-error').forEach((e) => e.remove());
  form.querySelectorAll('[aria-invalid]').forEach((e) => {
    e.removeAttribute('aria-invalid');
    e.removeAttribute('aria-describedby');
  });
  if (!message) return;
  const raw = field && form.elements[field];
  const input = raw instanceof RadioNodeList ? raw[0] : raw;
  const errId = `err-${field || 'form'}-${Math.random().toString(36).slice(2, 7)}`;
  const note = h('p', { id: errId, class: 'field-error', role: 'alert' }, message);
  if (input && input.parentElement) {
    input.setAttribute('aria-invalid', 'true');
    input.setAttribute('aria-describedby', errId);
    input.closest('.field, fieldset')?.append(note);
    if (!note.isConnected) form.prepend(note);
    if (input.focus) input.focus();
  } else {
    form.prepend(note);
  }
}

export function clearFieldOnInput(form) {
  const clear = (e) => {
    const el = e.target;
    if (!el || !el.name) return;
    const box = el.closest('.field, fieldset');
    if (box) box.querySelectorAll('.field-error').forEach((n) => n.remove());
    el.removeAttribute('aria-invalid');
    el.removeAttribute('aria-describedby');
  };
  form.addEventListener('input', clear);
  form.addEventListener('change', clear);
}

export function spinner() { return skeleton('/'); }

export function skeleton(path = '/') {
  const sr = h('span', { class: 'sr' }, 'Loading…');
  const card = () => h('div', null,
    h('span', { class: 'skel skel-cover' }),
    h('span', { class: 'skel skel-line' }),
    h('span', { class: 'skel skel-line short' }));

  if (path === '/') {
    return h('div', { role: 'status', 'aria-label': 'Loading page' }, sr,
      h('section', { class: 'skel-hero', 'aria-hidden': 'true' },
        h('div', null,
          h('span', { class: 'skel skel-title' }),
          h('span', { class: 'skel skel-line' }),
          h('span', { class: 'skel skel-line short' })),
        h('div', { class: 'skel-hero-strip' }, Array.from({ length: 5 }, () => h('span', { class: 'skel skel-cover' })))),
      h('section', { class: 'band', 'aria-hidden': 'true' },
        h('span', { class: 'skel skel-sub' }),
        h('div', { class: 'skel-chips' }, Array.from({ length: 6 }, () => h('span', { class: 'skel skel-chip' })))),
      h('section', { class: 'band', 'aria-hidden': 'true' },
        h('div', { class: 'grid' }, Array.from({ length: 4 }, card))));
  }

  if (path.startsWith('/song/') || path.startsWith('/album/')) {
    return h('div', { class: 'page', role: 'status', 'aria-label': 'Loading item details' }, sr,
      h('div', { class: 'skel-detail', 'aria-hidden': 'true' },
        h('span', { class: 'skel skel-cover' }),
        h('div', null,
          h('span', { class: 'skel skel-title' }),
          h('span', { class: 'skel skel-sub' }),
          h('span', { class: 'skel skel-line' }),
          h('span', { class: 'skel skel-line short' }))));
  }

  if (path === '/login' || path === '/register') {
    return h('div', { class: 'page center-page', role: 'status', 'aria-label': 'Loading form' }, sr,
      h('span', { class: 'skel skel-panel', 'aria-hidden': 'true' }));
  }

  if (path === '/catalogue' || path === '/wishlist') {
    return h('div', { class: 'page', role: 'status', 'aria-label': 'Loading catalogue' }, sr,
      h('span', { class: 'skel skel-title', 'aria-hidden': 'true' }),
      h('span', { class: 'skel skel-sub', 'aria-hidden': 'true' }),
      h('div', { class: 'grid', 'aria-hidden': 'true' }, Array.from({ length: 8 }, card)));
  }

  return h('div', { class: 'page', role: 'status', 'aria-label': 'Loading page' }, sr,
    h('span', { class: 'skel skel-title', 'aria-hidden': 'true' }),
    h('div', { 'aria-hidden': 'true' }, Array.from({ length: 5 }, () => h('span', { class: 'skel skel-row' }))));
}

export function pagination(page, pages, go) {
  if (pages <= 1) return null;
  return h('nav', { class: 'pager', 'aria-label': 'Pages' },
    h('button', { type: 'button', class: 'btn ghost', disabled: page <= 1, onclick: () => go(page - 1) }, 'Previous'),
    h('span', null, `Page ${page} of ${pages}`),
    h('button', { type: 'button', class: 'btn ghost', disabled: page >= pages, onclick: () => go(page + 1) }, 'Next'));
}
