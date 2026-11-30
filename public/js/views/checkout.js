// Checkout with a simulated payment gateway (SRS FR-06). Nothing real is charged.
import { h, empty, money, fieldError, clearFieldOnInput, toast } from '../ui.js';
import { get, post } from '../api.js';
import { setCartCount, refreshWishlist } from '../state.js';
import { navigate } from '../router.js';
import { summaryBox } from './cart.js';

const BANKS = ['State Bank of India', 'HDFC Bank', 'ICICI Bank', 'Axis Bank', 'Kotak Mahindra Bank'];

export default async function checkout() {
  const cart = await get('/cart');
  if (!cart.items.length) {
    return h('div', { class: 'page' }, h('h1', null, 'Checkout'),
      empty('Your cart is empty', 'Add something to your cart first.', h('a', { class: 'btn', href: '#/catalogue' }, 'Browse the catalogue')));
  }
  const token = crypto.randomUUID();          // one token per visit to this page, so a double submit makes one order

  const text = (name, label, attrs = {}) => h('label', { class: 'field' }, h('span', null, label),
    h('input', { name, type: 'text', autocomplete: 'off', ...attrs }));

  const card = h('div', { class: 'method-panel', 'data-method': 'card' },
    text('holder', 'Name on card', { autocomplete: 'cc-name' }),
    text('number', 'Card number', { inputmode: 'numeric', placeholder: '1234 5678 9012 3456', autocomplete: 'cc-number', maxlength: 23 }),
    h('div', { class: 'row' },
      text('expiry', 'Expiry (MM/YY)', { placeholder: '08/29', autocomplete: 'cc-exp', maxlength: 5 }),
      text('cvv', 'Security code', { inputmode: 'numeric', placeholder: '123', autocomplete: 'cc-csc', maxlength: 4, type: 'password' })));
  const upi = h('div', { class: 'method-panel', 'data-method': 'upi' }, text('upi_id', 'UPI ID', { placeholder: 'name@bank' }));
  const net = h('div', { class: 'method-panel', 'data-method': 'netbanking' },
    h('label', { class: 'field' }, h('span', null, 'Your bank'),
      h('select', { name: 'bank' }, h('option', { value: '' }, 'Choose a bank'), BANKS.map((b) => h('option', { value: b }, b)))));

  const radios = [['card', 'Card'], ['upi', 'UPI'], ['netbanking', 'Net banking']].map(([v, l], i) =>
    h('label', { class: 'method' }, h('input', { type: 'radio', name: 'method', value: v, checked: i === 0 }), h('span', null, l)));

  const pay = h('button', { class: 'btn block', type: 'submit' }, `Pay ${money(cart.total)}`);
  const form = h('form', { class: 'panel', novalidate: true },
    h('h2', null, 'Payment method'),
    h('fieldset', { class: 'methods' }, h('legend', { class: 'sr' }, 'Payment method'), radios),
    card, upi, net,
    h('p', { class: 'hint' }, 'This is a simulated gateway, so nothing is charged. Use any 16 digits and a future expiry. A card ending in 0000 is declined, and one ending in 9999 times out.'),
    pay);

  const show = () => {
    const m = form.elements.method.value;
    [card, upi, net].forEach((p) => { p.hidden = p.dataset.method !== m; });
  };
  form.addEventListener('change', (e) => { if (e.target.name === 'method') { fieldError(form, null, null); show(); } });
  clearFieldOnInput(form);
  show();

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (pay.disabled) return;                  // ignore a second click while the first is processing
    fieldError(form, null, null);
    const method = form.elements.method.value;
    const f = form.elements;
    const details = method === 'card' ? { holder: f.holder.value, number: f.number.value, expiry: f.expiry.value, cvv: f.cvv.value }
      : method === 'upi' ? { upi_id: f.upi_id.value } : { bank: f.bank.value };
    pay.disabled = true;
    pay.textContent = 'Processing payment…';
    try {
      const r = await post('/checkout', { token, method, details });
      setCartCount(0);
      await refreshWishlist();
      toast(r.duplicate ? 'This order was already placed.' : 'Payment successful.');
      navigate(`/orders/${r.order.id}`, { paid: '1' });
    } catch (err) {
      pay.disabled = false;
      pay.textContent = `Pay ${money(cart.total)}`;
      if (err.code === 'CART_CHANGED') {
        toast(err.message, 'error');
        navigate('/cart');
        return;
      }
      fieldError(form, err.field, err.message);
      if (!err.field) toast(err.message, 'error');
    }
  });

  return h('div', { class: 'page' }, h('h1', null, 'Checkout'),
    h('div', { class: 'two-col' }, form, summaryBox(cart, h('a', { class: 'btn ghost block', href: '#/cart' }, 'Edit cart'))));
}
