/** Store art, part 3: the lettering and the layouts. */
import fs from 'node:fs'; import { ROOT, sharp } from './stage.mjs';
const find = ['node_modules/@fontsource/silkscreen/files/silkscreen-latin-700-normal.woff2'].map((f) => ROOT + f).find((f) => fs.existsSync(f)); if (!find) throw new Error('no font');
const FONT = fs.readFileSync(find).toString('base64');
const INK = '#26262e', CREAM = '#fbfbf4', YEL = '#ffd23a';
const uri = (buf, t = 'png') => `data:image/${t};base64,${buf.toString('base64')}`;
/** The headline in the logo's lettering: words [text, colour]; px = cap size. Outline and slab like the wordmark. */
export function headline(words, px, lines = 1) {
  const o = px * 0.13, drop = px * 0.17;
  const txt = (fill, extra) => words.map((l) => `<div>${l.map(([t, c]) => `<span style="color:${fill ?? c}">${t}</span>`).join(' ')}</div>`).join('');
  const base = `font:700 ${px}px/${words.length > 1 ? 0.9 : 0.98} Silk;letter-spacing:${-0.02 * px}px;white-space:nowrap;text-align:center`;
  let under = ''; for (let i = 0; i <= 6; i++) under += `<div style="${base};position:absolute;inset:0;transform:translateY(${(drop * i) / 6}px);-webkit-text-stroke:${o * 2}px ${INK};stroke-linejoin:miter;color:${INK}">${txt(INK)}</div>`;
  return `<div style="position:relative;display:inline-block">${under}<div style="${base};position:relative">${txt(null)}</div></div>`;
}
export const word = (s, c = CREAM) => [s, c]; export { INK, CREAM, YEL, uri };
/** Render html at w x h css (dpr) to an opaque PNG buffer. */
export async function render(b, html, w, h, dpr = 1) {
  const cx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr }); const p = await cx.newPage();
  await p.setContent(`<style>@font-face{font-family:Silk;src:url(data:font/woff2;base64,${FONT});font-weight:700}*{box-sizing:border-box}body{margin:0;overflow:hidden;background:#000;width:${w}px;height:${h}px;position:relative}</style>${html}`); await p.evaluate(() => document.fonts.load('700 40px Silk').then(() => document.fonts.ready)); await p.waitForTimeout(150);
  const s = await p.screenshot({ type: 'png' }); await cx.close(); return sharp(s).flatten({ background: '#000' }).removeAlpha().png({ compressionLevel: 9 }).toBuffer();
}
/** A store screenshot: the game in a frame on a brand colour, the headline above. ar: the shot's own shape (width over height). */
export const framed = (shot, words, w, h, px, bg = YEL, ar = w / h) => { const top = h * 0.045 + px * 1.55, room = h * 0.955 - top, H = Math.min(room, (w * 0.9) / ar), W = H * ar, y = top + (room - H) / 2; return `<div style="position:absolute;inset:0;background:${bg};background-image:linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%),linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%);background-size:${w * 0.12}px ${w * 0.12}px;background-position:0 0,${w * 0.06}px ${w * 0.06}px"></div><div style="position:absolute;left:0;right:0;top:${h * 0.045}px;text-align:center">${headline(words, px)}</div><img src="${uri(shot)}" style="position:absolute;left:${(w - W) / 2}px;top:${y}px;width:${W}px;height:${H}px;border:${w * 0.006}px solid ${INK};border-radius:${w * 0.016}px;box-shadow:0 ${w * 0.009}px 0 ${INK}">`; };
/** Slanted panels side by side, one picture each: [shot, cx (0..1 of the shot), zoom]. */
export const panels = (list, words, w, h, px, cap = '') => { const n = list.length, sl = h * 0.16, pw = w / n; return `<div style="position:absolute;inset:0;background:${CREAM}"></div>` + list.map(([s, cx, cy, z], i) => { const x0 = i * pw - sl / 2, W = pw + sl, g = w * 0.004; return `<div style="position:absolute;left:${x0}px;top:0;width:${W}px;height:${h}px;clip-path:polygon(${i ? sl + g : 0}px 0,${i < n - 1 ? W - g : W}px 0,${i < n - 1 ? W - sl - g : W}px 100%,${i ? g : 0}px 100%);overflow:hidden"><img src="${uri(s)}" style="position:absolute;width:${w * z}px;height:${h * z}px;left:${W / 2 - cx * w * z}px;top:${h * 0.5 - cy * h * z}px"></div>`; }).join('') + `<div style="position:absolute;left:0;right:0;top:${h * 0.045}px;text-align:center">${headline(words, px)}</div>`; };
// ---- the studio's furniture: the game's logo as pixel art, the Calynx mark, and the small print
const INKC = [[38, 38, 46], [251, 251, 244], [205, 205, 210]];
/** The square ball on an n x n grid, in the wordmark's own three colours, its outline closed. */
export async function pixelBall(n = 26) {
  const { data: d, info } = await sharp(ROOT + 'store-assets/logo/blocky-league-mark.png').trim().resize(n, n, { fit: 'contain', background: '#00000000' }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const on = []; for (let i = 0; i < n * n; i++) { const o = i * 4; on[i] = d[o + 3] >= 128; if (!on[i]) { d[o + 3] = 0; continue; } let b = 0, bd = 1e9; INKC.forEach((c, k) => { const e = ((c[0] - d[o]) ** 2 + (c[1] - d[o + 1]) ** 2 + (c[2] - d[o + 2]) ** 2) * (k ? 1 : 0.55); if (e < bd) { bd = e; b = k; } }); d.set([...INKC[b], 255], o); }
  for (let i = 0; i < n * n; i++) { const x = i % n, y = (i / n) | 0; if (on[i] && (!x || !y || x === n - 1 || y === n - 1 || !on[i - 1] || !on[i + 1] || !on[i - n] || !on[i + n])) d.set([...INKC[0], 255], i * 4); }
  return sharp(d, { raw: info }).resize(n * 24, n * 24, { kernel: 'nearest' }).png().toBuffer();
}
const WORDMARK = fs.readFileSync(ROOT + 'store-assets/logo/blocky-league-wordmark.svg');
/** The game's logo, ball and lettering side by side on one pixel grid, h tall. line: a cream edge for dark grounds. */
export const logoWide = (ball, h) => `<div style="display:inline-flex;align-items:center;gap:${h * 0.16}px;height:${h}px"><img src="${uri(ball)}" style="height:${h * 1.12}px;image-rendering:pixelated"><img src="${uri(WORDMARK, 'svg+xml')}" style="height:${h}px"></div>`;
export const logoTall = (ball, w) => `<div style="display:inline-block;width:${w}px;text-align:center;font-size:0"><img src="${uri(ball)}" style="width:${w * 0.6}px;image-rendering:pixelated"><br><img src="${uri(WORDMARK, 'svg+xml')}" style="width:${w}px;margin-top:${w * 0.03}px"></div>`;
const ROWS = [...fs.readFileSync(ROOT + 'src/core/calynxArt.ts', 'utf8').split('LOGO_ROWS')[1].split('];')[0].matchAll(/'([.#]+)'/g)].map((m) => m[1]);
/** The Calynx wordmark, from the game's own pixel copy of it. */
export const calynx = (h, colour = CREAM) => { const w = ROWS[0].length; let r = ''; ROWS.forEach((row, y) => { for (const m of row.matchAll(/#+/g)) r += `<rect x="${m.index}" y="${y}" width="${m[0].length}" height="1.02"/>`; }); return `<svg viewBox="0 0 ${w} ${ROWS.length}" height="${h}" width="${(h * w) / ROWS.length}" shape-rendering="crispEdges" fill="${colour}" style="display:block">${r}</svg>`; };
export const LEGAL = '© 2027 Calynx. All rights reserved.';
// ---- the posts: the game edge to edge, a funny line in the game's own lettering, both logos small, one line of small print
const fontDir = process.env.BLOCKY_ART_FONTS ?? process.env.HOME + '/Library/Fonts', face = (w, f) => `@font-face{font-family:Clash;font-weight:${w};src:url(data:font/otf;base64,${fs.readFileSync(`${fontDir}/${f}`).toString('base64')})}`;
/** Lilita One, the game's own; Clash Display for the small print (Fontshare, free for commercial work; not kept in this repository). */
export const clash = () => face(600, 'ClashDisplay-Semibold.otf') + `@font-face{font-family:Lil;src:url(data:font/woff2;base64,${LIL})}`;
/** Draw html (w x h css) with the modern fonts; .fit elements shrink until they are no wider than their data-w. */
export async function draw(p, html, w, h, file, clear = false) {
  await p.setViewportSize({ width: w, height: h }); await p.setContent(`<style>${clash()}*{box-sizing:border-box}body{margin:0;width:${w}px;height:${h}px;position:relative;overflow:hidden;font-family:Clash;color:#fff;-webkit-font-smoothing:antialiased}</style>${html}`);
  await p.evaluate(async () => { await Promise.all(['400 60px Lil', '600 10px Clash'].map((f) => document.fonts.load(f))); await document.fonts.ready; await Promise.all([...document.images].map((i) => i.decode().catch(() => {}))); for (const e of document.querySelectorAll('.fit')) { const k = Math.min(1, e.dataset.w / e.scrollWidth); e.style.fontSize = parseFloat(getComputedStyle(e).fontSize) * k + 'px'; } });
  const s = await p.screenshot({ type: 'png', omitBackground: clear }); fs.writeFileSync(file, clear ? s : await sharp(s).removeAlpha().png({ compressionLevel: 9 }).toBuffer());
}
const EDGE = '#1b1b2b', LIL = fs.readFileSync(ROOT + 'node_modules/@fontsource/lilita-one/files/lilita-one-latin-400-normal.woff2').toString('base64');
export const POP = '#ffe14a';
/** The headline: the game's own chunky lettering as a sticker, a little crooked. lines: text, or [text, colour]; the last line is yellow. */
export const pop = (lines, px, rot = -4, w = 462) => { const L = lines.map((l, i) => (Array.isArray(l) ? l : [l, i === lines.length - 1 && lines.length > 1 ? POP : '#fff'])), t = (c) => L.map(([s, col]) => `<div style="color:${c ?? col}">${s}</div>`).join(''), base = 'line-height:.9;text-align:center;white-space:nowrap;text-transform:uppercase'; let u = ''; for (let i = 0; i <= 8; i++) u += `<div style="${base};position:absolute;inset:0;transform:translateY(${0.0125 * i}em);-webkit-text-stroke:.18em ${EDGE};stroke-linejoin:round">${t(EDGE)}</div>`; return `<div class="fit" data-w="${w}" style="position:relative;display:inline-block;font:400 ${px}px Lil;transform:rotate(${rot}deg)">${u}<div style="${base};position:relative">${t()}</div></div>`; };
/** One post, 540 x 675 in the middle of a page H tall, from y0: the picture, the words, whatever stands in front of them, the two logos, the small print. */
export const post = (back, words, front, ball, { H = 675, y0 = 0, h = 675, top, low } = {}) => `${back}<div style="position:absolute;left:0;right:0;${low ? `bottom:${H - y0 - h + low}px` : `top:${y0 + top}px`};text-align:center">${words}</div>${front}
  <div style="position:absolute;left:32px;top:${y0 + 26}px">${logoWide(ball, 26)}</div><div style="position:absolute;right:32px;top:${y0 + 29}px;filter:drop-shadow(0 1px 2px #0006)">${calynx(20, '#fff')}</div>
  <div style="position:absolute;left:32px;right:32px;bottom:${H - y0 - h + 18}px;display:flex;justify-content:space-between;font:600 9.5px/1 Clash;letter-spacing:.01em;text-shadow:0 0 5px #000a,0 1px 2px #000c"><span>${LEGAL}</span><span>Free on CrazyGames</span></div>`;
export const fill = (src, css = '') => `<img src="${src}" style="position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover;${css}">`;
