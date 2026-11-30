// Who is logged in, how many things are in the cart, and what is wishlisted. Views and the header read from here.
import { get } from './api.js';

export const state = { user: null, cartCount: 0, wishlist: new Set(), wishlistCount: 0 };
const listeners = new Set();
export const onState = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
const emit = () => listeners.forEach((fn) => fn(state));

export async function refreshUser() {
  try {
    const r = await get('/auth/me');
    state.user = r.user;
  } catch { state.user = null; }
  if (state.user && state.user.role === 'customer') {
    await Promise.all([refreshCart(false), refreshWishlist(false)]);
  } else {
    state.cartCount = 0;
    state.wishlist = new Set();
    state.wishlistCount = 0;
  }
  emit();
}

export async function refreshCart(notify = true) {
  if (!state.user || state.user.role !== 'customer') { state.cartCount = 0; if (notify) emit(); return; }
  try { state.cartCount = (await get('/cart')).count; } catch { state.cartCount = 0; }
  if (notify) emit();
}

export async function refreshWishlist(notify = true) {
  if (!state.user || state.user.role !== 'customer') {
    state.wishlist = new Set();
    state.wishlistCount = 0;
    if (notify) emit();
    return;
  }
  try {
    const r = await get('/wishlist');
    state.wishlist = new Set(r.items.map((i) => `${i.type}:${i.id}`));
    state.wishlistCount = r.count;
  } catch {
    state.wishlist = new Set();
    state.wishlistCount = 0;
  }
  if (notify) emit();
}

export function setUser(user) {
  state.user = user;
  if (!user) {
    state.cartCount = 0;
    state.wishlist = new Set();
    state.wishlistCount = 0;
  }
  emit();
}
export function setCartCount(n) { state.cartCount = n; emit(); }
export function setWishlist(items) {
  state.wishlist = new Set(items.map((i) => `${i.type}:${i.id}`));
  state.wishlistCount = items.length;
  emit();
}
export const hasWishlisted = (type, id) => state.wishlist.has(`${type}:${id}`);
export const isCustomer = () => state.user && state.user.role === 'customer';
export const isAdmin = () => state.user && state.user.role === 'admin';
