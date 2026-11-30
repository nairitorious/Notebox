const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const config = require('../config');
const { HttpError, wrap, parseId } = require('../util');
const { owns } = require('../services/ownership');

const RATING = (t, alias) =>
  `(SELECT ROUND(AVG(r.rating),1) FROM reviews r WHERE r.item_type='${t}' AND r.item_id=${alias}.id) AS avg_rating,
   (SELECT COUNT(*) FROM reviews r WHERE r.item_type='${t}' AND r.item_id=${alias}.id) AS rating_count`;

const SONG_SELECT = `SELECT 'song' AS type, s.id, s.title, s.artist, s.genre, s.price,
        COALESCE(s.cover_file, a.cover_file) AS cover, s.album_id, a.title AS album_title,
        s.duration_sec, s.created_at, ${RATING('song', 's')}
   FROM songs s LEFT JOIN albums a ON a.id = s.album_id
  WHERE s.is_active = 1`;

const ALBUM_SELECT = `SELECT 'album' AS type, a.id, a.title, a.artist, a.genre, a.price,
        a.cover_file AS cover, NULL AS album_id, NULL AS album_title,
        (SELECT COALESCE(SUM(s.duration_sec),0) FROM songs s WHERE s.album_id = a.id AND s.is_active = 1) AS duration_sec,
        a.created_at, ${RATING('album', 'a')}
   FROM albums a WHERE a.is_active = 1`;

// Browse, search and filter in one call (SRS FR-02, FR-03).
router.get('/catalogue', wrap(async (req, res) => {
  const { type = 'all', genre, artist, sort = 'newest' } = req.query;
  const where = [];
  const params = [];

  if (!['all', 'song', 'album'].includes(type)) throw new HttpError(400, 'Type must be all, song or album.', 'type');

  if ('q' in req.query) {
    const q = String(req.query.q).trim();
    if (!q) throw new HttpError(400, 'Enter a keyword to search.', 'q');
    where.push('(t.title LIKE ? OR t.artist LIKE ? OR t.album_title LIKE ? OR t.genre LIKE ?)');
    const like = `%${q.replace(/[%_\\]/g, '\\$&')}%`;
    params.push(like, like, like, like);
  }
  if (genre) { where.push('t.genre = ?'); params.push(String(genre)); }
  if (artist) { where.push('t.artist = ?'); params.push(String(artist)); }

  const hasMin = req.query.min !== undefined && req.query.min !== '';
  const hasMax = req.query.max !== undefined && req.query.max !== '';
  const min = hasMin ? Number(req.query.min) : null;
  const max = hasMax ? Number(req.query.max) : null;
  if ((hasMin && !(min >= 0)) || (hasMax && !(max >= 0))) throw new HttpError(400, 'Prices must be numbers of 0 or more.', 'min');
  if (hasMin && hasMax && min > max) throw new HttpError(400, 'The lowest price cannot be more than the highest price.', 'min');
  if (hasMin) { where.push('t.price >= ?'); params.push(min); }
  if (hasMax) { where.push('t.price <= ?'); params.push(max); }

  const parts = [];
  if (type !== 'album') parts.push(SONG_SELECT);
  if (type !== 'song') parts.push(ALBUM_SELECT);
  const union = parts.join(' UNION ALL ');
  const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
  const order = { newest: 't.created_at DESC, t.id DESC', price_asc: 't.price ASC, t.title ASC', price_desc: 't.price DESC, t.title ASC', title: 't.title ASC' }[sort] || 't.created_at DESC, t.id DESC';

  const page = Math.max(1, parseInt(req.query.page, 10) || 1);
  const limit = Math.min(48, Math.max(1, parseInt(req.query.limit, 10) || 12));

  const [[{ total }]] = await pool.query(`SELECT COUNT(*) AS total FROM (${union}) t ${whereSql}`, params);
  const [items] = await pool.query(`SELECT t.* FROM (${union}) t ${whereSql} ORDER BY ${order} LIMIT ? OFFSET ?`,
    [...params, limit, (page - 1) * limit]);
  res.json({ items, total, page, pages: Math.max(1, Math.ceil(total / limit)), limit });
}));

router.get('/genres', wrap(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT genre FROM (SELECT genre FROM songs WHERE is_active=1 UNION SELECT genre FROM albums WHERE is_active=1) g ORDER BY genre`);
  res.json(rows.map((r) => r.genre));
}));

router.get('/artists', wrap(async (_req, res) => {
  const [rows] = await pool.query(
    `SELECT artist FROM (SELECT artist FROM songs WHERE is_active=1 UNION SELECT artist FROM albums WHERE is_active=1) g ORDER BY artist`);
  res.json(rows.map((r) => r.artist));
}));

async function reviewsFor(type, id) {
  const [rows] = await pool.query(
    `SELECT r.id, r.rating, r.review_text, r.created_at, u.name AS user_name
       FROM reviews r JOIN users u ON u.id = r.user_id
      WHERE r.item_type = ? AND r.item_id = ? ORDER BY r.created_at DESC, r.id DESC LIMIT 50`, [type, id]);
  return rows;
}

async function userState(req, type, id) {
  if (!req.user || req.user.role !== 'customer') return {};
  const [cart] = await pool.query('SELECT 1 FROM cart_items WHERE user_id=? AND item_type=? AND item_id=?', [req.user.id, type, id]);
  const [mine] = await pool.query('SELECT rating, review_text FROM reviews WHERE user_id=? AND item_type=? AND item_id=?', [req.user.id, type, id]);
  return { owned: await owns(req.user.id, type, id), in_cart: cart.length > 0, my_review: mine[0] || null };
}

router.get('/songs/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [rows] = await pool.query(`${SONG_SELECT} AND s.id = ?`, [id]);
  if (!id || !rows.length) throw new HttpError(404, 'This song is not available.');
  res.json({ ...rows[0], reviews: await reviewsFor('song', id), ...(await userState(req, 'song', id)) });
}));

router.get('/albums/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [rows] = await pool.query(`${ALBUM_SELECT} AND a.id = ?`, [id]);
  if (!id || !rows.length) throw new HttpError(404, 'This album is not available.');
  const [songs] = await pool.query(
    `${SONG_SELECT} AND s.album_id = ? ORDER BY s.id`, [id]);
  res.json({ ...rows[0], songs, reviews: await reviewsFor('album', id), ...(await userState(req, 'album', id)) });
}));

// 30-second preview. The preview is the first part of the song file, cut on the server, so the
// full file is never sent to someone who has not bought it. (SRS FR-04)
router.get('/songs/:id/preview', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [[song]] = await pool.query('SELECT audio_file, duration_sec FROM songs WHERE id = ? AND is_active = 1', [id]);
  if (!song) throw new HttpError(404, 'This song is not available.');
  const file = path.join(config.audioDir, path.basename(song.audio_file));
  let size;
  try { size = fs.statSync(file).size; } catch { throw new HttpError(404, 'The preview file is missing. Try again later.'); }
  const fraction = song.duration_sec > 0 ? Math.min(1, config.previewSeconds / song.duration_sec) : 1;
  const limit = Math.max(1, Math.floor(size * fraction));

  res.set({ 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'public, max-age=3600' });
  let start = 0, end = limit - 1;
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    if (m[1]) { start = parseInt(m[1], 10); if (m[2]) end = Math.min(end, parseInt(m[2], 10)); }
    else { start = Math.max(0, limit - parseInt(m[2], 10)); }
    if (start > end) { res.status(416).set('Content-Range', `bytes */${limit}`); return res.end(); }
    res.status(206).set('Content-Range', `bytes ${start}-${end}/${limit}`);
  }
  res.set('Content-Length', end - start + 1);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file, { start, end }).pipe(res);
}));

module.exports = router;
