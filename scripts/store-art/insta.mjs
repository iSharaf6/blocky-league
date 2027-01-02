#!/usr/bin/env node
/**
 * Instagram posts, out of the real game: upright 1080x1350, one brand colour each. Together they fill the first three rows of the
 * profile (its squares cut a little off each side, so nothing that matters sits within 50 px of an edge).
 *   node scripts/store-art/insta.mjs [names]      store-assets/social/posts/, and a preview of the profile to stdout's folder
 * Settings: stage.mjs. The first tile is the Reel's cover (1080x1920; the profile shows its middle).
 */
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { ROOT, launch, pool, sharp } from './stage.mjs';
import { shots, shift } from './shots.mjs';
import { INK, headline, panels, render, uri, word as W } from './compose.mjs';
const C = { yellow: '#ffd23a', blue: '#5cc8f5', green: '#62cf6a', purple: '#a98bf5', orange: '#ff9f45', pink: '#ff8fb8' };
const PIC = { w: 720, h: 640, dpr: 1.5, side: 0, bottom: 0, tall: true }, UI = { w: 800, h: 600, dpr: 1.5, side: 0, bottom: 0, tall: true };
/** As the profile shows them, left to right, top to bottom. */
export const GRID = [
  { id: '9-reel-cover', words: 'SCORE|SCREAMERS', bg: C.blue, from: ['hero'], k: [-0.02, 0.84], reel: true },
  { id: '8-pick-your-squad', words: 'PICK YOUR|SQUAD', bg: C.orange, from: ['squad', 'sq_dino', 'sq_robot', 'sq_knight'], k: [-0.02, 0.9] },
  { id: '7-ride-a-t-rex', words: 'RIDE A|T REX', bg: C.green, from: ['trex'], k: [0, 0.78] },
  { id: '6-win-the-cup', words: 'WIN|THE CUP', bg: C.purple, from: ['cup'], k: [0, 1.0] },
  { id: '5-build-your-club', words: 'BUILD|YOUR CLUB', bg: C.yellow, from: ['hub'], v: UI },
  { id: '4-play-on-the-moon', words: 'PLAY ON|THE MOON', bg: C.pink, from: ['moon'] },
  { id: '3-bend-it-in', words: 'BEND|IT IN', bg: C.orange, from: ['bend'], v: UI },
  { id: '2-face-the-press', words: 'FACE|THE PRESS', bg: C.blue, from: ['press'], v: UI },
  { id: '1-surf-the-pitch', words: 'SURF|THE PITCH', bg: C.yellow, from: ['surf'], steps: 30, k: [-0.02, 0.94] },
];
const WD = 540, px = 62;
/** The colour, two lines of headline and the picture in its frame; off: where the post starts (the Reel's cover is taller). */
const page = (pic, words, bg, ar, H, off) => { const q = 540 * 0.06, top = off + 34, y0 = top + px * 2.22, room = off + 675 - 34 - y0, h = Math.min(room, 486 / ar), w = h * ar, y = y0 + (room - h) / 2;
  return `<div style="position:absolute;inset:0;background:${bg};background-image:linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%),linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%);background-size:${q * 2}px ${q * 2}px;background-position:0 0,${q}px ${q}px"></div>
  <div style="position:absolute;left:0;right:0;top:${top}px;text-align:center">${headline(words.split('|').map((t) => [W(t)]), px)}</div>
  <img src="${uri(pic)}" style="position:absolute;left:${(WD - w) / 2}px;top:${y}px;width:${w}px;height:${h}px;border:5px solid ${INK};border-radius:14px;box-shadow:0 7px 0 ${INK}">`; };
const only = process.argv[2]?.split(','), dir = ROOT + 'store-assets/social/posts/'; mkdirSync(dir, { recursive: true }); let bad = 0; const b = await launch();
await pool(GRID.filter((g) => !only || only.some((o) => g.id.includes(o))), async (g) => {
  for (let go = 1; go < 4; go++) try {
    const v = g.v ?? PIC, raws = []; let ar = v.w / v.h;
    for (const n of g.from) { const p = await shots[n](b, v); if (n === 'press') { await p.evaluate(() => { const st = __bl.world.overlay, m = (st?.stage ?? st)?.boom; if (m) { m.visible = false; Object.defineProperty(m, 'visible', { value: false, writable: false }); } else console.log('no boom'); }); await p.waitForTimeout(200); } if (g.steps) await p.evaluate((n) => { __bl.step(n); __art.w.render(); }, g.steps); if (g.k) await shift(p, ...g.k); raws.push(await p.screenshot({ type: 'png', ...(p.__crop ? { clip: p.__crop } : {}) })); if (p.__crop) ar = p.__crop.width / p.__crop.height; await p.context().close(); }
    const pic = raws.length > 1 ? await render(b, panels(raws.map((s) => [s, 0.5, 0.5, 1]), [[]], v.w, v.h, 1), v.w, v.h, v.dpr) : raws[0];
    const H = g.reel ? 960 : 675; writeFileSync(`${dir}${g.id}.png`, await render(b, page(pic, g.words, g.bg, ar, H, (H - 675) / 2), WD, H, 2)); console.log(g.id, 'ok', `shape ${ar.toFixed(2)}`); return;
  } catch (e) { console.log(g.id, `try ${go}`, String(e).slice(0, 220)); if (go === 3) bad++; }
});
await b.close();
// The profile as a phone shows it: three across, each 3:4, on black.
const have = GRID.filter((g) => existsSync(`${dir}${g.id}.png`)), cw = 360, ch = 480;
await sharp({ create: { width: cw * 3 + 8, height: Math.ceil(GRID.length / 3) * (ch + 4), channels: 3, background: '#0c1014' } }).composite(await Promise.all(have.map(async (g) => { const i = GRID.indexOf(g); return { input: await sharp(readFileSync(`${dir}${g.id}.png`)).resize(cw, ch, { fit: 'cover' }).toBuffer(), left: (i % 3) * (cw + 4), top: Math.floor(i / 3) * (ch + 4) }; }))).jpeg({ quality: 88 }).toFile(process.env.PREVIEW ?? '/tmp/insta-grid.jpg');
process.exit(bad ? 1 : 0);
