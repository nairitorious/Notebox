import { h, link, coverUrl, moneyShort, stars, relativeTime } from '../ui.js';
import { get } from '../api.js';
import { grid } from '../components.js';
import { playButton } from '../player.js';

export default async function home() {
  const [songs, albums, genres, latest] = await Promise.all([
    get('/catalogue?type=song&limit=48&sort=newest'),
    get('/catalogue?type=album&limit=6'),
    get('/genres'),
    get('/reviews/latest'),
  ]);

  // one song from each of five genres for the hero strip, so the first thing on the page is music you can play
  const seen = new Set();
  const spotlight = songs.items.filter((s) => (seen.has(s.genre) ? false : seen.add(s.genre))).slice(0, 5);

  const hero = h('section', { class: 'hero' },
    h('div', { class: 'hero-copy' },
      h('h1', null, 'Curated tracks, built for your library.'),
      h('p', null, 'Hear the first 30 seconds of any song, pay once, and it is yours to stream or download whenever you like.'),
      h('div', { class: 'hero-actions' },
        h('a', { class: 'btn', href: '#/catalogue' }, 'Browse the catalogue'),
        h('a', { class: 'btn ghost', href: '#/catalogue?type=album' }, 'See albums'))),
    h('div', { class: 'strip', role: 'list', 'aria-label': 'Try a preview' },
      spotlight.map((s, i) => h('div', { class: 'strip-item', role: 'listitem', style: { '--i': i } },
        h('div', { class: 'strip-cover' },
          h('a', { href: `#/song/${s.id}` }, h('img', { src: coverUrl(s.cover), alt: `Cover of ${s.title}` })),
          playButton(s),
          h('span', { class: 'sticker' }, moneyShort(s.price))),
        h('p', { class: 'strip-title' }, s.title),
        h('p', { class: 'strip-artist' }, s.artist)))));

  return h('div', null,
    hero,
    h('section', { class: 'band' },
      h('h2', null, 'Browse by genre'),
      h('div', { class: 'chips' }, genres.map((g) => link(`#/catalogue?genre=${encodeURIComponent(g)}`, g, 'chip')))),
    h('section', { class: 'band' },
      h('div', { class: 'band-head' }, h('h2', null, 'Newest songs'), link('#/catalogue?type=song', 'All songs', 'more')),
      grid(songs.items.slice(0, 8))),
    h('section', { class: 'band' },
      h('div', { class: 'band-head' }, h('h2', null, 'Albums'), link('#/catalogue?type=album', 'All albums', 'more')),
      grid(albums.items)),
    latest.reviews.length > 0 && h('section', { class: 'band' },
      h('div', { class: 'band-head' }, h('h2', null, 'What listeners say')),
      h('div', { class: 'review-cards' }, latest.reviews.map((r) => {
        const href = `#/${r.item_type}/${r.item_id}`;
        return h('article', { class: 'panel review-card' },
          h('div', { class: 'review-card-top' },
            h('a', { href, class: 'review-card-cover' },
              h('img', { src: coverUrl(r.cover), alt: `Cover of ${r.item_title}`, loading: 'lazy', decoding: 'async', width: 56, height: 56 })),
            h('div', { class: 'review-card-item' },
              h('a', { href, class: 'review-card-title' }, r.item_title),
              h('p', { class: 'muted' }, `${r.item_artist}  ·  ${r.item_type === 'album' ? 'Album' : 'Song'}`))),
          h('div', { class: 'review-card-meta' },
            stars(r.rating, 0),
            r.verified && h('span', { class: 'pill ok' }, 'Verified purchase')),
          r.review_text && h('p', { class: 'review-card-text' }, r.review_text),
          h('p', { class: 'hint review-card-by' }, `${r.user_name}  ·  ${relativeTime(r.created_at)}`));
      }))));
}
