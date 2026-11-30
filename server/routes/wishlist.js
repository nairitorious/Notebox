const router = require('express').Router();
const pool = require('../db');
const { HttpError, wrap, parseId, requireType } = require('../util');
const { requireCustomer } = require('../middleware/auth');
const { owns } = require('../services/ownership');

router.use(requireCustomer);

async function loadWishlist(userId) {
  const [rows] = await pool.query(
    `SELECT w.item_type AS type, w.item_id AS id,
            COALESCE(s.title, a.title) AS title, COALESCE(s.artist, a.artist) AS artist,
            COALESCE(s.genre, a.genre) AS genre,
            COALESCE(s.price, a.price) AS price,
            COALESCE(s.cover_file, sa.cover_file, a.cover_file) AS cover,
            COALESCE(s.is_active, a.is_active, 0) AS active,
            (SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.item_type = w.item_type AND r.item_id = w.item_id) AS avg_rating,
            (SELECT COUNT(*) FROM reviews r WHERE r.item_type = w.item_type AND r.item_id = w.item_id) AS rating_count,
            EXISTS(SELECT 1 FROM cart_items c WHERE c.user_id = w.user_id AND c.item_type = w.item_type AND c.item_id = w.item_id) AS in_cart
       FROM wishlist_items w
       LEFT JOIN songs  s  ON w.item_type = 'song'  AND s.id = w.item_id
       LEFT JOIN albums sa ON sa.id = s.album_id
       LEFT JOIN albums a  ON w.item_type = 'album' AND a.id = w.item_id
      WHERE w.user_id = ?
      ORDER BY w.added_at DESC, w.id DESC`,
    [userId],
  );
  return rows.map((r) => ({ ...r, active: !!r.active, in_cart: !!r.in_cart }));
}

async function wishlistResponse(userId) {
  const items = await loadWishlist(userId);
  return { items, count: items.length };
}

router.get('/', wrap(async (req, res) => {
  res.json(await wishlistResponse(req.user.id));
}));

router.post('/', wrap(async (req, res) => {
  const type = requireType(req.body.type);
  const id = parseId(req.body.id);
  if (!id) throw new HttpError(404, 'This item is not available.');
  const table = type === 'song' ? 'songs' : 'albums';
  const [[item]] = await pool.query(`SELECT id, title, is_active FROM ${table} WHERE id = ?`, [id]);
  if (!item || !item.is_active) throw new HttpError(404, 'This item is not available.');
  if (await owns(req.user.id, type, id)) {
    throw new HttpError(409, `You already own "${item.title}". Find it in My Library.`);
  }
  const [dup] = await pool.query(
    'SELECT 1 FROM wishlist_items WHERE user_id = ? AND item_type = ? AND item_id = ?',
    [req.user.id, type, id],
  );
  if (dup.length) throw new HttpError(409, `"${item.title}" is already in your wishlist.`);
  await pool.query('INSERT INTO wishlist_items (user_id, item_type, item_id) VALUES (?,?,?)', [req.user.id, type, id]);
  res.status(201).json({ message: `Saved "${item.title}" to your wishlist.`, ...(await wishlistResponse(req.user.id)) });
}));

router.delete('/:type/:id', wrap(async (req, res) => {
  const type = requireType(req.params.type);
  const id = parseId(req.params.id);
  const [r] = await pool.query(
    'DELETE FROM wishlist_items WHERE user_id = ? AND item_type = ? AND item_id = ?',
    [req.user.id, type, id],
  );
  if (!r.affectedRows) throw new HttpError(404, 'That item is not in your wishlist.');
  res.json({ message: 'Removed from your wishlist.', ...(await wishlistResponse(req.user.id)) });
}));

module.exports = router;
