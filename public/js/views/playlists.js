// Playlists (SRS FR-09): built only from songs the customer owns.
import { h, empty, coverUrl, duration, fieldError, clearFieldOnInput, toast, plural, iconButton } from '../ui.js';
import { get, post, patch, put, del } from '../api.js';
import { playButton, playFull } from '../player.js';
import { navigate, render } from '../router.js';

export async function playlistsView() {
  const { playlists } = await get('/playlists');

  const form = h('form', { class: 'inline-form', novalidate: true },
    h('label', { class: 'field inline' }, h('span', null, 'New playlist'),
      h('input', { name: 'name', type: 'text', maxlength: 60, placeholder: 'Name your playlist', autocomplete: 'off' })),
    h('button', { class: 'btn', type: 'submit' }, 'Create playlist'));
  clearFieldOnInput(form);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldError(form, null, null);
    try {
      const r = await post('/playlists', { name: form.elements.name.value });
      toast(`Created "${r.playlist.name}".`);
      navigate(`/playlists/${r.playlist.id}`);
    } catch (err) {
      fieldError(form, err.field, err.message);
      if (!err.field) toast(err.message, 'error');
    }
  });

  const list = playlists.length
    ? h('ul', { class: 'plain-list' }, playlists.map((p) => h('li', null,
      h('a', { href: `#/playlists/${p.id}` }, h('strong', null, p.name)), h('span', { class: 'muted' }, plural(p.song_count, 'song')))))
    : empty('No playlists yet', 'Create one above, then add songs from My Library.');

  return h('div', { class: 'page' }, h('h1', null, 'Playlists'), form, list);
}

export async function playlistView({ params }) {
  const { playlist: p } = await get(`/playlists/${params.id}`);
  const reload = render;

  const move = async (index, delta) => {
    const ids = p.songs.map((s) => s.id);
    const [x] = ids.splice(index, 1);
    ids.splice(index + delta, 0, x);
    try { await put(`/playlists/${p.id}/order`, { song_ids: ids }); toast('Playlist order updated.'); reload(); } catch (e) { toast(e.message, 'error'); }
  };

  const rename = h('form', { class: 'inline-form', novalidate: true },
    h('label', { class: 'field inline' }, h('span', null, 'Playlist name'), h('input', { name: 'name', type: 'text', maxlength: 60, value: p.name })),
    h('button', { class: 'btn ghost', type: 'submit' }, 'Rename'));
  clearFieldOnInput(rename);
  rename.addEventListener('submit', async (e) => {
    e.preventDefault();
    fieldError(rename, null, null);
    try { await patch(`/playlists/${p.id}`, { name: rename.elements.name.value }); toast('Playlist renamed.'); reload(); }
    catch (err) {
      fieldError(rename, err.field, err.message);
      if (!err.field) toast(err.message, 'error');
    }
  });

  const rows = p.songs.map((s, i) => h('li', { class: 'track lib', 'data-row-key': `song:${s.id}` },
    playButton(s, { mode: 'full', queue: p.songs, index: i }),
    h('img', { class: 'track-img', src: coverUrl(s.cover), alt: `Cover of ${s.title}`, loading: 'lazy', decoding: 'async', width: 48, height: 48 }),
    h('div', { class: 'track-main' }, h('a', { class: 'track-title', href: `#/song/${s.id}` }, s.title), h('span', { class: 'muted' }, s.artist)),
    h('span', { class: 'muted track-time' }, duration(s.duration_sec)),
    h('div', { class: 'row-actions' },
      iconButton('arrowup', `Move ${s.title} up`, () => move(i, -1), { disabled: i === 0 }),
      iconButton('arrowdown', `Move ${s.title} down`, () => move(i, 1), { disabled: i === p.songs.length - 1 }),
      iconButton('trash', `Remove ${s.title} from the playlist`, async () => {
        try { await del(`/playlists/${p.id}/songs/${s.id}`); toast('Removed from the playlist.'); reload(); } catch (e) { toast(e.message, 'error'); }
      }))));

  return h('div', { class: 'page' },
    h('p', null, h('a', { href: '#/playlists' }, 'All playlists')),
    h('div', { class: 'page-head' }, h('h1', null, p.name), h('p', { class: 'muted' }, plural(p.songs.length, 'song')),
      p.songs.length > 0 && h('button', { class: 'btn', type: 'button', onclick: () => playFull(p.songs, 0) }, 'Play playlist')),
    p.songs.length
      ? h('ol', { class: 'tracks' }, rows)
      : empty('This playlist is empty', 'Open My Library and use "Add to playlist" on a song.', h('a', { class: 'btn', href: '#/library' }, 'Open My Library')),
    h('section', { class: 'band' }, rename,
      h('button', { class: 'btn danger', type: 'button', onclick: async () => {
        if (!confirm(`Delete the playlist "${p.name}"? The songs stay in your library.`)) return;
        try { const r = await del(`/playlists/${p.id}`); toast(r.message); navigate('/playlists'); } catch (e) { toast(e.message, 'error'); }
      } }, 'Delete playlist')));
}
