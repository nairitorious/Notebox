// Loads the demo data: users, the sample catalogue, some past orders (so the sales reports are not empty),
// a few reviews and one playlist. Called by db/setup.js.
const bcrypt = require('bcryptjs');
const path = require('path');
const config = require('../server/config');
const catalogue = require('./catalogue.json');

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function rng(seed) {                       // small deterministic generator, so everyone gets the same demo data
  return () => {
    seed |= 0; seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const USERS = [
  { name: 'Store Admin', email: 'admin@oms.com', password: 'Admin@123', role: 'admin' },
  { name: 'Demo Customer', email: 'demo@oms.com', password: 'Demo@1234', role: 'customer' },
  { name: 'Priya Sen', email: 'priya@oms.com', password: 'Priya@1234', role: 'customer' },
  { name: 'Rohan Das', email: 'rohan@oms.com', password: 'Rohan@1234', role: 'customer' },
  { name: 'Ananya Verma', email: 'ananya@oms.com', password: 'Ananya@123', role: 'customer' },
  { name: 'Kabir Mehta', email: 'kabir@oms.com', password: 'Kabir@1234', role: 'customer' },
  { name: 'Meera Iyer', email: 'meera@oms.com', password: 'Meera@1234', role: 'customer' },
  { name: 'Vikram Nair', email: 'vikram@oms.com', password: 'Vikram@123', role: 'customer' },
];

async function seed(pool, log = console.log) {
  // users
  const ids = {};
  for (const u of USERS) {
    const [r] = await pool.query('INSERT INTO users (name, email, password_hash, role) VALUES (?,?,?,?)',
      [u.name, u.email, await bcrypt.hash(u.password, 10), u.role]);
    ids[u.email] = r.insertId;
  }
  log(`  ${USERS.length} users`);

  // catalogue
  const albumId = {};
  for (const a of catalogue.albums) {
    const [r] = await pool.query('INSERT INTO albums (title, artist, genre, price, cover_file) VALUES (?,?,?,?,?)',
      [a.title, a.artist, a.genre, a.price, `album-${a.key}.jpg`]);
    albumId[a.key] = r.insertId;
  }
  const songId = {};
  for (const s of catalogue.songs) {
    const [r] = await pool.query(
      'INSERT INTO songs (title, artist, album_id, genre, price, audio_file, cover_file, duration_sec) VALUES (?,?,?,?,?,?,?,?)',
      [s.title, s.artist, s.album ? albumId[s.album] : null, s.genre, s.price, `${slug(s.title)}.mp3`,
        s.album ? null : `song-${slug(s.title)}.jpg`, 45]);
    songId[s.title] = r.insertId;
  }
  log(`  ${catalogue.albums.length} albums, ${catalogue.songs.length} songs`);

  // past orders
  const items = [
    ...catalogue.albums.map((a) => ({ type: 'album', id: albumId[a.key], title: a.title, artist: a.artist, price: a.price, songs: catalogue.songs.filter((s) => s.album === a.key).map((s) => songId[s.title]) })),
    ...catalogue.songs.map((s) => ({ type: 'song', id: songId[s.title], title: s.title, artist: s.artist, price: s.price, songs: [songId[s.title]] })),
  ];
  const find = (type, title) => items.find((i) => i.type === type && i.title === title);
  const owned = {};

  async function placeOrder(email, picked, hoursAgo, method) {
    const uid = ids[email];
    owned[uid] = owned[uid] || new Set();
    const subtotal = r2(picked.reduce((s, i) => s + i.price, 0));
    const tax = r2((subtotal * config.taxPercent) / 100);
    const token = `seed-${uid}-${hoursAgo}-${picked.map((i) => i.type[0] + i.id).join('')}`;
    const [o] = await pool.query(
      `INSERT INTO orders (client_token, user_id, subtotal, tax_percent, tax, total, payment_method, payment_ref, status, created_at)
       VALUES (?,?,?,?,?,?,?,?, 'Paid', DATE_SUB(NOW(), INTERVAL ? HOUR))`,
      [token, uid, subtotal, config.taxPercent, tax, r2(subtotal + tax), method, 'SIM-SEED' + String(o_n++).padStart(4, '0'), hoursAgo]);
    await pool.query(`UPDATE orders SET order_no = CONCAT('OMS-', DATE_FORMAT(created_at,'%Y%m%d'), '-', LPAD(id,5,'0')) WHERE id = ?`, [o.insertId]);
    for (const it of picked) {
      await pool.query('INSERT INTO order_items (order_id, item_type, item_id, title, artist, price) VALUES (?,?,?,?,?,?)',
        [o.insertId, it.type, it.id, it.title, it.artist, it.price]);
      for (const sid of it.songs) {
        await pool.query('INSERT IGNORE INTO library (user_id, song_id, order_id, acquired_at) VALUES (?,?,?, DATE_SUB(NOW(), INTERVAL ? HOUR))', [uid, sid, o.insertId, hoursAgo]);
        owned[uid].add(sid);
      }
    }
  }
  let o_n = 1;

  // the demo customer owns an album and a single, so My Library, playlists and reviews work straight away
  await placeOrder('demo@oms.com', [find('album', 'Brass & Rain'), find('song', 'Sugar Orbit')], 30, 'upi');

  // curated orders for extra reviewers so every seeded review is a verified purchase
  await placeOrder('priya@oms.com', [find('album', 'Brass & Rain'), find('song', 'Night Ferry'), find('song', 'Highway Static')], 260, 'card');
  await placeOrder('rohan@oms.com', [find('album', 'Brass & Rain'), find('song', 'Night Ferry'), find('song', 'Moonlight Sketch in D')], 210, 'upi');
  await placeOrder('ananya@oms.com', [find('album', 'Brass & Rain'), find('album', 'Marigold Lane'), find('song', 'Sugar Orbit')], 150, 'netbanking');
  await placeOrder('kabir@oms.com', [find('album', 'Brass & Rain'), find('album', 'Neon Harbour'), find('song', 'Paper Planes at Noon')], 96, 'card');
  await placeOrder('meera@oms.com', [find('album', 'Brass & Rain'), find('song', 'Rooftop Chai'), find('song', 'Nocturne in Fog')], 48, 'upi');
  await placeOrder('vikram@oms.com', [find('album', 'Brass & Rain'), find('song', 'Burnt Matches'), find('song', 'Glass Skyline')], 18, 'card');

  const rand = rng(2026);
  const people = ['priya@oms.com', 'rohan@oms.com', 'demo@oms.com'];
  const methods = ['card', 'upi', 'netbanking'];
  let count = 6;
  for (let day = 24; day >= 1; day--) {
    const orders = Math.floor(rand() * 3);                    // 0-2 orders a day
    for (let k = 0; k < orders; k++) {
      const email = people[Math.floor(rand() * 2)];            // priya or rohan
      const uid = ids[email];
      owned[uid] = owned[uid] || new Set();
      const picked = [];
      const n = 1 + Math.floor(rand() * 3);
      for (let t = 0; t < 10 && picked.length < n; t++) {
        const it = items[Math.floor(rand() * items.length)];
        if (it.songs.some((s) => owned[uid].has(s)) || picked.includes(it)) continue;
        if (picked.some((p) => p.songs.some((s) => it.songs.includes(s)))) continue;
        picked.push(it);
      }
      if (!picked.length) continue;
      await placeOrder(email, picked, day * 24 + Math.floor(rand() * 10), methods[Math.floor(rand() * 3)]);
      count++;
    }
  }
  log(`  ${count + 1} past orders`);

  // reviews from people who own the item (15 realistic reviews across items & users, 7 on Brass & Rain for Show more)
  const review = async (email, type, title, rating, text, hoursAgo) => {
    const it = find(type, title);
    await pool.query(
      'INSERT IGNORE INTO reviews (user_id, item_type, item_id, rating, review_text, created_at) VALUES (?,?,?,?,?, DATE_SUB(NOW(), INTERVAL ? HOUR))',
      [ids[email], type, it.id, rating, text, hoursAgo],
    );
  };
  const seededReviews = [
    ['demo@oms.com', 'album', 'Brass & Rain', 5, 'Warm, relaxed and perfect for a rainy evening.', 28],
    ['priya@oms.com', 'album', 'Brass & Rain', 5, 'The horn arrangements feel like a late-night club session. Worth buying the full album.', 190],
    ['rohan@oms.com', 'album', 'Brass & Rain', 4, 'Strong trumpet tone throughout. Blue Hour Walk is an instant favourite.', 140],
    ['ananya@oms.com', 'album', 'Brass & Rain', 5, 'Clean mix and zero filler tracks. Plays smoothly from start to finish.', 92],
    ['kabir@oms.com', 'album', 'Brass & Rain', 3, 'Good atmosphere overall, though I wished there was one faster tempo piece.', 68],
    ['meera@oms.com', 'album', 'Brass & Rain', 4, 'Cozy acoustic jazz that stays mellow without fading into the background.', 22],
    ['vikram@oms.com', 'album', 'Brass & Rain', 2, 'Nicely recorded, just a bit too sleepy for my morning commute.', 6],
    ['demo@oms.com', 'song', 'Sugar Orbit', 4, 'Bright and catchy. The chorus stays with you.', 26],
    ['ananya@oms.com', 'song', 'Sugar Orbit', 5, 'Pure upbeat pop energy. Worth every rupee to keep in my library.', 44],
    ['priya@oms.com', 'song', 'Night Ferry', 5, 'Great driving beat and crisp synth bass.', 120],
    ['rohan@oms.com', 'song', 'Night Ferry', 4, 'Strong opening track for the Neon Harbour record.', 84],
    ['priya@oms.com', 'song', 'Highway Static', 4, 'Loud guitars in the best way. Great energy.', 72],
    ['ananya@oms.com', 'album', 'Marigold Lane', 5, 'Gentle lo-fi beats for studying late without distractions.', 16],
    ['kabir@oms.com', 'album', 'Neon Harbour', 4, 'Midnight electronic synth work with great stereo depth.', 10],
    ['meera@oms.com', 'song', 'Nocturne in Fog', 5, 'Delicate piano phrasing that sounds wonderful on headphones.', 3],
  ];
  for (const r of seededReviews) await review(...r);
  log(`  ${seededReviews.length} reviews, a playlist and 3 wishlist items`);

  // one playlist for the demo customer
  const [pl] = await pool.query('INSERT INTO playlists (user_id, name) VALUES (?, ?)', [ids['demo@oms.com'], 'Rainy evening']);
  let pos = 1;
  for (const t of ['Rain on the Trumpet', 'Blue Hour Walk', 'Late Bus Home']) {
    await pool.query('INSERT INTO playlist_songs (playlist_id, song_id, position) VALUES (?,?,?)', [pl.insertId, songId[t], pos++]);
  }

  // three wishlist items for the demo customer (none owned by demo@oms.com)
  for (const [type, title] of [
    ['album', 'Neon Harbour'],
    ['song', 'Highway Static'],
    ['song', 'Moonlight Sketch in D'],
  ]) {
    const it = find(type, title);
    await pool.query('INSERT INTO wishlist_items (user_id, item_type, item_id) VALUES (?,?,?)', [ids['demo@oms.com'], type, it.id]);
  }
}

module.exports = { seed, USERS };
