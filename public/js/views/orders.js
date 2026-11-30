// Order history and the printable invoice (SRS FR-07).
import { h, empty, money, dateTimeFmt, dateFmt, METHODS, plural } from '../ui.js';
import { get } from '../api.js';

export async function ordersView() {
  const { orders } = await get('/orders');
  if (!orders.length) {
    return h('div', { class: 'page' }, h('h1', null, 'Your orders'),
      empty('No orders yet', 'When you buy music, your receipts show up here.', h('a', { class: 'btn', href: '#/catalogue' }, 'Browse the catalogue')));
  }
  return h('div', { class: 'page' }, h('h1', null, 'Your orders'),
    h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
      h('thead', null, h('tr', null, ['Order', 'Date', 'Items', 'Total', 'Status', ''].map((t) => h('th', { scope: 'col' }, t)))),
      h('tbody', null, orders.map((o) => h('tr', null,
        h('td', null, h('strong', null, o.order_no)),
        h('td', null, dateFmt(o.created_at)),
        h('td', { class: 'wrap' }, h('span', { class: 'muted' }, plural(o.item_count, 'item')), ' ', o.summary),
        h('td', { class: 'num' }, money(o.total)),
        h('td', null, h('span', { class: 'pill ok' }, o.status)),
        h('td', null, h('a', { href: `#/orders/${o.id}` }, 'View invoice'))))))));
}

export async function invoiceView({ params, query }) {
  const { order: o } = await get(`/orders/${params.id}`);
  return h('div', { class: 'page invoice-page' },
    query.paid && h('div', { class: 'notice ok', role: 'status' },
      h('strong', null, 'Payment successful. '), 'Your music is in ', h('a', { href: '#/library' }, 'My Library'), ' now.'),
    h('article', { class: 'invoice' },
      h('header', null,
        h('div', null, h('p', { class: 'wordmark' }, 'Notebox'), h('p', { class: 'muted' }, 'Online Music Store (OMS)')),
        h('div', { class: 'inv-meta' }, h('h1', null, 'Invoice'),
          h('p', null, h('strong', null, o.order_no)), h('p', { class: 'muted' }, dateTimeFmt(o.created_at)))),
      h('p', null, h('span', { class: 'muted' }, 'Billed to '), h('strong', null, o.customer_name), ` (${o.customer_email})`),
      h('table', { class: 'table' },
        h('thead', null, h('tr', null, h('th', { scope: 'col' }, 'Item'), h('th', { scope: 'col' }, 'Type'), h('th', { scope: 'col', class: 'num' }, 'Price'))),
        h('tbody', null, o.items.map((i) => h('tr', null,
          h('td', null, h('strong', null, i.title), h('br'), h('span', { class: 'muted' }, i.artist)),
          h('td', null, i.type === 'album' ? 'Album' : 'Song'),
          h('td', { class: 'num' }, money(i.price)))))),
      h('dl', { class: 'inv-totals' },
        h('div', null, h('dt', null, 'Subtotal'), h('dd', null, money(o.subtotal))),
        h('div', null, h('dt', null, `GST (${o.tax_percent}%)`), h('dd', null, money(o.tax))),
        h('div', { class: 'total' }, h('dt', null, 'Total paid'), h('dd', null, money(o.total)))),
      h('p', { class: 'muted' }, `Paid by ${METHODS[o.payment_method]}. Payment reference ${o.payment_ref}. Status: ${o.status}.`)),
    h('div', { class: 'actions no-print' },
      h('button', { class: 'btn', type: 'button', onclick: () => window.print() }, 'Print or save as PDF'),
      h('a', { class: 'btn ghost', href: '#/library' }, 'Go to My Library'),
      h('a', { class: 'btn ghost', href: '#/orders' }, 'All orders')));
}
