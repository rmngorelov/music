/* Sends a song to another device as a link. The whole song is packed into the
   part of the address after the #, which a browser never passes on, so it
   doesn't go through anyone's server. Photos are too big to travel this way. */
const Send = (() => {
  const M = typeof Music !== 'undefined' ? Music : require('./music.js');
  const HOME = 'https://rmngorelov.github.io/music/'; // where a sent song opens

  /** A song as letters, digits, - and _. The leading A is the version, in case this ever changes. */
  function pack(song) {
    const bars = []; // songs repeat themselves, so each different bar is written once
    const parts = song.parts.map((p) => [p.name, p.times, p.bars.map((bar) => {
      if (!bars.includes(bar)) bars.push(bar);
      return bars.indexOf(bar);
    }).join(' ')]);
    const text = JSON.stringify({
      i: song.id, t: song.title, a: song.artist, s: song.bpm, m: song.beats, f: song.feel === 'triplet' ? 1 : 0,
      b: bars, p: parts, u: song.sure, o: song.note, r: song.source, k: song.checked ? 1 : 0, w: song.mode,
    });
    const bytes = String.fromCharCode(...new TextEncoder().encode(text));
    return `A${btoa(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`;
  }

  /** The opposite of pack. Anyone can write a link, so nothing in it is trusted:
      the answer is null unless there is really a song in there. */
  function unpack(code) {
    try {
      if (!/^A[\w-]{20,20000}$/.test(code)) return null;
      const bytes = Uint8Array.from(atob(code.slice(1).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
      const d = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
      const { song } = M.clean({
        title: d.t, artist: d.a, bpm: d.s, beats: d.m, feel: d.f ? 'triplet' : 'straight', sure: d.u, note: d.o,
        parts: d.p.map(([name, times, order]) => ({ name, times, bars: String(order).split(' ').map((n) => d.b[n]) })),
      });
      if (!song.parts.length) return null;
      return {
        ...song,
        id: /^[\w-]{1,40}$/.test(d.i) ? d.i : '',
        source: ['lookup', 'sheet', 'library', 'web', 'hand'].includes(d.r) ? d.r : 'hand',
        checked: d.k === 1,
        mode: M.MODES.includes(d.w) ? d.w : 'power',
      };
    } catch { return null; }
  }

  const link = (song, home = HOME) => `${home}#get-${pack(song)}`;

  /** The packed song in a pasted link or message, or null. */
  const find = (text) => /#get-(A[\w-]+)/.exec(String(text))?.[1] || null;

  /** Whether two songs would sound the same. Notes about them don't count. */
  const same = (a, b) => {
    const tune = (s) => JSON.stringify([s.title, s.artist, s.bpm, s.beats, s.feel, s.parts.map((p) => [p.name, p.times, p.bars])]);
    return tune(a) === tune(b);
  };

  return { HOME, pack, unpack, link, find, same };
})();
if (typeof module !== 'undefined') module.exports = Send;
