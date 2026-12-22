/* A sent song has to arrive exactly as it left, and a bad link must do no harm. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Send = require('../send.js');
const STARTERS = require('../songs.js');

const song = (extra = {}) => ({
  id: 'mxy12ab', title: 'Song', artist: 'Band', bpm: 100, beats: 4, feel: 'straight', sure: 'medium', note: 'Go slowly.', source: 'lookup', checked: false, mode: 'power',
  parts: [{ name: 'Chorus', times: 2, bars: ['1:G 2:G', '1:D', '1:G 2:G', '1:Em'] }], ...extra,
});
const link = (payload) => 'A' + Buffer.from(JSON.stringify(payload)).toString('base64url');

test('songs arrive exactly as they were sent', () => {
  const tricky = [
    song(),
    song({ title: 'Группа крови', artist: 'Кино', note: 'Naïve “quotes” & <tags> 🎸' }),
    song({ feel: 'triplet', beats: 3, checked: true, mode: 'open', source: 'sheet', sure: 'low' }),
    song({ parts: [{ name: 'Riff', times: 1, bars: ['1:E5@5 2a:5/10', '', '1:6/3+5/5 3:x'] }, { name: 'End', times: 8, bars: ['', '1:C/G'] }] }),
    ...STARTERS.map((s) => song({ ...s, parts: s.parts.map((p) => ({ ...p, bars: p.bars.map((b) => b.replace(/=[A-G][#b]?/g, '')) })) })),
  ];
  for (const s of tricky) assert.deepEqual(Send.unpack(Send.pack(s)), s, s.title);
});

test('links are safe to paste anywhere and not absurdly long', () => {
  const long = song({ note: 'x'.repeat(200), parts: [0, 1].map((i) => ({ name: `Part ${i}`, times: 4, bars: ['G', 'D', 'Em', 'C', 'G', 'D', 'Em', 'C'].map((c) => ['1', '1&', '2', '2&', '3', '3&', '4', '4&'].map((b) => `${b}:${c}`).join(' ')) })) });
  const url = Send.link(long);
  assert.match(url, /^https:\/\/[\w./-]+#get-A[\w-]+$/);
  assert.ok(url.length < 1200, `${url.length} characters`);
  assert.equal(Send.find(`Here you go! ${url} see you`), Send.pack(long));
  assert.equal(Send.find('Zombie, The Cranberries'), null);
});

test('broken links hold no song', () => {
  const good = Send.pack(song());
  for (const bad of ['', 'A', 'hello', good.slice(0, 40), `${good.slice(0, 60)}!${good.slice(61)}`, `B${good.slice(1)}`, `A${'x'.repeat(30000)}`, link(null), link([]), link({ t: 'x', p: 5, b: [] }), link({ t: 'x', p: [['A', 1, '0']], b: ['nonsense only here'] }), link({ t: 'x', p: [['A', 1, '0 1 2']], b: {} }), null, undefined, {}]) {
    assert.equal(Send.unpack(bad), null, String(bad).slice(0, 40));
  }
});

test('whatever a link claims, only a sensible song comes out', () => {
  const got = Send.unpack(link({ i: '../../x"><script>', t: 'T'.repeat(500), a: { b: 1 }, s: 1e9, m: -4, f: 'yes', b: ['1:G 1:<img> 77:C', '1:C'], p: [['N'.repeat(500), 9999, '0 1 1 99 __proto__']], u: 'certain', o: ['a'], r: 'admin', k: 'true', w: 'constructor' }));
  assert.equal(got.id, '');
  assert.equal(got.title.length, 90);
  assert.equal(got.bpm, 220);
  assert.equal(got.beats, 2);
  assert.equal(got.parts[0].times, 8);
  assert.equal(got.parts[0].name.length, 40);
  assert.deepEqual(got.parts[0].bars, ['1:G', '1:C', '1:C']);
  assert.equal(got.sure, 'low', 'unreadable notes lower the trust');
  assert.equal(got.source, 'hand');
  assert.equal(got.checked, false);
  assert.equal(got.mode, 'power');
});

test('only the music decides whether two songs are the same', () => {
  assert.ok(Send.same(song(), song({ note: 'other', sure: 'high', checked: true, mode: 'open', id: 'z' })));
  assert.ok(!Send.same(song(), song({ bpm: 101 })));
  assert.ok(!Send.same(song(), song({ parts: [{ name: 'Chorus', times: 2, bars: ['1:G'] }] })));
});
