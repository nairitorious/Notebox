// One audio element shared by the whole site, plus the bar at the bottom of the page.
//   preview mode: /api/songs/:id/preview  - the server only sends the first 30 seconds
//   full mode:    /api/library/songs/:id/stream - only for songs the customer owns
import { h, svg, icon, iconButton, duration, coverUrl, toast } from './ui.js';

const PREVIEW_SECONDS = 30;
const audio = new Audio();
audio.preload = 'none';

let current = null;           // { key, song, mode }
let queue = [];               // songs to play after each other (full mode)
let qIndex = -1;
let seeking = false;

const bar = document.getElementById('player');
const els = {};

function buildBar() {
  els.cover = h('img', { class: 'p-cover', alt: '' });
  els.title = h('strong', { class: 'p-title' });
  els.sub = h('span', { class: 'p-sub' });
  els.mode = h('span', { class: 'p-mode' });
  els.toggle = h('button', { type: 'button', class: 'p-main', 'aria-label': 'Play or pause', onclick: toggle });
  els.prev = iconButton('prev', 'Previous song', () => step(-1));
  els.next = iconButton('next', 'Next song', () => step(1));
  els.range = h('input', { type: 'range', min: 0, max: 1000, value: 0, class: 'p-range', 'aria-label': 'Seek' });
  els.time = h('span', { class: 'p-time' }, '0:00 / 0:00');
  els.range.addEventListener('pointerdown', () => { seeking = true; });
  els.range.addEventListener('pointerup', () => { seeking = false; });
  els.range.addEventListener('input', () => {
    const total = totalSeconds();
    if (total) audio.currentTime = (els.range.value / 1000) * total;
  });
  bar.append(
    els.cover,
    h('div', { class: 'p-info' }, els.title, els.sub, els.mode),
    h('div', { class: 'p-controls' }, els.prev, els.toggle, els.next),
    h('div', { class: 'p-seek' }, els.range, els.time),
    iconButton('close', 'Close player', stop));
}
buildBar();

function totalSeconds() {
  if (!current) return 0;
  if (current.mode === 'preview') return Math.min(PREVIEW_SECONDS, audio.duration || PREVIEW_SECONDS);
  return audio.duration || current.song.duration_sec || 0;
}

function ratio() {
  const t = totalSeconds();
  return t ? Math.min(1, audio.currentTime / t) : 0;
}

function renderBar() {
  if (!current) { bar.hidden = true; document.body.classList.remove('has-player'); els.cover.alt = ''; return; }
  bar.hidden = false;
  document.body.classList.add('has-player');
  const { song, mode } = current;
  els.cover.src = coverUrl(song.cover);
  els.cover.alt = `Cover of ${song.title}`;
  els.title.textContent = song.title;
  els.sub.textContent = song.artist;
  els.mode.textContent = mode === 'preview' ? 'Preview: first 30 seconds' : 'Full track';
  els.toggle.replaceChildren(icon(audio.paused ? 'play' : 'pause', 26));
  els.toggle.setAttribute('aria-label', audio.paused ? 'Play' : 'Pause');
  const multi = mode === 'full' && queue.length > 1;
  els.prev.hidden = !multi;
  els.next.hidden = !multi;
  els.time.textContent = `${duration(audio.currentTime)} / ${duration(totalSeconds())}`;
  if (!seeking) els.range.value = Math.round(ratio() * 1000);
}

// Tells every play button on the page what is happening, so the ring around the cover can move.
function broadcast() {
  const r = ratio();
  document.querySelectorAll('.play[data-key]').forEach((b) => {
    const active = current && b.dataset.key === current.key;
    b.classList.toggle('is-active', !!active);
    b.classList.toggle('is-playing', !!active && !audio.paused);
    b.style.setProperty('--p', active ? r : 0);
    b.setAttribute('aria-label', (active && !audio.paused ? 'Pause ' : (b.dataset.mode === 'preview' ? 'Play 30-second preview of ' : 'Play ')) + b.dataset.title);
  });
  document.querySelectorAll('[data-row-key]').forEach((row) => {
    row.classList.toggle('is-current', !!current && row.dataset.rowKey === 'song:' + current.song.id);
  });
  renderBar();
}

function load(song, mode) {
  current = { key: `${mode}:${song.id}`, song, mode };
  audio.src = mode === 'preview' ? `/api/songs/${song.id}/preview` : `/api/library/songs/${song.id}/stream`;
  audio.currentTime = 0;
  audio.play().catch(() => {});
  broadcast();
}

export function toggle() {
  if (!current) return;
  if (audio.paused) audio.play().catch(() => {}); else audio.pause();
}

export function stop() {
  audio.pause();
  audio.removeAttribute('src');
  audio.load();
  current = null; queue = []; qIndex = -1;
  broadcast();
}

function step(delta) {
  if (!queue.length) return;
  const next = qIndex + delta;
  if (next < 0 || next >= queue.length) { if (delta > 0) stop(); return; }
  qIndex = next;
  load(queue[qIndex], 'full');
}

export function playPreview(song) {
  const key = `preview:${song.id}`;
  if (current && current.key === key) return toggle();
  queue = []; qIndex = -1;
  load(song, 'preview');
}

// songs: array of owned songs; start at `index`. When one ends the next one starts.
export function playFull(songs, index = 0) {
  const song = songs[index];
  if (current && current.key === `full:${song.id}`) return toggle();
  queue = songs; qIndex = index;
  load(song, 'full');
}

audio.addEventListener('timeupdate', () => {
  if (current && current.mode === 'preview' && audio.currentTime >= PREVIEW_SECONDS) {
    audio.pause();
    audio.currentTime = 0;
    broadcast();
    return;
  }
  broadcast();
});
audio.addEventListener('play', broadcast);
audio.addEventListener('pause', broadcast);
audio.addEventListener('loadedmetadata', broadcast);
audio.addEventListener('ended', () => {
  if (current && current.mode === 'full' && qIndex < queue.length - 1) step(1);
  else { audio.currentTime = 0; audio.pause(); broadcast(); }
});
audio.addEventListener('error', () => {
  if (!current) return;
  toast('This track could not be played. Try again or reload the page.', 'error');
  stop();
});

// The round play button used on covers and in track lists.
export function playButton(song, { mode = 'preview', queue: list = null, index = 0 } = {}) {
  const btn = h('button', { type: 'button', class: 'play', 'data-key': `${mode}:${song.id}`, 'data-mode': mode, 'data-title': song.title });
  btn.append(
    svg('svg', { viewBox: '0 0 48 48', class: 'ring', 'aria-hidden': 'true' },
      svg('circle', { cx: 24, cy: 24, r: 21, class: 'ring-bg' }),
      svg('circle', { cx: 24, cy: 24, r: 21, class: 'ring-fg', pathLength: 100, transform: 'rotate(-90 24 24)' })),
    h('span', { class: 'play-i' }, icon('play', 20)),
    h('span', { class: 'pause-i' }, icon('pause', 20)));
  btn.setAttribute('aria-label', (mode === 'preview' ? 'Play 30-second preview of ' : 'Play ') + song.title);
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (mode === 'preview') playPreview(song); else playFull(list || [song], list ? index : 0);
  });
  return btn;
}

export const isPlaying = () => !!current && !audio.paused;
