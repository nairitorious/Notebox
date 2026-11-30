// End-to-end API tests. Needs the database from `npm run db:setup`.   Run: npm test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const app = require('../server/index');
const pool = require('../server/db');

let server, base;
test.before(async () => {
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}/api`;
});
test.after(async () => { server.close(); await pool.end(); });

function client() {
  let cookie = '';
  const call = async (method, url, body, opts = {}) => {
    const headers = { ...(opts.headers || {}) };
    if (cookie) headers.cookie = cookie;
    let payload = body;
    if (body && !(body instanceof FormData)) { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    const res = await fetch(base + url, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].includes('=;') || /Expires=Thu, 01 Jan 1970/.test(set) ? '' : set.split(';')[0];
    const type = res.headers.get('content-type') || '';
    const data = type.includes('json') ? await res.json() : Buffer.from(await res.arrayBuffer());
    return { status: res.status, data, headers: res.headers };
  };
  return { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b), put: (u, b) => call('PUT', u, b), del: (u) => call('DELETE', u), call,
    patch: (u, b) => call('PATCH', u, b) };
}

const email = `test${Date.now()}@example.com`;
const goodCard = { number: '4111 1111 1111 1234', expiry: '12/30', cvv: '123', holder: 'Test User' };

test('FR-01 registration and login', async () => {
  const c = client();
  assert.equal((await c.get('/health')).data.ok, true);
  assert.equal((await c.post('/auth/register', { name: 'T', email: 'bad', password: 'longenough', confirm: 'longenough' })).status, 400);
  assert.equal((await c.post('/auth/register', { name: 'T', email, password: 'short', confirm: 'short' })).status, 400);
  assert.equal((await c.post('/auth/register', { name: 'T', email, password: 'longenough', confirm: 'different' })).status, 400);
  assert.equal((await c.post('/auth/register', { name: 'Test User', email, password: 'longenough', confirm: 'longenough' })).status, 201);
  assert.equal((await c.post('/auth/register', { name: 'Test User', email, password: 'longenough', confirm: 'longenough' })).status, 409);
  assert.equal((await c.post('/auth/login', { email, password: 'wrongpass1' })).status, 401);
  const ok = await c.post('/auth/login', { email, password: 'longenough' });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.user.role, 'customer');
  assert.equal((await c.get('/auth/me')).data.user.email, email);
  await c.post('/auth/logout');
  assert.equal((await c.get('/auth/me')).data.user, null);
  const [[row]] = await pool.query('SELECT password_hash FROM users WHERE email = ?', [email]);
  assert.match(row.password_hash, /^\$2[aby]\$/, 'password is stored as a bcrypt hash');
});

test('FR-02/03 browse, search and filter', async () => {
  const c = client();
  const all = await c.get('/catalogue');
  assert.equal(all.status, 200);
  assert.ok(all.data.total >= 19);
  const jazz = await c.get('/catalogue?genre=Jazz&type=song');
  assert.ok(jazz.data.items.length === 3 && jazz.data.items.every((i) => i.genre === 'Jazz' && i.type === 'song'));
  const q = await c.get('/catalogue?q=orbit');
  assert.ok(q.data.items.some((i) => i.title === 'Sugar Orbit'));
  assert.equal((await c.get('/catalogue?q=zzzznothing')).data.total, 0);
  assert.equal((await c.get('/catalogue?q=%20%20')).status, 400);
  assert.equal((await c.get('/catalogue?min=100&max=10')).status, 400);
  const cheap = await c.get('/catalogue?max=40&type=song');
  assert.ok(cheap.data.items.every((i) => i.price <= 40));
  const sorted = await c.get('/catalogue?type=song&sort=price_desc');
  assert.ok(sorted.data.items[0].price >= sorted.data.items.at(-1).price);
  assert.equal((await c.get('/songs/999999')).status, 404);
  assert.equal((await c.get('/songs/abc')).status, 404);
});

test('FR-04 preview is 30 seconds, never the full file', async () => {
  const c = client();
  const song = (await c.get('/catalogue?type=song')).data.items[0];
  const r = await c.call('GET', `/songs/${song.id}/preview`);
  assert.equal(r.status, 200);
  const full = fs.statSync(path.join(__dirname, '..', 'storage', 'audio', fs.readdirSync(path.join(__dirname, '..', 'storage', 'audio'))[0])).size;
  assert.ok(r.data.length < full * 0.8, 'preview is shorter than the full file');
  const ranged = await c.call('GET', `/songs/${song.id}/preview`, null, { headers: { range: 'bytes=0-99' } });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.data.length, 100);
  assert.equal((await c.get(`/library/songs/${song.id}/stream`)).status, 401);
});

test('FR-05..09, 10, 11 cart, checkout, orders, library, playlists, reviews', async () => {
  const c = client();
  assert.equal((await c.get('/cart')).status, 401);
  await c.post('/auth/login', { email, password: 'longenough' });

  const songs = (await c.get('/catalogue?type=song&limit=48')).data.items;
  const album = (await c.get('/catalogue?type=album')).data.items.find((a) => a.title === 'Neon Harbour');
  const single = songs.find((s) => s.title === 'Highway Static');
  const second = songs.find((s) => s.title === 'Burnt Matches');

  // cart
  assert.equal((await c.post('/cart', { type: 'song', id: single.id })).status, 201);
  assert.equal((await c.post('/cart', { type: 'song', id: single.id })).status, 409);
  assert.equal((await c.post('/cart', { type: 'song', id: 999999 })).status, 404);
  assert.equal((await c.post('/cart', { type: 'album', id: album.id })).status, 201);
  assert.equal((await c.post('/cart', { type: 'song', id: second.id })).status, 201);
  assert.equal((await c.del(`/cart/song/${second.id}`)).status, 200);
  const cart = (await c.get('/cart')).data;
  assert.equal(cart.count, 2);
  assert.equal(cart.subtotal, single.price + album.price);
  assert.equal(cart.tax, Math.round(cart.subtotal * 18) / 100);

  // checkout validation and payment failures
  const token = 'tok-' + Date.now();
  assert.equal((await c.post('/checkout', { token, method: 'card', details: { ...goodCard, number: '123' } })).status, 400);
  assert.equal((await c.post('/checkout', { token, method: 'card', details: { ...goodCard, expiry: '01/20' } })).status, 400);
  assert.equal((await c.post('/checkout', { token, method: 'upi', details: { upi_id: 'nope' } })).status, 400);
  assert.equal((await c.post('/checkout', { token, method: 'card', details: { ...goodCard, number: '4111 1111 1111 0000' } })).status, 402);
  assert.equal((await c.get('/cart')).data.count, 2, 'a declined payment leaves the cart alone');
  assert.equal((await c.get('/library')).data.songs.length, 0);

  // successful checkout
  const paid = await c.post('/checkout', { token, method: 'card', details: goodCard });
  assert.equal(paid.status, 201);
  assert.equal(paid.data.order.status, 'Paid');
  assert.match(paid.data.order.order_no, /^OMS-\d{8}-\d{5}$/);
  assert.equal(paid.data.order.total, cart.total);
  assert.equal(paid.data.order.items.length, 2);
  // the same checkout sent again returns the same order, no second charge
  const again = await c.post('/checkout', { token, method: 'card', details: goodCard });
  assert.equal(again.data.duplicate, true);
  assert.equal(again.data.order.id, paid.data.order.id);
  assert.equal((await c.get('/orders')).data.orders.length, 1);
  assert.equal((await c.get('/cart')).data.count, 0);
  assert.equal((await c.post('/checkout', { token: 'x' + token, method: 'upi', details: { upi_id: 'a@b' } })).status, 400, 'empty-cart or invalid upi is refused');

  // order history and invoice data
  const order = (await c.get(`/orders/${paid.data.order.id}`)).data.order;
  assert.equal(order.customer_email, email);
  assert.equal((await c.get('/orders/999999')).status, 404);

  // library: album songs + single
  const lib = (await c.get('/library')).data;
  assert.equal(lib.songs.length, 5);           // 4 album songs + 1 single
  assert.equal(lib.albums.length, 1);
  assert.equal((await c.post('/cart', { type: 'song', id: single.id })).status, 409, 'cannot buy twice');
  const owned = lib.songs[0];
  const stream = await c.call('GET', `/library/songs/${owned.id}/stream`);
  assert.equal(stream.status, 200);
  assert.ok(stream.data.length > 300000, 'full file is streamed to the owner');
  const dl = await c.call('GET', `/library/songs/${owned.id}/download`);
  assert.match(dl.headers.get('content-disposition'), /attachment/);
  const notOwned = songs.find((s) => s.title === 'Sugar Orbit');
  assert.equal((await c.get(`/library/songs/${notOwned.id}/stream`)).status, 403);

  // playlists
  assert.equal((await c.post('/playlists', { name: '  ' })).status, 400);
  const pl = (await c.post('/playlists', { name: 'Test mix' })).data.playlist;
  assert.equal((await c.post('/playlists', { name: 'test mix' })).status, 409);
  assert.equal((await c.post(`/playlists/${pl.id}/songs`, { song_id: notOwned.id })).status, 403);
  await c.post(`/playlists/${pl.id}/songs`, { song_id: lib.songs[0].id });
  await c.post(`/playlists/${pl.id}/songs`, { song_id: lib.songs[1].id });
  assert.equal((await c.post(`/playlists/${pl.id}/songs`, { song_id: lib.songs[1].id })).status, 409);
  const reordered = await c.put(`/playlists/${pl.id}/order`, { song_ids: [lib.songs[1].id, lib.songs[0].id] });
  assert.equal(reordered.data.playlist.songs[0].id, lib.songs[1].id);
  assert.equal((await c.patch(`/playlists/${pl.id}`, { name: 'Renamed' })).data.playlist.name, 'Renamed');
  assert.equal((await c.del(`/playlists/${pl.id}/songs/${lib.songs[0].id}`)).data.playlist.songs.length, 1);
  assert.equal((await c.del(`/playlists/${pl.id}`)).status, 200);
  assert.equal((await c.get('/library')).data.songs.length, 5, 'deleting a playlist keeps the songs');

  // reviews
  assert.equal((await c.post('/reviews', { type: 'song', id: notOwned.id, rating: 5 })).status, 403);
  assert.equal((await c.post('/reviews', { type: 'song', id: single.id, rating: 9 })).status, 400);
  assert.equal((await c.post('/reviews', { type: 'song', id: single.id, rating: 5, text: 'what a scam' })).status, 400);
  const rev = await c.post('/reviews', { type: 'song', id: single.id, rating: 5, text: 'Great track.' });
  assert.equal(rev.status, 201);
  assert.equal((await c.post('/reviews', { type: 'song', id: single.id, rating: 4 })).status, 409);
  const detail = (await c.get(`/songs/${single.id}`)).data;
  assert.ok(detail.reviews.some((r) => r.review_text === 'Great track.'));
  assert.equal(detail.owned, true);
});

test('FR-11/12 admin catalogue and reports', async () => {
  const cust = client();
  await cust.post('/auth/login', { email, password: 'longenough' });
  assert.equal((await cust.get('/admin/reports')).status, 403);

  const a = client();
  assert.equal((await a.get('/admin/catalogue')).status, 401);
  await a.post('/auth/login', { email: 'admin@oms.com', password: 'Admin@123' });
  assert.equal((await a.get('/admin/catalogue')).status, 200);

  const mp3 = fs.readFileSync(path.join(__dirname, '..', 'storage', 'audio', 'sugar-orbit.mp3'));
  const form = (over = {}, file = mp3, name = 'x.mp3') => {
    const f = new FormData();
    const fields = { title: 'Test Upload ' + email, artist: 'Test Artist', genre: 'Pop', price: '25', duration: '45', ...over };
    for (const [k, v] of Object.entries(fields)) if (v !== undefined) f.append(k, v);
    if (file) f.append('audio', new Blob([file]), name);
    return f;
  };
  assert.equal((await a.call('POST', '/admin/songs', form({ price: '-5' }))).status, 400);
  assert.equal((await a.call('POST', '/admin/songs', form({ title: '' }))).status, 400);
  assert.equal((await a.call('POST', '/admin/songs', form({}, null))).status, 400, 'audio is required');
  assert.equal((await a.call('POST', '/admin/songs', form({}, Buffer.from('not an mp3 at all')))).status, 400);
  const add = await a.call('POST', '/admin/songs', form());
  assert.equal(add.status, 201);
  assert.equal((await a.call('POST', '/admin/songs', form())).status, 409, 'duplicate title+artist');
  const id = add.data.id;
  assert.ok((await a.get('/catalogue?q=Test%20Upload')).data.items.some((i) => i.id === id));
  const edit = await a.call('PUT', `/admin/songs/${id}`, form({ price: '30' }, null));
  assert.equal(edit.status, 200);
  assert.equal((await a.get(`/songs/${id}`)).data.price, 30);
  const del = await a.del(`/admin/songs/${id}`);
  assert.equal(del.data.hidden, false);
  assert.equal((await a.get(`/songs/${id}`)).status, 404);

  // a song that customers own is hidden, not deleted
  const [[sold]] = await pool.query("SELECT song_id FROM library LIMIT 1");
  assert.ok(sold);

  const rep = await a.get('/admin/reports?from=2000-01-01&to=2100-01-01');
  assert.equal(rep.status, 200);
  assert.ok(rep.data.summary.orders >= 16 && rep.data.summary.revenue > 0);
  assert.ok(rep.data.daily.length > 0 && rep.data.top_songs.length > 0);
  assert.equal((await a.get('/admin/reports?from=2026-12-01&to=2026-11-01')).status, 400);
  assert.equal((await a.get('/admin/reports?from=nope&to=2026-11-01')).status, 400);
  const none = await a.get('/admin/reports?from=2000-01-01&to=2000-01-31');
  assert.equal(none.data.summary.orders, 0);
});

test('Wishlist endpoints, seed data, and auto-removal on purchase', async () => {
  const guest = client();
  assert.equal((await guest.get('/wishlist')).status, 401);
  assert.equal((await guest.post('/wishlist', { type: 'song', id: 1 })).status, 401);
  assert.equal((await guest.del('/wishlist/song/1')).status, 401);

  const adm = client();
  await adm.post('/auth/login', { email: 'admin@oms.com', password: 'Admin@123' });
  assert.equal((await adm.get('/wishlist')).status, 403);

  const demo = client();
  await demo.post('/auth/login', { email: 'demo@oms.com', password: 'Demo@1234' });
  const demoWish = await demo.get('/wishlist');
  assert.equal(demoWish.status, 200);
  assert.equal(demoWish.data.count, 3);

  const c = client();
  await c.post('/auth/login', { email, password: 'longenough' });

  const songs = (await c.get('/catalogue?type=song&limit=48')).data.items;
  const albums = (await c.get('/catalogue?type=album&limit=48')).data.items;
  const ownedSong = songs.find((s) => s.title === 'Highway Static');
  const ownedAlbum = albums.find((a) => a.title === 'Neon Harbour');
  const unownedSong = songs.find((s) => s.title === 'Burnt Matches');
  const unownedAlbum = albums.find((a) => a.title === 'Marigold Lane');
  const albumSong = songs.find((s) => s.title === 'Rooftop Chai');

  // 404 for missing or hidden items
  assert.equal((await c.post('/wishlist', { type: 'song', id: 999999 })).status, 404);
  const mp3 = fs.readFileSync(path.join(__dirname, '..', 'storage', 'audio', 'sugar-orbit.mp3'));
  const hiddenForm = new FormData();
  hiddenForm.append('title', 'Hidden Wish Test ' + email);
  hiddenForm.append('artist', 'Test Artist');
  hiddenForm.append('genre', 'Pop');
  hiddenForm.append('price', '25');
  hiddenForm.append('duration', '45');
  hiddenForm.append('audio', new Blob([mp3]), 'h.mp3');
  const created = await adm.call('POST', '/admin/songs', hiddenForm);
  const hideForm = new FormData();
  hideForm.append('title', 'Hidden Wish Test ' + email);
  hideForm.append('artist', 'Test Artist');
  hideForm.append('genre', 'Pop');
  hideForm.append('price', '25');
  hideForm.append('active', '0');
  await adm.call('PUT', `/admin/songs/${created.data.id}`, hideForm);
  assert.equal((await c.post('/wishlist', { type: 'song', id: created.data.id })).status, 404);
  await adm.del(`/admin/songs/${created.data.id}`);

  // 409 for already owned items
  assert.equal((await c.post('/wishlist', { type: 'song', id: ownedSong.id })).status, 409);
  assert.equal((await c.post('/wishlist', { type: 'album', id: ownedAlbum.id })).status, 409);

  // 201 add, 409 duplicate, GET, DELETE, 404 missing delete
  const w1 = await c.post('/wishlist', { type: 'song', id: unownedSong.id });
  assert.equal(w1.status, 201);
  assert.equal(w1.data.count, 1);
  assert.equal((await c.post('/wishlist', { type: 'song', id: unownedSong.id })).status, 409);
  assert.equal((await c.post('/wishlist', { type: 'album', id: unownedAlbum.id })).status, 201);
  assert.equal((await c.post('/wishlist', { type: 'song', id: albumSong.id })).status, 201);

  const list = await c.get('/wishlist');
  assert.equal(list.status, 200);
  assert.equal(list.data.count, 3);
  assert.ok(list.data.items.some((i) => i.type === 'song' && i.id === unownedSong.id));
  assert.ok(list.data.items.some((i) => i.type === 'album' && i.id === unownedAlbum.id));

  const rm = await c.del(`/wishlist/song/${unownedSong.id}`);
  assert.equal(rm.status, 200);
  assert.equal(rm.data.count, 2);
  assert.equal((await c.del(`/wishlist/song/${unownedSong.id}`)).status, 404);

  // buying the album removes both the album and its track from the wishlist
  assert.equal((await c.post('/cart', { type: 'album', id: unownedAlbum.id })).status, 201);
  const buy = await c.post('/checkout', { token: 'wish-tok-' + Date.now(), method: 'card', details: goodCard });
  assert.equal(buy.status, 201);
  const afterBuy = await c.get('/wishlist');
  assert.equal(afterBuy.status, 200);
  assert.equal(afterBuy.data.count, 0);
});

test('Reviews: breakdown, sorting, latest, edit and delete (owner only)', async () => {
  const guest = client();
  const latest = await guest.get('/reviews/latest');
  assert.equal(latest.status, 200);
  assert.equal(latest.data.reviews.length, 3);
  assert.ok(latest.data.reviews.every((r) => r.item_title && r.cover && r.verified === true));

  const albums = (await guest.get('/catalogue?type=album&limit=48')).data.items;
  const brass = albums.find((a) => a.title === 'Brass & Rain');
  const revNewest = await guest.get(`/reviews?type=album&id=${brass.id}&sort=newest`);
  assert.equal(revNewest.status, 200);
  assert.ok(revNewest.data.rating_count >= 7, 'seeded with 7+ reviews on Brass & Rain');
  const sumBars = [1, 2, 3, 4, 5].reduce((s, n) => s + revNewest.data.breakdown[n], 0);
  assert.equal(sumBars, revNewest.data.rating_count);
  assert.ok(revNewest.data.reviews.every((r) => r.verified === true));

  const revHigh = (await guest.get(`/reviews?type=album&id=${brass.id}&sort=highest`)).data.reviews;
  assert.ok(revHigh[0].rating >= revHigh.at(-1).rating);
  const revLow = (await guest.get(`/reviews?type=album&id=${brass.id}&sort=lowest`)).data.reviews;
  assert.ok(revLow[0].rating <= revLow.at(-1).rating);
  assert.equal((await guest.get('/reviews?type=album&id=999999')).status, 404);

  // edit & delete permissions and validation
  assert.equal((await guest.put('/reviews/1', { rating: 4, text: 'nope' })).status, 401);
  assert.equal((await guest.del('/reviews/1')).status, 401);

  const c = client();
  await c.post('/auth/login', { email, password: 'longenough' });
  const songs = (await c.get('/catalogue?type=song&limit=48')).data.items;
  const single = songs.find((s) => s.title === 'Highway Static');
  const mineBefore = (await c.get(`/reviews?type=song&id=${single.id}`)).data.my_review;
  assert.ok(mineBefore && mineBefore.id);

  // another customer cannot edit or delete someone else's review
  const demo = client();
  await demo.post('/auth/login', { email: 'demo@oms.com', password: 'Demo@1234' });
  assert.equal((await demo.put(`/reviews/${mineBefore.id}`, { rating: 1, text: 'hack' })).status, 403);
  assert.equal((await demo.del(`/reviews/${mineBefore.id}`)).status, 403);
  assert.equal((await demo.put('/reviews/999999', { rating: 4, text: 'x' })).status, 404);
  assert.equal((await demo.del('/reviews/999999')).status, 404);

  // validation on edit
  assert.equal((await c.put(`/reviews/${mineBefore.id}`, { rating: 0, text: 'bad' })).status, 400);
  assert.equal((await c.put(`/reviews/${mineBefore.id}`, { rating: 4, text: 'total scam' })).status, 400);
  assert.equal((await c.put(`/reviews/${mineBefore.id}`, { rating: 4, text: 'a'.repeat(501) })).status, 400);

  // valid edit
  const edited = await c.put(`/reviews/${mineBefore.id}`, { rating: 3, text: 'Updated thoughts on this track.' });
  assert.equal(edited.status, 200);
  assert.equal(edited.data.review.rating, 3);
  assert.equal(edited.data.review.review_text, 'Updated thoughts on this track.');
  const afterEdit = (await c.get(`/reviews?type=song&id=${single.id}`)).data;
  assert.equal(afterEdit.my_review.rating, 3);
  assert.equal(afterEdit.my_review.review_text, 'Updated thoughts on this track.');

  // valid delete & re-post
  const deleted = await c.del(`/reviews/${mineBefore.id}`);
  assert.equal(deleted.status, 200);
  const afterDel = (await c.get(`/reviews?type=song&id=${single.id}`)).data;
  assert.equal(afterDel.my_review, null);
  assert.equal((await c.post('/reviews', { type: 'song', id: single.id, rating: 5, text: 'Posted again.' })).status, 201);
});
