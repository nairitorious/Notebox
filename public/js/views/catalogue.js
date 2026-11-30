// Browse, search and filter (SRS FR-02 and FR-03). Every control writes to the address bar, so the
// back button, bookmarks, refresh and shared links all give the same results.
import { h, empty, pagination, plural, moneyShort } from '../ui.js';
import { get, qs } from '../api.js';
import { grid } from '../components.js';
import { navigate } from '../router.js';

export default async function catalogue({ query }) {
  const q = {
    type: query.type || 'all', genre: query.genre || '', artist: query.artist || '',
    min: query.min || '', max: query.max || '', sort: query.sort || 'newest', page: query.page || '1',
  };
  if ('q' in query && query.q !== '') q.q = query.q;
  const [genres, artists] = await Promise.all([get('/genres'), get('/artists')]);

  let result = null, error = null;
  try {
    result = await get('/catalogue' + qs({ ...q, limit: 12 }));
  } catch (e) { error = e; }

  const apply = (patch) => {
    const next = { ...q, ...patch, page: patch.page || '1' };
    if (next.q === '') delete next.q;
    if (next.type === 'all') delete next.type;
    if (next.sort === 'newest') delete next.sort;
    if (next.page === '1') delete next.page;
    navigate('/catalogue', next);
  };

  const clearAll = () => navigate('/catalogue', {});

  const select = (name, label, options, value) => h('label', { class: 'field inline' },
    h('span', null, label),
    h('select', { name, onchange: (e) => apply({ [name]: e.target.value }) },
      options.map(([v, text]) => h('option', { value: v, selected: v === value }, text))));

  const tabs = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'What to show' },
    [['all', 'Everything'], ['song', 'Songs'], ['album', 'Albums']].map(([v, text]) =>
      h('button', { type: 'button', role: 'tab', 'aria-selected': q.type === v ? 'true' : 'false', class: q.type === v ? 'on' : '', onclick: () => apply({ type: v }) }, text)));

  const min = h('input', { name: 'min', type: 'number', min: 0, step: 1, inputmode: 'numeric', value: q.min, placeholder: '0' });
  const max = h('input', { name: 'max', type: 'number', min: 0, step: 1, inputmode: 'numeric', value: q.max, placeholder: 'Any' });
  const priceForm = h('form', { class: 'price-filter', onsubmit: (e) => { e.preventDefault(); apply({ min: min.value, max: max.value }); } },
    h('label', { class: 'field inline' }, h('span', null, 'Price from'), min),
    h('label', { class: 'field inline' }, h('span', null, 'to'), max),
    h('button', { class: 'btn ghost', type: 'submit' }, 'Apply'));

  const toolbar = h('div', { class: 'toolbar' },
    tabs,
    h('div', { class: 'filters' },
      select('genre', 'Genre', [['', 'All genres'], ...genres.map((g) => [g, g])], q.genre),
      select('artist', 'Artist', [['', 'All artists'], ...artists.map((a) => [a, a])], q.artist),
      priceForm,
      select('sort', 'Sort by', [['newest', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['title', 'Title A to Z']], q.sort)));

  const activeChips = [];
  if ('q' in q) activeChips.push([`Search: “${q.q}”`, () => apply({ q: '' }), `Remove search filter ${q.q}`]);
  if (q.type !== 'all') activeChips.push([`Type: ${q.type === 'song' ? 'Songs' : 'Albums'}`, () => apply({ type: 'all' }), `Remove type filter ${q.type}`]);
  if (q.genre) activeChips.push([`Genre: ${q.genre}`, () => apply({ genre: '' }), `Remove genre filter ${q.genre}`]);
  if (q.artist) activeChips.push([`Artist: ${q.artist}`, () => apply({ artist: '' }), `Remove artist filter ${q.artist}`]);
  if (q.min) activeChips.push([`Min: ${moneyShort(q.min)}`, () => apply({ min: '' }), `Remove minimum price filter`]);
  if (q.max) activeChips.push([`Max: ${moneyShort(q.max)}`, () => apply({ max: '' }), `Remove maximum price filter`]);

  const activeBar = activeChips.length > 0 && h('div', { class: 'active-filters', 'aria-label': 'Active filters' },
    activeChips.map(([label, onRemove, ariaLabel]) => h('button', {
      type: 'button',
      class: 'chip filter-chip',
      'aria-label': ariaLabel,
      onclick: onRemove,
    }, label, h('span', { class: 'chip-x', 'aria-hidden': 'true' }, '×'))),
    h('button', { type: 'button', class: 'btn ghost small', onclick: clearAll }, 'Clear all'));

  const title = 'q' in q ? `Results for “${q.q}”` : q.genre ? q.genre : q.type === 'album' ? 'Albums' : q.type === 'song' ? 'Songs' : 'The catalogue';
  const head = h('div', { class: 'page-head' },
    h('h1', null, title),
    result && h('p', { class: 'muted' }, plural(result.total, 'result')));

  let body;
  if (error) {
    body = h('div', { class: 'notice error', role: 'alert' }, error.message);
  } else if (!result.items.length) {
    body = empty(
      'q' in q ? `No results for “${q.q}”` : 'No matching music found',
      'q' in q
        ? 'Check the spelling, try a shorter keyword, or clear the filters.'
        : 'No songs or albums match these filters. Try clearing one or more filters.',
      h('button', { class: 'btn', type: 'button', onclick: clearAll }, 'Clear all'));
  } else {
    body = h('div', null, grid(result.items), pagination(result.page, result.pages, (p) => apply({ page: String(p) })));
  }
  return h('div', { class: 'page' }, head, toolbar, activeBar, body);
}
