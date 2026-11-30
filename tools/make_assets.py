#!/usr/bin/env python3
"""Generate the sample catalogue assets for OMS.

Every track is synthesised from scratch with numpy (so it is original and royalty-free) and encoded
to MP3 with ffmpeg. Every cover is drawn with Pillow. Run from the project root:

    python3 tools/make_assets.py
"""
import json, os, re, subprocess, sys, wave, zlib
import numpy as np
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
AUDIO_DIR = os.path.join(ROOT, 'storage', 'audio')
COVER_DIR = os.path.join(ROOT, 'public', 'covers')
SR = 44100
DUR = 45  # seconds per track


def slug(s):
    return re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def midi(n):
    return 440.0 * 2 ** ((n - 69) / 12)


# ----------------------------------------------------------------------------- synthesis
def tone(freq, dur, kind='sine', decay=None):
    n = max(1, int(dur * SR))
    t = np.arange(n) / SR
    ph = 2 * np.pi * freq * t
    if kind == 'sine':
        w = np.sin(ph)
    elif kind == 'tri':
        w = 2 / np.pi * np.arcsin(np.sin(ph))
    elif kind == 'saw':
        w = 2 * ((freq * t) % 1) - 1
    elif kind == 'square':
        w = np.sign(np.sin(ph)) * 0.7
    elif kind == 'pluck':
        w = sum(np.sin(ph * k) / k for k in (1, 2, 3, 4)) * np.exp(-t * 5)
    elif kind == 'piano':
        w = sum(np.sin(ph * k) / (k ** 1.3) * np.exp(-t * (1.5 + 1.2 * k)) for k in range(1, 7))
    elif kind == 'brass':
        pv = ph + 0.25 * np.sin(2 * np.pi * 5.2 * t) * np.minimum(1, t * 3)
        w = sum(np.sin(pv * k) / k for k in range(1, 7)) * 0.6
    elif kind == 'dist':
        w = np.tanh(3.0 * (0.6 * (2 * ((freq * t) % 1) - 1) + 0.4 * np.sign(np.sin(ph))))
    else:
        w = np.sin(ph)
    atk = min(n, int(0.006 * SR)) or 1
    rel = min(n, int(0.04 * SR)) or 1
    env = np.ones(n)
    env[:atk] = np.linspace(0, 1, atk)
    env[-rel:] *= np.linspace(1, 0, rel)
    if decay:
        env *= np.exp(-t * decay)
    return w * env


def pad(freq, dur):
    n = int(dur * SR)
    t = np.arange(n) / SR
    w = (np.sin(2 * np.pi * freq * t) + 0.6 * np.sin(2 * np.pi * freq * 1.005 * t) + 0.4 * np.sin(2 * np.pi * freq * 2 * t))
    env = np.minimum(1, t / (dur * 0.35)) * np.minimum(1, (dur - t) / (dur * 0.35))
    return w * env * 0.5


def kick(len_s=0.25):
    n = int(len_s * SR)
    t = np.arange(n) / SR
    f = 45 + 90 * np.exp(-t * 28)
    return np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-t * 14)


def snare(len_s=0.2, rng=None):
    n = int(len_s * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    return (noise * 0.7 + np.sin(2 * np.pi * 190 * t) * 0.5) * np.exp(-t * 24)


def hat(len_s=0.05, rng=None):
    n = int(len_s * SR)
    t = np.arange(n) / SR
    noise = rng.standard_normal(n)
    noise = np.diff(noise, prepend=0)  # crude high-pass
    return noise * np.exp(-t * 90) * 0.5


def mix_in(buf, start_s, wave_, gain=1.0):
    i = int(start_s * SR)
    if i >= len(buf):
        return
    j = min(len(buf), i + len(wave_))
    buf[i:j] += wave_[: j - i] * gain


MINOR = [0, 2, 3, 5, 7, 8, 10]
MAJOR = [0, 2, 4, 5, 7, 9, 11]
DORIAN = [0, 2, 3, 5, 7, 9, 10]
PENT_MIN = [0, 3, 5, 7, 10]
PENT_MAJ = [0, 2, 4, 7, 9]


def scale_note(root, scale, degree):
    octave, idx = divmod(degree, len(scale))
    return root + scale[idx] + 12 * octave


def melody(buf, rng, root, scale, beat, bars, kind, gain, density=0.6, base_deg=7, swing=0.0, decay=None):
    deg = base_deg
    for bar in range(bars):
        t = bar * 4 * beat
        pos = 0.0
        while pos < 4:
            step = rng.choice([0.5, 0.5, 1.0, 1.0, 1.5, 2.0]) if density < 0.8 else rng.choice([0.25, 0.5, 0.5, 1.0])
            if rng.random() < density:
                deg = int(np.clip(deg + rng.choice([-2, -1, -1, 0, 1, 1, 2]), base_deg - 4, base_deg + 5))
                off = swing * beat * 0.5 if (pos * 2) % 2 == 1 else 0
                mix_in(buf, t + pos * beat + off, tone(midi(scale_note(root, scale, deg)), step * beat * 0.9, kind, decay), gain)
            pos += step


def triad(root, minor=True):
    return [root, root + (3 if minor else 4), root + 7]


def render(song):
    rng = np.random.default_rng(song['seed'])
    bpm, root, style = song['bpm'], song['root'], song['style']
    beat = 60.0 / bpm
    bars = int(np.ceil(DUR / (4 * beat))) + 1
    buf = np.zeros(int((bars * 4 * beat + 3) * SR))
    k, s, h = kick(), snare(rng=rng), hat(rng=rng)

    if style == 'electronic':
        prog = [0, 8, 3, 10]
        for bar in range(bars):
            r = root + prog[bar % 4]
            t0 = bar * 4 * beat
            ch = triad(r + 12, True)
            for b in range(4):
                mix_in(buf, t0 + b * beat, k, 0.9)
                mix_in(buf, t0 + b * beat + beat / 2, h, 0.5)
                mix_in(buf, t0 + b * beat, tone(midi(r), beat * 0.9, 'saw', 3), 0.32)
                mix_in(buf, t0 + b * beat + beat / 2, tone(midi(r), beat * 0.4, 'saw', 6), 0.25)
            for q in range(16):
                n_ = ch[q % 3] + (12 if q % 8 > 3 else 0)
                mix_in(buf, t0 + q * beat / 4, tone(midi(n_ + 12), beat / 4 * 0.9, 'square', 9), 0.14)
            if bar % 2 == 0:
                mix_in(buf, t0 + beat, s, 0.45)
                mix_in(buf, t0 + 3 * beat, s, 0.45)
            for f in ch:
                mix_in(buf, t0, pad(midi(f + 12), 4 * beat), 0.10)
    elif style == 'lofi':
        prog = [(0, [0, 3, 7, 10]), (8, [0, 4, 7, 11]), (3, [0, 4, 7, 11]), (10, [0, 4, 7, 10])]
        for bar in range(bars):
            off, ch = prog[bar % 4]
            t0 = bar * 4 * beat
            for n_ in ch:
                mix_in(buf, t0, tone(midi(root + off + n_ + 12), 4 * beat, 'tri', 0.6), 0.16)
                mix_in(buf, t0 + 2 * beat + beat * 0.5, tone(midi(root + off + n_ + 12), 1.5 * beat, 'tri', 1.2), 0.07)
            mix_in(buf, t0, tone(midi(root + off - 12), 2 * beat, 'sine', 1.5), 0.4)
            mix_in(buf, t0, k, 0.7)
            mix_in(buf, t0 + 2.5 * beat, k, 0.55)
            mix_in(buf, t0 + beat, s, 0.35)
            mix_in(buf, t0 + 3 * beat, s, 0.35)
            for e in range(8):
                mix_in(buf, t0 + e * beat / 2 + (beat * 0.12 if e % 2 else 0), h, 0.22)
        melody(buf, rng, root + 12, PENT_MAJ if root % 2 else PENT_MIN, beat, bars, 'pluck', 0.22, 0.55, 5)
        crackle = (rng.random(len(buf)) > 0.9993) * rng.standard_normal(len(buf)) * 0.25
        buf += crackle
        kern = np.ones(10) / 10  # gentle low-pass for that muffled tape feel
        buf = np.convolve(buf, kern, mode='same')
    elif style == 'jazz':
        prog = [(0, [0, 3, 7, 10]), (5, [0, 4, 7, 10]), (7, [0, 3, 7, 10]), (0, [0, 3, 7, 10])]
        for bar in range(bars):
            off, ch = prog[bar % 4]
            t0 = bar * 4 * beat
            walk = [0, ch[1], ch[2], ch[1] + 2]
            for b in range(4):
                mix_in(buf, t0 + b * beat, tone(midi(root + off - 12 + walk[b]), beat * 0.95, 'tri', 2), 0.5)
                sw = beat * 0.66 if b % 2 == 0 else beat * 0.66
                mix_in(buf, t0 + b * beat, h, 0.4)
                mix_in(buf, t0 + b * beat + sw, h, 0.28)
            for b in (1, 3):
                for n_ in ch:
                    mix_in(buf, t0 + b * beat + 0.02, tone(midi(root + off + n_ + 12), beat * 0.6, 'piano'), 0.12)
            mix_in(buf, t0, k, 0.25)
        melody(buf, rng, root + 12, DORIAN, beat, bars, 'brass', 0.28, 0.7, 6, swing=0.33)
    elif style == 'rock':
        prog = [0, 0, 5, 7]
        for bar in range(bars):
            r = root + prog[bar % 4]
            t0 = bar * 4 * beat
            for e in range(8):
                for n_ in (0, 7, 12):
                    mix_in(buf, t0 + e * beat / 2, tone(midi(r + n_ + 12), beat / 2 * 0.85, 'dist', 4), 0.12)
                mix_in(buf, t0 + e * beat / 2, h, 0.35)
            mix_in(buf, t0, k, 1.0)
            mix_in(buf, t0 + 2 * beat, k, 1.0)
            mix_in(buf, t0 + 2.5 * beat, k, 0.7)
            mix_in(buf, t0 + beat, s, 0.8)
            mix_in(buf, t0 + 3 * beat, s, 0.8)
            mix_in(buf, t0, tone(midi(r - 12), 2 * beat, 'saw', 1.2), 0.3)
        melody(buf, rng, root + 24, PENT_MIN, beat, bars, 'square', 0.12, 0.55, 3, decay=1.5)
    elif style == 'pop':
        prog = [(0, True), (9, True), (5, False), (7, False)]
        for bar in range(bars):
            off, mn = prog[bar % 4]
            t0 = bar * 4 * beat
            ch = triad(root + off + 12, not mn if False else (mn and False))
            ch = [root + off + 12, root + off + 12 + (3 if mn else 4), root + off + 19]
            for b in range(4):
                mix_in(buf, t0 + b * beat, k, 0.8)
                mix_in(buf, t0 + b * beat + beat / 2, h, 0.35)
                for n_ in ch:
                    mix_in(buf, t0 + b * beat + (beat / 2 if b % 2 else 0), tone(midi(n_), beat * 0.45, 'pluck', 4), 0.13)
            mix_in(buf, t0 + beat, s, 0.5)
            mix_in(buf, t0 + 3 * beat, s, 0.5)
            mix_in(buf, t0, tone(midi(root + off - 12), 2 * beat, 'sine', 1), 0.5)
            mix_in(buf, t0 + 2 * beat, tone(midi(root + off - 12), 2 * beat, 'sine', 1), 0.5)
        melody(buf, rng, root + 12, MAJOR, beat, bars, 'tri', 0.3, 0.75, 8, decay=1.2)
    else:  # classical
        prog = [(0, True), (5, True), (7, False), (0, True)]
        for bar in range(bars):
            off, mn = prog[bar % 4]
            t0 = bar * 4 * beat
            ch = [root + off, root + off + (3 if mn else 4), root + off + 7, root + off + 12]
            pattern = [0, 1, 2, 3, 2, 1, 2, 1]
            for e, p_ in enumerate(pattern):
                mix_in(buf, t0 + e * beat / 2, tone(midi(ch[p_]), beat * 1.6, 'piano'), 0.34)
            mix_in(buf, t0, tone(midi(root + off - 12), 4 * beat, 'piano'), 0.3)
        melody(buf, rng, root + 12, MINOR, beat, bars, 'piano', 0.3, 0.5, 8)

    buf = buf[: int(DUR * SR)]
    fade = int(2.5 * SR)
    buf[-fade:] *= np.linspace(1, 0, fade)
    buf[: int(0.01 * SR)] *= np.linspace(0, 1, int(0.01 * SR))
    peak = np.max(np.abs(buf)) or 1
    return buf / peak * 0.85


def encode(buf, path, title, artist, album, genre):
    wav = path + '.wav'
    with wave.open(wav, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR)
        w.writeframes((buf * 32767).astype(np.int16).tobytes())
    cmd = ['ffmpeg', '-y', '-loglevel', 'error', '-i', wav, '-codec:a', 'libmp3lame', '-b:a', '64k', '-ac', '1',
           '-metadata', f'title={title}', '-metadata', f'artist={artist}', '-metadata', f'album={album or "Single"}',
           '-metadata', f'genre={genre}', path]
    subprocess.run(cmd, check=True)
    os.remove(wav)


# ----------------------------------------------------------------------------- covers
def hex2rgb(h):
    h = h.lstrip('#')
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def font(size, bold=True):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',):
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default(size=size)


def wrap(draw, text, fnt, width):
    words, lines, cur = text.split(), [], ''
    for w_ in words:
        trial = (cur + ' ' + w_).strip()
        if draw.textlength(trial, font=fnt) <= width:
            cur = trial
        else:
            lines.append(cur); cur = w_
    lines.append(cur)
    return lines


def cover(path, title, artist, genre, palette, seed):
    S = 600
    rng = np.random.default_rng(seed)
    c0, c1, c2 = [hex2rgb(c) for c in palette]
    img = Image.new('RGB', (S, S), c0)
    px = np.zeros((S, S, 3), dtype=np.float32)
    yy = np.linspace(0, 1, S)[:, None]
    for ch in range(3):
        px[:, :, ch] = c0[ch] * (1 - yy) + c1[ch] * yy * 0.9
    img = Image.fromarray(px.astype(np.uint8))
    lay = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(lay)
    g = genre
    if g == 'Electronic':
        for i in range(9):
            r = 60 + i * 38
            d.ellipse([S * 0.62 - r, S * 0.4 - r, S * 0.62 + r, S * 0.4 + r], outline=c2 + (200 - i * 18,), width=3)
        for i in range(10):
            y = 330 + i * 20
            d.line([0, y, S, y], fill=c1 + (140,), width=max(1, 5 - i // 2))
    elif g == 'Lo-fi':
        d.ellipse([S * 0.28, S * 0.14, S * 0.72, S * 0.58], fill=c2 + (255,))
        for i, col in enumerate((c1, c0)):
            pts = [(0, 420 + i * 70)]
            for x in range(0, S + 40, 40):
                pts.append((x, 400 + i * 70 + 30 * np.sin(x / 70 + i * 2 + rng.random())))
            pts += [(S, S), (0, S)]
            d.polygon(pts, fill=col + (255,))
    elif g == 'Jazz':
        d.pieslice([-120, 60, 420, 600], 180, 360, fill=c2 + (255,))
        for i in range(7):
            d.polygon([(S - 40 - i * 90, 0), (S - i * 90, 0), (S - 260 - i * 90, S), (S - 300 - i * 90, S)], fill=c1 + (110,))
    elif g == 'Rock':
        d.polygon([(S * 0.5, 40), (S * 0.92, S * 0.8), (S * 0.08, S * 0.8)], fill=c1 + (255,))
        d.polygon([(S * 0.5, 150), (S * 0.76, S * 0.74), (S * 0.24, S * 0.74)], fill=c2 + (255,))
        for i in range(6):
            d.rectangle([0, 60 + i * 30, 140 - i * 15, 76 + i * 30], fill=c2 + (210,))
    elif g == 'Pop':
        for _ in range(7):
            x, y, r = rng.integers(60, 540), rng.integers(60, 400), rng.integers(70, 170)
            col = [c1, c2, c0][int(rng.integers(0, 3))]
            d.ellipse([x - r, y - r, x + r, y + r], fill=col + (170,))
    else:  # Classical
        for i in range(5):
            y = 140 + i * 26
            d.line([40, y, S - 40, y], fill=c2 + (230,), width=2)
        d.ellipse([S * 0.58, 120, S * 0.58 + 70, 190], fill=c1 + (255,))
        d.arc([60, 240, 540, 700], 200, 340, fill=c2 + (180,), width=3)
    img = Image.alpha_composite(img.convert('RGBA'), lay)
    # title block
    shade = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for i in range(210):
        sd.line([0, S - i, S, S - i], fill=(0, 0, 0, int(190 * (1 - i / 210))))
    img = Image.alpha_composite(img, shade)
    d2 = ImageDraw.Draw(img)
    ft, fa = font(46), font(24, False)
    lines = wrap(d2, title, ft, S - 80)[:3]
    y = S - 50 - 26 - len(lines) * 52
    for ln in lines:
        d2.text((40, y), ln, font=ft, fill=(255, 255, 255, 255))
        y += 52
    d2.text((40, S - 62), artist, font=fa, fill=(255, 255, 255, 220))
    img.convert('RGB').save(path, 'JPEG', quality=84, optimize=True)


def main():
    os.makedirs(AUDIO_DIR, exist_ok=True)
    os.makedirs(COVER_DIR, exist_ok=True)
    cat = json.load(open(os.path.join(ROOT, 'db', 'catalogue.json')))
    albums = {a['key']: a for a in cat['albums']}
    for a in cat['albums']:
        cover(os.path.join(COVER_DIR, f"album-{a['key']}.jpg"), a['title'], a['artist'], a['genre'], a['palette'], zlib.crc32(a['key'].encode()) % 1000)
        print('cover', a['title'])
    for sg in cat['songs']:
        pal = albums[sg['album']]['palette'] if sg['album'] else sg['palette']
        if not sg['album']:
            cover(os.path.join(COVER_DIR, f"song-{slug(sg['title'])}.jpg"), sg['title'], sg['artist'], sg['genre'], pal, sg['seed'])
        buf = render(sg)
        album_title = albums[sg['album']]['title'] if sg['album'] else None
        encode(buf, os.path.join(AUDIO_DIR, f"{slug(sg['title'])}.mp3"), sg['title'], sg['artist'], album_title, sg['genre'])
        print('track', sg['title'])


if __name__ == '__main__':
    main()
