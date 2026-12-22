/* The band: a plucked-string guitar, a small drum kit, and the clock that keeps
   them together. Every sound is worked out in the browser, so there are no sound
   files to load. */
const Sound = (() => {
  const TICKS = 12; // slices per beat: splits evenly into halves, thirds and quarters
  let ctx = null;
  let drive, clean, kit, noise;
  let ringing = [];
  let session = null;
  const strings = new Map();

  /** One plucked string (the Karplus-Strong method): a burst of noise sent round
      a loop exactly one wave long, losing a little brightness on every lap. */
  function pluckSamples(freq, rate, seconds = 3) {
    const out = new Float32Array(Math.floor(rate * seconds));
    // The averaging below delays the loop by half a sample. An all-pass filter
    // makes up the leftover fraction, so the note is in tune and not just close.
    const size = Math.floor(rate / freq - 0.6);
    const fraction = rate / freq - 0.5 - size;
    const c = (1 - fraction) / (1 + fraction);
    let seed = 20011;
    const random = () => (seed = (seed * 16807) % 2147483647) / 1073741823.5 - 1;
    const burst = new Float32Array(size);
    let soft = 0;
    for (let i = 0; i < size; i++) burst[i] = soft = 0.6 * random() + 0.4 * soft;
    const pick = Math.max(1, Math.floor(size * 0.17)); // where along the string the pick lands
    const loop = burst.map((v, i) => v - 0.85 * burst[(i - pick + size) % size]);
    const middle = loop.reduce((a, b) => a + b, 0) / size;
    for (let i = 0; i < size; i++) loop[i] -= middle;
    const keep = 0.001 ** (1 / (freq * (freq < 200 ? 6 : 4)));
    let last = 0, allIn = 0, allOut = 0, peak = 0;
    for (let n = 0, i = 0; n < out.length; n++) {
      const x = loop[i];
      out[n] = x;
      peak = Math.max(peak, Math.abs(x));
      const average = 0.5 * (x + last);
      last = x;
      const y = c * (average - allOut) + allIn;
      allIn = average;
      allOut = y;
      loop[i] = y * keep;
      i = i + 1 === size ? 0 : i + 1;
    }
    for (let n = 0; n < out.length; n++) out[n] *= 0.8 / peak;
    return out;
  }

  /** Browsers only allow sound after a tap, so this runs from one. */
  function wake() {
    if (!ctx) {
      const Context = window.AudioContext || window.webkitAudioContext;
      if (!Context) return null;
      // Lets an iPhone or iPad play even when its ring switch is on silent.
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch { /* older devices */ }
      ctx = new Context();
      build();
    }
    if (ctx.state !== 'running') ctx.resume();
    return ctx;
  }

  function filter(type, frequency, extra = {}) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = frequency;
    for (const [k, v] of Object.entries(extra)) f[k].value = v;
    return f;
  }
  function gain(value) {
    const g = ctx.createGain();
    g.gain.value = value;
    return g;
  }
  const chain = (...nodes) => { nodes.reduce((a, b) => { a.connect(b); return b; }); return nodes[0]; };

  function build() {
    const master = ctx.createDynamicsCompressor();
    master.threshold.value = -12;
    master.ratio.value = 6;
    master.connect(ctx.destination);
    // A small overdriven amp for power chords and riffs, and a clean one for open chords.
    const amp = ctx.createWaveShaper();
    amp.curve = Float32Array.from({ length: 1025 }, (_, i) => Math.tanh((i / 512 - 1) * 4));
    amp.oversample = '4x';
    drive = chain(gain(0.8), filter('highpass', 90), amp, filter('lowpass', 3600), filter('peaking', 1300, { gain: 4, Q: 0.8 }), gain(0.34), master);
    clean = chain(gain(0.55), filter('lowpass', 5200), master);
    kit = chain(gain(0.7), master);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }

  function stringBuffer(midi) {
    if (!strings.has(midi)) {
      const samples = pluckSamples(440 * 2 ** ((midi - 69) / 12), ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      strings.set(midi, buffer);
    }
    return strings.get(midi);
  }

  function hush(when) {
    for (const r of ringing) {
      r.level.gain.cancelScheduledValues(when);
      r.level.gain.setTargetAtTime(0, when, 0.01);
      try { r.source.stop(when + 0.12); } catch { /* already finished */ }
    }
    ringing = [];
  }

  function strum(notes, when, seconds, bright) {
    hush(when);
    if (!notes.length) { hit(when, 1100, 'bandpass', 0.05, 0.5, bright ? clean : drive); return; }
    notes.forEach((n, i) => {
      const start = when + i * 0.012; // a down-strum reaches the thick strings first
      const source = ctx.createBufferSource();
      source.buffer = stringBuffer(Music.pitch(n.s, n.f));
      const level = gain(1);
      level.gain.setValueAtTime(bright ? 0.6 : 0.9 / Math.sqrt(notes.length), start);
      level.gain.setTargetAtTime(0, start + seconds, 0.06);
      source.connect(level).connect(bright ? clean : drive);
      source.start(start);
      source.stop(start + seconds + 0.5);
      ringing.push({ source, level });
    });
  }

  /* ---- Drums ---- */

  function hit(when, frequency, type, seconds, loudness, to = kit) {
    const source = ctx.createBufferSource();
    source.buffer = noise;
    const level = gain(0);
    level.gain.setValueAtTime(loudness, when);
    level.gain.exponentialRampToValueAtTime(0.001, when + seconds);
    source.connect(filter(type, frequency)).connect(level);
    level.connect(to);
    source.start(when, Math.random() * 0.5);
    source.stop(when + seconds);
  }
  function thump(when, from, to, seconds, loudness, wave = 'sine') {
    const tone = ctx.createOscillator();
    tone.type = wave;
    tone.frequency.setValueAtTime(from, when);
    tone.frequency.exponentialRampToValueAtTime(to, when + seconds * 0.5);
    const level = gain(0);
    level.gain.setValueAtTime(loudness, when);
    level.gain.exponentialRampToValueAtTime(0.001, when + seconds);
    tone.connect(level).connect(kit);
    tone.start(when);
    tone.stop(when + seconds);
  }
  const stick = (when, first) => thump(when, first ? 1900 : 1400, first ? 1800 : 1300, 0.06, 0.5, 'triangle');

  /** A plain rock beat: kick on 1 and 3, snare on 2 and 4, hi-hat in between. */
  function drums(tick, perBar, feel, when) {
    const beat = Math.floor(tick / TICKS) % perBar;
    const slice = tick % TICKS;
    if (slice === 0) {
      const snare = perBar === 3 ? false : perBar === 6 ? beat === 3 : beat % 2 === 1;
      const kick = perBar === 4 ? beat % 2 === 0 : beat === 0;
      if (kick) thump(when, 150, 46, 0.26, 0.95);
      if (snare) { hit(when, 1900, 'bandpass', 0.17, 0.75); thump(when, 210, 150, 0.1, 0.3, 'triangle'); }
      hit(when, 7800, 'highpass', 0.05, 0.22);
    } else if (slice === (feel === 'triplet' ? 8 : 6) && perBar !== 6) hit(when, 7800, 'highpass', 0.04, 0.13);
  }

  /* ---- Playing a tab ---- */

  function stop() {
    if (!session) return;
    clearInterval(session.timer);
    cancelAnimationFrame(session.frame);
    session = null;
    hush(ctx.currentTime);
    kit.gain.setTargetAtTime(0, ctx.currentTime, 0.01);
  }

  /** Counts in, then loops the tab until stop(). `live` is read as it goes, so
      speed and the on/off switches work while it plays. */
  function play({ events, beats, perBar, bpm, feel, bright, live, onCount, onHit }) {
    stop();
    if (!wake() || !events.length) return false;
    kit.gain.cancelScheduledValues(ctx.currentTime);
    kit.gain.setTargetAtTime(0.7, ctx.currentTime, 0.005);
    const byTick = new Map(events.map((e, i) => [Math.round(e.at * TICKS), i]));
    const screen = []; // what to show, and when it will be heard
    let tick = -perBar * TICKS;
    let when = ctx.currentTime + 0.15;
    const me = (session = {});
    const fill = () => {
      while (when < ctx.currentTime + 0.3) {
        const slice = 60 / (bpm * live.speed()) / TICKS;
        if (tick < 0) {
          if (tick % TICKS === 0) {
            const number = perBar + tick / TICKS + 1;
            stick(when, number === 1);
            screen.push({ when, show: () => onCount(number) });
          }
        } else {
          const i = byTick.get(tick);
          if (i !== undefined) {
            if (live.guitar()) strum(events[i].notes, when, events[i].length * TICKS * slice, bright);
            screen.push({ when, show: () => onHit(events[i], i) });
          }
          if (live.drums()) drums(tick, perBar, feel, when);
        }
        when += slice;
        if (++tick === beats * TICKS) tick = 0;
      }
    };
    const draw = () => {
      if (session !== me) return;
      const heard = ctx.currentTime - (ctx.outputLatency || 0);
      while (screen.length && screen[0].when <= heard) screen.shift().show();
      me.frame = requestAnimationFrame(draw);
    };
    fill();
    me.timer = setInterval(fill, 50);
    draw();
    return true;
  }

  /** One strum on its own, for tapping the neck or a number. */
  function once(notes, bright = true) {
    if (session || !wake()) return;
    strum(notes, ctx.currentTime + 0.01, 1.6, bright);
  }

  return { play, stop, once, pluckSamples, get playing() { return !!session; } };
})();
if (typeof module !== 'undefined') module.exports = Sound;
