# Changes

Summary of updates made to Notebox (Online Music Store, OMS):

## 1. Rebrand to Notebox
- Renamed the visible brand to **Notebox** with the tagline **"Curated tracks, built for your library"**.
- Updated the `<title>`, header wordmark and `aria-label` (keeping the yellow/ink disc mark), home hero headline and supporting ownership copy, footer copy, invoice brand header (keeping `Online Music Store (OMS)` underneath), `package.json` description, and `README.md` title.
- Preserved database names, package name, `@oms.com` demo emails, code identifiers, and `OMS-` order number prefixes.

## 2. Customer Wishlist
- Added `wishlist_items` table in `db/schema.sql` and seeded 3 wishlist items for `demo@oms.com` in `db/seed.js`.
- Added customer-only `GET /api/wishlist`, `POST /api/wishlist`, and `DELETE /api/wishlist/:type/:id` endpoints (`server/routes/wishlist.js`), plus automatic removal of purchased items (and tracks of purchased albums) during checkout (`server/routes/orders.js`) and cleanup on admin deletion (`server/routes/admin.js`).
- Added heart toggle buttons on tiles and detail pages (updating instantly without page reload and redirecting guests through login back to the original route), header wishlist count next to the cart icon, and the `#/wishlist` view (`public/js/views/wishlist.js`).
- Added API tests for wishlist endpoints and purchase auto-removal in `tests/api.test.js`.

## 3. Improved Customer Reviews
- Added `GET /api/reviews` (with `newest`/`highest`/`lowest` sorting, 5-star breakdown, and `verified` purchase flag), `GET /api/reviews/latest`, and owner-only `PUT /api/reviews/:id` and `DELETE /api/reviews/:id` endpoints (`server/routes/reviews.js`).
- Seeded 15 verified reviews across 8 users (including 7 on *Brass & Rain*) in `db/seed.js`.
- Updated `public/js/views/detail.js` with a rating summary and 5-bar breakdown, sort tabs, `Verified purchase` badges, relative dates (`public/js/ui.js`), `Show more` pagination after 5 reviews, edit/delete actions for the customer's own review, and a live 500-character counter.
- Added the **"What listeners say"** section showing the 3 latest reviews with item covers and links on `public/js/views/home.js`.
- Added API tests for all new review endpoints in `tests/api.test.js`.

## 4. Visual Polish & Responsive Layout
- Organized colour, spacing, type-scale, and shadow tokens as CSS custom properties in `public/css/style.css` and verified WCAG AA contrast (including `--muted`, `--star`, and player controls).
- Added route-aware skeleton loaders (`skeleton()` in `public/js/ui.js` and `public/js/router.js`).
- Added subtle card hover lift, consistent square cover sizing, `loading="lazy"` on images, always-visible heart/play controls on touch screens, a framed album tracklist with durations and preview buttons, `prefers-reduced-motion` support, and overflow-free responsive layouts tested at `360px`, `768px`, and `1280px`.

## 5. Usability & Accessibility Basics
- Added **Undo** action toasts when removing items from the cart or wishlist (`public/js/ui.js`, `cart.js`, `wishlist.js`, `components.js`).
- Added client-side inline validation messages (cleared on input) and a **Show/Hide password** toggle on login and registration (`public/js/views/auth.js`).
- Added removable active filter chips and a **Clear all** button on `#/catalogue` with URL-persisted sort and filters, plus a clear "no results" state on search.
- Verified keyboard focus styles (including high-contrast yellow focus outlines in `.player` and `.skip`), form field labels, descriptive cover `alt` text across views, and the skip-to-content link.
- Also fixed a MySQL 8 `ONLY_FULL_GROUP_BY` error in `server/routes/admin.js` (`GET /api/admin/reports`) so all tests pass on MySQL 8.
