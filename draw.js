/* Draws the guitar neck, the guitar body and the tab, all as SVG. The neck is
   drawn the way she sees her own guitar and the way tab is written: nut on the
   left, thick low E at the bottom. */
const Draw = (() => {
  const STRINGS = [1, 2, 3, 4, 5, 6];
  const THICK = { 1: 1.4, 2: 1.8, 3: 2.3, 4: 3, 5: 3.7, 6: 4.4 };
  const LETTER = { 1: 'E', 2: 'B', 3: 'G', 4: 'D', 5: 'A', 6: 'E' };
  const COUNTS = { 2: ['', '&'], 3: ['', '&', 'a'], 4: ['', 'e', '&', 'a'] };
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const n1 = (x) => Math.round(x * 10) / 10;

  /** Where everything on the neck sits, for a given width. */
  function layout(width, frets, gap) {
    const pad = Math.round(gap * 0.85);
    const nut = 42;
    const spread = Array.from({ length: frets }, (_, i) => 2 ** (-i / 24)); // frets get closer together up the neck
    const unit = (width - nut - 22) / spread.reduce((a, b) => a + b, 0);
    const wires = [nut + 8];
    for (const s of spread) wires.push(wires[wires.length - 1] + s * unit);
    const height = pad * 2 + gap * 5;
    return {
      width, frets, gap, pad, nut, wires, height,
      x: (f) => (f === 0 ? 20 : (wires[f - 1] + wires[f]) / 2),
      y: (s) => pad + (s - 1) * gap,
      dot: Math.min(15, gap * 0.52),
    };
  }

  const stringLines = (g, from, to) => STRINGS.map((s) => {
    const y = g.y(s);
    const wound = s > 3 ? `<path d="M${from} ${y}H${to}" stroke="#8d7750" stroke-width="${THICK[s]}" stroke-dasharray="1.2 1.6" opacity=".55"/>` : '';
    return `<path d="M${from} ${y + 3}H${to}" stroke="#000" stroke-width="${THICK[s]}" opacity=".28"/>
      <g class="string" data-s="${s}"><path d="M${from} ${y}H${to}" stroke="${s > 3 ? '#d9c49a' : '#e9edf0'}" stroke-width="${THICK[s]}"/>${wound}</g>`;
  }).join('');

  function neck(g) {
    const mid = (g.y(3) + g.y(4)) / 2;
    const pearl = (f) => {
      if (f % 12 === 0) return [g.y(2), g.y(5)].map((y) => `<circle cx="${n1(g.x(f))}" cy="${y}" r="6"/>`).join('');
      return [3, 5, 7, 9].includes(f % 12) ? `<circle cx="${n1(g.x(f))}" cy="${mid}" r="6"/>` : '';
    };
    const frets = g.wires.slice(1).map((x, i) => i + 1);
    return `<svg class="board" width="${g.width}" height="${g.height + 24}" viewBox="0 0 ${g.width} ${g.height + 24}" role="group" aria-label="Guitar neck. Tap it to hear a note.">
      <defs><linearGradient id="wood" x2="0" y2="1"><stop stop-color="#61392a"/><stop offset="1" stop-color="#40241a"/></linearGradient></defs>
      <rect width="${g.width}" height="${g.height}" fill="url(#wood)"/>
      <path d="M50 ${g.y(2) - 9}q${g.width * 0.3} 9 ${g.width * 0.6}-2T${g.width} ${g.y(2) - 6}M50 ${g.y(4) + 10}q${g.width * 0.2}-8 ${g.width * 0.5} 1T${g.width} ${g.y(4) + 8}M50 ${g.y(5) + 12}q${g.width * 0.4} 6 ${g.width} -3" fill="none" stroke="#2c1710" opacity=".45"/>
      <rect width="${g.nut}" height="${g.height}" fill="#2a1711"/>
      <g fill="#e6e0d2" opacity=".85">${frets.map(pearl).join('')}</g>
      ${g.wires.slice(1).map((x) => `<rect x="${n1(x - 1.5)}" width="3" height="${g.height}" fill="#a8a095"/><rect x="${n1(x - 1.5)}" width="1.2" height="${g.height}" fill="#f0ebe1"/>`).join('')}
      <rect x="${g.nut}" width="8" height="${g.height}" fill="#efe5cf"/><rect x="${g.nut + 6}" width="2" height="${g.height}" fill="#b9ab8c"/>
      ${stringLines(g, g.nut, g.width)}
      ${frets.map((f) => `<text class="fretno${[3, 5, 7, 9, 12, 15].includes(f) ? ' key' : ''}" x="${n1(g.x(f))}" y="${g.height + 17}">${f}</text>`).join('')}
      ${STRINGS.map((s) => `<g class="peg" data-s="${s}" role="button" tabindex="0" aria-label="Hear the ${Music.STRING_NAMES[s]} string"><circle cx="20" cy="${g.y(s)}" r="${n1(g.gap * 0.44)}"/><text x="20" y="${g.y(s) + 5}">${LETTER[s]}</text></g>`).join('')}
      <g class="ghost" aria-hidden="true"></g><g class="fingers" aria-hidden="true"></g>
      <rect class="touch" x="${g.nut}" width="${g.width - g.nut}" height="${g.height}" fill="transparent"/>
    </svg>`;
  }

  /** The dots that go on top of the neck. `soon` draws where the hand goes next. */
  function dots(g, notes, soon = false) {
    return notes.filter((n) => n.f <= g.frets).map((n) => {
      const x = n1(g.x(n.f)), y = g.y(n.s), r = n.f ? g.dot : g.gap * 0.44;
      if (soon) return `<circle cx="${x}" cy="${y}" r="${n1(r)}"/>`;
      return `<circle class="under" cx="${x + 2}" cy="${y + 3}" r="${n1(r)}"/><circle cx="${x}" cy="${y}" r="${n1(r)}"/><text x="${x}" y="${y + 5.5}">${n.f ? n.finger || '' : LETTER[n.s]}</text>`;
    }).join('');
  }

  /** Which string and fret a tap landed on. */
  function spot(g, x, y) {
    const s = Math.min(6, Math.max(1, Math.round((y - g.pad) / g.gap) + 1));
    const f = g.wires.findIndex((wire) => x < wire);
    return { s, f: x < g.wires[0] ? 0 : f === -1 ? g.frets : f };
  }

  /** The body end of the same guitar: pickups, bridge and strings you can pluck. */
  function body(width, gap) {
    const g = layout(width, 5, gap);
    const H = g.height, top = g.y(1) - 15, tall = g.gap * 5 + 30;
    const pickup = (x) => `<rect x="${x + 3}" y="${top + 4}" width="28" height="${tall}" rx="14" fill="#000" opacity=".18"/>
      <rect x="${x}" y="${top}" width="28" height="${tall}" rx="14" class="cover"/><rect x="${x + 3}" y="${top + 4}" width="4" height="${tall - 8}" rx="2" fill="#fff" opacity=".22"/>
      ${STRINGS.map((s) => `<circle cx="${x + 14}" cy="${g.y(s)}" r="4.6" fill="#b9b6b0"/><circle cx="${x + 13}" cy="${g.y(s) - 1}" r="2.2" fill="#eeece7"/>`).join('')}`;
    const bridge = Math.round(width * 0.8);
    return `<svg class="body" width="${width}" height="${H}" viewBox="0 0 ${width} ${H}" role="group" aria-label="Guitar strings. Tap one to hear it.">
      <defs><linearGradient id="steel" x2="1" y2="0"><stop stop-color="#f1efeb"/><stop offset="1" stop-color="#b7b2aa"/></linearGradient></defs>
      <path class="guardtop" d="M16 ${H}V${n1(H * 0.6)}C16 ${n1(H * 0.2)} 42 10 92 10H${n1(width * 0.62)}C${n1(width * 0.72)} 10 ${n1(width * 0.7)} ${n1(H * 0.34)} ${n1(width * 0.84)} ${n1(H * 0.34)}C${n1(width * 0.93)} ${n1(H * 0.34)} ${width - 16} ${n1(H * 0.5)} ${width - 16} ${n1(H * 0.72)}V${H}Z"/>
      <circle cx="98" cy="22" r="4.5" fill="#b7b2aa"/><path d="M95.500 20.500l5 3" stroke="#6b645b" stroke-width="1.400"/>
      <path d="M0 5h14a8 8 0 0 1 8 8v${H - 26}a8 8 0 0 1-8 8H0z" fill="#40241a"/><rect x="8" y="5" width="3" height="${H - 10}" fill="#d8d1c5"/>
      ${pickup(Math.round(width * 0.24))}${pickup(Math.round(width * 0.47))}
      <rect x="${bridge + 3}" y="${top + 5}" width="46" height="${tall}" rx="5" fill="#000" opacity=".22"/>
      <rect x="${bridge}" y="${top}" width="46" height="${tall}" rx="5" fill="url(#steel)"/>
      ${STRINGS.map((s) => `<rect x="${bridge + 6}" y="${n1(g.y(s) - g.gap * 0.34)}" width="28" height="${n1(g.gap * 0.68)}" rx="2" fill="#8f8a82"/><rect x="${bridge + 6}" y="${n1(g.y(s) - g.gap * 0.34)}" width="28" height="3" rx="1.500" fill="#fbfaf7"/>`).join('')}
      ${stringLines(g, 0, bridge + 30)}
      ${STRINGS.map((s) => `<rect class="pluck" data-s="${s}" y="${n1(g.y(s) - g.gap / 2)}" width="${width}" height="${g.gap}" fill="transparent"/>`).join('')}
    </svg>`;
  }

  /** How a hit is counted: beat 2 and a half is "2&". */
  const count = (step, split) => `${Math.floor(step / split) + 1}${COUNTS[split][step % split]}`;

  /** One part of the song as rows of tab that fit the width. */
  function tab(part, p, beats, width, picked = null) {
    const steps = beats * part.split;
    const left = 18;
    const smallest = picked ? 30 : part.split === 4 ? 17 : 18; // wider while fixing, so there is something to tap
    const total = part.bars.length;
    const fits = (n) => (width - left - 4) / (n * (steps + 0.7)) >= smallest;
    const across = [4, 3, 2].find((n) => n <= total && fits(n) && (n !== 3 || total === 3)) || 1;
    const u = Math.min(46, (width - left - 4) / (across * (steps + 0.7)));
    const gap = width > 640 ? 18 : 16;
    const y = (s) => 32 + (s - 1) * gap;
    const height = y(6) + 34;
    const barWidth = u * (steps + 0.7);
    const size = u < 21 ? 16 : 18;
    const rows = [];
    for (let first = 0; first < total; first += across) {
      const bars = part.bars.slice(first, first + across);
      const end = left + bars.length * barWidth;
      const said = bars.map((bar, i) => `Bar ${first + i + 1}: ${bar.hits.length ? bar.hits.map((h) => `${h.label || h.play.map((n) => `${Music.STRING_NAMES[n.s]} string fret ${n.f}`).join(' with ') || 'muted hit'} on ${count(h.step, part.split)}`).join(', ') : 'rest'}`).join('. ');
      let out = `<svg class="row" width="${n1(end + 4)}" height="${height}" viewBox="0 0 ${n1(end + 4)} ${height}" role="${picked ? 'group' : 'img'}" aria-label="${esc(said)}">`;
      out += STRINGS.map((s) => `<path class="line" d="M${left} ${y(s)}H${n1(end)}"/><text class="letter" x="7" y="${y(s) + 4.5}">${s === 1 ? 'e' : LETTER[s]}</text>`).join('');
      out += `<path class="barline" d="M${left} ${y(1)}V${y(6)}"/>`;
      bars.forEach((bar, i) => {
        const b = first + i;
        const x0 = left + i * barWidth;
        const x = (step) => x0 + (step + 0.85) * u;
        const last = b === total - 1;
        if (last && part.times > 1) {
          const e = n1(x0 + barWidth);
          out += `<path class="barline" d="M${e - 6} ${y(1)}V${y(6)}"/><path class="barline thick" d="M${e - 1} ${y(1)}V${y(6)}"/><circle class="again" cx="${e - 12}" cy="${y(2.5)}" r="2.600"/><circle class="again" cx="${e - 12}" cy="${y(4.5)}" r="2.600"/>`;
        } else out += `<path class="barline" d="M${n1(x0 + barWidth)} ${y(1)}V${y(6)}"/>`;
        for (let step = 0; step < steps; step++) {
          const h = bar.hits.findIndex((k) => k.step === step);
          const hit = bar.hits[h];
          const sub = COUNTS[part.split][step % part.split];
          const words = sub || Math.floor(step / part.split) + 1;
          const chosen = picked && picked.p === p && picked.b === b && picked.step === step;
          const cx = n1(x(step));
          const counted = `<text class="beat" x="${cx}" y="${y(6) + 26}">${words}</text>`;
          if (hit) {
            const numbers = hit.mute ? [5, 6].map((s) => `<text class="fret" font-size="${size}" x="${cx}" y="${y(s) + 6}">x</text>`)
              : hit.play.map((n) => `<text class="fret" font-size="${size}" x="${cx}" y="${y(n.s) + 6}">${n.f}</text>`);
            out += `<g class="hit${chosen ? ' picked' : ''}" id="h-${p}-${b}-${h}" data-p="${p}" data-b="${b}" data-h="${h}" data-step="${step}"${picked ? ` role="button" tabindex="0" aria-label="Bar ${b + 1}, beat ${count(step, part.split)}"` : ''}>
              <rect class="glow" x="${n1(x(step) - u / 2)}" y="${y(1) - 13}" width="${n1(u)}" height="${y(6) - y(1) + 45}" rx="6"/>
              ${hit.fresh && hit.label ? `<text class="chord" x="${cx}" y="15">${esc(hit.label)}</text>` : ''}${numbers.join('')}${counted}</g>`;
          } else {
            const plain = sub === 'e' || sub === 'a' ? '' : counted;
            out += picked
              ? `<g class="gap${chosen ? ' picked' : ''}" data-p="${p}" data-b="${b}" data-step="${step}"><rect class="glow" x="${n1(x(step) - u / 2)}" y="${y(1) - 13}" width="${n1(u)}" height="${y(6) - y(1) + 45}" rx="6"/>${plain}</g>`
              : plain;
          }
        }
      });
      rows.push(out + '</svg>');
    }
    return rows.join('');
  }

  return { layout, neck, dots, spot, body, tab, count, COUNTS, LETTER, esc };
})();
