// Hash router: "#/catalogue?genre=Jazz" -> view for /catalogue with query {genre: 'Jazz'}.
import { h, skeleton, empty } from './ui.js';
import { state } from './state.js';

const routes = [];
export function route(pattern, view, access = 'public') {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ re, keys, view, access });
}

export function parseHash() {
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, search = ''] = raw.split('?');
  return { path, query: Object.fromEntries(new URLSearchParams(search)) };
}

export function navigate(path, query) {
  const s = query ? '?' + new URLSearchParams(Object.entries(query).filter(([, v]) => v !== '' && v != null)).toString() : '';
  const target = '#' + path + s;
  if (location.hash === target) render(); else location.hash = target;
}

let token = 0;
export async function render() {
  const app = document.getElementById('app');
  const my = ++token;
  const { path, query } = parseHash();
  let match = null, params = {};
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) { match = r; r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); }); break; }
  }
  window.scrollTo(0, 0);
  if (!match) { app.replaceChildren(empty('Page not found', 'That address does not exist.', h('a', { class: 'btn', href: '#/' }, 'Back to the store'))); return; }

  if (match.access !== 'public') {
    if (!state.user) { navigate('/login', { next: path + location.hash.replace(/^[^?]*/, ''), notice: 'Log in to continue.' }); return; }
    if (match.access === 'customer' && state.user.role !== 'customer') { app.replaceChildren(empty('Customers only', 'Log in with a customer account to use this page.')); return; }
    if (match.access === 'admin' && state.user.role !== 'admin') { app.replaceChildren(empty('Administrators only', 'You do not have access to this page.', h('a', { class: 'btn', href: '#/' }, 'Back to the store'))); return; }
  }
  app.replaceChildren(skeleton(path));
  try {
    const node = await match.view({ params, query, navigate });
    if (my !== token) return;                 // a newer navigation started while this one was loading
    app.replaceChildren(node);
    app.focus({ preventScroll: true });
    document.dispatchEvent(new CustomEvent('oms:rendered'));
  } catch (e) {
    if (my !== token) return;
    app.replaceChildren(empty('This page did not load', e.message || 'Try again in a moment.', h('button', { class: 'btn', type: 'button', onclick: render }, 'Try again')));
  }
}

window.addEventListener('hashchange', render);
