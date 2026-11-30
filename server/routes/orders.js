const router = require('express').Router();
const pool = require('../db');
const { HttpError, wrap, parseId } = require('../util');
const { requireCustomer } = require('../middleware/auth');
const { authorise } = require('../services/payment');
const { owns } = require('../services/ownership');
const { loadCart, totals } = require('./cart');

async function getOrder(userId, orderId) {
  const [[order]] = await pool.query(
    `SELECT o.id, o.order_no, o.subtotal, o.tax_percent, o.tax, o.total, o.payment_method, o.payment_ref, o.status, o.created_at,
            u.name AS customer_name, u.email AS customer_email
       FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ? AND o.user_id = ?`, [orderId, userId]);
  if (!order) return null;
  const [items] = await pool.query(
    'SELECT item_type AS type, item_id AS id, title, artist, price FROM order_items WHERE order_id = ? ORDER BY id', [orderId]);
  return { ...order, items };
}

// Pay for everything in the cart (SRS FR-06). Payment is simulated; the order, its items, the
// library entries and the emptied cart are saved together in one transaction (SRS 3.3.6).
router.post('/checkout', requireCustomer, wrap(async (req, res) => {
  const userId = req.user.id;
  const token = String(req.body.token || '').slice(0, 64);
  if (!token) throw new HttpError(400, 'Missing checkout token. Reload the page and try again.');

  // The same checkout sent twice (double click, refresh) returns the first order instead of a second one.
  const [[existing]] = await pool.query('SELECT id FROM orders WHERE user_id = ? AND client_token = ?', [userId, token]);
  if (existing) return res.json({ order: await getOrder(userId, existing.id), duplicate: true });

  const items = await loadCart(userId);
  if (!items.length) throw new HttpError(400, 'Your cart is empty.');

  const gone = [];
  for (const it of items) {
    if (!it.active) gone.push(`"${it.title}" is no longer available`);
    else if (await owns(userId, it.type, it.id)) gone.push(`You already own "${it.title}"`);
    else continue;
    await pool.query('DELETE FROM cart_items WHERE user_id=? AND item_type=? AND item_id=?', [userId, it.type, it.id]);
  }
  if (gone.length) {
    const err = new HttpError(409, `${gone.join('. ')}. ${gone.length > 1 ? 'They were' : 'It was'} removed from your cart. Review it and check out again.`);
    err.code = 'CART_CHANGED';
    throw err;
  }

  const t = totals(items);
  const method = req.body.method;
  const pay = await authorise(method, req.body.details, t.total);

  const conn = await pool.getConnection();
  let orderId;
  try {
    await conn.beginTransaction();
    const [ins] = await conn.query(
      `INSERT INTO orders (client_token, user_id, subtotal, tax_percent, tax, total, payment_method, payment_ref, status)
       VALUES (?,?,?,?,?,?,?,?, 'Paid')`,
      [token, userId, t.subtotal, t.tax_percent, t.tax, t.total, method, pay.ref]);
    orderId = ins.insertId;
    await conn.query(
      `UPDATE orders SET order_no = CONCAT('OMS-', DATE_FORMAT(created_at, '%Y%m%d'), '-', LPAD(id, 5, '0')) WHERE id = ?`, [orderId]);
    for (const it of items) {
      await conn.query('INSERT INTO order_items (order_id, item_type, item_id, title, artist, price) VALUES (?,?,?,?,?,?)',
        [orderId, it.type, it.id, it.title, it.artist, it.price]);
      await conn.query('DELETE FROM wishlist_items WHERE user_id = ? AND item_type = ? AND item_id = ?',
        [userId, it.type, it.id]);
      if (it.type === 'song') {
        await conn.query('INSERT IGNORE INTO library (user_id, song_id, order_id) VALUES (?,?,?)', [userId, it.id, orderId]);
      } else {
        await conn.query(
          `INSERT IGNORE INTO library (user_id, song_id, order_id)
           SELECT ?, id, ? FROM songs WHERE album_id = ? AND is_active = 1`, [userId, orderId, it.id]);
        await conn.query(
          `DELETE FROM wishlist_items
            WHERE user_id = ? AND item_type = 'song'
              AND item_id IN (SELECT id FROM songs WHERE album_id = ? AND is_active = 1)`,
          [userId, it.id]);
      }
    }
    await conn.query('DELETE FROM cart_items WHERE user_id = ?', [userId]);
    await conn.commit();
  } catch (e) {
    await conn.rollback();
    if (e.code === 'ER_DUP_ENTRY') {            // lost a race with a duplicate submission
      const [[again]] = await pool.query('SELECT id FROM orders WHERE user_id = ? AND client_token = ?', [userId, token]);
      if (again) return res.json({ order: await getOrder(userId, again.id), duplicate: true });
    }
    throw e;
  } finally {
    conn.release();
  }
  res.status(201).json({ order: await getOrder(userId, orderId), duplicate: false });
}));

router.get('/orders', requireCustomer, wrap(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT o.id, o.order_no, o.total, o.status, o.created_at, o.payment_method,
            (SELECT COUNT(*) FROM order_items oi WHERE oi.order_id = o.id) AS item_count,
            (SELECT GROUP_CONCAT(oi.title ORDER BY oi.id SEPARATOR ', ') FROM order_items oi WHERE oi.order_id = o.id) AS summary
       FROM orders o WHERE o.user_id = ? ORDER BY o.created_at DESC, o.id DESC`, [req.user.id]);
  res.json({ orders: rows });
}));

router.get('/orders/:id', requireCustomer, wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const order = id && (await getOrder(req.user.id, id));
  if (!order) throw new HttpError(404, 'Order not found.');
  res.json({ order });
}));

module.exports = router;
