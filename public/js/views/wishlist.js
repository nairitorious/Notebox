// Customer wishlist: saved songs and albums with quick Add to cart and Remove actions.
import { h, empty, plural, toast } from '../ui.js';
import { get } from '../api.js';
import { tile, addToCart, removeFromWishlistWithUndo } from '../components.js';
import { setWishlist } from '../state.js';
import { render } from '../router.js';

export default async function wishlistView() {
  const data = await get('/wishlist');
  setWishlist(data.items);

  if (!data.items.length) {
    return h('div', { class: 'page' },
      h('h1', null, 'Your wishlist'),
      empty('Your wishlist is empty', 'Tap the heart on any song or album to save it for later.',
        h('a', { class: 'btn', href: '#/catalogue' }, 'Browse the catalogue')));
  }

  const cards = data.items.map((item) => h('div', { class: 'wish-card' },
    tile(item, { showWish: false }),
    !item.active && h('p', { class: 'pill warn wish-warn' }, 'No longer available'),
    h('div', { class: 'wish-actions' },
      item.active && (item.in_cart
        ? h('a', { class: 'btn ghost small', href: '#/cart' }, 'In cart')
        : h('button', {
          class: 'btn small',
          type: 'button',
          onclick: async (e) => {
            if (await addToCart(item.type, item.id, e.currentTarget)) render();
          },
        }, 'Add to cart')),
      h('button', {
        class: 'btn ghost small',
        type: 'button',
        onclick: async (e) => {
          const btn = e.currentTarget;
          btn.disabled = true;
          try {
            await removeFromWishlistWithUndo(item.type, item.id, item.title, () => render());
            render();
          } catch (err) {
            toast(err.message, 'error');
            btn.disabled = false;
          }
        },
      }, 'Remove'))));

  return h('div', { class: 'page' },
    h('div', { class: 'page-head' },
      h('h1', null, 'Your wishlist'),
      h('p', { class: 'muted' }, plural(data.items.length, 'item'))),
    h('div', { class: 'grid' }, cards));
}
