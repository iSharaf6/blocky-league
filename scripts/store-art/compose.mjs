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
/** A full screen shot with its headline over the top. */
export const full = (shot, words, w, h, px, top = 0.045, dim = true) => `<img src="${uri(shot)}" style="position:absolute;inset:0;width:100%;height:100%">${dim ? `<div style="position:absolute;left:0;right:0;top:0;height:${h * 0.3}px;background:linear-gradient(#14151c4d,#14151c00)"></div>` : ''}<div style="position:absolute;left:0;right:0;top:${h * top}px;text-align:center">${headline(words, px)}</div>`;
/** A menu: the screen in a frame on a brand colour, the headline above. ar: the shot's own shape (width over height). */
export const framed = (shot, words, w, h, px, bg = YEL, ar = w / h) => { const top = h * 0.045 + px * 1.55, room = h * 0.955 - top, H = Math.min(room, (w * 0.9) / ar), W = H * ar, y = top + (room - H) / 2; return `<div style="position:absolute;inset:0;background:${bg};background-image:linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%),linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%);background-size:${w * 0.12}px ${w * 0.12}px;background-position:0 0,${w * 0.06}px ${w * 0.06}px"></div><div style="position:absolute;left:0;right:0;top:${h * 0.045}px;text-align:center">${headline(words, px)}</div><img src="${uri(shot)}" style="position:absolute;left:${(w - W) / 2}px;top:${y}px;width:${W}px;height:${H}px;border:${w * 0.006}px solid ${INK};border-radius:${w * 0.016}px;box-shadow:0 ${w * 0.009}px 0 ${INK}">`; };
/** Slanted panels side by side, one picture each: [shot, cx (0..1 of the shot), zoom]. */
export const panels = (list, words, w, h, px, cap = '') => { const n = list.length, sl = h * 0.16, pw = w / n; return `<div style="position:absolute;inset:0;background:${CREAM}"></div>` + list.map(([s, cx, cy, z], i) => { const x0 = i * pw - sl / 2, W = pw + sl, g = w * 0.004; return `<div style="position:absolute;left:${x0}px;top:0;width:${W}px;height:${h}px;clip-path:polygon(${i ? sl + g : 0}px 0,${i < n - 1 ? W - g : W}px 0,${i < n - 1 ? W - sl - g : W}px 100%,${i ? g : 0}px 100%);overflow:hidden"><img src="${uri(s)}" style="position:absolute;width:${w * z}px;height:${h * z}px;left:${W / 2 - cx * w * z}px;top:${h * 0.5 - cy * h * z}px"></div>`; }).join('') + `<div style="position:absolute;left:0;right:0;top:${h * 0.045}px;text-align:center">${headline(words, px)}</div>`; };
