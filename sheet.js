/* The printable page. It is drawn on a canvas and then wrapped in a PDF, which
   keeps song titles right in every alphabet and prints at the proper paper size. */
const Sheet = (() => {
  const WIDTH = 1700;
  const EDGE = 120;
  const INK = '#1d1210', SOFT = '#6a554c', LINE = '#a99a91';
  const MARKER = '"Permanent Marker", "Marker Felt", "Comic Sans MS", sans-serif';
  const PLAIN = 'Barlow, "Helvetica Neue", Arial, sans-serif';
  const letterCountry = () => /-(US|CA|MX|PH|CO|CL)\b/i.test(navigator.language || '');

  async function draw(song, paper) {
    try { await Promise.all([document.fonts.load(`90px ${MARKER}`), document.fonts.load(`700 40px ${PLAIN}`), document.fonts.load(`500 40px ${PLAIN}`)]); } catch { /* the fallback fonts will do */ }
    const height = Math.round((WIDTH * paper.h) / paper.w);
    const pages = [];
    let c, y;
    const newPage = () => {
      const canvas = document.createElement('canvas');
      canvas.width = WIDTH;
      canvas.height = height;
      c = canvas.getContext('2d');
      c.fillStyle = '#fff';
      c.fillRect(0, 0, WIDTH, height);
      c.textBaseline = 'alphabetic';
      pages.push(canvas);
      y = EDGE;
    };
    const room = (need) => { if (y + need > height - EDGE) newPage(); };
    const write = (text, x, at, size, { font = PLAIN, weight = 500, color = INK, align = 'left', max = WIDTH - EDGE * 2 } = {}) => {
      c.textAlign = align;
      c.fillStyle = color;
      do { c.font = `${weight} ${size}px ${font}`; size -= 2; } while (size > 20 && c.measureText(text).width > max);
      c.fillText(text, x, at);
    };
    const line = (x1, y1, x2, y2, width = 3, color = LINE) => {
      c.strokeStyle = color;
      c.lineWidth = width;
      c.beginPath();
      c.moveTo(x1, y1);
      c.lineTo(x2, y2);
      c.stroke();
    };

    newPage();
    write(song.title, EDGE, y + 78, 96, { font: MARKER, weight: 400 });
    y += 140;
    write([song.artist, `${song.bpm} beats a minute`].filter(Boolean).join('   '), EDGE, y, 42, { color: SOFT });
    y += 90;

    for (const [index, part] of song.parts.entries()) {
      const steps = song.beats * part.split;
      const across = Math.min(part.bars.length, steps > 12 ? 2 : steps > 8 ? 3 : 4);
      const barWidth = (WIDTH - EDGE * 2 - 50) / across;
      const u = Math.min(78, barWidth / (steps + 0.7));
      const gap = 36;
      const rowHeight = 60 + gap * 5 + 110;
      room(90 + rowHeight);
      write(part.name, EDGE, y, 54, { weight: 700 });
      const wide = c.measureText(part.name).width;
      if (part.times > 1) write(`play it ${part.times} times`, EDGE + wide + 30, y, 40, { color: SOFT });
      y += 40;
      for (let first = 0; first < part.bars.length; first += across) {
        room(rowHeight);
        const bars = part.bars.slice(first, first + across);
        const top = y + 60;
        const at = (s) => top + (s - 1) * gap;
        const left = EDGE + 50;
        const end = left + bars.length * u * (steps + 0.7);
        for (let s = 1; s <= 6; s++) {
          line(left, at(s), end, at(s));
          write(s === 1 ? 'e' : Draw.LETTER[s], EDGE + 8, at(s) + 11, 30, { color: SOFT, weight: 700 });
        }
        line(left, at(1), left, at(6), 4, INK);
        bars.forEach((bar, i) => {
          const x0 = left + i * u * (steps + 0.7);
          line(x0 + u * (steps + 0.7), at(1), x0 + u * (steps + 0.7), at(6), 4, INK);
          for (let step = 0; step < steps; step++) {
            const x = x0 + (step + 0.85) * u;
            const hit = bar.hits.find((h) => h.step === step);
            const sub = Draw.COUNTS[part.split][step % part.split];
            if (hit || sub === '' || sub === '&') write(String(sub || Math.floor(step / part.split) + 1), x, at(6) + 62, 32, { align: 'center', color: hit ? INK : '#b9aca4', weight: hit ? 700 : 500 });
            if (!hit) continue;
            if (hit.fresh && hit.label) write(hit.label, x, top - 26, 38, { align: 'center', weight: 700 });
            const notes = hit.mute ? [{ s: 5, f: 'x' }, { s: 6, f: 'x' }] : hit.play;
            for (const n of notes) {
              const text = String(n.f);
              c.font = `700 42px ${PLAIN}`;
              const w = c.measureText(text).width;
              c.fillStyle = '#fff';
              c.fillRect(x - w / 2 - 4, at(n.s) - 18, w + 8, 36);
              write(text, x, at(n.s) + 15, 42, { align: 'center', weight: 700 });
            }
          }
        });
        y += rowHeight;
      }
      if (index < song.parts.length - 1) y += 50;
    }

    // Small pictures of each shape, since the paper has no moving neck to look at.
    const shapes = new Map();
    for (const p of song.parts) for (const b of p.bars) for (const h of b.hits) if (h.label && h.play.length > 1 && !shapes.has(h.label)) shapes.set(h.label, h.play);
    if (shapes.size) {
      const across = 6, boxW = (WIDTH - EDGE * 2) / across, tall = 260;
      room(120 + tall * Math.ceil(Math.min(shapes.size, 12) / across));
      y += 30;
      write('Where your fingers go', EDGE, y, 44, { weight: 700 });
      y += 44;
      [...shapes].slice(0, 12).forEach(([label, notes], i) => {
        if (i && i % across === 0) y += tall;
        const x = EDGE + (i % across) * boxW;
        const fretted = notes.filter((n) => n.f).map((n) => n.f);
        const lowest = Math.max(...fretted) <= 4 ? 1 : Math.min(...fretted);
        const w = (boxW - 74) / 4, h = 30, top = y + 42;
        write(label, x, y + 18, 36, { weight: 700 });
        for (let s = 0; s < 6; s++) line(x + 32, top + s * h, x + 32 + w * 4, top + s * h);
        for (let f = 0; f <= 4; f++) line(x + 32 + f * w, top, x + 32 + f * w, top + 5 * h, f === 0 && lowest === 1 ? 10 : 3, f === 0 && lowest === 1 ? INK : LINE);
        for (let f = 0; f < 4; f++) write(String(lowest + f), x + 32 + (f + 0.5) * w, top + 5 * h + 42, 26, { align: 'center', color: SOFT });
        for (const n of notes) {
          const cy = top + (n.s - 1) * h;
          const cx = n.f ? x + 32 + (n.f - lowest + 0.5) * w : x + 12;
          c.beginPath();
          c.arc(cx, cy, n.f ? 16 : 9, 0, Math.PI * 2);
          c.lineWidth = 4;
          c.strokeStyle = INK;
          c.fillStyle = n.f ? INK : '#fff';
          c.fill();
          c.stroke();
          if (n.f) write(String(n.finger), cx, cy + 9, 25, { align: 'center', color: '#fff', weight: 700 });
        }
      });
      y += tall;
      write('1 pointer   2 middle   3 ring   4 pinky   Open circle: play that string without a finger', EDGE, y + 20, 30, { color: SOFT });
    }
    pages.forEach((page, i) => {
      c = page.getContext('2d');
      write('Lost this sheet? Open the tab keeper and print another.', EDGE, height - 60, 28, { color: SOFT });
      if (pages.length > 1) write(`Page ${i + 1} of ${pages.length}`, WIDTH - EDGE, height - 60, 28, { color: SOFT, align: 'right' });
    });
    return pages;
  }

  /** A minimal PDF: one full-page picture per page. */
  function wrap(pictures, paper) {
    const encoder = new TextEncoder();
    const pieces = [];
    const starts = [0];
    let size = 0;
    const add = (piece) => { const bytes = typeof piece === 'string' ? encoder.encode(piece) : piece; pieces.push(bytes); size += bytes.length; };
    const object = (id, head, stream) => {
      starts[id] = size;
      add(`${id} 0 obj\n${head}\n`);
      if (stream) { add('stream\n'); add(stream); add('\nendstream\n'); }
      add('endobj\n');
    };
    add('%PDF-1.4\n');
    object(1, '<< /Type /Catalog /Pages 2 0 R >>');
    object(2, `<< /Type /Pages /Count ${pictures.length} /Kids [${pictures.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
    pictures.forEach((p, i) => {
      const id = 3 + i * 3;
      const paint = encoder.encode(`q ${paper.w} 0 0 ${paper.h} 0 0 cm /Page Do Q`);
      object(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${paper.w} ${paper.h}] /Resources << /XObject << /Page ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
      object(id + 1, `<< /Type /XObject /Subtype /Image /Width ${p.width} /Height ${p.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.bytes.length} >>`, p.bytes);
      object(id + 2, `<< /Length ${paint.length} >>`, paint);
    });
    const table = size;
    add(`xref\n0 ${starts.length}\n0000000000 65535 f \n${starts.slice(1).map((s) => `${String(s).padStart(10, '0')} 00000 n \n`).join('')}`);
    add(`trailer\n<< /Size ${starts.length} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
    return new Blob(pieces, { type: 'application/pdf' });
  }

  /** The arranged song as a PDF, on Letter or A4 depending on where the device is. */
  async function make(song) {
    const paper = letterCountry() ? { w: 612, h: 792 } : { w: 595, h: 842 };
    const pictures = [];
    for (const canvas of await draw(song, paper)) {
      const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.9));
      pictures.push({ width: canvas.width, height: canvas.height, bytes: new Uint8Array(await blob.arrayBuffer()) });
    }
    return wrap(pictures, paper);
  }

  return { make };
})();
