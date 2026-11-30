# Notebox (Online Music Store, OMS)

Mini-project prototype for the Online Music Store described in the project SRS. A customer buys a song or album once and keeps it in a personal library. An administrator manages the catalogue and reads sales reports.

- **Front end:** HTML5, CSS3 and vanilla JavaScript (ES modules, no build step)
- **Back end:** Node.js and Express REST API
- **Database:** MySQL 8 (the SQL also runs on MariaDB 10.6+)
- **Payments:** simulated gateway, nothing is charged
- **Sample music:** 16 tracks and 9 covers, synthesised by `tools/make_assets.py`, so they are original and royalty-free

## What is implemented

| SRS requirement | Where to try it |
|---|---|
| FR-01 Registration and login | Sign up / Log in. Passwords are bcrypt-hashed, sessions use an HTTP-only cookie that expires after 2 hours, and roles are enforced on every API route |
| FR-02 Browse by genre, artist and album | Browse, genre chips on the home page, album pages |
| FR-03 Search and filter | Search box, removable active filter chips, sort, price range and URL-persisted filters |
| FR-04 30-second preview | Round play button on any song and album tracklist. The server only ever sends the first 30 seconds |
| FR-05 Cart | Add to cart, remove (with Undo toast), totals with GST |
| FR-06 Checkout and payment | Card, UPI or net banking. A card ending in `0000` is declined, one ending in `9999` times out. Double submits create one order |
| FR-07 Order history and invoices | Orders, then open an order for a printable invoice |
| FR-08 My Library | Stream or download every song you own, including songs from albums |
| FR-09 Playlists | Create, rename, delete, add and remove songs, reorder |
| FR-10 Ratings and reviews | On song and album pages (owners only): 5-star breakdown, sort (Newest/Highest/Lowest), Verified purchase badge, edit/delete with 500-char counter, plus "What listeners say" on Home |
| FR-11 Catalogue management (admin) | Admin, then Catalogue: add, edit, hide or delete songs and albums, with MP3 and cover upload |
| FR-12 Sales reports (admin) | Admin, then Sales reports: revenue by day, top songs and albums, totals for any date range |
| Wishlist | Heart toggle on tiles and detail pages, header heart count, `#/wishlist` grid with Add to cart and Undo remove, automatic removal on purchase |

## Routes

### Front-end hash routes
- `#/` — Home (hero spotlight, genre chips, newest songs, albums, What listeners say)
- `#/catalogue` — Browse, search, removable filter chips and sorting
- `#/song/:id`, `#/album/:id` — Item details, preview player, wishlist toggle, rating breakdown & reviews
- `#/wishlist` — Saved songs and albums (customer)
- `#/cart`, `#/checkout`, `#/orders`, `#/orders/:id` — Cart, checkout and printable invoices (customer)
- `#/library`, `#/playlists`, `#/playlists/:id` — Owned music & playlists (customer)
- `#/login`, `#/register` — Customer/admin sign in & registration
- `#/admin`, `#/admin/catalogue`, `#/admin/reports` — Admin dashboard, catalogue CRUD & sales reports

### Key API routes added
- `GET /api/wishlist`, `POST /api/wishlist`, `DELETE /api/wishlist/:type/:id` — Customer wishlist management
- `GET /api/reviews`, `GET /api/reviews/latest`, `PUT /api/reviews/:id`, `DELETE /api/reviews/:id` — Rating breakdown, sorted reviews, home latest reviews, and owner review edit/delete

## Run it

You need Node.js 18 or newer and MySQL 8 running on your machine.

```bash
npm install
cp .env.example .env        # then edit .env: set DB_ADMIN_USER=root and DB_ADMIN_PASSWORD=<your MySQL root password>
npm run db:setup            # creates the database, tables and demo data
npm start                   # http://localhost:3000
```

`db:setup` uses the admin login only to create the `oms` database and user. If you create them yourself, leave `DB_ADMIN_USER` empty and point `DB_USER`, `DB_PASSWORD` and `DB_NAME` at them. Running `db:setup` again resets all data.

### Demo logins

| Role | Email | Password |
|---|---|---|
| Customer | demo@oms.com | Demo@1234 |
| Administrator | admin@oms.com | Admin@123 |

The demo customer already owns one album and one single, and starts with a playlist and three wishlist items. Past orders and 15 verified reviews are loaded so the catalogue, home page and sales reports have data.

## Tests

```bash
npm test
```

Runs seven end-to-end API tests against the real database. They cover registration and login, search and filters, the 30-second preview limit, the cart, checkout, orders, library, playlists, reviews (including breakdown, sorting, latest, edit and delete), wishlist endpoints and checkout auto-removal, and admin catalogue and reports.

## Project layout

```
server/      Express app: routes/, middleware/, services/ (payment, ownership), config, db
public/      Front end: index.html, css/, js/ (router, api, player, views/)
db/          schema.sql, seed.js, setup.js, catalogue.json
storage/     Audio files (never served directly; streamed only through the API)
tools/       make_assets.py, regenerates the sample music and covers
tests/       API tests
```

## Notes and limits

- Prices are shown before GST. GST (18% by default, set `TAX_PERCENT` in `.env`) is added at checkout.
- Real payment gateways, subscriptions, royalty calculation, DRM, email or SMS notifications and report export are out of scope for this version, as stated in the SRS.

## Deploying

1. Provision a MySQL 8 (or MariaDB 10.6+) database and configure environment variables on your host:
   - `NODE_ENV=production`
   - `JWT_SECRET=<long random string>`
   - `COOKIE_SECURE=true` (when served over HTTPS; also enables `trust proxy` and HSTS)
   - `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, `DB_NAME` (and `DB_SSL=true` if required by your DB host)
2. Run `npm run db:setup` once to create tables and seed data (or load `db/schema.sql` directly if you do not want demo data), then leave `DB_ADMIN_USER` / `DB_ADMIN_PASSWORD` unset.
3. Attach persistent storage for `storage/audio/` and `public/covers/` if using admin uploads on an ephemeral container host.
4. Point the platform health check at `GET /api/health` and start with `npm start`.
