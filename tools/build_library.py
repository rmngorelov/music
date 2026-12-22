#!/usr/bin/env python3
"""Builds library.json, the songs the page can find without Claude.

Source: the HookTheory dataset released with Sheet Sage (Donahue, Thickstun and
Liang, 2022), https://github.com/chrisdonahue/sheetsage-data, CC BY-NC-SA 3.0.

    python3 tools/build_library.py path/to/sheetsage-data/hooktheory library.json

Only chords, the beats they change on and the tempo are taken. Melodies are left
out on purpose, and so is everything about the people who contributed them.
What is changed on the way is listed in LIBRARY.md.
"""
import collections
import gzip
import json
import re
import sys
import unicodedata

NOTES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B']
FLAT_KEYS = {5, 10, 3, 8, 1}  # F, Bb, Eb, Ab and Db major are written with flats

# The part everyone recognises first, then what goes well beside it.
FIRST = ['Chorus', 'Pre-Chorus and Chorus', 'Intro and Chorus', 'Verse and Chorus', 'Chorus Lead-Out', 'Instrumental', 'Loop',
         'Theme', 'Intro and Verse', 'Verse', 'Verse and Pre-Chorus', 'Intro', 'Bridge', 'Pre-Chorus', 'Outro', 'Solo', 'Solo 1']
SECOND = ['Verse', 'Intro and Verse', 'Verse and Pre-Chorus', 'Intro', 'Bridge', 'Instrumental']
THIRD = ['Intro']
ROOM = 18  # bars that fit on one printed page with everything else
LETTER = {'Chorus': 'C', 'Pre-Chorus and Chorus': 'C', 'Intro and Chorus': 'C', 'Verse and Chorus': 'C', 'Chorus Lead-Out': 'C', 'Verse': 'V',
          'Intro and Verse': 'V', 'Verse and Pre-Chorus': 'V', 'Intro': 'I', 'Bridge': 'B', 'Pre-Chorus': 'P', 'Outro': 'O'}
NOT_FOR_CHILDREN = re.compile(r'\b(fuck\w*|f\*+k\w*|motherf\w*|shit\w*|bitch\w*|puss(y|ies)|dick|cocks?|cunt\w*|slut\w*|whore\w*|hoes?|nigg\w*|n\*+a\w*|'
                              r'porn\w*|sex|sexy|sexual\w*|rape\w*|cocaine|heroin|orgasm\w*|blowjob|wap|boobs|tits|ass|asshole|anal|suicide|kill yourself)\b', re.I)


def quality(intervals):
    """Down to what a beginner plays: major, minor, suspended or a bare fifth."""
    steps, total = {0}, 0
    for i in intervals:
        total += i
        steps.add(total % 12)
    if 3 in steps and 6 in steps and 7 not in steps:
        return 'dim'
    if 3 in steps:
        return 'm'
    if 4 in steps:
        return ''
    return 'sus4' if 5 in steps else 'sus2' if 2 in steps else '5'


def bars_of(note):
    """[(beat, chord), ...] for each bar, with changes moved onto the beat."""
    beats = note['meters'][0]['beats_per_bar']
    flat = relative_major(note['keys'][0]) in FLAT_KEYS
    changes = {}
    for h in note['harmony']:
        if h['offset'] <= h['onset']:
            continue
        name = NOTES[h['root_pitch_class']]
        if flat:
            name = {'C#': 'Db', 'F#': 'Gb'}.get(name, name)
        changes[int(h['onset'] + 0.5)] = name + quality(h['root_position_intervals'])  # a change just before the beat lands on it
    if not changes:
        return beats, []
    end = max(h['offset'] for h in note['harmony'])
    count = max(int(-(-(end - 0.75) // beats)), max(changes) // beats + 1)
    bars, now = [], None
    for b in range(count):
        bar = []
        for beat in range(beats):
            chord = changes.get(b * beats + beat)
            if chord and chord != now:
                bar.append((beat + 1, chord))
                now = chord
        bars.append(bar)
    while bars and not bars[0]:  # an empty lead-in bar belongs to the singer
        bars.pop(0)
    return beats, settle(bars)


def relative_major(key):
    return (key['tonic_pitch_class'] + (3 if key['scale_degree_intervals'][:2] == [2, 1] else 0)) % 12


def settle(bars):
    """Where a song uses both C and Csus4, a beginner can play plain C for both."""
    used = collections.Counter(chord for bar in bars for _, chord in bar)
    out, now = [], None
    for bar in bars:
        new = []
        for beat, chord in bar:
            root = re.match(r'[A-G][#b]?', chord).group()
            if chord[len(root):] in ('sus2', 'sus4', '5'):
                chord = max((root, root + 'm', chord), key=lambda c: used[c] if c != chord else 0.5)
            if chord != now:
                new.append((beat, chord))
                now = chord
        out.append(new)
    return out


def spelled_out(bars):
    """Every bar says which chord it starts on, so bars can be compared."""
    now, out = None, []
    for bar in bars:
        full = list(bar) if bar and bar[0][0] == 1 else [(1, now)] + list(bar)
        full = [x for i, x in enumerate(full) if x[1] and (i == 0 or x[1] != full[i - 1][1])]
        now = full[-1][1] if full else now
        out.append(tuple(full))
    return out


def shorten(bars):
    """A teacher writes a loop once: finds what repeats, and how many times."""
    bars = spelled_out(bars)
    for size in (2, 4, 8):
        times = 1
        while bars[times * size:(times + 1) * size] == bars[:size]:
            times += 1
        if times > 1 and (size > 2 or times * size >= min(8, len(bars))):
            return bars[:size], min(times, 4)
    return bars[:8 if len(bars) > 12 else 12], 1


def packed(bars):
    text, before = [], None
    for bar in bars:
        words = [(str(b) if b > 1 else '') + c for b, c in bar if not (b == 1 and c == before)]
        before = bar[-1][1] if bar else before
        text.append(' '.join(words))
    return '|'.join(text)


def tempo(entry, raw):
    line = (entry.get('alignment') or {}).get('refined') or (entry.get('alignment') or {}).get('user')
    if line and line['times'][-1] > line['times'][0]:
        bpm = (line['beats'][-1] - line['beats'][0]) / (line['times'][-1] - line['times'][0]) * 60
        if 40 <= bpm <= 220:
            return round(bpm)
    try:
        bpm = float(raw.get('bpm') or 0)
    except ValueError:
        bpm = 0
    return round(bpm) if 40 <= bpm <= 220 else 100


def tidy(text):
    return re.sub(r'\s+', ' ', unicodedata.normalize('NFC', str(text or ''))).strip()


def slug(text):
    text = unicodedata.normalize('NFKD', text).encode('ascii', 'ignore').decode().lower().replace("'", '')
    return re.sub(r'[^a-z0-9]+', '-', text).strip('-')


def main(folder, target):
    clean = json.load(gzip.open(f'{folder}/Hooktheory.json.gz'))
    raw = json.load(gzip.open(f'{folder}/Hooktheory_Raw.json.gz'))
    songs, dropped = collections.defaultdict(list), collections.Counter()
    for key, entry in clean.items():
        note, about = entry['annotations'], raw[key].get('json_api') or {}
        # The raw file also has an isPrivate flag. It is set on songs whose pages are
        # public (Zombie, Let It Go), so it says nothing about the song itself.
        if not note.get('harmony') or not note.get('keys'):
            dropped['no chords'] += 1
        elif len(note['meters']) != 1 or not 2 <= note['meters'][0]['beats_per_bar'] <= 12:
            dropped['changes metre'] += 1
        else:
            title, artist = tidy(about.get('song')), tidy(about.get('artist'))
            if not title or NOT_FOR_CHILDREN.search(f'{title} {artist}'):
                dropped['title'] += 1
                continue
            songs[(slug(artist), slug(title))].append((entry, about, title, artist))
    out = []
    for (artist_slug, title_slug), found in songs.items():
        found.sort(key=lambda f: ('AUDIO_AVAILABLE' not in f[0]['tags'], int(f[1].get('ID') or 0)))
        sections = {}
        for f in found:
            sections.setdefault(f[1].get('section') or '', f)
        parts, chosen = [], None
        for order in (FIRST, SECOND, THIRD):
            for name in order:
                if name not in sections or (chosen and name == chosen[0]):
                    continue
                beats, bars = bars_of(sections[name][0]['annotations'])
                if not bars or (chosen and beats != chosen[1]):
                    continue
                loop, times = shorten(bars)
                text = packed(loop)
                if len({c for bar in loop for _, c in bar}) < (1 if chosen is None else 2) or any(text == p[2] or LETTER.get(name, 'M') == p[0] for p in parts):
                    continue
                if len(parts) == 2 and sum(p[2].count('|') + 1 for p in parts) + len(loop) > ROOM:
                    continue
                parts.append([LETTER.get(name, 'M'), times, text])
                if chosen is None:
                    chosen = (name, beats, sections[name])
                break
        if not chosen:
            dropped['nothing usable'] += 1
            continue
        _, beats, (entry, about, title, artist) = chosen
        row = [title, artist, tempo(entry, about), beats, [x for p in parts for x in p]]
        page = (about.get('artistURL') or '', about.get('songURL') or '')
        if page != (artist_slug, title_slug):
            row.append('/'.join(page))
        out.append((-len(sections), row))
    out.sort(key=lambda r: (r[0], r[1][0].lower(), r[1][1].lower()))  # songs people have worked on most come first
    rows = [r[1] for r in out]
    with open(target, 'w', encoding='utf-8') as f:
        f.write('[\n' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]\n')
    print(f'{len(rows)} songs written; left out: {dict(dropped)}')


if __name__ == '__main__':
    main(*sys.argv[1:3])
