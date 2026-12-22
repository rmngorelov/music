/* The song library: she should find what she types, and what she finds should be playable and right. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Music = require('../music.js');
const Library = require('../library.js');
const rows = require('../library.json');

Library.use(rows);
const find = (text) => Library.search(text)[0]?.row;
/** The chord changes of one part, such as "G | D | Em | C". */
const changes = (song, part = 0) => song.parts[part].bars.map((bar) => {
  const chords = bar.split(' ').filter(Boolean).map((hit) => hit.split(':'));
  return chords.filter(([, c], i) => !i || c !== chords[i - 1][1]).map(([beat, c]) => (beat === '1' ? c : beat + c)).join(' ');
}).join(' | ');

test('songs come out the way beginner charts write them', () => {
  // Checked against published charts, not against the library itself.
  const want = {
    'Let It Go Idina Menzel': ['G | D | Em | C', /capo on fret 1/],
    'Zombie The Cranberries': ['Em | C | G | D', /^$/],
    'Shake It Off': ['Am | Am | C | C | G | G | G | G', /^$/],
    'Boulevard of Broken Dreams': ['C 3G | D 3Em | C 3G | D 3Em | C 3G | D 3Em | C 3G | B', /capo on fret 1/],
    'Firework Katy Perry': ['G | Am | Em | C', /capo on fret 1/],
  };
  for (const [name, [chords, note]] of Object.entries(want)) {
    const song = Library.song(find(name));
    assert.equal(changes(song), chords, name);
    assert.match(song.note, note, name);
  }
  assert.equal(changes(Library.song(find('When I Come Around')), 1), 'G 3D | Em 3C', 'the verse riff');
  assert.equal(changes(Library.song(find('Wonderwall')), 1), 'Em | G | Dsus4 | Asus4');
});

test('she finds a song however she types it', () => {
  const same = { 'let it go': 'Let It Go', 'LET IT GO!!': 'Let It Go', 'zombie by the cranberries': 'Zombie', 'cranberries zombie': 'Zombie', 'smells like teen spirt': 'Smells Like Teen Spirit', 'sk8er boi': 'Sk8er Boi', 'let it go from frozen': 'Let It Go', 'wonderwal': 'Wonderwall', 'zombie cranberies': 'Zombie', 'beyonce halo': 'Halo' };
  for (const [typed, title] of Object.entries(same)) assert.equal(find(typed)?.[0], title, typed);
  assert.equal(find('let it go')[1], 'Idina Menzel', 'the best known version comes first');
  for (const missing of ['purple toaster sunrise wobble cats', 'espresso sabrina carpenter', 'flowers by miley cyrus', 'flowers miley cyrus']) assert.deepEqual(Library.search(missing), [], missing);
  assert.deepEqual(Library.search('a'), []);
});

test('hard keys become easy ones, and easy ones are left alone', () => {
  assert.equal(Library.easiest(['G', 'D', 'Em', 'C']), 0);
  assert.equal(Library.easiest(['Ab', 'Eb', 'Fm', 'Db']), 1);
  assert.equal(Library.easiest(['F#', 'C#', 'Ebm', 'B']), -1);
});

test('fast songs get fewer strums, and slow ones one a beat', () => {
  const strums = (bpm, beats) => Library.song(['T', 'A', bpm, beats, ['C', 1, 'G||4C|']]).parts[0].bars;
  assert.deepEqual(strums(100, 4), ['1:G 2:G 3:G 4:G', '1:G 2:G 3:G 4:G', '1:G 2:G 3:G 4:C', '1:C 2:C 3:C 4:C']);
  assert.deepEqual(strums(170, 4), ['1:G 3:G', '1:G 3:G', '1:G 3:G 4:C', '1:C 3:C']);
  assert.deepEqual(strums(150, 6)[0], '1:G 4:G');
});

test('every song in the library can be played', () => {
  assert.ok(rows.length > 14000);
  for (const row of rows) {
    const song = Library.song(row);
    const { song: cleaned, problems } = Music.clean(song);
    assert.deepEqual(problems, [], row[0]);
    assert.equal(cleaned.parts.length, song.parts.length, row[0]);
    assert.ok(Music.timeline(Music.arrange(cleaned)).events.every((e) => e.notes.length && e.notes.every((n) => n.f <= 13)), row[0]);
    assert.match(song.links[0].url, /^https:\/\/www\.hooktheory\.com\/theorytab\/view\/\S+\/\S+$/, row[0]);
  }
});
