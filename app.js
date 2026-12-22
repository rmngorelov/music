/* The page itself: what is on screen and what every tap does. */
{
  const $ = (sel, from = document) => from.querySelector(sel);
  const $$ = (sel, from = document) => [...from.querySelectorAll(sel)];
  const { esc } = Draw;
  const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const wide = matchMedia('(min-width: 900px)');

  // Small conveniences that belong to this one device.
  const PREFS = 'guitar-tab-keeper-prefs';
  const prefs = { speed: 100, guitar: true, drums: true, last: '' };
  try { Object.assign(prefs, JSON.parse(localStorage.getItem(PREFS))); } catch { /* first visit, or storage is blocked */ }
  const keepPrefs = () => { try { localStorage.setItem(PREFS, JSON.stringify(prefs)); } catch { /* fine without */ } };

  let open = null; // the song on screen
  let saved = false; // whether it is in the setlist
  let tab = null; // the same song worked out for the chosen way of playing
  let geo = null; // where things sit on the drawn neck
  let fix = null; // while fixing: {} or {p, b, step} for the picked spot
  let kind = 'chord'; // what a tap on the neck writes while fixing: 'chord' or 'note'
  let undo = [];
  let playing = null; // {only} while the band plays
  let job = null; // the one question to Claude in progress
  const can = { ask: false, photos: false, print: !window.claude };
  let alone = false; // true where Claude isn't there to look songs up

  /* ---- Messages ---- */

  let fading;
  function toast(text, label = '', action = null) {
    clearTimeout(fading);
    $('#dock .toast')?.remove();
    const card = document.createElement('div');
    card.className = 'card toast';
    const p = document.createElement('p');
    p.textContent = text;
    card.append(p);
    if (label) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => { card.remove(); action(); };
      card.append(b);
    }
    $('#dock').append(card);
    fading = setTimeout(() => card.remove(), label ? 10000 : 5000);
  }

  /* ---- The neck ---- */

  function drawNeck() {
    const host = $('#neck');
    const width = Math.floor(host.clientWidth);
    if (!width || !tab) return;
    const highest = Math.max(0, ...tab.parts.flatMap((p) => p.bars.flatMap((b) => b.hits.flatMap((h) => h.play.map((n) => n.f)))));
    const frets = Math.min(Music.MAX_FRET, Math.max(5, highest + 1, Math.floor(width / 80)));
    geo = Draw.layout(width, frets, wide.matches || width > 640 ? 28 : 24);
    host.innerHTML = Draw.neck(geo);
    rest();
  }

  function drawBody() {
    const host = $('#strings');
    const width = Math.floor(host.clientWidth);
    if (width) host.innerHTML = Draw.body(width, wide.matches || width > 430 ? 28 : 24);
  }

  function point(notes, label = '', soon = [], words = '') {
    if (!geo) return;
    $('#neck .fingers').innerHTML = Draw.dots(geo, notes);
    $('#neck .ghost').innerHTML = Draw.dots(geo, soon.filter((n) => !notes.some((k) => k.s === n.s && k.f === n.f)), true);
    const say = $('#say');
    say.textContent = words || Music.describe(notes);
    if (label) {
      const b = document.createElement('b');
      b.textContent = label;
      say.prepend(b);
    }
  }

  /** What the neck shows when nothing is playing: the picked spot, or the first shape. */
  function rest() {
    const hit = pickedHit() || tab.parts.flatMap((p) => p.bars.flatMap((b) => b.hits)).find((h) => h.play.length);
    if (hit) point(hit.play, hit.label);
    else point([], '', [], 'Tap the neck to hear a note.');
  }

  function buzz(host, notes) {
    if (calm.matches) return;
    for (const n of notes) {
      const line = $(`${host} .string[data-s="${n.s}"]`);
      line?.classList.remove('ring');
      void line?.getBoundingClientRect(); // restart the animation
      line?.classList.add('ring');
    }
  }

  function neckTap({ s, f }) {
    const note = Music.NOTE_NAMES[Music.mod12(Music.pitch(s, f))];
    Sound.once([{ s, f }]);
    buzz('#neck', [{ s, f }]);
    if (fix?.step !== undefined) {
      if (kind === 'chord' && s < 5) { toast('Power chords start on one of the two thickest strings. Tap there, or switch to One note.'); return; }
      setHit(kind === 'chord' ? `${note}5@${s}` : `${s}/${f}`);
      return;
    }
    if (playing) return;
    point([{ s, f, finger: '' }], '', [], f === 0 ? `The open ${Music.STRING_NAMES[s]} string is ${/^[AEIO]/.test(note) ? 'an' : 'a'} ${note}.` : `Fret ${f} on the ${Music.STRING_NAMES[s]} string is ${/^[AEIO]/.test(note) ? 'an' : 'a'} ${note}.`);
  }

  // Phones only allow sound once a tap is finished, so touch listens for clicks.
  $('#neck').addEventListener('click', (e) => {
    const peg = e.target.closest('.peg');
    if (peg) { neckTap({ s: Number(peg.dataset.s), f: 0 }); return; }
    if (!e.target.closest('.touch')) return;
    const box = $('#neck svg').getBoundingClientRect();
    neckTap(Draw.spot(geo, ((e.clientX - box.left) * geo.width) / box.width, e.clientY - box.top));
  });
  $('#neck').addEventListener('keydown', (e) => {
    const peg = e.target.closest('.peg');
    if (peg && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); e.stopPropagation(); neckTap({ s: Number(peg.dataset.s), f: 0 }); }
  });
  let brushed = 0; // the string last touched while strumming across the body
  const pluck = (e) => {
    const s = Number(e.target.closest('.pluck')?.dataset.s);
    if (!s || s === brushed) return;
    brushed = s;
    Sound.once([{ s, f: 0 }]);
    buzz('#strings', [{ s }]);
  };
  let mouse = false; // a mouse can also strum by dragging; a finger drag scrolls the page
  $('#strings').addEventListener('pointerdown', (e) => { brushed = 0; mouse = e.pointerType === 'mouse'; if (mouse) pluck(e); });
  $('#strings').addEventListener('pointermove', (e) => { if (mouse && e.buttons) pluck(e); });
  $('#strings').addEventListener('click', (e) => { if (!mouse) pluck(e); });

  /* ---- The song on paper ---- */

  const SURE = {
    high: 'Claude found these chords. The strumming is kept simple, so it may not match your teacher’s sheet exactly.',
    medium: 'Claude is fairly sure about this one. Play it along with the record to check.',
    low: 'Claude is guessing here. Ask your teacher before you practice it.',
  };

  const foundFor = (song) => ['lookup', 'sheet', 'library', 'web'].includes(song.source); // rather than written by her
  const risky = (song) => foundFor(song) && !song.checked && (song.sure === 'low' || song.problems > 0);

  /** A few words beside the title. The full story is under the tab, or above it when Claude is guessing. */
  function badge(song) {
    if (!foundFor(song)) return '';
    const words = song.checked ? 'Teacher checked' : risky(song) ? 'Needs checking' : song.source === 'library' ? 'From the song library' : song.source === 'sheet' ? 'From your sheet' : song.sure === 'high' ? 'Claude is confident' : 'Claude is fairly sure';
    return `<span class="badge">${words}</span>`;
  }

  function trust(song) {
    if (!foundFor(song)) return '';
    const words = song.checked ? 'Checked with your teacher.'
      : song.source === 'library' ? 'Worked out by ear by people on HookTheory. The strumming is kept simple, so it may not match your teacher’s sheet exactly.'
      : song.source === 'sheet' ? (song.sure !== 'low' ? 'Copied from a photo of your sheet.' : song.photos.length ? 'Copied from the photo, but some of it was hard to read. Compare them before you play.' : 'Copied from a photo that was hard to read in places. Ask your teacher before you practice it.')
      : song.problems ? 'Some of these notes didn’t add up. Ask your teacher before you practice it.' : SURE[song.sure] || SURE.medium;
    const links = (song.links || []).filter((l) => /^https:\/\//.test(l.url)).slice(0, 4);
    return `<div class="trust">
      <p>${words}${song.note ? ` ${esc(song.note)}` : ''}</p>
      ${song.source === 'library' ? `<p>Chords by <a href="${esc(links[0]?.url || 'https://www.hooktheory.com/theorytab')}" target="_blank" rel="noopener noreferrer">HookTheory contributors</a>, simplified, <a href="https://creativecommons.org/licenses/by-nc-sa/3.0/" target="_blank" rel="noopener noreferrer">CC BY-NC-SA 3.0</a></p>` : links.length ? `<p>Looked at: ${links.map((l) => `<a href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.site)}</a>`).join(', ')}</p>` : ''}
      <label><input type="checkbox" id="checked"${song.checked ? ' checked' : ''}> My teacher says it’s right</label>
    </div>`;
  }

  function ways() {
    const hits = tab.parts.flatMap((p) => p.bars.flatMap((b) => b.hits));
    const chords = hits.some((h) => h.chord);
    if (!chords && !hits.some((h) => h.notes?.length > 1)) return '';
    const options = [['finger', 'One finger'], ['power', chords ? 'Power chords' : 'As written'], ...(chords ? [['open', 'Open chords']] : [])];
    return `<fieldset class="ways"><legend>How do you want to play it?</legend>${options.map(([value, words]) => `<label><input type="radio" name="way" value="${value}"${tab.mode === value ? ' checked' : ''}>${words}</label>`).join('')}</fieldset>`;
  }

  function partBlock(part, p) {
    const head = fix
      ? `<input type="text" aria-label="Part name" data-part="${p}" data-field="name" maxlength="40" value="${esc(part.name)}"><span>play it</span><input type="number" aria-label="Times to play it" data-part="${p}" data-field="times" min="1" max="8" value="${part.times}"><span>times</span>`
      : `<h3>${esc(part.name)}</h3>${part.times > 1 ? `<span>${part.times} times</span>` : ''}`;
    const extra = fix
      ? `<div class="tools"><button class="tool" data-do="addbar" data-p="${p}">Add a bar</button>${part.bars.length > 1 ? `<button class="tool" data-do="dropbar" data-p="${p}">Take off the last bar</button>` : ''}${open.parts.length > 1 ? `<button class="tool" data-do="droppart" data-p="${p}">Remove this part</button>` : ''}</div>` : '';
    return `<section class="part"><div class="parthead">${head}${!fix && open.parts.length > 1 ? `<button class="quiet" data-do="loop" data-p="${p}">Loop this</button>` : ''}</div><div class="rows" data-p="${p}"></div>${extra}</section>`;
  }

  function photos(song) {
    if (!song.photos?.length) return '';
    return `<div class="photos">${song.photos.map((id) => `<button data-do="zoom" data-id="${esc(id)}" aria-label="Look closer at the photo"><img src="${esc(Store.photoUrl(id))}" alt="Photo of the sheet for ${esc(song.title)}" loading="lazy"></button>`).join('')}</div>`;
  }

  function drawSheet() {
    const song = open;
    const listen = `https://www.youtube.com/results?search_query=${encodeURIComponent(`${song.title} ${song.artist}`.trim())}`;
    const bare = !song.parts.length;
    $('#sheet').innerHTML = `
      <header class="title"><div><h2 tabindex="-1">${esc(song.title)}</h2>${song.artist || foundFor(song) ? `<p>${esc(song.artist)}${bare ? '' : badge(song)}</p>` : ''}</div>
        ${saved ? '' : '<button class="tool" data-do="keep">Add to my setlist</button>'}</header>
      ${fix ? `<div class="fields">
          <label>Song<input type="text" data-field="title" maxlength="90" value="${esc(song.title)}"></label>
          <label>Who plays it<input type="text" data-field="artist" maxlength="90" value="${esc(song.artist)}"></label>
          <label>Beats a minute<input type="number" data-field="bpm" min="40" max="220" value="${song.bpm}"></label>
          <label>Beats in a bar<input type="number" data-field="beats" min="2" max="12" value="${song.beats}"></label></div>` : !bare && risky(song) ? trust(song) : ''}
      ${bare ? `<p class="trust">This is just the photo so far.</p>${photos(song)}` : fix ? '' : ways()}
      ${tab.parts.map(partBlock).join('')}
      ${fix ? '<div class="tools"><button class="tool" data-do="addpart">Add another part</button></div>' : `
        ${bare || risky(song) ? '' : trust(song)}
        ${!bare && can.ask ? '<form id="change"><label for="wish">Something not right? Say what to change.</label><div class="ask"><input id="wish" type="text" maxlength="300" placeholder="The second chord should be D" enterkeyhint="send"><button class="tool">Change it</button></div></form>' : ''}
        <div class="tools">
          ${bare ? `${can.ask ? '<button class="go" data-do="read">Turn it into a tab</button>' : ''}<button class="tool" data-do="write">Write the tab myself</button>` : `${can.print ? '<button class="tool" data-do="print">Print the sheet</button>' : ''}${saved ? '<button class="tool" data-do="send">Send this song</button>' : ''}<button class="tool" data-do="fix">Fix it by hand</button>`}
          ${bare ? '' : `<a class="tool" href="${esc(listen)}" target="_blank" rel="noopener noreferrer">Hear the real song</a>`}
          ${saved && can.photos ? '<button class="tool" data-do="attach">Add a photo</button>' : ''}
          ${saved ? '<button class="tool" data-do="remove">Remove</button>' : ''}
        </div>
        ${bare ? '' : photos(song)}`}`;
    drawRows();
  }

  function drawRows() {
    document.body.classList.toggle('fixing', !!fix);
    for (const host of $$('.rows')) {
      const p = Number(host.dataset.p);
      host.innerHTML = Draw.tab(tab.parts[p], p, tab.beats, Math.floor(host.clientWidth) || 340, fix ? { ...fix } : null);
    }
  }

  function drawAmp() {
    const amp = $('#amp');
    amp.classList.toggle('fix', !!fix);
    amp.hidden = !open.parts.length;
    if (fix) {
      const hit = pickedHit();
      const where = fix.step === undefined ? 'Tap a number to change it, or a gap to add one. Then tap the neck where your finger should go.'
        : `Bar ${fix.b + 1}, beat ${Draw.count(fix.step, tab.parts[fix.p].split)}. Tap the neck, or type a chord or string/fret.`;
      amp.innerHTML = `<p>${where}</p>
        ${fix.step === undefined ? '' : `<input id="what" type="text" aria-label="Chord, or string and fret" autocapitalize="off" autocomplete="off" spellcheck="false" value="${esc(hit ? hit.mute ? 'x' : hit.notes ? Music.writeNotes(hit.notes) : hit.chord.name : '')}">
          <button class="tool" data-do="kind" aria-pressed="${kind === 'chord'}" data-kind="chord">Chord</button><button class="tool" data-do="kind" aria-pressed="${kind === 'note'}" data-kind="note">One note</button>
          <button class="tool" data-do="take">Take it out</button>`}
        <button class="tool" data-do="undo"${undo.length ? '' : ' disabled'}>Undo</button><button class="go" data-do="done">Done</button>`;
    } else {
      const icon = playing ? '<path d="M3 3h14v14H3z"/>' : '<path d="M4 1.500v17l14-8.500z"/>';
      amp.innerHTML = `<button class="go play" data-do="${playing ? 'stop' : 'play'}" aria-label="${playing ? 'Stop' : 'Play'}"><svg width="20" height="20" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">${icon}</svg><b>${playing ? 'Stop' : 'Play'}</b></button>
        <div class="speed"><label for="speed">Speed <output id="speedout">${prefs.speed}%</output></label><input id="speed" type="range" min="40" max="100" step="5" value="${prefs.speed}"></div>
        <button class="lamp" data-do="guitar" aria-pressed="${prefs.guitar}">Guitar</button><button class="lamp" data-do="drums" aria-pressed="${prefs.drums}">Drums</button>`;
    }
  }

  function refresh() {
    tab = Music.arrange(open, open.mode || 'power');
    $('article').dataset.way = tab.mode;
    drawSheet();
    drawNeck();
    drawAmp();
  }

  function show(song, isSaved) {
    halt();
    open = Store.mend(song.id, song);
    saved = isSaved;
    fix = null;
    undo = [];
    refresh();
  }

  /* ---- Playing ---- */

  let awake = null;
  async function stayAwake(on) { // the screen shouldn't go dark while her hands are on the guitar
    try {
      if (on) awake = await navigator.wakeLock?.request('screen');
      else { await awake?.release(); awake = null; }
    } catch { /* not allowed here */ }
  }

  function halt() {
    if (!playing) return;
    Sound.stop();
    playing = null;
    $('.countin')?.remove();
    $('.hit.now')?.classList.remove('now');
    stayAwake(false);
    drawAmp();
    rest();
  }

  function play(only = null) {
    halt();
    const { events, beats } = Music.timeline(tab, only);
    const where = (notes) => Music.writeNotes(notes);
    let shape = '';
    let row = null;
    const ok = Sound.play({
      events, beats, perBar: open.beats, bpm: open.bpm, feel: open.feel, bright: tab.mode === 'open',
      live: { speed: () => prefs.speed / 100, guitar: () => prefs.guitar, drums: () => prefs.drums },
      onCount: (number) => {
        $('.countin')?.remove();
        const n = document.createElement('div');
        n.className = 'countin';
        n.textContent = number;
        $('#neck').append(n);
      },
      onHit: (e, i) => {
        $('.countin')?.remove();
        $('.hit.now')?.classList.remove('now');
        const el = document.getElementById(`h-${e.part}-${e.bar}-${e.hit}`);
        el?.classList.add('now');
        buzz('#neck', e.notes);
        if (where(e.notes) !== shape) {
          shape = where(e.notes);
          let next = [];
          for (let k = 1; k < events.length && !next.length; k++) {
            const later = events[(i + k) % events.length];
            if (later.notes.length && where(later.notes) !== shape) next = later.notes;
          }
          point(e.notes, tab.parts[e.part].bars[e.bar].hits[e.hit].label, next);
        }
        const line = el?.closest('.row');
        if (line && line !== row) {
          row = line;
          const box = line.getBoundingClientRect();
          const top = getComputedStyle($('#neck')).position === 'sticky' ? $('#neck').getBoundingClientRect().bottom : 0;
          if (box.top < top || box.bottom > $('#amp').getBoundingClientRect().top) line.scrollIntoView({ block: 'center', behavior: calm.matches ? 'auto' : 'smooth' });
        }
      },
    });
    if (!ok) { toast('There’s nothing to play yet, or this browser can’t make sound.'); return; }
    playing = { only };
    stayAwake(true);
    drawAmp();
  }
  document.addEventListener('visibilitychange', () => { if (document.hidden) halt(); });

  /* ---- Fixing a tab by hand ---- */

  const pickedHit = () => (fix?.step === undefined ? null : tab.parts[fix.p]?.bars[fix.b]?.hits.find((h) => h.step === fix.step));

  /** Every change goes through here, so every change is saved and can be undone. */
  function edit(change) {
    if (!saved) keep('Added to your setlist, so this version is yours to change.');
    undo = [...undo.slice(-40), JSON.stringify(open)];
    change(open);
    Store.save(open);
    refresh();
  }

  function keep(words) {
    open.id = newId();
    open.added = new Date().toISOString();
    saved = true;
    prefs.last = open.id;
    keepPrefs();
    Store.save(open);
    address(`song-${open.id}`);
    renderList();
    toast(words);
  }

  function pick(p, b, step) {
    fix = { p, b, step };
    const hit = pickedHit();
    if (hit) kind = hit.chord || hit.play.length > 1 ? 'chord' : 'note';
    const focused = document.activeElement?.id;
    drawRows();
    if (/^h-/.test(focused)) document.getElementById(focused)?.focus(); // keep a keyboard user's place
    drawAmp();
    if (hit) { Sound.once(hit.play, false); point(hit.play, hit.label); }
  }

  const tidy = (typed) => typed.replace(/\s+/g, '').replace(/^[a-g]/, (c) => c.toUpperCase());

  /** Puts a chord or notes at the picked spot. Null takes out what is there. */
  function setHit(what) {
    const { p, b, step } = fix;
    const part = tab.parts[p];
    const { hits } = part.bars[b];
    const old = pickedHit();
    if (what === null) {
      if (old) edit((song) => { song.parts[p].bars[b] = Music.writeBar(hits.filter((h) => h !== old)); });
      return;
    }
    const { hits: [fresh], errors } = Music.parseBar(`${Draw.count(step, part.split)}:${what}`, open.beats, open.feel);
    if (!fresh || errors.length) { toast('Try a chord like G or Em, or a string and fret like 5/7.'); return; }
    // The same chord strummed several times in a row is one idea, so it changes together.
    const run = new Set([old]);
    if (old?.chord && fresh.chord) {
      const i = hits.indexOf(old);
      for (let k = i + 1; hits[k]?.chord?.name === old.chord.name; k++) run.add(hits[k]);
      for (let k = i - 1; hits[k]?.chord?.name === old.chord.name; k--) run.add(hits[k]);
    }
    const swap = (h) => ({ ...fresh, beat: h.beat, sub: h.sub, at: h.at });
    const next = hits.map((h) => (run.has(h) ? swap(h) : h));
    if (!old) next.push(fresh);
    edit((song) => { song.parts[p].bars[b] = Music.writeBar(next); });
    const now = pickedHit();
    if (now) Sound.once(now.play, false);
    const was = old?.chord?.name;
    if (!was || !fresh.chord || was === fresh.chord.name) return;
    const more = tab.parts.some((q) => q.bars.some((x) => x.hits.some((h) => h.chord?.name === was)));
    if (more) {
      toast('Changed in this bar.', `Change every ${was}`, () => edit((song) => {
        song.parts.forEach((q, i) => { q.bars = q.bars.map((_, j) => Music.writeBar(tab.parts[i].bars[j].hits.map((h) => (h.chord?.name === was ? swap(h) : h)))); });
      }));
    }
  }

  /** A tap on a gap adds whatever was played just before it. */
  function fillGap(p, b, step) {
    fix = { p, b, step };
    const before = tab.parts[p].bars.slice(0, b + 1).flatMap((bar, i) => bar.hits.filter((h) => i < b || h.step < step));
    const last = before.reverse().find((h) => !h.mute) || tab.parts[p].bars.flatMap((bar) => bar.hits).find((h) => !h.mute);
    kind = last?.notes?.length === 1 ? 'note' : 'chord';
    setHit(!last ? 'E5' : last.notes ? Music.writeNotes(last.notes) : last.chord.name + (last.chord.pin ? `@${last.chord.pin}` : ''));
  }

  function writeOne(title = '') {
    const song = { id: newId(), title: title || 'My song', artist: '', bpm: 100, beats: 4, feel: 'straight', sure: 'high', note: '', source: 'hand', added: new Date().toISOString(),
      parts: [{ name: 'Chorus', times: 2, bars: ['1:G 2:G 3:G 4:G', '1:D 2:D 3:D 4:D', '1:Em 2:Em 3:Em 4:Em', '1:C 2:C 3:C 4:C'] }] };
    Store.save(song);
    go(song.id);
    startFixing();
  }

  function startFixing() {
    halt();
    fix = {};
    if (open.parts.length) refresh();
    else edit((song) => { song.parts = [{ name: 'Chorus', times: 1, bars: ['1:G 2:G 3:G 4:G', '', '', ''] }]; });
  }

  /* ---- Asking Claude ---- */

  const TROUBLE = {
    absent: 'Looking songs up isn’t available here. You can still write the tab yourself.',
    not_granted: 'This page isn’t allowed to ask Claude yet. You can switch that on in the page’s Permissions menu.',
    sampling_disabled: 'Claude isn’t available on this account, so songs can’t be looked up.',
    usage_limit: 'You’ve reached your Claude limit for now. Try again later.',
    rate_limited: 'That’s a lot of questions at once. Wait a minute, then try again.',
    session_expired: 'You’ve been signed out of Claude. Sign in, then try again.',
    refused: 'Claude couldn’t help with that one. Try typing just the song’s name.',
    images_unavailable: 'Claude can’t read photos here.',
    image_rejected: 'That picture couldn’t be read. Try a sharper photo.',
    trouble: 'The connection dropped before Claude finished. Try again.',
  };

  function jobCard(words, buttons = [], busy = false, extra = null) {
    $('#dock .job')?.remove();
    if (!words) return;
    const card = document.createElement('div');
    card.className = `card job${buttons.length > 1 ? ' choices' : ''}`;
    const p = document.createElement('p');
    p.textContent = words;
    card.append(p);
    if (extra) card.append(extra);
    for (const [label, action] of buttons) {
      const b = document.createElement('button');
      b.textContent = label;
      b.onclick = () => { jobCard(''); action(); };
      card.append(b);
    }
    if (busy) card.append(document.createElement('i'));
    $('#dock').prepend(card);
  }

  /** Asks one question and hands back {songs} or null. All the waiting, stopping
      and things that can go wrong are dealt with here. */
  async function ask({ words, build, images, retry, tier = 'complex', fresh = false, fallback = [] }) {
    job?.abort();
    const mine = (job = new AbortController());
    const waiting = (text) => { if (job === mine) jobCard(text, [['Stop', () => mine.abort()]], true); };
    waiting(words);
    $('#make').disabled = true;
    const again = ['Try again', retry];
    try {
      const sample = await Store.ability('sample');
      if (!sample) throw { code: 'absent' };
      const limits = await sample.limits().catch(() => ({}));
      if (images && !limits.images) throw { code: 'images_unavailable' };
      const search = !images && !!limits.webSearch;
      const options = { modelTier: tier, signal: mine.signal, onText: () => waiting('Writing out the tab…') };
      if (images) options.images = images;
      else if (search) options.webSearch = true;
      if (fresh) options.cache = false;
      const reply = await sample(build(search), options);
      const answer = Ask.read(reply.text);
      if (job !== mine) return null;
      if (!answer.songs) { jobCard(answer.why, [...(answer.retry ? [again] : []), ...fallback, ['Close', () => {}]]); return null; }
      jobCard('');
      const links = (Array.isArray(reply.sources) ? reply.sources : []).flatMap((s) => {
        try { const u = new URL(s.url); return u.protocol === 'https:' ? [{ url: u.href, site: u.hostname.replace(/^www\./, '') }] : []; } catch { return []; }
      });
      answer.links = links.filter((l, i) => links.findIndex((k) => k.site === l.site) === i).slice(0, 4);
      return answer;
    } catch (e) {
      if (job !== mine) return null;
      if (mine.signal.aborted || e?.code === 'cancelled') { jobCard(''); return null; }
      const code = e?.reason === 'usage_limit' ? 'usage_limit' : e?.code;
      const over = ['absent', 'not_granted', 'sampling_disabled', 'images_unavailable'].includes(code);
      jobCard(TROUBLE[code] || TROUBLE.trouble, [...(over ? [] : [again]), ...fallback, ['Close', () => {}]]);
      return null;
    } finally {
      if (job === mine) { job = null; $('#make').disabled = false; }
    }
  }

  /** Sheets she has photographed or had checked show Claude how her teacher writes. */
  const teacherStyle = () => Store.all().filter((s) => s.parts?.length && (s.source === 'sheet' || s.checked)).slice(0, 3);

  async function lookUp(name, remember, fresh = false) {
    const answer = await ask({
      words: `Looking up “${name}”. This can take up to a minute.`, fresh, retry: () => lookUp(name, remember, true),
      build: (search) => Ask.lookup({ song: name, remember, search, examples: teacherStyle() }),
      fallback: [['Write it myself', () => writeOne(name)]],
    });
    if (!answer) return;
    const song = { ...answer.songs[0], id: newId(), source: 'lookup', links: answer.links, added: new Date().toISOString() };
    Store.save(song);
    $('#find').reset();
    suggest();
    arrive(song.id, song.title, 'Added to your setlist.');
  }

  /** Opens a finished answer, unless that would cut her off in the middle of something else. */
  function arrive(id, title, words) {
    if ((playing || fix) && open.id !== id) toast(`${title} is ready, and it’s in your setlist.`, 'Open it', () => go(id));
    else { go(id); toast(words); }
  }

  async function changeIt(wish, asked = open, fresh = false) {
    const answer = await ask({ words: 'Changing the tab…', tier: 'default', fresh, retry: () => changeIt(wish, asked, true), build: () => Ask.change(asked, wish) });
    if (!answer) return;
    const { title, artist, bpm, beats, feel, parts, sure, note, problems } = answer.songs[0];
    const changes = { title, artist, bpm, beats, feel, parts, sure, note, problems };
    if (open.id === asked.id) {
      edit((song) => Object.assign(song, changes));
      toast('Changed.', 'Undo', back);
      return;
    }
    // She has moved on to another song, so the change goes to the one she asked about.
    const mine = Store.get(asked.id) || { ...asked, id: newId(), added: new Date().toISOString() };
    Store.save({ ...mine, ...changes });
    toast(`${title} is changed.`, 'Open it', () => go(mine.id));
  }

  /** Makes a phone photo small enough to keep. Redrawing it also strips the
      location a phone hides inside its pictures. */
  async function shrink(file) {
    const url = await new Promise((done, fail) => { const r = new FileReader(); r.onload = () => done(r.result); r.onerror = fail; r.readAsDataURL(file); });
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1800 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
    return new Promise((done, fail) => canvas.toBlob((b) => (b ? done(b) : fail()), 'image/jpeg', 0.86));
  }

  /** Keeps the photo first and reads it second, so the sheet is safe whatever happens next. */
  async function photograph(file, onto = null) {
    let blob, photo;
    try { blob = await shrink(file); } catch { toast('That picture couldn’t be opened. Try a JPG or PNG photo.'); return; }
    jobCard('Saving the photo…', [], true);
    try { photo = await Store.addPhoto(blob); } catch (e) {
      jobCard(e?.code === 'quota_or_state' ? 'There’s no room left for photos. Remove some old songs, delete them from “Removed songs”, then try again.' : 'The photo didn’t save. Check your connection and try again.', [['Try again', () => photograph(file, onto)], ['Close', () => {}]]);
      return;
    }
    jobCard('');
    const now = new Date();
    const song = onto ? { ...Store.get(onto) } : { id: newId(), title: `Sheet from ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}`, artist: '', bpm: 100, beats: 4, feel: 'straight', parts: [], sure: 'high', note: '', source: 'sheet', added: now.toISOString() };
    song.photos = [...(song.photos || []), photo];
    Store.save(song);
    go(song.id);
    toast('Photo saved. This sheet can’t get lost now.');
    if (!song.parts.length && can.ask) readSheet(song.id, blob);
  }

  async function readSheet(id, blob, fresh = false) {
    const answer = await ask({
      words: 'Reading your teacher’s sheet…', images: blob, fresh, retry: () => readSheet(id, blob, true), build: () => Ask.sheet(),
      fallback: [['Write it myself', () => { go(id); startFixing(); }]],
    });
    const kept = Store.get(id);
    if (!answer || !kept) return;
    // One photo can hold several songs. The first fills this entry, unless she has
    // started writing in it herself, and the rest get entries of their own.
    const ids = answer.songs.map((found, i) => {
      const title = /^(practice sheet|untitled)$/i.test(found.title) ? kept.title : found.title;
      const song = { ...kept, ...found, title, id: i || kept.parts.length ? newId() : id, source: 'sheet', photos: kept.photos };
      Store.save(song);
      return song.id;
    });
    arrive(ids[0], Store.get(ids[0]).title, ids.length > 1 ? `Found ${ids.length} songs on that sheet.` : 'Now you can play it.');
  }

  /* ---- The setlist ---- */

  const sameName = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  const everything = () => [...Store.all().map((s) => ({ ...s, href: `#song-${s.id}` })), ...STARTERS.filter((s) => !Store.all().some((k) => sameName(k.title, s.title))).map((s) => ({ ...s, href: `#try-${s.id}` }))];
  const entry = (s) => `<li><a href="${esc(s.href)}"${open?.id === s.id && (wide.matches || document.body.dataset.view === 'song') ? ' aria-current="true"' : ''}><span>${esc(s.title)}</span><small>${esc(s.parts && !s.parts.length ? 'Photo only' : s.artist)}</small></a></li>`;

  function renderList() {
    const all = everything();
    const mine = all.filter((s) => s.href.startsWith('#song'));
    const warm = all.filter((s) => s.href.startsWith('#try') && !CLASS.some((c) => c.id === s.id));
    $('#songs').innerHTML = mine.map(entry).join('');
    $('#starters').innerHTML = warm.map(entry).join('');
    $('#warm').hidden = !warm.length;
    $('#class-songs ul').innerHTML = CLASS.map((c) => { const mine = herOwn(c); return entry({ ...c, id: mine?.id || c.id, href: mine ? `#song-${mine.id}` : `#try-${c.id}` }); }).join('');
    $('#empty').hidden = mine.length > 0;
    $('#empty').textContent = Store.state === 'loading' ? 'Getting your songs…'
      : Store.state === 'slow' ? 'Your saved songs can’t be reached yet. The ones below still work.'
      : Store.state === 'browser' ? 'Songs you make are kept here.' : 'Songs you make or photograph are kept here.';
    $('#where').hidden = Store.state !== 'browser';
    $('#where').textContent = `Saved in this browser only.${apple && !installed ? ' On an iPad or iPhone, add this page to your Home Screen before you make songs. Otherwise Safari can clear them if you don’t open it for a week.' : ''}`;
    $('#snap').hidden = !Store.canKeepPhotos;
    const removed = Store.removed();
    $('#removed').hidden = !removed.length;
    $('#removed ul').innerHTML = removed.map((s) => `<li><span>${esc(s.title)}</span><button class="quiet" data-do="restore" data-id="${esc(s.id)}">Bring back</button></li>`).join('');
    const empty = $('#removed [data-do="empty"]');
    delete empty.dataset.sure;
    empty.textContent = 'Delete these for good';
  }

  /** Away from Claude, songs come from the song library instead. */
  function withoutClaude() {
    alone = true;
    $('#q').placeholder = 'Song name, or a song link';
    $('#find details').hidden = true;
    $('#make').textContent = 'Find the tab';
  }

  // Safari clears what a page has saved if it isn't opened for a week, but leaves Home Screen apps alone.
  const apple = /iPad|iPhone/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = navigator.standalone || matchMedia('(display-mode: standalone)').matches;

  /** Points out a song she already has before asking Claude for it again. */
  function suggest() {
    const typed = Library.called($('#q').value).toLowerCase();
    const near = typed.length < 3 ? [] : everything().filter((s) => (s.title.length > 2 && typed.includes(s.title.toLowerCase())) || `${s.title} ${s.artist}`.toLowerCase().includes(typed)).slice(0, 3);
    $('#near').innerHTML = near.map((s) => `<a href="${esc(s.href)}">You already have ${esc(s.title)}. Open it</a>`).join('');
    offered = typed.length < 3 ? [] : Library.search(typed, 4).filter((f) => f.score >= 25);
    offer(offered, 'In the song library');
  }

  /* ---- The song library ---- */

  let offered = []; // the library songs on show, best first
  function offer(found, words) {
    offered = found;
    if (!found.length) return;
    $('#near').insertAdjacentHTML('beforeend', `<p>${words}</p>${found.map((f, n) => `<button type="button" data-do="take-song" data-n="${n}"><b>${esc(f.row[0])}</b> ${esc(f.row[1])}</button>`).join('')}`);
  }

  function takeSong(row) {
    const song = { ...Library.song(row), id: newId(), added: new Date().toISOString() };
    Store.save(song);
    $('#find').reset();
    suggest();
    arrive(song.id, song.title, 'Added to your setlist.');
  }

  /** Finds a song without Claude. */
  async function findSong(name) {
    const mine = ['Write it myself', () => writeOne(name)];
    jobCard('Looking in the song library…', [], true);
    try { await Library.load(); } catch {
      jobCard('The song library couldn’t be loaded. Check your connection and try again.', [['Try again', () => findSong(name)], mine, ['Close', () => {}]]);
      return;
    }
    const found = Library.search(name, 6);
    const good = found.filter((f) => f.score >= 75);
    if (good.length === 1) { jobCard(''); takeSong(good[0].row); return; }
    if (found.length) {
      jobCard('');
      $('#near').innerHTML = '';
      offer(good.length ? good : found, good.length ? 'Which one?' : 'Did you mean one of these?');
      $('#near').insertAdjacentHTML('beforeend', '<button type="button" class="none" data-do="none-of-these">None of these</button>');
      $('#near .none').dataset.name = name;
      $('#near button')?.focus();
      return;
    }
    nothingFound(name);
  }

  /** A page can't read tab sites by itself, so it points a person at them. */
  function nothingFound(name) {
    const q = encodeURIComponent(name);
    const places = document.createElement('p');
    places.className = 'places';
    places.innerHTML = [['Songsterr', `https://www.songsterr.com/?pattern=${q}`], ['Ultimate Guitar', `https://www.ultimate-guitar.com/search.php?search_type=title&value=${q}`], ['YouTube lessons', `https://www.youtube.com/results?search_query=${q}+easy+guitar+lesson`]]
      .map(([label, url]) => `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${label}</a>`).join(' ');
    jobCard(`“${name}” isn’t in the song library, which only has the biggest hits since mid-2021. A grown-up can find other new songs on the Claude page and send them here. Or look on these pages:`, [['Write it myself', () => writeOne(name)], ['Close', () => {}]], false, places);
  }

  /* ---- Class songs ---- */

  const CLASS = CLASS_SONGS.map(([title, artist]) => ({ id: Library.plain(title).replace(/ /g, '-'), title, artist }));

  /** Her own copy of a class song, if she has one. Other songs can share its name, so who plays it counts too. */
  function herOwn({ title, artist }) {
    const names = (who) => Library.plain(who).split(' ').filter((w) => w && w !== 'the' && w !== 'and');
    return Store.all().find((s) => Library.plain(s.title) === Library.plain(title) && (!s.artist || names(s.artist).some((w) => names(artist).includes(w))));
  }

  /** A song she can play without adding it: a built-in one, or a class song once the library is here. */
  function tryOut(id) {
    const builtIn = STARTERS.find((s) => s.id === id);
    if (builtIn) return builtIn;
    const wanted = CLASS.find((s) => s.id === id);
    const row = wanted && Library.search(`${wanted.title} ${wanted.artist}`, 1)[0]?.row;
    return row ? { ...Library.song(row), id } : null;
  }

  /** The first class song has to wait for the library. */
  async function bring({ id, title }) {
    const name = `try-${id}`;
    toast(`Getting ${title}…`);
    try { await Library.load(); } catch {
      toast(`${title} couldn’t be loaded. Check your connection and try again.`, 'Try again', () => { address(name); route(name); });
      return;
    }
    $('#dock .toast')?.remove();
    if (at === name) route(name); // unless she has moved on
  }

  let listAt = 0; // how far down the lists she was when she opened a song
  let at = null; // the address the screen is showing
  function address(name, replace = false) {
    at = name;
    if (location.hash.slice(1) === name) return;
    if (replace) { // so that Back doesn't land on a song link again
      try { history.replaceState(null, '', `#${name}`); return; } catch { /* some frames refuse this */ }
    }
    location.hash = name;
  }

  function go(id, replace = false) {
    address(`song-${id}`, replace);
    route(at);
  }

  const ready = () => Store.state === 'cloud' || Store.state === 'browser';

  /* ---- Songs sent from another device ---- */

  /** Adds a song that came in a link, whether the link was opened or pasted in.
      Her own changes are never written over without asking. */
  function receive(code, opened = false) {
    const song = Send.unpack(code);
    if (!song) {
      if (opened) { address('', true); route(at); }
      toast('That song link is broken or incomplete. Ask for it to be sent again.');
      return;
    }
    const mine = Store.find(song.id);
    if (mine && !mine.gone && !Send.same(mine, song)) {
      go(mine.id, opened);
      jobCard(`You already have ${mine.title}, but the one in this link is different.`, [
        ['Use the new one', () => { go(mine.id); edit((s) => Object.assign(s, song, { mode: s.mode })); toast('Changed.', 'Undo', back); }],
        ['Keep both', () => { const id = newId(); Store.save({ ...song, id, added: new Date().toISOString() }); go(id); }],
        ['Keep mine', () => {}],
      ]);
      return;
    }
    const known = mine && Send.same(mine, song);
    const id = known ? mine.id : mine || !song.id ? newId() : song.id;
    const { sure, note, checked, source } = song;
    Store.save(known ? { ...mine, sure, note, checked: checked || mine.checked, source, gone: false } : { ...song, id, added: new Date().toISOString() });
    go(id, opened);
    if (known && !mine.gone) toast(`You already have ${song.title}.`);
    else if (opened && apple && !installed) {
      jobCard(`Added ${song.title} here in Safari. The app on your Home Screen keeps its own songs. If you use that one, copy the link and paste it into the box where you add a song.`, [
        ['Copy link', async () => { if (await copied(Send.link(song, home()))) toast('Copied. Now open the app and paste it.'); }], ['OK', () => {}]]);
    } else toast(`Added ${song.title} to your setlist.`);
  }

  // On claude.ai the link has to lead to the public page, because only that one opens without signing in.
  const home = () => (window.claude || location.protocol !== 'https:' ? Send.HOME : location.origin + location.pathname);

  /** Copies a link, or shows it to be copied by hand where that isn't allowed. */
  async function copied(link) {
    try { await navigator.clipboard.writeText(link); return true; } catch {
      const box = document.createElement('input');
      box.type = 'text';
      box.readOnly = true;
      box.value = link;
      box.setAttribute('aria-label', 'Song link');
      jobCard('Copy this link and send it to the other device.', [['Done', () => {}]], false, box);
      box.focus();
      box.select();
      return false;
    }
  }

  function route(name = location.hash.slice(1)) {
    at = name;
    const [, type, id] = /^(song|try|get)-([\w-]+)$/.exec(name) || [];
    if (type === 'get' && ready()) { receive(id, true); return; }
    const song = type === 'song' ? Store.get(id) : type === 'try' ? tryOut(id) : null;
    const wanted = type === 'try' && !song && !Library.size && CLASS.find((s) => s.id === id);
    if (wanted) bring(wanted);
    const view = song ? 'song' : 'home';
    if (document.body.dataset.view !== view) {
      if (song) listAt = scrollY;
      document.body.dataset.view = view;
      scrollTo(0, song ? 0 : listAt);
    } else if (song && open?.id !== id) scrollTo(0, 0);
    if (song) {
      prefs.last = id;
      keepPrefs();
      show(song, type === 'song');
      if (!wide.matches) $('.title h2')?.focus({ preventScroll: true });
    } else if (!wide.matches) halt();
    if (!open) { // a wide screen always has room for a song, so start with the last one she had open
      const last = Store.get(prefs.last);
      show(last || tryOut(prefs.last) || STARTERS[0], !!last);
    }
    drawBody();
    renderList();
  }

  /* ---- Taps ---- */

  let photoFor = null; // the song a photo is being added to; null starts a new one

  const actions = {
    play: () => play(),
    stop: halt,
    loop: (el) => { play(Number(el.dataset.p)); },
    guitar: () => { prefs.guitar = !prefs.guitar; keepPrefs(); drawAmp(); },
    drums: () => { prefs.drums = !prefs.drums; keepPrefs(); drawAmp(); },
    keep: () => { keep('Added to your setlist.'); refresh(); },
    fix: startFixing,
    write: startFixing,
    done: () => { fix = null; refresh(); toast('Saved.'); },
    undo: () => back(),
    take: () => setHit(null),
    kind: (el) => {
      kind = el.dataset.kind;
      const hit = pickedHit();
      if (hit?.play.length) {
        const low = hit.play[0];
        const name = Music.NOTE_NAMES[Music.mod12(Music.pitch(low.s, low.f))];
        if (kind === 'note' && (hit.chord || hit.play.length > 1)) { setHit(`${low.s}/${low.f}`); return; }
        if (kind === 'chord' && hit.play.length === 1) { setHit(`${name}5${low.s > 4 ? `@${low.s}` : ''}`); return; }
      }
      drawAmp();
    },
    addbar: (el) => edit((s) => { const { bars } = s.parts[el.dataset.p]; if (bars.length < 32) bars.push(bars[bars.length - 1] || ''); }),
    dropbar: (el) => { fix = {}; edit((s) => { s.parts[el.dataset.p].bars.pop(); }); },
    addpart: () => edit((s) => { if (s.parts.length < 6) s.parts.push({ name: 'Verse', times: 1, bars: ['1:G 2:G 3:G 4:G', '1:C 2:C 3:C 4:C'] }); }),
    droppart: (el) => { fix = {}; edit((s) => { s.parts.splice(Number(el.dataset.p), 1); }); },
    read: async () => {
      const id = open.id;
      try { readSheet(id, await (await fetch(Store.photoUrl(open.photos[0]))).blob()); } catch { toast('The photo couldn’t be loaded. Check your connection and try again.'); }
    },
    attach: () => { photoFor = open.id; $('#photo').click(); },
    zoom: (el) => { $('#zoom img').src = Store.photoUrl(el.dataset.id); $('#zoom').showModal(); },
    remove: () => {
      const { id, title } = open;
      Store.setAside(id, true);
      open = null;
      saved = false;
      prefs.last = '';
      address('');
      route(at);
      toast(`Removed ${title}. You can bring it back from the bottom of your setlist.`, 'Undo', () => bringBack(id));
    },
    'take-song': (el) => takeSong(offered[Number(el.dataset.n)].row),
    'none-of-these': (el) => { const { name } = el.dataset; $('#near').innerHTML = ''; nothingFound(name); },
    restore: (el) => bringBack(el.dataset.id),
    empty: (el) => { // the only thing here that can't be undone, so it asks first
      if (!el.dataset.sure) { el.dataset.sure = 'yes'; el.textContent = 'Really delete them and their photos?'; return; }
      Store.deleteRemoved();
      toast('Deleted.');
    },
    send: async () => {
      const link = Send.link(open, home());
      if (!window.claude && navigator.share && matchMedia('(pointer: coarse)').matches) {
        try { await navigator.share({ title: open.title, url: link }); return; } catch (e) { if (e?.name === 'AbortError') return; }
      }
      if (await copied(link)) jobCard('Link copied. Open it on the other device and the song is added there. If that device has the app on its Home Screen, paste the link into the box where you add a song instead.', [['OK', () => {}]]);
    },
    print: async () => {
      try {
        const file = await Sheet.make(tab);
        const name = `${open.title.replace(/[^\p{L}\p{N} '-]+/gu, ' ').trim() || 'Guitar tab'}.pdf`;
        if (!window.claude) {
          const a = document.createElement('a');
          a.href = URL.createObjectURL(file);
          a.download = name;
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 60000);
          return;
        }
        await (await Store.ability('downloads')).save({ filename: name, data: file });
        toast('Saved. Open the file to print it.');
      } catch (e) {
        if (e?.code !== 'declined') toast(e?.code === 'host_unavailable' ? 'This app can’t save files. Open the page in a browser to print.' : 'The sheet couldn’t be saved. Try again.');
      }
    },
  };

  function bringBack(id) {
    Store.setAside(id, false);
    go(id);
  }

  function back() {
    if (!undo.length) return;
    open = JSON.parse(undo.pop());
    Store.save(open);
    if (fix && !pickedHit()) fix = {};
    refresh();
  }

  document.addEventListener('click', (e) => {
    const button = e.target.closest('[data-do]');
    if (button) { actions[button.dataset.do]?.(button); return; }
    const spot = e.target.closest('.hit, .gap');
    if (!spot || !spot.closest('.rows')) return;
    const { p, b, h, step } = Object.fromEntries(Object.entries(spot.dataset).map(([k, v]) => [k, Number(v)]));
    if (fix) { if (spot.matches('.gap')) fillGap(p, b, step); else pick(p, b, step); return; }
    if (playing) return;
    const hit = tab.parts[p].bars[b].hits[h];
    $('.hit.now')?.classList.remove('now');
    spot.classList.add('now');
    Sound.once(hit.play, tab.mode === 'open');
    point(hit.play, hit.label);
    buzz('#neck', hit.play);
  });

  document.addEventListener('input', (e) => {
    if (e.target.id === 'speed') { prefs.speed = Number(e.target.value); $('#speedout').textContent = `${prefs.speed}%`; keepPrefs(); }
    if (e.target.id === 'q') { if (!pasted()) suggest(); }
  });

  document.addEventListener('change', (e) => {
    const el = e.target;
    if (el.name === 'way') {
      const again = playing;
      halt();
      open.mode = el.value;
      if (saved) Store.save(open);
      refresh();
      $(`[name="way"][value="${open.mode}"]`)?.focus();
      if (again) play(again.only);
    } else if (el.id === 'checked') edit((s) => { s.checked = el.checked; });
    else if (el.id === 'what') setHit(tidy(el.value) || null);
    else if (el.id === 'photo' && el.files[0]) {
      photograph(el.files[0], photoFor);
      photoFor = null;
      el.value = '';
    } else if (el.dataset.field) {
      const { field, part } = el.dataset;
      if (!el.value.trim() && field !== 'artist') { refresh(); return; }
      const limits = { bpm: [40, 220], beats: [2, 12], times: [1, 8] }[field];
      const value = limits ? Math.min(limits[1], Math.max(limits[0], Math.round(Number(el.value)) || limits[0])) : el.value.trim().slice(0, 90);
      edit((s) => { (part === undefined ? s : s.parts[part])[field] = value; });
    }
  });

  /** A song link in the box is opened straight away, however it got there. */
  function pasted() {
    const code = Send.find($('#q').value);
    if (!code) return false;
    if (!ready()) { toast('Your setlist is still loading. Try the link again in a moment.'); return true; }
    $('#find').reset();
    suggest();
    receive(code);
    return true;
  }

  function make(name, remember) {
    if (alone) findSong(name); else lookUp(name, remember);
  }

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'change') {
      const wish = $('#wish').value.trim();
      if (wish) { halt(); changeIt(wish); } else $('#wish').focus();
    }
    if (e.target.id !== 'find') return;
    if (pasted()) return;
    const name = Library.called($('#q').value).slice(0, 120);
    const remember = $('#remember').value.trim();
    if (!name) { $('#q').focus(); return; }
    const have = everything().find((s) => sameName(s.title, name) || sameName(`${s.title}, ${s.artist}`, name) || sameName(`${s.title} ${s.artist}`, name));
    if (have && !remember) {
      address(have.href.slice(1));
      route(at);
      toast('You already had this one.', 'Make a new one', () => make(name, remember));
      return;
    }
    make(name, remember);
  });

  document.addEventListener('keydown', (e) => {
    if (e.target.closest('input:not([type="range"]):not([type="radio"]):not([type="checkbox"]), textarea, dialog')) {
      if (e.key === 'Enter' && e.target.id === 'what') e.target.blur();
      return;
    }
    const spot = e.target.closest('.hit');
    if (spot && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); spot.dispatchEvent(new MouseEvent('click', { bubbles: true })); return; }
    if (e.key === ' ' && !e.target.closest('button, a, summary, input, [role="button"]') && $('#amp').offsetHeight && !fix) { e.preventDefault(); if (playing) halt(); else play(); }
    if (fix?.step !== undefined && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); setHit(null); }
    if (fix && e.key === 'z' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); back(); }
  });

  $('#q').addEventListener('focus', () => { Library.load().then(() => { if ($('#q').value) suggest(); }).catch(() => {}); });
  $('#blank').addEventListener('click', () => writeOne($('#q').value.trim()));
  $('#snap label').addEventListener('click', () => { photoFor = null; });
  $('#unzoom').addEventListener('click', () => $('#zoom').close());
  addEventListener('hashchange', () => { if (location.hash.slice(1) !== at) route(); });

  let lastWidth = 0;
  const resized = new ResizeObserver(() => {
    if (Math.abs(innerWidth - lastWidth) < 1) return;
    lastWidth = innerWidth;
    drawBody();
    if (tab) { drawNeck(); drawRows(); }
  });
  // The play bar and the messages lie over the page, so the page leaves room to scroll clear of them.
  const covered = new ResizeObserver(() => { for (const id of ['amp', 'dock']) document.documentElement.style.setProperty(`--${id}-height`, `${$(`#${id}`).offsetHeight}px`); });

  /* ---- Start ---- */

  function start(before) {
    document.body.dataset.view = 'home';
    if (before?.q) $('#q').value = before.q;
    if (before?.remember) $('#remember').value = before.remember;
    route();
    const first = open;
    resized.observe(document.body);
    covered.observe($('#amp'));
    covered.observe($('#dock'));
    let arrived = false;
    Store.start(() => {
      renderList();
      if (ready() && !arrived) { // links to songs only work once the setlist is here
        arrived = true;
        if (/^#(song|get)-/.test(location.hash) || (Store.get(prefs.last) && !saved && !location.hash)) { open = null; route(); }
        return;
      }
      // Something changed on another device: follow it, unless she is in the middle of a change.
      const newer = saved && !fix && open && Store.get(open.id);
      if (newer && JSON.stringify(newer) !== JSON.stringify(Store.mend(open.id, open))) show(newer, true);
    }, (code) => {
      toast(code === 'quota_exceeded' ? 'Your setlist is full. Remove a song to make room.' : code === 'invalid_argument' ? 'You can look at this setlist but not change it.' : 'That change didn’t save. Check your connection and try again.');
    });
    if (wide.matches && !location.hash && !tryOut(prefs.last) && CLASS.some((s) => s.id === prefs.last)) { // she had a class song open last time
      Library.load().then(() => { if (!at && open === first && !playing) { open = null; route(); } }).catch(() => {});
    }
    const redraw = () => { if (open && !fix && !playing) drawSheet(); };
    if (!window.claude) withoutClaude();
    Store.ability('sample').then((s) => { can.ask = !!s; if (!s) withoutClaude(); redraw(); });
    Store.ability('assets').then((a) => { can.photos = !!a; redraw(); });
    Store.ability('downloads').then((d) => { can.print = !window.claude || !!d; redraw(); });
    document.fonts?.ready.then(() => { if (tab) drawRows(); });
  }

  window.claude?.hot?.snapshot?.(() => ({ q: $('#q').value, remember: $('#remember').value }));
  if (window.claude?.hot?.ready) window.claude.hot.ready(start);
  else start(window.claude?.hot?.data);
}
