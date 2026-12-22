/* Keeps the setlist. Opened on claude.ai, songs and photos live in this page's own
   storage, so they are there on any device you sign in on. Opened anywhere else
   (a saved copy, a local preview), songs stay in that one browser. */
const Store = (() => {
  const KEY = 'guitar-tab-keeper';
  const songs = new Map();
  const unsent = new Map(); // id -> newest version not written yet (null means remove)
  const writing = new Set();
  let db = null;
  let assets = null;
  let state = 'loading'; // then 'cloud', 'browser' or 'slow'
  let changed = () => {};
  let failed = () => {};

  const words = (v, max = 400) => (typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '');
  const number = (v, lo, hi, usual) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : usual);
  const list = (v) => (Array.isArray(v) ? v : []);
  /** One broken row must never stop the rest of the setlist from working. */
  const mend = (id, d) => ({
    id, title: words(d.title) || 'Untitled', artist: words(d.artist), bpm: number(d.bpm, 40, 220, 100), beats: number(d.beats, 2, 12, 4),
    feel: d.feel === 'triplet' ? 'triplet' : 'straight',
    parts: list(d.parts).map((p) => ({ name: words(p?.name) || 'Part', times: number(p?.times, 1, 8, 1), bars: list(p?.bars).slice(0, 32).map((b) => words(b, 2000)) })).filter((p) => p.bars.length),
    sure: words(d.sure), note: words(d.note), problems: number(d.problems, 0, 999, 0), source: words(d.source), checked: d.checked === true, mode: ['finger', 'power', 'open'].includes(d.mode) ? d.mode : 'power',
    links: list(d.links).map((l) => ({ url: words(l?.url, 2000), site: words(l?.site) })), photos: list(d.photos).map((x) => words(x)).filter((x) => /^[\w-]+$/.test(x)), added: words(d.added), gone: d.gone === true,
  });

  /** One of claude.ai's page abilities, or null where it isn't offered. */
  const ability = (name) => (window.claude?.use ? window.claude.use(name).catch(() => null) : Promise.resolve(null));

  async function start(onChange, onFail) {
    changed = onChange;
    failed = onFail;
    const slow = setTimeout(() => { if (state === 'loading') { state = 'slow'; changed(); } }, 10000);
    ability('assets').then((a) => { assets = a; changed(); });
    db = await ability('db');
    if (!db) {
      clearTimeout(slow);
      state = 'browser';
      try { for (const s of JSON.parse(localStorage.getItem(KEY)) || []) if (s?.id && !songs.has(s.id)) songs.set(s.id, mend(s.id, s)); } catch { /* nothing saved, or storage is blocked */ }
      if (unsent.size) keepHere();
      changed();
      return;
    }
    for (const id of unsent.keys()) send(id); // anything saved while we were still connecting
    db.collection('songs').onSnapshot((snap) => {
      if (snap.metadata.fromCache && snap.empty) return; // not an answer yet
      clearTimeout(slow);
      state = 'cloud';
      songs.clear();
      for (const doc of snap.docs) songs.set(doc.id, mend(doc.id, doc.data() || {}));
      for (const [id, song] of unsent) { if (song) songs.set(id, song); else songs.delete(id); }
      changed();
    }, () => { clearTimeout(slow); if (state !== 'cloud') state = 'slow'; changed(); });
  }

  function keepHere() {
    try { localStorage.setItem(KEY, JSON.stringify([...songs.values()])); } catch { failed('browser'); }
  }

  /** Writes one song at a time, always the newest version of it. */
  async function send(id) {
    if (writing.has(id)) return;
    writing.add(id);
    try {
      while (unsent.has(id)) {
        const song = unsent.get(id);
        const doc = db.doc(`songs/${id}`);
        await (song ? doc.set(song) : doc.delete());
        if (unsent.get(id) === song) unsent.delete(id);
      }
    } catch (e) {
      unsent.delete(id);
      failed(e?.code);
    } finally { writing.delete(id); }
  }

  function put(id, song) {
    if (song) songs.set(id, song); else songs.delete(id);
    if (state === 'browser') keepHere();
    else {
      unsent.set(id, song);
      if (db) send(id);
    }
    changed();
  }

  const newest = (gone) => [...songs.values()].filter((s) => s.gone === gone).sort((a, b) => b.added.localeCompare(a.added));

  return {
    start, ability,
    get state() { return state; },
    get canKeepPhotos() { return !!assets; },
    get: (id) => (songs.get(id)?.gone ? undefined : songs.get(id)),
    find: (id) => songs.get(id), // set-aside songs too
    all: () => newest(false),
    removed: () => newest(true),
    save: (song) => put(song.id, mend(song.id, song)),
    mend,
    /** Removing only sets a song aside, so a stray tap never loses a sheet. */
    setAside: (id, gone) => put(id, { ...songs.get(id), gone }),
    deleteRemoved: () => {
      const removed = newest(true);
      for (const s of removed) put(s.id, null);
      const used = new Set([...songs.values()].flatMap((s) => s.photos));
      for (const photo of new Set(removed.flatMap((s) => s.photos))) if (!used.has(photo)) assets?.delete(photo).catch(() => {});
    },
    addPhoto: async (blob) => (await assets.upload(blob, { type: 'image/jpeg' })).id,
    photoUrl: (id) => `/_blob/${encodeURIComponent(id)}`,
  };
})();
