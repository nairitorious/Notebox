const router = require('express').Router();
const pool = require('../db');
const config = require('../config');
const { HttpError, wrap, parseId, requireType } = require('../util');
const { requireCustomer } = require('../middleware/auth');
const { owns } = require('../services/ownership');

const SORT_SQL = {
  newest: 'r.created_at DESC, r.id DESC',
  highest: 'r.rating DESC, r.created_at DESC, r.id DESC',
  lowest: 'r.rating ASC, r.created_at DESC, r.id DESC',
};

const VERIFIED_SQL = `CASE
  WHEN r.item_type = 'song' THEN EXISTS(
    SELECT 1 FROM library l WHERE l.user_id = r.user_id AND l.song_id = r.item_id
  )
  ELSE EXISTS(
    SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
     WHERE o.user_id = r.user_id AND oi.item_type = 'album' AND oi.item_id = r.item_id
  )
END`;

function validateReview(body) {
  const rating = Number(body.rating);
  const text = String(body.text ?? '').trim();
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
    throw new HttpError(400, 'Choose a rating from 1 to 5 stars.', 'rating');
  }
  if (text.length > 500) {
    throw new HttpError(400, 'Keep the review under 500 characters.', 'text');
  }
  const lower = text.toLowerCase();
  const bad = config.prohibitedWords.find((w) => new RegExp(`\\b${w}\\b`).test(lower));
  if (bad) {
    throw new HttpError(400, 'Your review contains a word that is not allowed. Edit it and try again.', 'text');
  }
  return { rating, text };
}

async function aggregates(type, id) {
  const [[agg]] = await pool.query(
    'SELECT ROUND(AVG(rating),1) AS avg_rating, COUNT(*) AS rating_count FROM reviews WHERE item_type = ? AND item_id = ?',
    [type, id],
  );
  return agg;
}

async function breakdownFor(type, id) {
  const [rows] = await pool.query(
    'SELECT rating, COUNT(*) AS count FROM reviews WHERE item_type = ? AND item_id = ? GROUP BY rating',
    [type, id],
  );
  const breakdown = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const r of rows) breakdown[r.rating] = Number(r.count);
  return breakdown;
}

// Latest reviews for the home page ("What listeners say").
router.get('/latest', wrap(async (req, res) => {
  const limit = Math.min(12, Math.max(1, parseInt(req.query.limit, 10) || 3));
  const [rows] = await pool.query(
    `SELECT r.id, r.item_type, r.item_id, r.rating, r.review_text, r.created_at,
            u.name AS user_name,
            COALESCE(s.title, a.title) AS item_title,
            COALESCE(s.artist, a.artist) AS item_artist,
            COALESCE(s.cover_file, sa.cover_file, a.cover_file) AS cover,
            ${VERIFIED_SQL} AS verified
       FROM reviews r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN songs  s  ON r.item_type = 'song'  AND s.id = r.item_id AND s.is_active = 1
       LEFT JOIN albums sa ON sa.id = s.album_id
       LEFT JOIN albums a  ON r.item_type = 'album' AND a.id = r.item_id AND a.is_active = 1
      WHERE (r.item_type = 'song' AND s.id IS NOT NULL)
         OR (r.item_type = 'album' AND a.id IS NOT NULL)
      ORDER BY r.created_at DESC, r.id DESC
      LIMIT ?`,
    [limit],
  );
  res.json({ reviews: rows.map((r) => ({ ...r, verified: !!r.verified })) });
}));

// Sorted reviews + rating breakdown for a song or album.
router.get('/', wrap(async (req, res) => {
  const type = requireType(req.query.type);
  const id = parseId(req.query.id);
  const sort = SORT_SQL[req.query.sort] ? req.query.sort : 'newest';
  if (!id) throw new HttpError(400, 'Choose an item.', 'id');

  const table = type === 'song' ? 'songs' : 'albums';
  const [[item]] = await pool.query(`SELECT id FROM ${table} WHERE id = ?`, [id]);
  if (!item) throw new HttpError(404, 'Item not found.');

  const [agg, breakdown, [rows]] = await Promise.all([
    aggregates(type, id),
    breakdownFor(type, id),
    pool.query(
      `SELECT r.id, r.user_id, r.rating, r.review_text, r.created_at, u.name AS user_name,
              ${VERIFIED_SQL} AS verified
         FROM reviews r JOIN users u ON u.id = r.user_id
        WHERE r.item_type = ? AND r.item_id = ?
        ORDER BY ${SORT_SQL[sort]}`,
      [type, id],
    ),
  ]);

  let myReview = null;
  if (req.user && req.user.role === 'customer') {
    const mine = rows.find((r) => r.user_id === req.user.id);
    if (mine) myReview = { id: mine.id, rating: mine.rating, review_text: mine.review_text };
  }

  res.json({
    ...agg,
    breakdown,
    my_review: myReview,
    reviews: rows.map((r) => ({
      id: r.id,
      rating: r.rating,
      review_text: r.review_text,
      created_at: r.created_at,
      user_name: r.user_name,
      verified: !!r.verified,
      is_mine: !!(req.user && req.user.role === 'customer' && r.user_id === req.user.id),
    })),
  });
}));

// Ratings and reviews (SRS FR-10): only for items the customer owns, one per item.
router.post('/', requireCustomer, wrap(async (req, res) => {
  const type = requireType(req.body.type);
  const id = parseId(req.body.id);
  if (!id) throw new HttpError(400, 'Choose an item to review.');
  const { rating, text } = validateReview(req.body);

  const table = type === 'song' ? 'songs' : 'albums';
  const [[item]] = await pool.query(`SELECT id FROM ${table} WHERE id = ?`, [id]);
  if (!item) throw new HttpError(404, 'Item not found.');
  if (!(await owns(req.user.id, type, id))) throw new HttpError(403, 'Only people who bought this item can review it.');
  try {
    await pool.query(
      'INSERT INTO reviews (user_id, item_type, item_id, rating, review_text) VALUES (?,?,?,?,?)',
      [req.user.id, type, id, rating, text || null],
    );
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'You have already reviewed this item.');
    throw e;
  }
  const agg = await aggregates(type, id);
  res.status(201).json({ message: 'Thanks for your review.', ...agg });
}));

router.put('/:id', requireCustomer, wrap(async (req, res) => {
  const reviewId = parseId(req.params.id);
  if (!reviewId) throw new HttpError(404, 'Review not found.');
  const [[existing]] = await pool.query('SELECT id, user_id, item_type, item_id FROM reviews WHERE id = ?', [reviewId]);
  if (!existing) throw new HttpError(404, 'Review not found.');
  if (existing.user_id !== req.user.id) throw new HttpError(403, 'You can only edit your own review.');
  if (!(await owns(req.user.id, existing.item_type, existing.item_id))) {
    throw new HttpError(403, 'Only people who bought this item can review it.');
  }

  const { rating, text } = validateReview(req.body);
  await pool.query('UPDATE reviews SET rating = ?, review_text = ? WHERE id = ?', [rating, text || null, reviewId]);
  const agg = await aggregates(existing.item_type, existing.item_id);
  res.json({
    message: 'Review updated.',
    review: { id: reviewId, rating, review_text: text || null },
    ...agg,
  });
}));

router.delete('/:id', requireCustomer, wrap(async (req, res) => {
  const reviewId = parseId(req.params.id);
  if (!reviewId) throw new HttpError(404, 'Review not found.');
  const [[existing]] = await pool.query('SELECT id, user_id, item_type, item_id FROM reviews WHERE id = ?', [reviewId]);
  if (!existing) throw new HttpError(404, 'Review not found.');
  if (existing.user_id !== req.user.id) throw new HttpError(403, 'You can only delete your own review.');

  await pool.query('DELETE FROM reviews WHERE id = ? AND user_id = ?', [reviewId, req.user.id]);
  const agg = await aggregates(existing.item_type, existing.item_id);
  res.json({ message: 'Review deleted.', ...agg });
}));

module.exports = router;
