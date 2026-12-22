/* The song library: she should find what she types, and what she finds should be playable and right. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Music = require('../music.js');
const Library = require('../library.js');
const STARTERS = require('../songs.js');
const rows = require('../library.json');
const lookedUp = require('../looked-up.json');
const CLASS_SONGS = require('../class-songs.js');

Library.use(rows, lookedUp);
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
  assert.equal(find('flowers miley cyrus')[1], 'Miley Cyrus');
  assert.equal(find('creep')[1], 'Radiohead');
  assert.equal(find(Library.called('Creep - Acoustic Version'))[1], 'Radiohead', 'pasted with a tail');
  assert.equal(Library.called('The Loco-Motion'), 'The Loco-Motion');
  for (const missing of ['purple toaster sunrise wobble cats', 'let it go by miley cyrus', 'let it go miley cyrus']) assert.deepEqual(Library.search(missing), [], missing);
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

test('the songs of a beginner rock class are there, with the chords of the record', () => {
  // The chords were checked against published charts, not against the files.
  const want = {
    "Ain't No Sunshine": ['Bill Withers', 'Am Em G Dm'], 'Baby What You Want Me To Do': ['Jimmy Reed', 'E A F#7 B7'], 'Big Me': ['Foo Fighters', 'E F C G Am'],
    'Blitzkrieg Bop': ['The Ramones', 'A D E Bm'], 'Come Together': ['The Beatles', 'Dm A G Bm'], Creep: ['Radiohead', 'G B C Cm'], 'Fade Into You': ['Mazzy Star', 'A E Bm'],
    'I Hate Myself For Loving You': ['Joan Jett and the Blackhearts', 'Em A B'], "I Love Rock 'n Roll": ['Joan Jett', 'E A B'], 'Island In The Sun': ['Weezer', 'Em Am D G C'],
    'Let It Be': ['The Beatles', 'Am G F C'], 'Our Lips Are Sealed': ["The Go-Go's", 'A G D F Bb E'], 'Proud Mary': ['Creedence Clearwater Revival', 'A Bm D C G F'],
    Radioactive: ['Imagine Dragons', 'Bm Dsus2 A E'], "Rockin' In The Free World": ['Neil Young', 'Em D C G'], 'Seven Nation Army': ['The White Stripes', ''],
    'Stop! In The Name Of Love': ['The Supremes', 'Am G F'], 'Sunshine of Your Love': ['Cream', 'A C G D'], 'The Loco-Motion': ['Little Eva', 'Eb Cm Ab Fm F7 Bb'],
    'Tutti Frutti': ['Little Richard', 'F Bb C'], 'When I Come Around': ['Green Day', 'A C G D Em'], 'Wild Thing': ['The Troggs', 'A D E'],
    "You Can't Hurry Love": ['The Supremes', 'Bb Eb Dm Gm Cm F'], Zombie: ['The Cranberries', 'Em C G D'],
  };
  assert.equal(Object.keys(want).length, 24);
  assert.deepEqual(CLASS_SONGS.map(([title]) => title.toLowerCase()), Object.keys(want).map((name) => name.toLowerCase()), 'the list on the page has the same songs');
  for (const [name, [artist, chords]] of Object.entries(want)) {
    const song = STARTERS.find((s) => s.title === name) || Library.song(find(name));
    assert.equal(song.artist, artist, name);
    const used = new Set(song.parts.flatMap((p) => p.bars.flatMap((bar) => bar.split(' ').filter((hit) => !hit.includes('/')).map((hit) => hit.split(':')[1]))));
    assert.deepEqual([...used].filter(Boolean).sort(), chords.split(' ').filter(Boolean).sort(), name);
    assert.doesNotMatch(song.note || '', /capo/, `${name} is in the key of the record`);
  }
});

test('every name on the class list leads to exactly that song', () => {
  for (const [title, artist] of CLASS_SONGS) {
    const song = STARTERS.find((s) => s.title === title) || Library.song(Library.search(`${title} ${artist}`, 1)[0].row);
    assert.deepEqual([song.title, song.artist], [title, artist]);
    const id = Library.plain(title).replace(/ /g, '-');
    assert.match(id, /^[\w-]+$/, 'it can be part of an address');
    if (STARTERS.includes(song)) assert.equal(song.id, id, 'so the page knows the built-in song is the same one');
  }
  assert.equal(new Set(CLASS_SONGS.map(([title]) => Library.plain(title))).size, CLASS_SONGS.length, 'each one once');
});

test('songs that were looked up are complete, and come before the same song in the library', () => {
  assert.equal(new Set(lookedUp.map((r) => Library.plain(`${r[0]} ${r[1]}`))).size, lookedUp.length, 'each one once');
  for (const row of lookedUp) {
    const about = row[5];
    assert.ok(Number.isInteger(about.capo) && about.capo >= -1 && about.capo <= 5, row[0]);
    assert.ok(['high', 'medium'].includes(about.sure), row[0]);
    const song = Library.song(row);
    const { song: cleaned, problems } = Music.clean(song);
    assert.deepEqual(problems, [], row[0]);
    assert.deepEqual(cleaned.parts, song.parts, row[0]);
    assert.ok(song.parts.every((p) => p.bars.every((bar) => bar && !bar.includes('/'))), `${row[0]}: chords only, no tunes`);
    assert.ok(Music.timeline(Music.arrange(cleaned)).events.every((e) => e.notes.length && e.notes.every((n) => n.f <= 12)), row[0]);
    assert.ok(song.links.length >= 1 && song.links.every((l) => /^https:\/\//.test(l.url) && /^[\w.-]+\.[a-z]{2,}$/.test(l.site)), row[0]);
    const [first, ...others] = Library.search(`${row[0]} ${row[1]}`);
    assert.equal(first.row, row, `${row[0]} is what she finds`);
    assert.ok(!others.some((o) => Library.plain(o.row[0]) === Library.plain(row[0]) && Library.plain(o.row[1]) === Library.plain(row[1])), `${row[0]} is there once`);
  }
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
