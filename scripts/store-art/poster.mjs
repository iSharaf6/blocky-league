/**
 * Store art, part 5: the poster. The square ball on fire, kicked out of the picture by the striker, with the whole cast and
 * the T Rex behind him: one layout for each shape a shop asks for.
 */
import fs from 'node:fs'; import { CAST_DIR, ROOT, sharp } from './stage.mjs'; import { render, headline, word, YEL, CREAM, uri } from './compose.mjs';
const cache = {}; const cut = async (n, px) => { const k = n + px; if (!cache[k]) { const m = await sharp(`${CAST_DIR}${n}.png`).metadata(); const im = sharp(`${CAST_DIR}${n}.png`); const buf = await (m.height > px * 1.15 ? im.resize({ height: Math.round(px) }) : im).png().toBuffer(); cache[k] = [uri(buf), m.width / m.height]; } return cache[k]; };
const MARK = uri(fs.readFileSync(ROOT + 'store-assets/logo/blocky-league-mark.svg'), 'svg+xml');
// name, centre x, foot y, height (shares of the picture; x of its width, y and height of its height), flip, tilt
export const LAY = {
  wide: { word: [0.5, 0.05, 0.18], ball: [0.585, 0.755, 0.44, 10], cast: [['astro', 0.30, 0.86, 0.46], ['ginger', 0.875, 0.86, 0.44], ['trex', 0.74, 1.0, 0.72], ['robot', 0.375, 0.92, 0.48], ['dino', 0.225, 0.93, 0.52], ['shark', 0.125, 1.03, 0.68], ['hero', 0.465, 0.985, 0.58], ['pirate', 0.93, 1.05, 0.6]] },
  land: { word: [0.5, 0.045, 0.152], ball: [0.615, 0.775, 0.41, 10], cast: [['astro', 0.255, 0.84, 0.44], ['trex', 0.83, 0.985, 0.75], ['robot', 0.345, 0.905, 0.46], ['shark', 0.125, 1.01, 0.68], ['hero', 0.455, 0.97, 0.56], ['pirate', 0.93, 1.05, 0.5]] },
  box: { word: [0.5, 0.045, 0.15, true], ball: [0.655, 0.825, 0.33, 10], cast: [['astro', 0.33, 0.84, 0.33], ['trex', 0.80, 0.93, 0.61], ['shark', 0.165, 1.0, 0.49], ['hero', 0.43, 0.985, 0.44]] },
  tall: { word: [0.5, 0.05, 0.108, true], ball: [0.69, 0.835, 0.27, 10], cast: [['trex', 0.62, 0.80, 0.50], ['astro', 0.17, 0.72, 0.26], ['shark', 0.19, 0.97, 0.37], ['hero', 0.45, 0.985, 0.33]] },
  // no lettering: the cast fills the picture
  bareBox: { ball: [0.665, 0.775, 0.42, 10], cast: [['trex', 0.70, 0.90, 0.86], ['astro', 0.17, 0.70, 0.42], ['shark', 0.18, 1.02, 0.60], ['hero', 0.425, 1.0, 0.53]] },
  bareLand: { ball: [0.60, 0.735, 0.54, 10], cast: [['trex', 0.86, 1.04, 0.98], ['shark', 0.13, 1.06, 0.90], ['hero', 0.385, 1.02, 0.76]] },
  // regular players only: CrazyGames and Poki do not sell the squads or the T Rex
  plainLand: { word: [0.5, 0.045, 0.152], ball: [0.575, 0.745, 0.47, 10], cast: [['mate2', 0.265, 0.86, 0.50], ['rival', 0.90, 0.88, 0.52], ['keeper', 0.765, 0.94, 0.60], ['mate', 0.125, 1.02, 0.66], ['hero', 0.395, 0.99, 0.64]] },
  plainBox: { word: [0.5, 0.045, 0.15, true], ball: [0.64, 0.79, 0.38, 10], cast: [['keeper', 0.86, 0.90, 0.48], ['mate', 0.15, 0.97, 0.47], ['hero', 0.385, 0.985, 0.50]] },
  plainTall: { word: [0.5, 0.05, 0.108, true], ball: [0.65, 0.80, 0.34, 10], cast: [['keeper', 0.72, 0.68, 0.36], ['mate', 0.2, 0.72, 0.36], ['hero', 0.33, 0.975, 0.45]] },
  plainBare: { ball: [0.665, 0.74, 0.46, 10], cast: [['keeper', 0.83, 0.72, 0.56], ['mate', 0.17, 0.80, 0.60], ['hero', 0.36, 1.0, 0.70]] },
};
export const layFor = (w, h, bare, plain) => (plain ? (bare ? LAY.plainBare : w / h > 1.3 ? LAY.plainLand : w / h > 0.9 ? LAY.plainBox : LAY.plainTall) : bare ? (w / h > 1.3 ? LAY.bareLand : LAY.bareBox) : w / h > 2.2 ? LAY.wide : w / h > 1.45 ? LAY.land : w / h > 0.9 ? LAY.box : LAY.tall);
export async function poster(b, w, h, lay, dpr = 1, o = {}) {
  const U = h; let html = `<img src="${uri(await sharp(`${CAST_DIR}ground-${o.bg ?? 'day'}.jpg`).resize(Math.round(w * dpr), Math.round(h * dpr), { fit: 'cover', position: o.pos ?? 'centre' }).blur(Math.max(0.5, h * dpr * 0.0016)).png().toBuffer())}" style="position:absolute;inset:0;width:100%;height:100%">`;
  const [bx, by, bs, br] = lay.ball; const cx = bx * w, cy = by * h, B = bs * U;
  // light bursting from behind the ball
  html += `<div style="position:absolute;left:${cx - w * 1.5}px;top:${cy - w * 1.5}px;width:${w * 3}px;height:${w * 3}px;background:repeating-conic-gradient(from 4deg,#fff6c8 0 6deg,transparent 6deg 15deg);opacity:.34;-webkit-mask:radial-gradient(circle,#000 0 12%,transparent 34%);mask:radial-gradient(circle,#000 0 12%,transparent 34%)"></div>`;
  html += `<div style="position:absolute;inset:0;background:linear-gradient(#14151c30,transparent 30%,transparent 70%,#14151c40)"></div>`;
  // confetti in the club's colours
  let q = 9176; const Q = () => ((q = (q * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 46; i++) { const s = h * (0.007 + 0.012 * Q()); html += `<div style="position:absolute;left:${Q() * w}px;top:${Q() * h * 0.72}px;width:${s}px;height:${s * 0.62}px;transform:rotate(${Q() * 180}deg);background:${['#ffd23a', '#fbfbf4', '#26356e', '#3ec55f'][i % 4]}"></div>`; }
  for (const [n, x, y, k, flip, tilt] of lay.cast) { const [src, ar] = await cut(n, k * h * dpr); const H = k * U, W = H * ar; html += `<div style="position:absolute;left:${x * w - W * 0.36}px;top:${y * h - H * 0.045}px;width:${W * 0.72}px;height:${H * 0.075}px;border-radius:50%;background:#10240c;opacity:.42;filter:blur(${H * 0.012}px)"></div><img src="${src}" style="position:absolute;left:${x * w - W / 2}px;top:${y * h - H}px;width:${W}px;height:${H}px;transform:${flip ? 'scaleX(-1) ' : ''}rotate(${tilt ?? 0}deg);filter:drop-shadow(0 ${H * 0.006}px ${H * 0.018}px #0b142a88)">`; }
  // the ball is on fire: little cubes all round it, streaming up and back
  let r = 7; const R = () => ((r = (r * 16807) % 2147483647) / 2147483647); let f = '';
  for (let i = 0; i < 260; i++) { const a = R() * Math.PI * 2, up = Math.max(0, -Math.sin(a)), t = R(), d = B * (0.40 + (0.16 + 0.26 * up) * t), s = B * 0.115 * (1 - 0.72 * t) * (0.6 + 0.4 * R()), px = cx + Math.cos(a) * d + B * 0.05, py = cy + Math.sin(a) * d - B * 0.06 * up; f += `<div style="position:absolute;left:${px - s / 2}px;top:${py - s / 2}px;width:${s}px;height:${s}px;transform:rotate(${R() * 90}deg);background:${(t < 0.4 ? ['#fff3b0', '#ffd23a'] : t < 0.75 ? ['#ffb52e', '#ff8a2b'] : ['#ff8a2b', '#ff5a2b'])[i % 2]}"></div>`; }
  html += `<div style="filter:drop-shadow(0 0 ${B * 0.07}px #ff9a2bcc)">${f}</div><img src="${MARK}" style="position:absolute;left:${cx - B / 2}px;top:${cy - B / 2}px;width:${B}px;height:${B}px;transform:rotate(${br}deg);filter:drop-shadow(0 ${B * 0.03}px ${B * 0.05}px #0b142a99)">`;
  if (lay.word && !o.bare) { const [x, y, px, two] = lay.word; html += `<div style="position:absolute;left:${x * w}px;top:${y * h}px;transform:translateX(-50%)">${headline(two ? [[word('BLOCKY', CREAM)], [word('LEAGUE', YEL)]] : [[word('BLOCKY', CREAM), word('LEAGUE', YEL)]], Math.min(px * h, w * (two ? 0.15 : 0.0855)))}</div>`; }
  return render(b, html, w, h, dpr);
}
