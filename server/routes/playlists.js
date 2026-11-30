const router = require('express').Router();
const pool = require('../db');
const { HttpError, wrap, parseId, cleanText } = require('../util');
const { requireCustomer } = require('../middleware/auth');
const { ownsSong } = require('../services/ownership');

router.use(requireCustomer);

async function mine(req) {
  const id = parseId(req.params.id);
  const [[pl]] = await pool.query('SELECT id, name, created_at FROM playlists WHERE id = ? AND user_id = ?', [id, req.user.id]);
  if (!id || !pl) throw new HttpError(404, 'Playlist not found.');
  return pl;
}

function playlistName(value) {
  const name = cleanText(value, 60);
  if (!name) throw new HttpError(400, 'Enter a playlist name.', 'name');
  return name;
}

async function withSongs(pl) {
  const [songs] = await pool.query(
    `SELECT s.id, s.title, s.artist, s.genre, s.album_id, s.duration_sec, COALESCE(s.cover_file, a.cover_file) AS cover, ps.position
       FROM playlist_songs ps JOIN songs s ON s.id = ps.song_id LEFT JOIN albums a ON a.id = s.album_id
      WHERE ps.playlist_id = ? ORDER BY ps.position`, [pl.id]);
  return { ...pl, songs };
}

router.get('/', wrap(async (req, res) => {
  const [rows] = await pool.query(
    `SELECT p.id, p.name, p.created_at, (SELECT COUNT(*) FROM playlist_songs ps WHERE ps.playlist_id = p.id) AS song_count
       FROM playlists p WHERE p.user_id = ? ORDER BY p.created_at DESC, p.id DESC`, [req.user.id]);
  res.json({ playlists: rows });
}));

router.post('/', wrap(async (req, res) => {
  const name = playlistName(req.body.name);
  try {
    const [r] = await pool.query('INSERT INTO playlists (user_id, name) VALUES (?,?)', [req.user.id, name]);
    res.status(201).json({ playlist: { id: r.insertId, name, song_count: 0 } });
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, `You already have a playlist called "${name}".`, 'name');
    throw e;
  }
}));

router.get('/:id', wrap(async (req, res) => {
  res.json({ playlist: await withSongs(await mine(req)) });
}));

router.patch('/:id', wrap(async (req, res) => {
  const pl = await mine(req);
  const name = playlistName(req.body.name);
  try {
    await pool.query('UPDATE playlists SET name = ? WHERE id = ?', [name, pl.id]);
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, `You already have a playlist called "${name}".`, 'name');
    throw e;
  }
  res.json({ playlist: { ...pl, name } });
}));

router.delete('/:id', wrap(async (req, res) => {
  const pl = await mine(req);
  await pool.query('DELETE FROM playlists WHERE id = ?', [pl.id]);   // songs stay in the library
  res.json({ message: `Deleted the playlist "${pl.name}". Your songs are still in My Library.` });
}));

router.post('/:id/songs', wrap(async (req, res) => {
  const pl = await mine(req);
  const songId = parseId(req.body.song_id);
  if (!songId || !(await ownsSong(req.user.id, songId))) {
    throw new HttpError(403, 'You can only add songs you have bought.');
  }
  const [dup] = await pool.query('SELECT 1 FROM playlist_songs WHERE playlist_id = ? AND song_id = ?', [pl.id, songId]);
  if (dup.length) throw new HttpError(409, 'This song is already in the playlist.');
  const [[{ next }]] = await pool.query('SELECT COALESCE(MAX(position), 0) + 1 AS next FROM playlist_songs WHERE playlist_id = ?', [pl.id]);
  await pool.query('INSERT INTO playlist_songs (playlist_id, song_id, position) VALUES (?,?,?)', [pl.id, songId, next]);
  res.status(201).json({ playlist: await withSongs(pl) });
}));

router.delete('/:id/songs/:songId', wrap(async (req, res) => {
  const pl = await mine(req);
  const [r] = await pool.query('DELETE FROM playlist_songs WHERE playlist_id = ? AND song_id = ?', [pl.id, parseId(req.params.songId)]);
  if (!r.affectedRows) throw new HttpError(404, 'That song is not in this playlist.');
  res.json({ playlist: await withSongs(pl) });
}));

// Reorder: the body lists the song ids in the new order.
router.put('/:id/order', wrap(async (req, res) => {
  const pl = await mine(req);
  const ids = Array.isArray(req.body.song_ids) ? req.body.song_ids.map(Number) : [];
  const [current] = await pool.query('SELECT song_id FROM playlist_songs WHERE playlist_id = ?', [pl.id]);
  const have = current.map((r) => r.song_id).sort((a, b) => a - b).join(',');
  if (ids.slice().sort((a, b) => a - b).join(',') !== have) throw new HttpError(400, 'The new order must list every song in the playlist once.');
  for (let i = 0; i < ids.length; i++) {
    await pool.query('UPDATE playlist_songs SET position = ? WHERE playlist_id = ? AND song_id = ?', [i + 1, pl.id, ids[i]]);
  }
  res.json({ playlist: await withSongs(pl) });
}));

module.exports = router;
