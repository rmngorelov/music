/* She may tune her guitar to these notes, so they have to be in tune. */
const test = require('node:test');
const assert = require('node:assert/strict');
const Music = require('../music.js');
const Sound = require('../sound.js');

/** Finds the pitch near `guess` by looking for the strongest frequency around it. */
function measure(samples, rate, guess) {
  const from = Math.floor(rate * 0.1);
  const size = Math.floor(rate * 0.8);
  const strength = (f) => {
    let re = 0, im = 0;
    const w = (2 * Math.PI * f) / rate;
    for (let i = 0; i < size; i += 2) {
      const v = samples[from + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
      re += v * Math.cos(w * i);
      im += v * Math.sin(w * i);
    }
    return Math.hypot(re, im);
  };
  let lo = guess * 0.985, hi = guess * 1.015;
  for (let k = 0; k < 22; k++) { // golden-section search for the peak
    const a = hi - (hi - lo) * 0.618, b = lo + (hi - lo) * 0.618;
    if (strength(a) > strength(b)) hi = b; else lo = a;
  }
  return (lo + hi) / 2;
}

for (const rate of [44100, 48000]) {
  test(`every string is in tune to within 2 cents at ${rate} Hz`, () => {
    for (const s of [6, 5, 4, 3, 2, 1]) for (const f of [0, 5, 12]) {
      const want = 440 * 2 ** ((Music.pitch(s, f) - 69) / 12);
      const got = measure(Sound.pluckSamples(want, rate, 1.2), rate, want);
      const cents = 1200 * Math.log2(got / want);
      assert.ok(Math.abs(cents) < 2, `string ${s} fret ${f} is ${cents.toFixed(2)} cents out`);
    }
  });
}

test('a plucked note starts loud, fades, and never clips', () => {
  const samples = Sound.pluckSamples(196, 44100, 3);
  const peak = (a, b) => samples.slice(a, b).reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  assert.ok(peak(0, 44100) <= 0.8001);
  assert.ok(peak(100000, 130000) < peak(0, 20000) * 0.6);
  assert.ok(samples.every(Number.isFinite));
});
