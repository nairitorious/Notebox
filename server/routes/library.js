const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const pool = require('../db');
const config = require('../config');
const { HttpError, wrap, parseId } = require('../util');
const { requireCustomer, requireLogin } = require('../middleware/auth');
const { ownsSong } = require('../services/ownership');

// My Library (SRS FR-08): every purchased song, plus the albums that were bought.
router.get('/', requireCustomer, wrap(async (req, res) => {
  const [songs] = await pool.query(
    `SELECT s.id, s.title, s.artist, s.genre, s.album_id, a.title AS album_title, s.duration_sec,
            COALESCE(s.cover_file, a.cover_file) AS cover, l.acquired_at
       FROM library l JOIN songs s ON s.id = l.song_id LEFT JOIN albums a ON a.id = s.album_id
      WHERE l.user_id = ? ORDER BY l.acquired_at DESC, s.title`, [req.user.id]);
  const [albums] = await pool.query(
    `SELECT DISTINCT a.id, a.title, a.artist, a.cover_file AS cover
       FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN albums a ON a.id = oi.item_id
      WHERE o.user_id = ? AND oi.item_type = 'album' ORDER BY a.title`, [req.user.id]);
  res.json({ songs, albums });
}));

async function ownedFile(req) {
  const id = parseId(req.params.id);
  const [[song]] = await pool.query('SELECT id, title, artist, audio_file FROM songs WHERE id = ?', [id]);
  if (!id || !song) throw new HttpError(404, 'Song not found.');
  if (req.user.role !== 'admin' && !(await ownsSong(req.user.id, id))) {
    throw new HttpError(403, 'You have not bought this song. Buy it to listen to the full track.');
  }
  const file = path.join(config.audioDir, path.basename(song.audio_file));
  if (!fs.existsSync(file)) throw new HttpError(404, 'The audio file is missing. Contact support.');
  return { song, file };
}

// Full-track streaming for owners. sendFile handles Range requests, so seeking works.
router.get('/songs/:id/stream', requireLogin, wrap(async (req, res) => {
  const { file } = await ownedFile(req);
  res.type('audio/mpeg');
  res.sendFile(file, { headers: { 'Cache-Control': 'private, no-store' } });
}));

router.get('/songs/:id/download', requireLogin, wrap(async (req, res) => {
  const { song, file } = await ownedFile(req);
  const safe = `${song.artist} - ${song.title}`.replace(/[^\w .&'()-]+/g, '_');
  res.download(file, `${safe}.mp3`);
}));

module.exports = router;
