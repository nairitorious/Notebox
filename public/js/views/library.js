// My Library (SRS FR-08): everything the customer has bought, with full-length playback and download.
import { h, empty, coverUrl, duration, toast, plural } from '../ui.js';
import { get, post } from '../api.js';
import { playButton, playFull } from '../player.js';
import { tile } from '../components.js';

export default async function library() {
  const [lib, pl] = await Promise.all([get('/library'), get('/playlists')]);
  if (!lib.songs.length) {
    return h('div', { class: 'page' }, h('h1', null, 'My Library'),
      empty('Your library is empty', 'Songs and albums you buy appear here, ready to play or download.', h('a', { class: 'btn', href: '#/catalogue' }, 'Browse the catalogue')));
  }

  const addTo = (song) => {
    if (!pl.playlists.length) return h('a', { class: 'btn ghost small', href: '#/playlists' }, 'Make a playlist');
    const sel = h('select', { 'aria-label': `Add ${song.title} to a playlist`, onchange: async () => {
      const id = sel.value;
      if (!id) return;
      try { await post(`/playlists/${id}/songs`, { song_id: song.id }); toast(`Added "${song.title}" to the playlist.`); }
      catch (e) { toast(e.message, 'error'); }
      sel.value = '';
    } }, h('option', { value: '' }, 'Add to playlist'), pl.playlists.map((p) => h('option', { value: p.id }, p.name)));
    return sel;
  };

  const rows = lib.songs.map((s, i) => h('li', { class: 'track lib', 'data-row-key': `song:${s.id}` },
    playButton(s, { mode: 'full', queue: lib.songs, index: i }),
    h('img', { class: 'track-img', src: coverUrl(s.cover), alt: `Cover of ${s.title}`, loading: 'lazy', decoding: 'async', width: 48, height: 48 }),
    h('div', { class: 'track-main' }, h('a', { class: 'track-title', href: `#/song/${s.id}` }, s.title),
      h('span', { class: 'muted' }, s.artist + (s.album_title ? `  ·  ${s.album_title}` : ''))),
    h('span', { class: 'muted track-time' }, duration(s.duration_sec)),
    addTo(s),
    h('a', { class: 'btn ghost small', href: `/api/library/songs/${s.id}/download`, download: '' }, 'Download')));

  return h('div', { class: 'page' },
    h('div', { class: 'page-head' }, h('h1', null, 'My Library'), h('p', { class: 'muted' }, plural(lib.songs.length, 'song')),
      h('button', { class: 'btn', type: 'button', onclick: () => playFull(lib.songs, 0) }, 'Play all')),
    h('ol', { class: 'tracks' }, rows),
    lib.albums.length > 0 && h('section', { class: 'band' }, h('h2', null, 'Albums you own'),
      h('div', { class: 'grid' }, lib.albums.map((a) => tile({ ...a, type: 'album', owned: true })))));
}
