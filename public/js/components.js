// Pieces shared by several pages: the cover tile, add-to-cart button, and wishlist heart button.
import { h, icon, coverUrl, moneyShort, stars, toast } from './ui.js';
import { playButton } from './player.js';
import { post, del } from './api.js';
import { state, setCartCount, setWishlist, hasWishlisted, isCustomer } from './state.js';
import { navigate } from './router.js';

function wishLabel(saved, title) {
  return (saved ? 'Remove ' : 'Save ') + title + (saved ? ' from wishlist' : ' to wishlist');
}

export function syncWishButtons(type, id, saved) {
  const key = `${type}:${id}`;
  document.querySelectorAll(`[data-wish-key="${key}"]`).forEach((btn) => {
    const labeled = btn.classList.contains('wish-toggle');
    const title = btn.dataset.wishTitle || 'item';
    btn.classList.toggle('is-wishlisted', saved);
    btn.setAttribute('aria-pressed', saved ? 'true' : 'false');
    btn.setAttribute('aria-label', wishLabel(saved, title));
    btn.setAttribute('title', saved ? 'Saved in wishlist' : 'Save to wishlist');
    const oldSvg = btn.querySelector('svg');
    if (oldSvg) oldSvg.replaceWith(icon(saved ? 'heartfill' : 'heart', labeled ? 18 : 19));
    const textEl = btn.querySelector('.wish-label');
    if (textEl) textEl.textContent = saved ? 'In wishlist' : 'Wishlist';
  });
}

export async function removeFromWishlistWithUndo(type, id, title, onRestored) {
  const r = await del(`/wishlist/${type}/${id}`);
  setWishlist(r.items);
  syncWishButtons(type, id, false);
  toast(`Removed "${title}" from your wishlist.`, {
    actionLabel: 'Undo',
    onAction: async () => {
      try {
        const restored = await post('/wishlist', { type, id });
        setWishlist(restored.items);
        syncWishButtons(type, id, true);
        toast(`Saved "${title}" back to your wishlist.`);
        if (onRestored) onRestored(restored);
      } catch (err) {
        toast(err.message, 'error');
      }
    },
  });
  return r;
}

export function wishButton(type, item, { label = false, onChange = null } = {}) {
  if (item.owned) return null;
  const saved = hasWishlisted(type, item.id);
  const title = item.title || 'item';
  const btn = h('button', {
    type: 'button',
    class: (label ? 'btn ghost wish-toggle' : 'wish-btn') + (saved ? ' is-wishlisted' : ''),
    'data-wish-key': `${type}:${item.id}`,
    'data-wish-title': title,
    'aria-pressed': saved ? 'true' : 'false',
    'aria-label': wishLabel(saved, title),
    title: saved ? 'Saved in wishlist' : 'Save to wishlist',
    onclick: async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (!state.user) {
        navigate('/login', { next: location.hash.slice(1) || '/', notice: 'Log in to save items to your wishlist.' });
        return;
      }
      if (!isCustomer()) {
        toast('Administrators cannot save to a wishlist.', 'error');
        return;
      }
      btn.disabled = true;
      try {
        const wasSaved = hasWishlisted(type, item.id);
        let r;
        if (wasSaved) {
          r = await removeFromWishlistWithUndo(type, item.id, title);
        } else {
          r = await post('/wishlist', { type, id: item.id });
          setWishlist(r.items);
          syncWishButtons(type, item.id, true);
          toast(r.message);
        }
        if (onChange) onChange(!wasSaved, r);
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        btn.disabled = false;
      }
    },
  },
  icon(saved ? 'heartfill' : 'heart', label ? 18 : 19),
  label && h('span', { class: 'wish-label' }, saved ? 'In wishlist' : 'Wishlist'));
  return btn;
}

export function tile(item, { showWish = true } = {}) {
  const href = `#/${item.type}/${item.id}`;
  const cover = h('div', { class: 'tile-cover' },
    h('a', { href, tabindex: '-1' }, h('img', { src: coverUrl(item.cover), alt: `Cover of ${item.title}`, loading: 'lazy', decoding: 'async', width: 300, height: 300 })),
    item.owned ? h('span', { class: 'sticker owned' }, 'Owned') : h('span', { class: 'sticker', title: 'Price before GST' }, moneyShort(item.price)),
    showWish && wishButton(item.type, item));
  if (item.type === 'song') cover.append(playButton(item));
  else cover.append(h('span', { class: 'tag-album' }, 'Album'));
  return h('article', { class: 'tile' },
    cover,
    h('h3', { class: 'tile-title' }, h('a', { href }, item.title)),
    h('p', { class: 'tile-artist' }, item.artist),
    item.rating_count > 0 && stars(item.avg_rating, item.rating_count));
}

export function grid(items) {
  return h('div', { class: 'grid' }, items.map((item) => tile(item)));
}

// "Add to cart" that sends guests to the login page and tells the customer what happened.
export async function addToCart(type, id, button) {
  if (!state.user) {
    navigate('/login', { next: location.hash.slice(1) || '/', notice: 'Log in to add items to your cart.' });
    return false;
  }
  if (!isCustomer()) { toast('Administrators cannot buy music.', 'error'); return false; }
  if (button) button.disabled = true;
  try {
    const r = await post('/cart', { type, id });
    setCartCount(r.count);
    toast(r.message);
    return true;
  } catch (e) {
    toast(e.message, 'error');
    return false;
  } finally {
    if (button) button.disabled = false;
  }
}
