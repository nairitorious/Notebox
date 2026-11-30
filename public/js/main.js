import { h, icon, toast } from './ui.js';
import { setSessionLostHandler, post } from './api.js';
import { state, onState, refreshUser, setUser } from './state.js';
import { route, render, navigate, parseHash } from './router.js';
import home from './views/home.js';
import catalogue from './views/catalogue.js';
import { songView, albumView } from './views/detail.js';
import cartView from './views/cart.js';
import wishlistView from './views/wishlist.js';
import checkout from './views/checkout.js';
import { ordersView, invoiceView } from './views/orders.js';
import library from './views/library.js';
import { playlistsView, playlistView } from './views/playlists.js';
import { loginView, registerView } from './views/auth.js';
import { adminHome, adminCatalogue, adminReports } from './views/admin.js';
import { stop } from './player.js';

route('/', home);
route('/catalogue', catalogue);
route('/song/:id', songView);
route('/album/:id', albumView);
route('/login', loginView);
route('/register', registerView);
route('/cart', cartView, 'customer');
route('/wishlist', wishlistView, 'customer');
route('/checkout', checkout, 'customer');
route('/orders', ordersView, 'customer');
route('/orders/:id', invoiceView, 'customer');
route('/library', library, 'customer');
route('/playlists', playlistsView, 'customer');
route('/playlists/:id', playlistView, 'customer');
route('/admin', adminHome, 'admin');
route('/admin/catalogue', adminCatalogue, 'admin');
route('/admin/reports', adminReports, 'admin');

// ---------------------------------------------------------------- header
const topbar = document.getElementById('topbar');

function navLink(href, label, extra) {
  const path = parseHash().path;
  const on = href === '#/' ? path === '/' : path.startsWith(href.slice(1));
  return h('a', { href, class: 'nav-link' + (on ? ' on' : ''), 'aria-current': on ? 'page' : null }, label, extra);
}

function searchForm() {
  const input = h('input', { type: 'search', name: 'q', placeholder: 'Search songs, albums and artists', 'aria-label': 'Search the catalogue', autocomplete: 'off' });
  const msg = h('p', { class: 'search-error', role: 'alert', hidden: true }, 'Enter a keyword to search.');
  const form = h('form', { class: 'search', role: 'search', novalidate: true }, input,
    h('button', { type: 'submit', 'aria-label': 'Search' }, icon('search', 20)), msg);
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const q = input.value.trim();
    msg.hidden = !!q;
    if (!q) { input.setAttribute('aria-invalid', 'true'); input.focus(); return; }
    input.removeAttribute('aria-invalid');
    navigate('/catalogue', { q });
  });
  input.addEventListener('input', () => { msg.hidden = true; input.removeAttribute('aria-invalid'); });
  // keep the box showing the current keyword on the results page
  const { path, query } = parseHash();
  if (path === '/catalogue' && query.q) input.value = query.q;
  return form;
}

async function logout() {
  try { await post('/auth/logout'); } catch { /* the cookie is cleared either way */ }
  stop();
  setUser(null);
  toast('You have been logged out.');
  navigate('/');
}

function drawHeader() {
  const u = state.user;
  const links = [navLink('#/catalogue', 'Browse')];
  if (u && u.role === 'customer') {
    links.push(navLink('#/library', 'My Library'), navLink('#/playlists', 'Playlists'), navLink('#/orders', 'Orders'));
  }
  if (u && u.role === 'admin') links.push(navLink('#/admin', 'Admin'));

  const account = u
    ? h('div', { class: 'account' }, h('span', { class: 'who' }, u.name.split(' ')[0]), h('button', { class: 'btn ghost small', type: 'button', onclick: logout }, 'Log out'))
    : h('div', { class: 'account' }, h('a', { class: 'nav-link', href: '#/login' }, 'Log in'), h('a', { class: 'btn small', href: '#/register' }, 'Sign up'));

  const wishlist = (!u || u.role === 'customer')
    ? h('a', { href: '#/wishlist', class: 'cart-link wish-link', 'aria-label': `Wishlist, ${state.wishlistCount} ${state.wishlistCount === 1 ? 'item' : 'items'}` },
      icon('heart', 22), state.wishlistCount > 0 && h('span', { class: 'cart-n' }, state.wishlistCount))
    : null;

  const cart = (!u || u.role === 'customer')
    ? h('a', { href: '#/cart', class: 'cart-link', 'aria-label': `Cart, ${state.cartCount} ${state.cartCount === 1 ? 'item' : 'items'}` },
      icon('cart', 22), state.cartCount > 0 && h('span', { class: 'cart-n' }, state.cartCount))
    : null;

  const { path, query } = parseHash();
  const oldInput = topbar.querySelector('input[name=q]');
  const keep = path === '/catalogue' ? (query.q || '') : (oldInput ? oldInput.value : '');
  topbar.replaceChildren(h('div', { class: 'topbar-in' },
    h('a', { href: '#/', class: 'wordmark', 'aria-label': 'Notebox home' }, h('span', { class: 'disc', 'aria-hidden': 'true' }), 'Notebox'),
    searchForm(),
    h('nav', { class: 'nav', 'aria-label': 'Main' }, links),
    h('div', { class: 'topbar-end' }, wishlist, cart, account)));
  if (keep) topbar.querySelector('input[name=q]').value = keep;
}

onState(drawHeader);
window.addEventListener('hashchange', drawHeader);
document.addEventListener('oms:rendered', () => { /* header already updated on hashchange */ });

// A 401 from any call means the login ended; send the customer back to the login page with a reason.
setSessionLostHandler((err) => {
  if (!state.user) return;
  setUser(null);
  navigate('/login', { notice: err.message, next: parseHash().path });
});

(async () => {
  await refreshUser();
  drawHeader();
  render();
})();
