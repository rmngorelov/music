/* Run with: node --test
   These guard the one thing that matters most: the numbers on the tab are right. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Music = require('../music.js');
const Ask = require('../ask.js');
const STARTERS = require('../songs.js');

const song = (...bars) => ({ title: 't', artist: '', bpm: 100, beats: 4, feel: 'straight', parts: [{ name: 'Part', times: 1, bars }] });
const frets = (s, mode = 'power') => Music.arrange(s, mode).parts[0].bars.map((b) => b.hits.map((h) => Music.writeNotes(h.play)).join(' '));
const pcs = (notes) => new Set(notes.map((n) => Music.mod12(Music.pitch(n.s, n.f))));

test('power chords land where a guitar teacher puts them', () => {
  assert.deepEqual(frets(song('1:Em', '1:C', '1:G', '1:D')), ['6/0+5/2', '5/3+4/5', '6/3+5/5', '5/5+4/7']);
  assert.deepEqual(frets(song('1:F5 3:Bb5', '1:Ab5 3:Db5')), ['6/1+5/3 5/1+4/3', '6/4+5/6 5/4+4/6']);
  assert.deepEqual(frets(song('1:E', '1:E', '1:A', '1:B')), ['6/0+5/2', '6/0+5/2', '5/0+4/2', '5/2+4/4']);
});

test('every power chord is really a root and its fifth', () => {
  for (const root of ['C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'G#', 'Ab', 'A', 'Bb', 'B']) {
    for (const quality of ['', 'm', '5', '7', 'maj7', 'sus4', 'add9']) {
      const [hit] = Music.arrange(song(`1:${root}${quality}`)).parts[0].bars[0].hits;
      const base = Music.pitchClass(root);
      assert.deepEqual(pcs(hit.play), new Set([base, Music.mod12(base + 7)]), root + quality);
      assert.equal(hit.label, root + '5');
      assert.equal(hit.play[0].f + 2, hit.play[1].f);
    }
  }
});

test('a chord keeps the same shape for the whole song', () => {
  const a = Music.arrange(song('1:G 3:D', '1:Em 3:C', '1:G 3:C', '1:D'));
  const seen = {};
  for (const bar of a.parts[0].bars) for (const h of bar.hits) {
    const where = Music.writeNotes(h.play);
    assert.equal(seen[h.label] ??= where, where);
  }
});

test('a pinned chord stays on the string it was pinned to', () => {
  assert.deepEqual(frets(song('1:E5@5 3:G5')), ['5/7+4/9 6/3+5/5']);
  assert.deepEqual(frets(song('1:E5 2:E5@5 3:E5@6')), ['5/7+4/9 5/7+4/9 6/0+5/2'], 'two pins for one chord');
});

test('one-finger mode plays only the root, in the same place as the full chord', () => {
  const s = song('1:Em', '1:C', '1:G', '1:D');
  const full = Music.arrange(s, 'power').parts[0].bars.map((b) => b.hits[0].play[0]);
  const one = Music.arrange(s, 'finger').parts[0].bars.map((b) => b.hits[0].play);
  one.forEach((notes, i) => { assert.equal(notes.length, 1); assert.equal(notes[0].f, full[i].f); assert.equal(notes[0].s, full[i].s); });
});

test('open chord shapes contain exactly the notes of the chord', () => {
  const FORMULA = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus2: [0, 2, 7], sus4: [0, 5, 7], '7sus4': [0, 5, 7, 10], add9: [0, 2, 4, 7] };
  for (const [name, [shape, fingers]] of Object.entries(Music.OPEN_CHORDS)) {
    const chord = Music.parseChord(name);
    const allowed = FORMULA[chord.quality].map((x) => Music.mod12(chord.pc + x));
    const notes = [...shape].map((f, i) => (f === 'x' ? null : { s: 6 - i, f: Number(f) })).filter(Boolean);
    const got = pcs(notes);
    for (const pc of got) assert.ok(allowed.includes(pc), `${name} has a wrong note`);
    for (const need of allowed.filter((pc) => pc !== Music.mod12(chord.pc + 7))) assert.ok(got.has(need), `${name} is missing a note`);
    [...shape].forEach((f, i) => assert.equal(f === 'x' ? 'x' : f === '0' ? '0' : /[1-4]/.test(fingers[i]) ? f : '?', f, `${name} fingering`));
  }
});

test('chords with no easy open shape fall back to a power chord', () => {
  const [hit] = Music.arrange(song('1:Bb'), 'open').parts[0].bars[0].hits;
  assert.equal(hit.label, 'Bb5');
  assert.deepEqual(pcs(hit.play), new Set([10, 5])); // Bb and its fifth, F
  assert.equal(hit.play[0].f, 6, 'fret 6 is an easier stretch for a small hand than fret 1');
});

test('open mode uses the nearest open shape a beginner knows', () => {
  const label = (chord) => Music.arrange(song(`1:${chord}`), 'open').parts[0].bars[0].hits[0].label;
  const want = { Em7: 'Em7', C9: 'C7', Gsus4: 'G', A7sus4: 'A7sus4', Gmaj7: 'G', Em9: 'Em7', Am6: 'Am', D11: 'D7', G6: 'G', Cm: 'C5', E5: 'E5', 'C/G': 'C', Bbmaj7: 'Bb5' };
  for (const [chord, name] of Object.entries(want)) assert.equal(label(chord), name, chord);
});

test('chord names are read, and words that only look like chords are not', () => {
  for (const ok of ['G', 'Em', 'F#m7', 'Bbmaj7', 'Dsus4', 'C/G', 'Cadd9', 'Am7b5', 'E7#9', 'A♭', 'Bdim']) assert.ok(Music.parseChord(ok), ok);
  for (const no of ['Drop', 'Bass', 'Fill', 'H', 'mute', 'Chorus', '', 'G5 G5', '<b>']) assert.equal(Music.parseChord(no), null, no);
  assert.equal(Music.parseChord('Bmin').name, 'Bm');
  assert.equal(Music.parseChord('Gmaj').name, 'G');
});

test('beats are placed where musicians count them', () => {
  const at = (text, beats, feel) => Music.parseBar(text, beats, feel).hits.map((h) => h.at);
  assert.deepEqual(at('1:G 1e:G 2&:G 3a:G'), [0, 0.25, 1.5, 2.75]);
  assert.deepEqual(at('1:G 1&:G 1a:G', 4, 'triplet'), [0, 1 / 3, 2 / 3]);
  assert.deepEqual(at('3:G 1:G 2+:G'), [0, 1.5, 2]);
});

test('nonsense is reported, not guessed at', () => {
  const { hits, errors } = Music.parseBar('1:G 5:G 0:G 2:Hello 3:7/2 4:5/99 junk 1:C');
  assert.equal(hits.length, 1);
  assert.deepEqual(errors, ['5:G', '0:G', '2:Hello', '3:7/2', '4:5/99', 'junk', '1:C']);
});

test('a bar survives being written out and read back', () => {
  for (const line of ['1:Em 2:Em 3:C 4&:C', '1:6/3+5/5 3:x', '1:E5@5 2a:5/10', '']) {
    assert.equal(Music.writeBar(Music.parseBar(line).hits), line);
  }
});

test('a fret whose note name does not match lowers the trust in the whole tab', () => {
  const good = Music.clean({ sure: 'high', parts: [{ bars: ['1:5/7=E 2:5/10=G'] }] });
  assert.equal(good.song.sure, 'high');
  const bad = Music.clean({ sure: 'high', parts: [{ bars: ['1:5/7=E 2:5/9=G'] }] });
  assert.equal(bad.song.sure, 'low');
  assert.equal(bad.problems[0].kind, 'mismatch');
});

test('clean() makes anything safe to store', () => {
  for (const junk of [null, undefined, 5, 'x', [], {}, { parts: 'no' }, { parts: [null, { bars: [1, null, {}] }] }]) {
    const { song: s } = Music.clean(junk);
    assert.deepEqual(s.parts, []);
    assert.equal(s.title, 'Untitled');
  }
  const { song: s } = Music.clean({ title: ' A  B ', bpm: 9999, beats: 77, parts: [{ name: 'V', times: 99, bars: ['1:G', '', ''] }] });
  assert.equal(s.title, 'A B');
  assert.equal(s.bpm, 220);
  assert.equal(s.beats, 12);
  assert.deepEqual(s.parts, [{ name: 'V', times: 8, bars: ['1:G'] }]);
});

test('the timeline repeats parts and lets each strum ring until the next', () => {
  const s = song('1:G 3:G', '2:C');
  s.parts[0].times = 2;
  const { events, beats } = Music.timeline(Music.arrange(s));
  assert.equal(beats, 16);
  assert.deepEqual(events.map((e) => e.at), [0, 2, 5, 8, 10, 13]);
  assert.deepEqual(events.map((e) => e.length), [2, 3, 3, 2, 3, 3]);
});

test('shapes are described in words', () => {
  const [hit] = Music.arrange(song('1:G')).parts[0].bars[0].hits;
  assert.equal(Music.describe(hit.play), 'Pointer on fret 3 of the low E string and ring finger on fret 5 of the A string');
  const [open] = Music.arrange(song('1:D'), 'open').parts[0].bars[0].hits;
  assert.equal(Music.describe(open.play), 'Pointer on fret 2 of G, ring on fret 3 of B, middle on fret 2 of high E. Skip the low E and A strings');
  assert.equal(Music.nameOf([{ s: 6, f: 3 }, { s: 5, f: 5 }, { s: 4, f: 5 }]), 'G5');
  assert.equal(Music.nameOf([{ s: 6, f: 3 }, { s: 5, f: 4 }]), '');
});

test('the built-in songs have no mistakes in them', () => {
  for (const s of STARTERS) {
    const { song: cleaned, problems } = Music.clean(s);
    assert.deepEqual(problems, [], s.title);
    assert.equal(cleaned.parts.length, s.parts.length, s.title);
    const highest = Math.max(...Music.timeline(Music.arrange(cleaned)).events.flatMap((e) => e.notes.map((n) => n.f)));
    assert.ok(highest <= 10, `${s.title} goes too high for a beginner`);
  }
});

test('replies are read whether or not they come wrapped in chatter', () => {
  const json = '{"found":true,"title":"X","bpm":100,"parts":[{"name":"A","bars":["1:G"]}],"sure":"high"}';
  for (const reply of [json, 'Here you go:\n```json\n' + json + '\n```', 'Sure! ' + json + ' Enjoy.']) {
    assert.equal(Ask.read(reply).songs[0].title, 'X');
  }
  assert.match(Ask.read('{"found":false,"why":"No such song"}').why, /No such song/);
  assert.ok(Ask.read('no json here').why);
  assert.ok(Ask.read('{"title":"empty","parts":[]}').why);
  assert.equal(Ask.read(`{"songs":[${json},${json}]}`).songs.length, 2);
});

test('the prompts carry what she typed as data and never ask for lyrics', () => {
  const p = Ask.lookup({ song: 'A "quoted" song', remember: 'two fingers', examples: [STARTERS[0]], search: true });
  assert.ok(p.includes(JSON.stringify('A "quoted" song')));
  assert.ok(p.includes('two fingers') && p.includes(STARTERS[0].title) && /do not include any lyrics/i.test(p));
  assert.ok(!Ask.lookup({ song: 'x' }).includes('Search the web'));
  assert.ok(Ask.change(song('1:G 3:Em'), 'move it').includes('G is shown as 6/3+5/5, Em is shown as 6/0+5/2'));
});
