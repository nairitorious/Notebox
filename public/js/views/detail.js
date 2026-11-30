// Song and album pages: preview, buy, listen (if owned), and reviews.
import { h, coverUrl, moneyShort, money, stars, duration, dateTimeFmt, relativeTime, fieldError, clearFieldOnInput, toast, plural } from '../ui.js';
import { get, post, put, del, qs } from '../api.js';
import { playButton, playFull } from '../player.js';
import { addToCart, wishButton } from '../components.js';
import { render } from '../router.js';
import { state, isCustomer } from '../state.js';

function buyBox(type, item) {
  if (state.user && state.user.role === 'admin') {
    return h('p', { class: 'muted' }, 'You are logged in as an administrator, so buying is turned off.');
  }
  if (item.owned) {
    return h('div', { class: 'owned' }, h('span', { class: 'pill ok' }, 'In your library'),
      type === 'song'
        ? [h('button', { class: 'btn', type: 'button', onclick: () => playFull([item]) }, 'Play full song'),
          h('a', { class: 'btn ghost', href: `/api/library/songs/${item.id}/download`, download: '' }, 'Download MP3')]
        : h('a', { class: 'btn ghost', href: '#/library' }, 'Open My Library'));
  }
  if (item.in_cart) {
    return h('div', { class: 'detail-actions' },
      h('span', { class: 'pill' }, 'In your cart'),
      h('a', { class: 'btn', href: '#/cart' }, 'View cart'),
      wishButton(type, item, { label: true }));
  }
  return h('div', { class: 'detail-actions' },
    h('button', { class: 'btn', type: 'button', onclick: async (e) => { if (await addToCart(type, item.id, e.currentTarget)) render(); } },
      `Add to cart  ·  ${moneyShort(item.price)}`),
    wishButton(type, item, { label: true }));
}

function buildReviewForm({ idPrefix, initialRating = 0, initialText = '', submitLabel, onCancel, onSubmit }) {
  const initial = initialText || '';
  const textarea = h('textarea', {
    name: 'text',
    rows: 3,
    maxlength: 500,
    placeholder: 'What did you like?',
    value: initial,
  });
  const counter = h('span', { class: 'char-count muted', 'aria-live': 'polite' }, `${initial.length}/500 characters`);
  const updateCount = () => {
    const len = textarea.value.length;
    counter.textContent = `${len}/500 characters`;
    counter.classList.toggle('near-limit', len >= 450);
  };
  textarea.addEventListener('input', updateCount);

  const form = h('form', { class: 'review-form', novalidate: true },
    h('fieldset', { class: 'rate' }, h('legend', null, 'Your rating'),
      [5, 4, 3, 2, 1].map((n) => [
        h('input', { type: 'radio', name: 'rating', id: `${idPrefix}-${n}`, value: n, checked: n === initialRating }),
        h('label', { for: `${idPrefix}-${n}`, title: `${n} out of 5`, 'aria-label': `${n} out of 5` }, '★')])),
    h('label', { class: 'field' },
      h('span', { class: 'char-row' }, h('span', null, 'Review (optional)'), counter),
      textarea),
    h('div', { class: 'actions' },
      h('button', { class: 'btn', type: 'submit' }, submitLabel),
      onCancel && h('button', { class: 'btn ghost', type: 'button', onclick: onCancel }, 'Cancel')));

  clearFieldOnInput(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldError(form, null, null);
    const rating = form.elements.rating.value;
    if (!rating) return fieldError(form, 'rating', 'Choose a rating from 1 to 5 stars.');
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await onSubmit({ rating: Number(rating), text: textarea.value });
    } catch (err) {
      fieldError(form, err.field, err.message);
      if (!err.field) toast(err.message, 'error');
    } finally {
      btn.disabled = false;
    }
  });
  return form;
}

function ratingSummary(data) {
  const total = Number(data.rating_count) || 0;
  const avgText = total ? Number(data.avg_rating).toFixed(1) : '–';
  const breakdown = data.breakdown || { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

  const bars = [5, 4, 3, 2, 1].map((n) => {
    const count = Number(breakdown[n]) || 0;
    const pct = total ? Math.round((count / total) * 100) : 0;
    return h('div', { class: 'bar-row' },
      h('span', { class: 'bar-label' }, `${n} ★`),
      h('div', { class: 'bar-track', 'aria-hidden': 'true' },
        h('div', { class: 'bar-fill', style: { width: `${pct}%` } })),
      h('span', { class: 'bar-count muted' }, String(count)));
  });

  return h('div', { class: 'rating-summary' },
    h('div', { class: 'rating-score' },
      h('p', { class: 'rating-avg' }, avgText),
      stars(data.avg_rating, 0),
      h('p', { class: 'muted' }, total ? plural(total, 'rating') : 'No ratings yet')),
    h('div', { class: 'rating-bars', 'aria-label': 'Rating breakdown' }, bars));
}

function reviewSection(type, item, initialData, onSummaryChange) {
  const sec = h('section', { class: 'reviews' });
  let data = initialData;
  let sort = 'newest';
  let visible = 5;
  let editing = false;

  async function reload(nextSort = sort) {
    sort = nextSort;
    data = await get('/reviews' + qs({ type, id: item.id, sort }));
    if (onSummaryChange) onSummaryChange(data.avg_rating, data.rating_count);
    draw();
  }

  async function removeMine(reviewId) {
    if (!confirm('Delete your review?')) return;
    try {
      const r = await del(`/reviews/${reviewId}`);
      editing = false;
      toast(r.message);
      await reload();
    } catch (err) {
      toast(err.message, 'error');
    }
  }

  function draw() {
    const kids = [h('h2', null, 'Ratings and reviews'), ratingSummary(data)];

    if (isCustomer()) {
      if (data.my_review) {
        if (editing) {
          kids.push(buildReviewForm({
            idPrefix: `edit-${type}-${item.id}`,
            initialRating: data.my_review.rating,
            initialText: data.my_review.review_text || '',
            submitLabel: 'Save changes',
            onCancel: () => { editing = false; draw(); },
            onSubmit: async ({ rating, text }) => {
              const r = await put(`/reviews/${data.my_review.id}`, { rating, text });
              editing = false;
              toast(r.message);
              await reload();
            },
          }));
        } else {
          kids.push(h('div', { class: 'review-mine panel' },
            h('div', { class: 'review-top' },
              h('strong', null, 'Your review'),
              stars(data.my_review.rating, 0)),
            data.my_review.review_text && h('p', null, data.my_review.review_text),
            h('div', { class: 'actions' },
              h('button', { class: 'btn ghost small', type: 'button', onclick: () => { editing = true; draw(); } }, 'Edit review'),
              h('button', { class: 'btn danger small', type: 'button', onclick: () => removeMine(data.my_review.id) }, 'Delete review'))));
        }
      } else if (item.owned) {
        kids.push(buildReviewForm({
          idPrefix: `new-${type}-${item.id}`,
          submitLabel: 'Post review',
          onSubmit: async ({ rating, text }) => {
            const r = await post('/reviews', { type, id: item.id, rating, text });
            toast(r.message);
            await reload('newest');
          },
        }));
      } else {
        kids.push(h('p', { class: 'muted' }, `Buy this ${type} to rate and review it.`));
      }
    } else if (!state.user) {
      kids.push(h('p', { class: 'muted' }, h('a', { href: '#/login' }, 'Log in'), ' to rate and review music you have bought.'));
    }

    if (!data.reviews.length) {
      kids.push(h('p', { class: 'muted' }, 'No reviews yet.'));
    } else {
      const sortTabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Sort reviews' },
        [['newest', 'Newest'], ['highest', 'Highest'], ['lowest', 'Lowest']].map(([val, label]) =>
          h('button', {
            type: 'button',
            role: 'tab',
            'aria-selected': sort === val ? 'true' : 'false',
            class: sort === val ? 'on' : '',
            onclick: () => { visible = 5; reload(val).catch((e) => toast(e.message, 'error')); },
          }, label)));

      kids.push(h('div', { class: 'review-head' },
        h('h3', null, plural(data.reviews.length, 'review')),
        sortTabs));

      const shown = data.reviews.slice(0, visible);
      kids.push(h('ul', { class: 'review-list' }, shown.map((r) => h('li', null,
        h('div', { class: 'review-top' },
          stars(r.rating, 0),
          h('strong', null, r.user_name),
          r.verified && h('span', { class: 'pill ok' }, 'Verified purchase'),
          h('time', { class: 'muted', datetime: r.created_at, title: dateTimeFmt(r.created_at) }, relativeTime(r.created_at))),
        r.review_text && h('p', null, r.review_text),
        r.is_mine && h('div', { class: 'review-mine-actions' },
          h('button', { class: 'btn ghost small', type: 'button', onclick: () => { editing = true; draw(); sec.querySelector('.review-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 'Edit'),
          h('button', { class: 'btn danger small', type: 'button', onclick: () => removeMine(r.id) }, 'Delete'))))));

      if (data.reviews.length > visible) {
        kids.push(h('button', {
          type: 'button',
          class: 'btn ghost review-more',
          onclick: () => { visible += 5; draw(); },
        }, `Show more (${data.reviews.length - visible} remaining)`));
      }
    }

    sec.replaceChildren(...kids);
  }

  draw();
  return sec;
}

export async function songView({ params }) {
  const [s, rev] = await Promise.all([
    get(`/songs/${params.id}`),
    get('/reviews' + qs({ type: 'song', id: params.id, sort: 'newest' })),
  ]);
  const cover = h('div', { class: 'detail-cover' }, h('img', { src: coverUrl(s.cover), alt: `Cover of ${s.title}` }), playButton(s));
  const starSlot = h('div', { class: 'detail-stars' }, stars(rev.avg_rating, rev.rating_count));
  const updateStars = (avg, count) => starSlot.replaceChildren(stars(avg, count));

  return h('div', { class: 'page detail' },
    h('div', { class: 'detail-top' },
      h('div', null, cover, h('p', { class: 'hint' }, 'Press play for the first 30 seconds.')),
      h('div', { class: 'detail-info' },
        h('h1', null, s.title),
        h('p', { class: 'by' }, h('a', { href: `#/catalogue?artist=${encodeURIComponent(s.artist)}` }, s.artist)),
        h('p', { class: 'meta' },
          h('a', { class: 'chip', href: `#/catalogue?genre=${encodeURIComponent(s.genre)}` }, s.genre),
          s.album_id && h('a', { class: 'chip', href: `#/album/${s.album_id}` }, `Album: ${s.album_title}`),
          s.duration_sec > 0 && h('span', { class: 'muted' }, duration(s.duration_sec))),
        starSlot,
        h('p', { class: 'price' }, h('span', { class: 'sticker big' }, moneyShort(s.price)), h('span', { class: 'muted' }, 'plus GST at checkout')),
        buyBox('song', s))),
    reviewSection('song', s, rev, updateStars));
}

export async function albumView({ params }) {
  const [a, rev] = await Promise.all([
    get(`/albums/${params.id}`),
    get('/reviews' + qs({ type: 'album', id: params.id, sort: 'newest' })),
  ]);
  const songsTotal = a.songs.reduce((t, s) => t + s.price, 0);
  const saving = Math.round((songsTotal - a.price) * 100) / 100;
  const cover = h('div', { class: 'detail-cover' }, h('img', { src: coverUrl(a.cover), alt: `Cover of ${a.title}` }));
  const starSlot = h('div', { class: 'detail-stars' }, stars(rev.avg_rating, rev.rating_count));
  const updateStars = (avg, count) => starSlot.replaceChildren(stars(avg, count));

  const rows = a.songs.map((s, i) => h('li', { class: 'track', 'data-row-key': `song:${s.id}` },
    h('span', { class: 'track-n' }, i + 1),
    a.owned ? playButton(s, { mode: 'full', queue: a.songs, index: i }) : playButton(s),
    h('a', { class: 'track-title', href: `#/song/${s.id}` }, s.title),
    h('span', { class: 'muted track-time' }, duration(s.duration_sec)),
    a.owned
      ? h('a', { class: 'btn ghost small', href: `/api/library/songs/${s.id}/download`, download: '' }, 'Download')
      : h('span', { class: 'track-price' }, moneyShort(s.price))));

  return h('div', { class: 'page detail' },
    h('div', { class: 'detail-top' },
      h('div', null, cover),
      h('div', { class: 'detail-info' },
        h('h1', null, a.title),
        h('p', { class: 'by' }, h('a', { href: `#/catalogue?artist=${encodeURIComponent(a.artist)}` }, a.artist)),
        h('p', { class: 'meta' },
          h('a', { class: 'chip', href: `#/catalogue?genre=${encodeURIComponent(a.genre)}` }, a.genre),
          h('span', { class: 'muted' }, plural(a.songs.length, 'song'))),
        starSlot,
        h('p', { class: 'price' }, h('span', { class: 'sticker big' }, moneyShort(a.price)), h('span', { class: 'muted' }, 'plus GST at checkout'),
          !a.owned && saving > 0 && h('span', { class: 'save' }, `Save ${money(saving)} compared with buying the songs one by one`)),
        buyBox('album', a),
        a.owned && a.songs.length > 0 && h('button', { class: 'btn ghost', type: 'button', onclick: () => playFull(a.songs, 0) }, 'Play whole album'))),
    h('section', null,
      h('h2', null, 'Songs'),
      a.songs.length > 0 && !a.owned && h('p', { class: 'hint' }, 'Press play on any track for a 30-second preview.'),
      a.songs.length ? h('ol', { class: 'tracks' }, rows) : h('p', { class: 'muted' }, 'No songs have been added to this album yet.')),
    reviewSection('album', a, rev, updateStars));
}
