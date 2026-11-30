const pool = require('../db');

async function ownsSong(userId, songId, conn = pool) {
  const [rows] = await conn.query('SELECT 1 FROM library WHERE user_id = ? AND song_id = ? LIMIT 1', [userId, songId]);
  return rows.length > 0;
}

// An album counts as owned if it was bought, or if every one of its songs is already in the library.
async function ownsAlbum(userId, albumId, conn = pool) {
  const [bought] = await conn.query(
    `SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
      WHERE o.user_id = ? AND oi.item_type = 'album' AND oi.item_id = ? LIMIT 1`, [userId, albumId]);
  if (bought.length) return true;
  const [[r]] = await conn.query(
    `SELECT COUNT(s.id) AS total, COUNT(l.id) AS owned
       FROM songs s LEFT JOIN library l ON l.song_id = s.id AND l.user_id = ?
      WHERE s.album_id = ? AND s.is_active = 1`, [userId, albumId]);
  return r.total > 0 && r.total === r.owned;
}

async function owns(userId, type, id, conn = pool) {
  return type === 'song' ? ownsSong(userId, id, conn) : ownsAlbum(userId, id, conn);
}

module.exports = { ownsSong, ownsAlbum, owns };
