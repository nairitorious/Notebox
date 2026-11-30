const router = require('express').Router();
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const pool = require('../db');
const config = require('../config');
const { HttpError, wrap, parseId, cleanText, parseDate, round2 } = require('../util');
const { requireAdmin } = require('../middleware/auth');

router.use(requireAdmin);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 2 } })
  .fields([{ name: 'audio', maxCount: 1 }, { name: 'cover', maxCount: 1 }]);
const uploadCover = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } })
  .fields([{ name: 'cover', maxCount: 1 }]);

const withUpload = (mw) => (req, res, next) => mw(req, res, (err) => {
  if (!err) return next();
  if (err.code === 'LIMIT_FILE_SIZE') return next(new HttpError(413, 'The file is larger than 20 MB.', err.field));
  if (err.code === 'LIMIT_UNEXPECTED_FILE') return next(new HttpError(400, 'Unexpected file field.', err.field));
  next(err);
});

// ------------------------------------------------------------------ file checks
function isMp3(buf) {
  if (buf.length < 4) return false;
  if (buf.slice(0, 3).toString() === 'ID3') return true;
  return buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0;
}
function imageExt(buf) {
  if (buf.length > 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.length > 8 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  return null;
}
function saveFile(dir, ext, buf) {
  const name = `up-${crypto.randomBytes(8).toString('hex')}.${ext}`;
  fs.writeFileSync(path.join(dir, name), buf);
  return name;
}
function removeFile(dir, name) {
  if (!name || !name.startsWith('up-')) return;       // never delete the seeded sample files
  try { fs.unlinkSync(path.join(dir, path.basename(name))); } catch { /* already gone */ }
}

// ------------------------------------------------------------------ validation
function readPrice(v) {
  const p = Number(v);
  if (v === undefined || v === '' || !Number.isFinite(p) || p <= 0 || p > 99999) throw new HttpError(400, 'Enter a price greater than 0.', 'price');
  return round2(p);
}
function readCommon(body) {
  const title = cleanText(body.title, 150);
  const artist = cleanText(body.artist, 120);
  const genre = cleanText(body.genre, 40);
  if (!title) throw new HttpError(400, 'Enter a title.', 'title');
  if (!artist) throw new HttpError(400, 'Enter the artist.', 'artist');
  if (!genre) throw new HttpError(400, 'Choose or enter a genre.', 'genre');
  return { title, artist, genre, price: readPrice(body.price) };
}
function coverFrom(files) {
  const f = files && files.cover && files.cover[0];
  if (!f) return null;
  const ext = imageExt(f.buffer);
  if (!ext) throw new HttpError(400, 'The cover must be a JPG or PNG image.', 'cover');
  return { ext, buf: f.buffer };
}
function audioFrom(files, required) {
  const f = files && files.audio && files.audio[0];
  if (!f) { if (required) throw new HttpError(400, 'Choose an MP3 file for the song.', 'audio'); return null; }
  if (!isMp3(f.buffer)) throw new HttpError(400, 'The audio must be an MP3 file.', 'audio');
  return { buf: f.buffer };
}
async function checkAlbum(albumId) {
  if (albumId === null) return null;
  const [[a]] = await pool.query('SELECT id FROM albums WHERE id = ?', [albumId]);
  if (!a) throw new HttpError(400, 'That album does not exist.', 'album_id');
  return albumId;
}
const readAlbumId = (v) => (v === undefined || v === '' || v === 'null' ? null : parseId(v) || (() => { throw new HttpError(400, 'Choose a valid album.', 'album_id'); })());
const readDuration = (v) => { const n = parseInt(v, 10); return Number.isFinite(n) && n >= 0 && n < 36000 ? n : 0; };

// ------------------------------------------------------------------ catalogue lists
router.get('/catalogue', wrap(async (_req, res) => {
  const [songs] = await pool.query(
    `SELECT s.id, s.title, s.artist, s.genre, s.price, s.album_id, a.title AS album_title, s.duration_sec, s.is_active,
            COALESCE(s.cover_file, a.cover_file) AS cover, s.cover_file IS NOT NULL AS own_cover
       FROM songs s LEFT JOIN albums a ON a.id = s.album_id ORDER BY s.id DESC`);
  const [albums] = await pool.query(
    `SELECT a.id, a.title, a.artist, a.genre, a.price, a.is_active, a.cover_file AS cover,
            (SELECT COUNT(*) FROM songs s WHERE s.album_id = a.id) AS song_count
       FROM albums a ORDER BY a.id DESC`);
  res.json({ songs, albums });
}));

// ------------------------------------------------------------------ songs
router.post('/songs', withUpload(upload), wrap(async (req, res) => {
  const c = readCommon(req.body);
  const albumId = await checkAlbum(readAlbumId(req.body.album_id));
  const audio = audioFrom(req.files, true);
  const cover = coverFrom(req.files);
  const [dup] = await pool.query('SELECT id FROM songs WHERE title = ? AND artist = ?', [c.title, c.artist]);
  if (dup.length) throw new HttpError(409, 'A song with this title and artist already exists.', 'title');
  const audioName = saveFile(config.audioDir, 'mp3', audio.buf);
  const coverName = cover ? saveFile(config.coverDir, cover.ext, cover.buf) : null;
  const [r] = await pool.query(
    'INSERT INTO songs (title, artist, album_id, genre, price, audio_file, cover_file, duration_sec) VALUES (?,?,?,?,?,?,?,?)',
    [c.title, c.artist, albumId, c.genre, c.price, audioName, coverName, readDuration(req.body.duration)]);
  res.status(201).json({ id: r.insertId, message: `Added "${c.title}" to the catalogue.` });
}));

router.put('/songs/:id', withUpload(upload), wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [[song]] = await pool.query('SELECT * FROM songs WHERE id = ?', [id]);
  if (!id || !song) throw new HttpError(404, 'Song not found.');
  const c = readCommon(req.body);
  const albumId = await checkAlbum(readAlbumId(req.body.album_id));
  const audio = audioFrom(req.files, false);
  const cover = coverFrom(req.files);
  const [dup] = await pool.query('SELECT id FROM songs WHERE title = ? AND artist = ? AND id <> ?', [c.title, c.artist, id]);
  if (dup.length) throw new HttpError(409, 'Another song with this title and artist already exists.', 'title');
  let audioName = song.audio_file, coverName = song.cover_file, duration = song.duration_sec;
  if (audio) { removeFile(config.audioDir, song.audio_file); audioName = saveFile(config.audioDir, 'mp3', audio.buf); duration = readDuration(req.body.duration) || duration; }
  if (cover) { removeFile(config.coverDir, song.cover_file); coverName = saveFile(config.coverDir, cover.ext, cover.buf); }
  const active = req.body.active === undefined ? song.is_active : (req.body.active === '0' || req.body.active === 'false' ? 0 : 1);
  await pool.query(
    'UPDATE songs SET title=?, artist=?, album_id=?, genre=?, price=?, audio_file=?, cover_file=?, duration_sec=?, is_active=? WHERE id=?',
    [c.title, c.artist, albumId, c.genre, c.price, audioName, coverName, duration, active, id]);
  res.json({ message: `Saved changes to "${c.title}".` });
}));

router.delete('/songs/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [[song]] = await pool.query('SELECT * FROM songs WHERE id = ?', [id]);
  if (!id || !song) throw new HttpError(404, 'Song not found.');
  const [[{ sold }]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM library WHERE song_id = ?) + (SELECT COUNT(*) FROM order_items WHERE item_type='song' AND item_id = ?) AS sold`, [id, id]);
  if (sold > 0) {
    // customers own it, so keep the file; just take it off sale
    await pool.query('UPDATE songs SET is_active = 0 WHERE id = ?', [id]);
    await pool.query("DELETE FROM cart_items WHERE item_type='song' AND item_id = ?", [id]);
    return res.json({ hidden: true, message: `"${song.title}" has been bought by customers, so it was taken off sale instead of deleted. They keep their copy.` });
  }
  await pool.query("DELETE FROM cart_items WHERE item_type='song' AND item_id = ?", [id]);
  await pool.query("DELETE FROM wishlist_items WHERE item_type='song' AND item_id = ?", [id]);
  await pool.query('DELETE FROM songs WHERE id = ?', [id]);
  removeFile(config.audioDir, song.audio_file);
  removeFile(config.coverDir, song.cover_file);
  res.json({ hidden: false, message: `Deleted "${song.title}".` });
}));

// ------------------------------------------------------------------ albums
router.post('/albums', withUpload(uploadCover), wrap(async (req, res) => {
  const c = readCommon(req.body);
  const cover = coverFrom(req.files);
  const [dup] = await pool.query('SELECT id FROM albums WHERE title = ? AND artist = ?', [c.title, c.artist]);
  if (dup.length) throw new HttpError(409, 'An album with this title and artist already exists.', 'title');
  const coverName = cover ? saveFile(config.coverDir, cover.ext, cover.buf) : null;
  const [r] = await pool.query('INSERT INTO albums (title, artist, genre, price, cover_file) VALUES (?,?,?,?,?)',
    [c.title, c.artist, c.genre, c.price, coverName]);
  res.status(201).json({ id: r.insertId, message: `Added the album "${c.title}".` });
}));

router.put('/albums/:id', withUpload(uploadCover), wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [[album]] = await pool.query('SELECT * FROM albums WHERE id = ?', [id]);
  if (!id || !album) throw new HttpError(404, 'Album not found.');
  const c = readCommon(req.body);
  const cover = coverFrom(req.files);
  const [dup] = await pool.query('SELECT id FROM albums WHERE title = ? AND artist = ? AND id <> ?', [c.title, c.artist, id]);
  if (dup.length) throw new HttpError(409, 'Another album with this title and artist already exists.', 'title');
  let coverName = album.cover_file;
  if (cover) { removeFile(config.coverDir, album.cover_file); coverName = saveFile(config.coverDir, cover.ext, cover.buf); }
  const active = req.body.active === undefined ? album.is_active : (req.body.active === '0' || req.body.active === 'false' ? 0 : 1);
  await pool.query('UPDATE albums SET title=?, artist=?, genre=?, price=?, cover_file=?, is_active=? WHERE id=?',
    [c.title, c.artist, c.genre, c.price, coverName, active, id]);
  res.json({ message: `Saved changes to "${c.title}".` });
}));

router.delete('/albums/:id', wrap(async (req, res) => {
  const id = parseId(req.params.id);
  const [[album]] = await pool.query('SELECT * FROM albums WHERE id = ?', [id]);
  if (!id || !album) throw new HttpError(404, 'Album not found.');
  const [[{ sold }]] = await pool.query("SELECT COUNT(*) AS sold FROM order_items WHERE item_type='album' AND item_id = ?", [id]);
  await pool.query("DELETE FROM cart_items WHERE item_type='album' AND item_id = ?", [id]);
  if (sold > 0) {
    await pool.query('UPDATE albums SET is_active = 0 WHERE id = ?', [id]);
    return res.json({ hidden: true, message: `"${album.title}" has been bought by customers, so it was taken off sale instead of deleted.` });
  }
  await pool.query("DELETE FROM wishlist_items WHERE item_type='album' AND item_id = ?", [id]);
  await pool.query('DELETE FROM albums WHERE id = ?', [id]);        // its songs stay, as singles
  removeFile(config.coverDir, album.cover_file);
  res.json({ hidden: false, message: `Deleted "${album.title}". Its songs are now singles.` });
}));

// ------------------------------------------------------------------ dashboard + sales reports (SRS FR-12)
router.get('/summary', wrap(async (_req, res) => {
  const [[r]] = await pool.query(
    `SELECT (SELECT COUNT(*) FROM songs WHERE is_active = 1) AS songs,
            (SELECT COUNT(*) FROM albums WHERE is_active = 1) AS albums,
            (SELECT COUNT(*) FROM users WHERE role = 'customer') AS customers,
            (SELECT COUNT(*) FROM orders) AS orders,
            (SELECT COALESCE(SUM(total),0) FROM orders) AS revenue`);
  res.json(r);
}));

function dayStr(d) { return d.toISOString().slice(0, 10); }

router.get('/reports', wrap(async (req, res) => {
  const today = new Date(Date.now() + 5.5 * 3600 * 1000);      // today in India Standard Time
  const monthAgo = new Date(today.getTime() - 29 * 86400000);
  const from = req.query.from ? parseDate(req.query.from, 'From') : dayStr(monthAgo);
  const to = req.query.to ? parseDate(req.query.to, 'To') : dayStr(today);
  if (to < from) throw new HttpError(400, 'The end date must be on or after the start date.', 'to');
  const range = [from + ' 00:00:00', to + ' 23:59:59'];

  const [[summary]] = await pool.query(
    `SELECT COUNT(*) AS orders, COALESCE(SUM(total),0) AS revenue, COALESCE(SUM(subtotal),0) AS net, COALESCE(SUM(tax),0) AS tax,
            COALESCE((SELECT COUNT(*) FROM order_items oi JOIN orders o2 ON o2.id = oi.order_id WHERE o2.created_at BETWEEN ? AND ?),0) AS items
       FROM orders WHERE created_at BETWEEN ? AND ?`, [...range, ...range]);
  const [daily] = await pool.query(
    `SELECT DATE_FORMAT(created_at, '%Y-%m-%d') AS date, COUNT(*) AS orders, SUM(total) AS revenue
       FROM orders WHERE created_at BETWEEN ? AND ? GROUP BY DATE_FORMAT(created_at, '%Y-%m-%d') ORDER BY date`, range);
  const top = (type) => pool.query(
    `SELECT oi.item_id AS id, oi.title, oi.artist, COUNT(*) AS units, SUM(oi.price) AS revenue
       FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE oi.item_type = ? AND o.created_at BETWEEN ? AND ?
      GROUP BY oi.item_id, oi.title, oi.artist ORDER BY units DESC, revenue DESC, oi.title LIMIT 10`, [type, ...range]);
  const [[topSongs], [topAlbums]] = await Promise.all([top('song'), top('album')]);
  res.json({ from, to, summary, daily, top_songs: topSongs, top_albums: topAlbums });
}));

module.exports = router;
