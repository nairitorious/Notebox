import { h, empty, coverUrl, money, toast, iconButton } from '../ui.js';
import { get, post, del } from '../api.js';
import { setCartCount } from '../state.js';
import { render } from '../router.js';

export function summaryBox(cart, extra) {
  return h('aside', { class: 'summary', 'aria-label': 'Order summary' },
    h('h2', null, 'Order summary'),
    h('dl', null,
      h('div', null, h('dt', null, 'Subtotal'), h('dd', null, money(cart.subtotal))),
      h('div', null, h('dt', null, `GST (${cart.tax_percent}%)`), h('dd', null, money(cart.tax))),
      h('div', { class: 'total' }, h('dt', null, 'Total'), h('dd', null, money(cart.total)))),
    extra);
}

export default async function cartView() {
  const cart = await get('/cart');
  if (!cart.items.length) {
    return h('div', { class: 'page' }, h('h1', null, 'Your cart'),
      empty('Your cart is empty', 'Find a song or album you like and add it here.', h('a', { class: 'btn', href: '#/catalogue' }, 'Browse the catalogue')));
  }
  const unavailable = cart.items.some((i) => !i.active);

  const rows = cart.items.map((i) => h('li', { class: 'cart-row' + (i.active ? '' : ' off') },
    h('img', { src: coverUrl(i.cover), alt: `Cover of ${i.title}`, loading: 'lazy', decoding: 'async', width: 64, height: 64 }),
    h('div', { class: 'cart-info' },
      h('a', { href: `#/${i.type}/${i.id}` }, h('strong', null, i.title)),
      h('span', { class: 'muted' }, `${i.artist}  ·  ${i.type === 'album' ? 'Album' : 'Song'}`),
      !i.active && h('span', { class: 'pill warn' }, 'No longer available. Remove it to continue.')),
    h('span', { class: 'cart-price' }, money(i.price)),
    iconButton('trash', `Remove ${i.title} from the cart`, async () => {
      try {
        const r = await del(`/cart/${i.type}/${i.id}`);
        setCartCount(r.count);
        render();
        toast(`Removed "${i.title}" from your cart.`, i.active ? {
          actionLabel: 'Undo',
          onAction: async () => {
            try {
              const restored = await post('/cart', { type: i.type, id: i.id });
              setCartCount(restored.count);
              toast(`Put "${i.title}" back in your cart.`);
              render();
            } catch (err) { toast(err.message, 'error'); }
          },
        } : 'ok');
      } catch (e) { toast(e.message, 'error'); }
    })));

  return h('div', { class: 'page' },
    h('h1', null, 'Your cart'),
    h('div', { class: 'two-col' },
      h('ul', { class: 'cart-list' }, rows),
      summaryBox(cart, h('a', { class: 'btn block' + (unavailable ? ' disabled' : ''), href: unavailable ? null : '#/checkout', 'aria-disabled': unavailable ? 'true' : null }, 'Go to checkout'))));
}
