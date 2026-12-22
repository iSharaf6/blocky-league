// One Game Center medal, drawn cell by cell: a 128 by 128 grid of 'rrggbb' colours (scaled up 8 times it is the
// 1024 px picture Apple wants). Self-contained on purpose: no imports, so the same function runs in Node
// (medals.mjs writes the files) and in a browser page.
//
// medal({ rows, field, rim, plate }): `rows` the icon ('X' = a filled cell, 'o' = ink), `field` the colour behind it, `rim`
// 'bronze' | 'silver' | 'gold' | 'diamond', `plate` a few letters or digits on the plate at the foot ('' = none).
export function medal({ rows, field, rim, plate = '' }) {
  const N = 128, C = 64, INK = '26262e', PAPER = 'fbfbf4', SKY = '5cc8f5', SHADE = '50a4c9';
  const RIMS = {
    bronze: ['f4b37a', 'd9894a', '9c5726'], silver: ['f1f5f8', 'c3ced8', '8695a5'],
    gold: ['fff3b0', 'ffd23a', 'c7970f'], diamond: ['ffffff', 'b6ecff', '58a9d6'],
  };
  const FONT = {
    0: 'XXX X.X X.X X.X XXX', 1: '.X. XX. .X. .X. XXX', 2: 'XXX ..X XXX X.. XXX', 3: 'XXX ..X .XX ..X XXX', 4: 'X.X X.X XXX ..X ..X',
    5: 'XXX X.. XXX ..X XXX', 6: 'XXX X.. XXX X.X XXX', 7: 'XXX ..X ..X .X. .X.', 8: 'XXX X.X XXX X.X XXX', 9: 'XXX X.X XXX ..X XXX',
    I: 'X X X X X', V: 'X.X X.X X.X X.X .X.', S: '.XX X.. .X. ..X XX.',
  };
  const mix = (a, b, k) => [0, 2, 4].map((i) => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');
  const [light, base, dark] = RIMS[rim];
  const fancy = rim === 'gold' || rim === 'diamond';
  const ray = mix(field, 'ffffff', 0.16), shade = mix(field, INK, 0.25);
  const g = Array.from({ length: N }, () => new Array(N).fill(SKY));
  const put = (x, y, c) => { if (x >= 0 && y >= 0 && x < N && y < N) g[y][x] = c; };
  const rect = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) put(i, j, c); };
  // The disc: a shadow, the ink line, the rim lit from the top left, the ink line, the field.
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x + 0.5 - C, y + 0.5 - C - 4) <= 56) g[y][x] = SHADE;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const dx = x + 0.5 - C, dy = y + 0.5 - C, r = Math.hypot(dx, dy);
    if (r > 56) continue;
    if (r > 54 || (r <= 47 && r > 45)) g[y][x] = INK;
    else if (r > 47) {
      const lit = -(dx + dy) / (r * Math.SQRT2), t = (r - 47) / 7;
      g[y][x] = Math.abs(lit) < 0.16 ? base : (lit > 0 ? t : 1 - t) > 0.64 ? light : (lit > 0 ? t : 1 - t) < 0.34 ? dark : base;
    } else if (Math.hypot(dx - 2.5, dy - 2.5) > 43.5) g[y][x] = shade;
    else g[y][x] = fancy && Math.floor((Math.atan2(dy, dx) + Math.PI * 2 + 0.2) / (Math.PI / 6)) % 2 ? ray : field;
  }
  if (rim !== 'bronze') for (let i = 0; i < 8; i++) {
    const x = Math.round(C + Math.cos((i * Math.PI) / 4) * 50.5) - 3, y = Math.round(C + Math.sin((i * Math.PI) / 4) * 50.5) - 3;
    rect(x, y, 6, 6, INK);
    rect(x + 1, y + 1, 4, 4, light);
    rect(x + 1, y + 1, 2, 2, 'ffffff');
  }
  // The icon: every cell `s` across, holes that are closed in are ink, an ink line round it and a thick one below.
  const H = rows.length, W = Math.max(...rows.map((r) => r.length));
  const on = (i, j) => rows[j]?.[i] === 'X';
  const open = new Set(), stack = [[-1, -1]];
  while (stack.length) {
    const [i, j] = stack.pop(), k = `${i},${j}`;
    if (i < -1 || j < -1 || i > W || j > H || open.has(k) || on(i, j) || rows[j]?.[i] === 'o') continue;
    open.add(k);
    stack.push([i + 1, j], [i - 1, j], [i, j + 1], [i, j - 1]);
  }
  const s = plate ? 5 : 6;
  const x0 = Math.round(C - (W * s) / 2), y0 = Math.round((plate ? 57 : C) - (H * s) / 2) - 1;
  const cells = (fn) => { for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) fn(i, j); };
  cells((i, j) => { if (!open.has(`${i},${j}`)) rect(x0 + i * s - 2, y0 + j * s - 2, s + 4, s + 8, INK); });
  cells((i, j) => { if (on(i, j)) rect(x0 + i * s, y0 + j * s, s, s, PAPER); });
  if (plate) {
    const glyphs = [...plate].map((c) => FONT[c].split(' '));
    const p = 3, w = glyphs.reduce((n, r) => n + r[0].length * p, 0) + (glyphs.length - 1) * p;
    const half = Math.max(20, Math.ceil(w / 2) + 5);
    rect(C - half, 96, half * 2, 20, INK);
    rect(C - half + 2, 94, half * 2 - 4, 24, INK);
    rect(C - half + 2, 115, half * 2 - 4, 3, '19191e');
    let x = C - Math.floor(w / 2);
    for (const r of glyphs) {
      r.forEach((line, j) => [...line].forEach((c, i) => { if (c === 'X') rect(x + i * p, 98 + j * p, p, p, rim === 'bronze' ? light : base); }));
      x += (r[0].length + 1) * p;
    }
  }
  return g;
}
