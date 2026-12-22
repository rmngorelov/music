/* The song library: finds a song by name and turns it into a simple tab, without
   asking Claude. See LIBRARY.md for where the songs come from. A row is
       [title, artist, beats a minute, beats in a bar, [part, times, bars, ...], address]
   and "Am||C|G 3D" is four bars: Am held for two, then C, then G with D on beat 3.
   Chords are written as they sound on the record.

   library.json is HookTheory's. looked-up.json holds songs Claude looked up: newer
   ones, and some that belong in the key of the record. Those rows don't end with an address but with
       {"capo": 0, "sure": "high", "from": [links], "note": "", "feel": "triplet"}
   and may spell a bar out the way music.js does, where the rhythm matters. */
const Library = (() => {
  const M = typeof Music !== 'undefined' ? Music : require('./music.js');
  const PARTS = { C: 'Chorus', V: 'Verse', I: 'Intro', B: 'Bridge', P: 'Pre-chorus', O: 'Outro', M: 'Main part' };
  let rows = null;
  let artists = null;
  let waiting = null;

  /** Lower case, no accents or punctuation, so "Sk8er Boi" and "sk8er-boi!" are the same. */
  const plain = (text) => String(text).normalize('NFKD').replace(/[\u0300-\u036f'’]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

  /** `better` songs come first, and stand in for the same song in `list`. */
  function use(list, better = []) {
    const name = (row) => `${plain(row[0])}|${plain(row[1])}`;
    const replaced = new Set(better.map(name));
    rows = [...better, ...list.filter((row) => !replaced.has(name(row)))].map((row) => ({ row, title: plain(row[0]), artist: plain(row[1]) }));
    artists = new Set(rows.map((r) => r.artist));
    return rows;
  }

  /** Fetched the first time it is wanted; it is about half a megabyte. */
  function load() {
    const get = (file) => fetch(file).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); });
    waiting = waiting || Promise.all([get('library.json'), get('looked-up.json')]).then(([list, better]) => use(list, better));
    waiting.catch(() => { waiting = null; }); // so the next try starts afresh
    return waiting;
  }

  /** Names get pasted in with a tail, such as "Creep - Acoustic version". This is the name alone. */
  const called = (text) => String(text).replace(/\s+[–—-]\s+[^–—-]*\bversion\s*$/i, '').trim();

  const pairs = (text) => { const out = new Map(); for (let i = 0; i < text.length - 1; i++) { const p = text.slice(i, i + 2); out.set(p, (out.get(p) || 0) + 1); } return out; };
  function shared(a, b) {
    const y = pairs(b);
    let n = 0;
    for (const [p, count] of pairs(a)) n += Math.min(count, y.get(p) || 0);
    return n;
  }
  /** 0 to 1: how alike two titles look, for spelling mistakes. */
  const alike = (a, b) => (2 * shared(a, b)) / Math.max(1, a.length + b.length - 2);
  /** 0 to 1: how much of a title is somewhere in what she typed. */
  const inside = (title, typed) => shared(title, typed) / Math.max(1, title.length - 1);

  /** The best matches, best first. The library itself is ordered by how much each
      song has been worked on, which is a fair guide to how well known it is. */
  function search(text, most = 5) {
    const asked = plain(text);
    if (!rows || asked.length < 2) return [];
    const all = asked.split(' ');
    const words = all.filter((w) => !['by', 'the', 'a', 'song', 'from'].includes(w));
    const need = words.length ? words : all;
    const found = [];
    for (let i = 0; i < rows.length; i++) {
      const { row, title, artist } = rows[i];
      const inTitle = need.filter((w) => ` ${title}`.includes(` ${w}`)).length;
      if (inTitle < need.length && !need.every((w) => ` ${title} ${artist}`.includes(` ${w}`))) continue;
      const score = (asked === title || asked === `${title} ${artist}` || asked === `${title} by ${artist}` ? 100 : asked.startsWith(`${title} `) ? 80 : title.startsWith(asked) ? 60 : inTitle === need.length ? 40 : inTitle ? 30 : 10)
        - Math.min(9, Math.abs(title.length - asked.length) / 6);
      found.push({ row, score, i });
    }
    if (!found.length && asked.length > 3) { // extra words ("let it go from frozen"), then spelling mistakes
      for (let i = 0; i < rows.length; i++) {
        const { row, title, artist } = rows[i];
        if (title.length > 5 && asked.startsWith(`${title} `)) {
          const extra = asked.slice(title.length + 1);
          if (/^by /.test(extra) || artists.has(extra)) continue; // she named somebody else, so it is another song
          found.push({ row, score: 50 + title.length / 2, i });
          continue;
        }
        const score = Math.max(alike(asked, title), inside(title, asked) > 0.7 ? alike(asked, `${title} ${artist}`) : 0);
        if (score > 0.6) found.push({ row, score: score * 20, i });
      }
    }
    return found.sort((a, b) => b.score - a.score || a.i - b.i).slice(0, most);
  }

  /* ---- Easy keys ---- */

  const move = (chord, by) => { const c = M.parseChord(chord); return M.NOTE_NAMES[M.mod12(c.pc + by)] + c.quality; };
  const EFFORT = { F: 1.5, B7: 1.5, Bm: 2, 'F#m': 2 }; // open chords a beginner finds hard
  const effort = (chord) => { const c = M.parseChord(chord); const name = c.root + (c.quality === '5' ? '' : c.quality); return EFFORT[name] ?? (M.OPEN_CHORDS[name] ? 0 : 4); };
  // What matching the record would take: a capo on that fret, or tuning down half a step.
  const KEYS = [[0, 0], [1, 1], [2, 1.2], [-1, 1.4], [3, 1.6], [4, 2.2], [5, 2.8]];

  /** The way beginner charts do it: shapes that are easy to hold, and a capo if she wants to match the record. */
  function easiest(first, rest = []) {
    let best = null;
    const total = (chords, capo) => chords.reduce((sum, c) => sum + effort(move(c, -capo)), 0);
    for (const [capo, bother] of KEYS) {
      const cost = bother + total(first, capo) + total(rest, capo) / 2; // the first part matters most
      if (!best || cost < best.cost) best = { capo, cost };
    }
    return best.capo;
  }

  /** A row as a song the rest of the page understands. */
  function song(row) {
    const [title, artist, bpm, beats, packed, extra] = row;
    const lookedUp = extra && typeof extra === 'object' ? extra : null;
    const changes = (bar) => bar.split(' ').filter(Boolean).map((w) => /^(\d*)(.+)$/.exec(w)).map((m) => [Number(m[1] || 1), m[2]]);
    const parts = [];
    for (let i = 0; i < packed.length; i += 3) parts.push({ name: PARTS[packed[i]] || packed[i], times: packed[i + 1], bars: packed[i + 2].split('|') });
    let capo = lookedUp?.capo; // where the published charts put it
    if (!lookedUp) {
      const [first, ...rest] = parts.map((p) => p.bars.flatMap((bar) => changes(bar).map(([, chord]) => chord)));
      capo = easiest([...new Set(first)], [...new Set(rest.flat())].filter((c) => !first.includes(c)));
    }
    // One strum a beat, or every other beat when the song is too fast for that.
    const every = beats === 6 || beats === 12 ? 3 : beats === 4 && bpm >= 150 ? 2 : 1;
    for (const part of parts) {
      let now = '';
      part.bars = part.bars.map((bar) => {
        if (bar.includes(':')) return bar.split(' ').map((hit) => hit.split(':')).map(([at, what]) => `${at}:${M.parseChord(what) ? move(what, -capo) : what}`).join(' ');
        const line = [];
        for (let beat = 1; beat <= beats; beat++) {
          const change = changes(bar).find(([b]) => b === beat);
          if (change) now = move(change[1], -capo);
          if (now && (change || (beat - 1) % every === 0)) line.push(`${beat}:${now}`);
        }
        return line.join(' ');
      });
    }
    const slug = (text) => plain(String(text).replace(/&/g, ' ')).replace(/ /g, '-');
    const pages = lookedUp ? lookedUp.from : [`https://www.hooktheory.com/theorytab/view/${extra || `${slug(artist)}/${slug(title)}`}`];
    const tuning = capo > 0 ? `Put a capo on fret ${capo} to play along with the record.` : capo < 0 ? 'The record is tuned half a step lower than this, so tune every string down half a step to play along with it.' : '';
    return {
      title, artist, bpm, beats, feel: lookedUp?.feel || 'straight', parts,
      sure: lookedUp?.sure || 'medium', source: lookedUp ? 'lookup' : 'library',
      note: [tuning, lookedUp?.note].filter(Boolean).join(' '),
      links: pages.map((url) => ({ url, site: new URL(url).hostname.replace(/^(www|tabs|en|m)\./, '') })),
    };
  }

  return { load, use, search, song, easiest, plain, called, get size() { return rows ? rows.length : 0; } };
})();
if (typeof module !== 'undefined') module.exports = Library;
