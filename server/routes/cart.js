const router = require('express').Router();
const pool = require('../db');
const config = require('../config');
const { HttpError, wrap, parseId, requireType, round2 } = require('../util');
const { requireCustomer } = require('../middleware/auth');
const { owns } = require('../services/ownership');

router.use(requireCustomer);

// Items in the cart with current catalogue data. Items taken off sale are marked unavailable.
async function loadCart(userId) {
  const [rows] = await pool.query(
    `SELECT c.item_type AS type, c.item_id AS id,
            COALESCE(s.title, a.title) AS title, COALESCE(s.artist, a.artist) AS artist,
            COALESCE(s.price, a.price) AS price,
            COALESCE(s.cover_file, sa.cover_file, a.cover_file) AS cover,
            COALESCE(s.is_active, a.is_active, 0) AS active
       FROM cart_items c
       LEFT JOIN songs  s  ON c.item_type = 'song'  AND s.id = c.item_id
       LEFT JOIN albums sa ON sa.id = s.album_id
       LEFT JOIN albums a  ON c.item_type = 'album' AND a.id = c.item_id
      WHERE c.user_id = ? ORDER BY c.added_at, c.id`, [userId]);
  return rows.map((r) => ({ ...r, active: !!r.active }));
}

function totals(items) {
  const subtotal = round2(items.filter((i) => i.active).reduce((s, i) => s + Number(i.price), 0));
  const tax = round2((subtotal * config.taxPercent) / 100);
  return { subtotal, tax_percent: config.taxPercent, tax, total: round2(subtotal + tax) };
}

async function cartResponse(userId) {
  const items = await loadCart(userId);
  return { items, count: items.length, ...totals(items) };
}

router.get('/', wrap(async (req, res) => {
  res.json(await cartResponse(req.user.id));
}));

router.post('/', wrap(async (req, res) => {
  const type = requireType(req.body.type);
  const id = parseId(req.body.id);
  if (!id) throw new HttpError(400, 'Choose an item to add.');
  const table = type === 'song' ? 'songs' : 'albums';
  const [[item]] = await pool.query(`SELECT id, title, is_active FROM ${table} WHERE id = ?`, [id]);
  if (!item || !item.is_active) throw new HttpError(404, 'This item is no longer available.');
  if (await owns(req.user.id, type, id)) throw new HttpError(409, `You already own "${item.title}". Find it in My Library.`);
  const [dup] = await pool.query('SELECT 1 FROM cart_items WHERE user_id=? AND item_type=? AND item_id=?', [req.user.id, type, id]);
  if (dup.length) throw new HttpError(409, `"${item.title}" is already in your cart.`);
  await pool.query('INSERT INTO cart_items (user_id, item_type, item_id) VALUES (?,?,?)', [req.user.id, type, id]);
  res.status(201).json({ message: `Added "${item.title}" to your cart.`, ...(await cartResponse(req.user.id)) });
}));

router.delete('/:type/:id', wrap(async (req, res) => {
  const type = requireType(req.params.type);
  const id = parseId(req.params.id);
  const [r] = await pool.query('DELETE FROM cart_items WHERE user_id=? AND item_type=? AND item_id=?', [req.user.id, type, id]);
  if (!r.affectedRows) throw new HttpError(404, 'That item is not in your cart.');
  res.json({ message: 'Removed from your cart.', ...(await cartResponse(req.user.id)) });
}));

module.exports = router;
module.exports.loadCart = loadCart;
module.exports.totals = totals;
