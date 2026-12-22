/* The music rules: reads a tab written as text, turns chord names into beginner
   shapes, and catches mistakes. There is no page code in here, so the tests can
   run it on its own.

   HOW A TAB IS WRITTEN
   A song has parts, a part has bars, and a bar is one line of text:
       "1:Em 2:Em 3:C 4&:C"            chords, by beat
       "1:5/7 2&:5/7 3:5/10=G"         single notes, string/fret (=note name)
       "1:6/3+5/5 3:x"                 several strings at once; x is a muted hit
   Strings are numbered the way guitarists do it: 6 is the thick low E and 1 is
   the thin high E. "E5@5" pins a chord's root to string 5. */
const Music = (() => {
  const OPEN = { 6: 40, 5: 45, 4: 50, 3: 55, 2: 59, 1: 64 }; // MIDI note of each open string
  const STRING_NAMES = { 6: 'low E', 5: 'A', 4: 'D', 3: 'G', 2: 'B', 1: 'high E' };
  const LETTERS = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const NOTE_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  const MAX_FRET = 17;
  const MODES = ['finger', 'power', 'open'];

  // Open chords a beginner meets first: frets then fingers, thick string to thin.
  const OPEN_CHORDS = {
    E: ['022100', '023100'], Em: ['022000', '023000'], Esus4: ['022200', '023400'], E7: ['020100', '020100'], Em7: ['020000', '020000'],
    A: ['x02220', 'x01230'], Am: ['x02210', 'x02310'], A7: ['x02020', 'x02030'], Am7: ['x02010', 'x02010'],
    A7sus4: ['x02030', 'x01030'], Asus2: ['x02200', 'x01200'], Asus4: ['x02230', 'x01240'],
    D: ['xx0232', 'xx0132'], Dm: ['xx0231', 'xx0231'], D7: ['xx0212', 'xx0213'], Dm7: ['xx0211', 'xx0211'],
    Dsus2: ['xx0230', 'xx0130'], Dsus4: ['xx0233', 'xx0134'],
    G: ['320003', '210003'], G7: ['320001', '320001'],
    C: ['x32010', 'x32010'], C7: ['x32310', 'x32410'], Cadd9: ['x32030', 'x21030'], Cmaj7: ['x32000', 'x32000'],
    F: ['xx3211', 'xx3211'], Fmaj7: ['xx3210', 'xx3210'],
    B7: ['x21202', 'x21304'], Bm: ['xx4432', 'xx3421'], 'F#m': ['xx4222', 'xx3111'],
  };

  const mod12 = (n) => ((n % 12) + 12) % 12;
  const pitch = (s, f) => OPEN[s] + f;

  /** 'Bb' -> 10. Returns null when it is not a note name. */
  function pitchClass(name) {
    const m = /^([A-Ga-g])([#b♯♭]?)$/.exec(String(name).trim());
    if (!m) return null;
    const bend = m[2] === '#' || m[2] === '♯' ? 1 : m[2] ? -1 : 0;
    return mod12(LETTERS[m[1].toUpperCase()] + bend);
  }

  /** 'F#m7/E' -> {name, root, pc, quality, pin}. Null when it is not a chord. */
  function parseChord(text) {
    const t = String(text).trim().replace(/♯/g, '#').replace(/♭/g, 'b');
    const m = /^([A-G][#b]?)((?:5|m(?!a)|min|maj|M|dim|aug|sus|add|no|[0-9]|[+°ø()#b-])*)(\/[A-G][#b]?)?(?:@([56]))?$/.exec(t);
    if (!m) return null;
    const quality = m[2].replace(/^(min|-)/, 'm').replace(/^(maj|M)$/, '');
    return {
      name: m[1] + quality + (m[3] || ''), root: m[1], pc: pitchClass(m[1]),
      quality, bass: m[3] || '', pin: m[4] ? Number(m[4]) : null,
    };
  }

  /** '6/3=G+5/5' -> [{s, f, wrong}]. `wrong` marks a fret whose claimed note name does not match. */
  function parseNotes(text) {
    const notes = [];
    for (const piece of String(text).split('+')) {
      const m = /^([1-6])\/(\d{1,2})(?:=([A-Ga-g][#b♯♭]?)\d?)?$/.exec(piece.trim());
      if (!m) return null;
      const s = Number(m[1]);
      const f = Number(m[2]);
      if (f > MAX_FRET || notes.some((n) => n.s === s)) return null;
      const note = { s, f };
      if (m[3] && pitchClass(m[3]) !== mod12(pitch(s, f))) note.wrong = m[3];
      notes.push(note);
    }
    return notes.length ? notes.sort((a, b) => b.s - a.s) : null;
  }

  const STRAIGHT = { '': 0, e: 0.25, '&': 0.5, a: 0.75 };
  const TRIPLET = { '': 0, '&': 1 / 3, a: 2 / 3 };

  /** Reads one bar. Anything it can't make sense of goes in `errors` instead of being guessed at. */
  function parseBar(text, beats = 4, feel = 'straight') {
    const subs = feel === 'triplet' ? TRIPLET : STRAIGHT;
    const hits = [];
    const errors = [];
    for (const token of String(text ?? '').trim().split(/\s+/).filter(Boolean)) {
      const m = /^(\d{1,2})([e&+a]?):(.+)$/.exec(token);
      const beat = m ? Number(m[1]) : 0;
      const sub = m ? m[2].replace('+', '&') : '';
      if (!m || beat < 1 || beat > beats || !(sub in subs)) { errors.push(token); continue; }
      const hit = { beat, sub, at: beat - 1 + subs[sub] };
      if (/^x$/i.test(m[3])) hit.mute = true;
      else {
        hit.notes = parseNotes(m[3]);
        hit.chord = hit.notes ? null : parseChord(m[3]);
        if (!hit.notes && !hit.chord) { errors.push(token); continue; }
      }
      const same = hits.find((h) => Math.abs(h.at - hit.at) < 1e-6);
      if (!same) hits.push(hit);
      else if (same.notes && hit.notes && !hit.notes.some((n) => same.notes.some((k) => k.s === n.s))) {
        same.notes = [...same.notes, ...hit.notes].sort((a, b) => b.s - a.s);
      } else errors.push(token);
    }
    hits.sort((a, b) => a.at - b.at);
    return { hits, errors };
  }

  const writeNotes = (notes) => notes.map((n) => `${n.s}/${n.f}`).join('+');
  const writeHit = (h) => `${h.beat}${h.sub}:${h.mute ? 'x' : h.notes ? writeNotes(h.notes) : h.chord.name + (h.chord.pin ? '@' + h.chord.pin : '')}`;
  /** The opposite of parseBar. */
  const writeBar = (hits) => [...hits].sort((a, b) => a.at - b.at).map(writeHit).join(' ');

  /* ---- Chords to shapes ---- */

  // What it costs a beginner to move between two root positions: the frets
  // travelled, plus a little for changing string. Open shapes sit around fret 2,
  // and swapping between an open shape and a sliding one is a change of grip.
  const travel = (a, b) => {
    const strings = a.s === b.s ? 0 : 0.5;
    if (a.f === 0 && b.f === 0) return strings;
    if (a.f === 0 || b.f === 0) return Math.abs(2 - Math.max(a.f, b.f)) * 0.5 + 1 + strings;
    return Math.abs(a.f - b.f) + strings;
  };
  // High frets are hard to reach, and fret 1 is the widest stretch for a small hand.
  const strain = (p) => (p.f > 7 ? (p.f - 7) * 1.5 : p.f === 1 ? 1 : 0);

  const rootOn = (s, pc) => ({ s, f: mod12(pc - OPEN[s]) });

  /** Picks one root position per chord for the whole song, so a chord always
      looks the same and the hand moves as little as possible. */
  function chooseRoots(chords) {
    const order = chords.filter((c, i) => i === 0 || c.pc !== chords[i - 1].pc);
    const places = new Map();
    for (const c of order) if (!places.has(c.pc)) places.set(c.pc, [6, 5].map((s) => rootOn(s, c.pc)));
    // Where she has put a chord on a certain string, its unpinned twins follow the first one.
    for (const c of chords) if (c.pin && places.get(c.pc).length > 1) places.set(c.pc, [rootOn(c.pin, c.pc)]);
    const pcs = [...places.keys()];
    const flexible = pcs.slice(0, 10); // 1024 combinations at most
    for (const pc of pcs.slice(10)) places.set(pc, [[...places.get(pc)].sort((a, b) => strain(a) - strain(b))[0]]);
    const total = flexible.reduce((n, pc) => n * places.get(pc).length, 1);
    let best = null;
    for (let i = 0; i < total; i++) {
      const pick = new Map(pcs.map((pc) => [pc, places.get(pc)[0]]));
      let rest = i;
      for (const pc of flexible) {
        const options = places.get(pc);
        pick.set(pc, options[rest % options.length]);
        rest = Math.floor(rest / options.length);
      }
      let cost = 0;
      order.forEach((c, k) => {
        const here = pick.get(c.pc);
        cost += strain(here) + travel(here, pick.get(order[(k + 1) % order.length].pc));
      });
      if (!best || cost < best.cost - 1e-9) best = { cost, pick };
    }
    return best ? best.pick : new Map();
  }

  /** The open shape for a chord, or for its nearest simpler relative: a C9 is
      played as C7, a Gsus4 as G. Null when a power chord is the better answer. */
  function openShape({ root, quality }) {
    if (/^5$|dim|aug|b5|[°ø+]/.test(quality)) return null;
    const minor = /^m(?!aj)/.test(quality);
    const sus = /sus/.test(quality) ? (/sus2/.test(quality) ? 'sus2' : 'sus4') : null;
    const seven = /7|9|11|13/.test(quality) && !/add/.test(quality);
    const tries = minor ? [quality, seven && 'm7', 'm'] : [quality, sus, seven && !sus && (/maj|M/.test(quality) ? 'maj7' : '7'), ''];
    const found = tries.find((q) => typeof q === 'string' && OPEN_CHORDS[root + q]);
    if (found === undefined) return null;
    const [frets, fingers] = OPEN_CHORDS[root + found];
    const notes = [];
    [...frets].forEach((fret, i) => {
      if (fret !== 'x') notes.push({ s: 6 - i, f: Number(fret), finger: Number(fingers[i]) || 0 });
    });
    return { name: root + found, notes };
  }

  /** Where the fingers go for one hit. mode: 'finger' (root only), 'power' or 'open'. */
  function voice(hit, mode, roots) {
    if (hit.mute) return [];
    if (hit.notes) {
      const notes = mode === 'finger' ? hit.notes.slice(0, 1) : hit.notes;
      return withFingers(notes);
    }
    if (mode === 'open') {
      const shape = openShape(hit.chord);
      if (shape) return shape.notes;
    }
    const root = hit.chord.pin ? rootOn(hit.chord.pin, hit.chord.pc) : roots.get(hit.chord.pc);
    const flatFifth = /dim|b5|°|ø/.test(hit.chord.quality);
    const notes = [{ s: root.s, f: root.f }];
    if (mode !== 'finger' && !flatFifth) notes.push({ s: root.s - 1, f: root.f + 2 });
    return withFingers(notes);
  }

  /** Suggests a finger for each fretted note: 1 is the pointer, 4 is the pinky. */
  function withFingers(notes) {
    const fretted = notes.filter((n) => n.f > 0).map((n) => n.f);
    const low = Math.min(...fretted);
    const taken = new Set();
    return notes.map((n) => {
      if (n.f === 0) return { ...n, finger: 0 };
      let finger = Math.min(4, n.f - low + 1);
      while (taken.has(finger) && finger < 4) finger++;
      taken.add(finger);
      return { ...n, finger };
    });
  }

  /** '6/3+5/5' is a G5: names a stack of roots and fifths. '' for anything else. */
  function nameOf(notes) {
    if (notes.length < 2) return '';
    const base = Math.min(...notes.map((n) => pitch(n.s, n.f)));
    const steps = new Set(notes.map((n) => mod12(pitch(n.s, n.f) - base)));
    return steps.has(7) && [...steps].every((x) => x === 0 || x === 7) ? NOTE_NAMES[mod12(base)] + '5' : '';
  }

  function labelOf(hit, mode, notes) {
    if (hit.mute) return '';
    if (hit.notes) return mode === 'finger' ? '' : nameOf(notes);
    if (mode === 'finger') return hit.chord.root;
    if (mode === 'open' && openShape(hit.chord)) return openShape(hit.chord).name;
    return notes.length > 1 ? hit.chord.root + '5' : hit.chord.root;
  }

  /** The whole song worked out for one way of playing it, ready to draw, print or play. */
  function arrange(song, mode = 'power') {
    const parts = song.parts.map((part) => ({
      name: part.name, times: part.times || 1,
      bars: part.bars.map((text) => parseBar(text, song.beats, song.feel)),
    }));
    const roots = chooseRoots(parts.flatMap((p) => p.bars.flatMap((b) => b.hits)).filter((h) => h.chord).map((h) => h.chord));
    for (const part of parts) {
      const fine = part.bars.some((b) => b.hits.some((h) => h.sub === 'e' || h.sub === 'a'));
      part.split = song.feel === 'triplet' ? 3 : fine ? 4 : 2; // columns drawn per beat
      let before = '';
      for (const bar of part.bars) {
        before = ''; // name the chord again at the start of every bar
        for (const hit of bar.hits) {
          hit.play = voice(hit, mode, roots);
          hit.label = labelOf(hit, mode, hit.play);
          hit.step = Math.round(hit.at * part.split);
          hit.fresh = hit.label !== before; // only name a chord when it changes
          if (!hit.mute) before = hit.label;
        }
      }
    }
    return { ...song, mode, parts };
  }

  /** Every hit in playing order with its start and length in beats. */
  function timeline(arranged, only = null) {
    const list = [];
    let start = 0;
    arranged.parts.forEach((part, p) => {
      if (only !== null && only !== p) return;
      for (let round = 0; round < part.times; round++) {
        part.bars.forEach((bar, b) => {
          bar.hits.forEach((hit, h) => list.push({ at: start + hit.at, part: p, bar: b, hit: h, round, notes: hit.play, mute: !!hit.mute }));
          start += arranged.beats;
        });
      }
    });
    // A strum rings until the next one, but not for ever.
    list.forEach((e, i) => { e.length = Math.min(arranged.beats, (list[i + 1]?.at ?? start) - e.at); });
    return { events: list, beats: start };
  }

  const capital = (line) => line[0].toUpperCase() + line.slice(1);
  const FINGERS = { 1: 'pointer', 2: 'middle finger', 3: 'ring finger', 4: 'pinky' };

  /** Says a shape in words: "Pointer on fret 3 of the low E string and ring finger on fret 5 of the A string". */
  function describe(notes) {
    if (!notes.length) return 'Rest your hand on the strings and strum for a muted click';
    if (notes.length > 3) { // open chords: shorter, and only the fingers that press
      const pressed = notes.filter((n) => n.f).map((n) => `${FINGERS[n.finger].replace(' finger', '')} on fret ${n.f} of ${STRING_NAMES[n.s]}`);
      const skip = [6, 5].filter((s) => !notes.some((n) => n.s === s)).map((s) => STRING_NAMES[s]);
      return capital(pressed.join(', ')) + (skip.length ? `. Skip the ${skip.join(' and ')} string${skip.length > 1 ? 's' : ''}` : '');
    }
    const said = notes.map((n) => (n.f === 0
      ? `${STRING_NAMES[n.s]} string open`
      : `${FINGERS[n.finger] || 'finger'} on fret ${n.f} of the ${STRING_NAMES[n.s]} string`));
    return capital(said.length > 1 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said[0]);
  }

  /* ---- Checking what comes in ---- */

  const text = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
  const between = (v, lo, hi, fallback) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : fallback);

  /** Makes a song safe to store and play whatever it came from. `problems` lists
      what had to be dropped or looks wrong, so the page can say so. */
  function clean(raw) {
    const problems = [];
    const beats = between(raw?.beats, 2, 12, 4);
    const feel = raw?.feel === 'triplet' ? 'triplet' : 'straight';
    const parts = [];
    for (const p of Array.isArray(raw?.parts) ? raw.parts.slice(0, 6) : []) {
      const bars = [];
      for (const line of Array.isArray(p?.bars) ? p.bars.slice(0, 32) : []) {
        const { hits, errors } = parseBar(line, beats, feel);
        for (const token of errors) problems.push({ kind: 'unreadable', token: text(token, 30) });
        for (const h of hits) for (const n of h.notes || []) if (n.wrong) problems.push({ kind: 'mismatch', token: `${n.s}/${n.f}=${n.wrong}` });
        bars.push(writeBar(hits));
      }
      while (bars.length && !bars[bars.length - 1]) bars.pop();
      if (bars.length) parts.push({ name: text(p?.name, 40) || 'Part', times: between(p?.times, 1, 8, 1), bars });
    }
    const sure = ['high', 'medium', 'low'].includes(raw?.sure) ? raw.sure : 'medium';
    return {
      song: {
        title: text(raw?.title, 90) || 'Untitled', artist: text(raw?.artist, 90),
        bpm: between(raw?.bpm, 40, 220, 100), beats, feel, parts,
        sure: problems.length ? 'low' : sure, note: text(raw?.note, 300),
      },
      problems,
    };
  }

  return {
    OPEN, STRING_NAMES, NOTE_NAMES, OPEN_CHORDS, MODES, MAX_FRET,
    pitch, pitchClass, mod12, parseChord, parseNotes, parseBar, writeBar, writeNotes,
    chooseRoots, arrange, timeline, describe, nameOf, clean,
  };
})();
if (typeof module !== 'undefined') module.exports = Music;
