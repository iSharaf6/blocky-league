#!/usr/bin/env node
/**
 * Store art: every picture a shop asks for, out of the real game.
 *
 *   node scripts/store-art/make.mjs banners [names]         every banner and cover
 *   node scripts/store-art/make.mjs shots iphone-large      the ten store screenshots of one device (or: all)
 *   node scripts/store-art/make.mjs manifest                sizes, hashes and the contact sheets
 *
 * Tools and settings: scripts/store-art/stage.mjs. Order: banners, shots all, manifest.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { ROOT, launch, pool, sharp, sheet } from './stage.mjs';
import { shots, shift } from './shots.mjs';
import { CREAM, YEL, framed, full, panels, render, uri, word as W } from './compose.mjs';

/** Devices: CSS pixels, density, the safe area (side, bottom), and the folder. tall = a squarer screen. */
export const DEVICES = {
  'iphone-large': { w: 956, h: 440, dpr: 3, side: 62, bottom: 21, dir: 'app-store/screenshots/iphone-large' },
  'iphone-medium': { w: 874, h: 402, dpr: 3, side: 47, bottom: 21, dir: 'app-store/screenshots/iphone-medium' },
  'ipad-13': { w: 1376, h: 1032, dpr: 2, side: 0, bottom: 20, tall: true, dir: 'app-store/screenshots/ipad-13' },
  'play-phone': { w: 960, h: 540, dpr: 2, side: 0, bottom: 0, dir: 'screenshots/play-phone' },
};
const px = (v) => (v.tall ? 100 : (62 * v.h) / 440);
const hud = (v) => (v.tall ? 0.085 : v.h > 500 ? 0.105 : 0.078);
/** The ten, in store order. from: the moments; shift: room for the headline; make: the layout. */
export const SET = [
  { id: '01-score-screamers', from: ['hero'], make: ([a], v) => full(a, [[W('SCORE', CREAM), W('SCREAMERS', YEL)]], v.w, v.h, px(v)) },
  { id: '02-pick-your-squad', from: ['squad', 'sq_dino', 'sq_robot', 'sq_knight'], shift: (p, v) => shift(p, v.tall ? 0.03 : 0.085, v.tall ? 1 : 1.1), make: (r, v) => panels(r.map((s) => [s, 0.5, 0.5, 1]), [[W('PICK YOUR'), W('SQUAD', YEL)]], v.w, v.h, px(v)) },
  { id: '03-ride-a-t-rex', from: ['trex'], shift: (p, v) => shift(p, v.tall ? 0.03 : 0.08, v.tall ? 1.05 : 1.1), make: ([a], v) => full(a, [[W('RIDE A'), W('T REX', YEL)]], v.w, v.h, px(v)) },
  { id: '04-win-the-cup', from: ['cup'], shift: (p) => shift(p, 0.12, 1.12), make: ([a], v) => full(a, [[W('WIN THE'), W('CUP', YEL)]], v.w, v.h, px(v)) },
  { id: '05-build-your-club', from: ['hub'], make: ([a], v, [ar]) => framed(a, [[W('BUILD YOUR'), W('CLUB')]], v.w, v.h, px(v), YEL, ar) },
  { id: '06-play-on-the-moon', from: ['moon'], shift: (p, v) => shift(p, v.tall ? 0 : 0.075, v.tall ? 1 : 1.04), make: ([a], v) => full(a, [[W('PLAY ON THE'), W('MOON', YEL)]], v.w, v.h, px(v)) },
  { id: '07-face-the-press', from: ['press'], make: ([a], v) => framed(a, [[W('FACE THE'), W('PRESS')]], v.w, v.h, px(v), '#5cc8f5') },
  { id: '08-surf-the-pitch', from: ['surf'], shift: (p, v) => shift(p, v.tall ? 0 : 0.045, 1.02), make: ([a], v) => full(a, [[W('SURF THE'), W('PITCH', YEL)]], v.w, v.h, px(v)) },
  { id: '09-bend-it-in', from: ['bend'], make: ([a], v) => full(a, [[W('BEND'), W('IT IN', YEL)]], v.w, v.h, px(v), hud(v), false) },
  { id: '10-power-up', from: ['blitz'], make: ([a], v) => full(a, [[W('POWER'), W('UP', YEL)]], v.w, v.h, px(v), hud(v), false) },
];
/**
 * The banners: the owner's CrazyGames cover (our striker, the keeper at full stretch, the ball going in), staged again at each
 * size. man: where he stands from the goal, and his turn; cam: the lens; word: the title's middle, top and height.
 */
const COVER = { level: 4, keep: -0.95, dir: -1, ball: [2.12, -2.95], dpr: 1, side: 0, bottom: 0 };
const LOOK = {
  wide: { man: [7.75, 1.95, -0.42], cam: [11.4, 0.6, 0.15, 0, 2.3, -0.5, 42], word: [0.745, 0.05, 0.31] },
  play: { man: [7.75, 1.85, -0.42], cam: [11.4, 0.6, 0.15, 0, 2.3, -0.5, 42], word: [0.715, 0.05, 0.28] },
  land: { man: [7.75, 1.62, -0.42], cam: [11.4, 0.6, 0.15, 0, 2.3, -0.5, 44], word: [0.735, 0.045, 0.27] },
  photo: { man: [7.75, 1.45, -0.42], cam: [11.5, 0.6, 0.15, 0, 2.35, -0.5, 47], word: [0.7, 0.045, 0.235] },
  box: { man: [7.35, 1.05, -0.42], cam: [10.85, 0.6, 0.15, 0, 2.6, -0.55, 52], word: [0.62, 0.04, 0.2] },
};
/**
 * Apple's banners (shots.charge). As its own preview shows them: an upright iPhone cuts the header to the middle 78% of its width
 * and puts buttons over its two top corners; an iPad cuts it to the middle 60% of its height. So every face and the ball sit
 * between 21% and 79% down, and the header has no title: it would be cut in half on an iPad, and the app's name is right under it.
 * The search picture is shown whole.
 */
const APPLE = {
  header: { men: [[9, 8.1, 0.8, -0.48, 'shout'], [10, 6.3, 3.05, -0.3, 'joy', 0.6], [8, 6.0, -3.3, 0.05, 'joy', 0.4]], ball: [8.8, 1.2, -0.74, 1.1], from: [8.4, 0.5, 0.22], cam: [10.85, 0.8, 0.02, 0, 3.5, 0, 52, 0.03] },
  search: { men: [[9, 8.15, 0.72, -0.48, 'shout'], [10, 6.4, 2.5, -0.3, 'joy', 0.6], [8, 6.1, -2.75, 0.05, 'joy', 0.4]], ball: [8.85, 1.5, -0.7, 1.2], from: [8.4, 0.5, 0.22], cam: [10.85, 0.85, 0.02, 0, 1.68, 0, 57, 0.03], word: [0.5, 0.68, 0.28] },
};
APPLE.universal = { ...APPLE.header, cam: [10.85, 0.8, 0.02, 0, 2.9, 0, 55, 0.03] };
const lookFor = (w, h, f = '') => APPLE[(/creative\/(\w+)/.exec(f) ?? [])[1]] ?? (w / h > 2.2 ? LOOK.wide : w / h > 2 ? LOOK.play : w / h > 1.6 ? LOOK.land : w / h > 1.42 ? LOOK.photo : LOOK.box);
const WORDMARK = uri(readFileSync(ROOT + 'store-assets/logo/blocky-league-wordmark.svg'), 'svg+xml');
/** Every banner and cover: file, width, height, { bare: no lettering }. */
export const BANNERS = [
  ['store-assets/app-store/creative/universal-5244x2950.png', 5244, 2950], ['store-assets/app-store/creative/header-3840x1646.png', 3840, 1646],
  ['store-assets/app-store/creative/search-3840x2560.png', 3840, 2560], ['store-assets/google-play-feature-1024x500.png', 1024, 500],
  ['store-assets/keyart-1920x1080.png', 1920, 1080], ['store-assets/ios-product-page-1200x630.png', 1200, 630],
  ['store-assets/blocky-league-logo-1200x630.png', 1200, 630], ['public/og-image.png', 1200, 630], ['store-assets/itch-cover-630x500.png', 630, 500],
  ['store-assets/poki-thumbnail-1024x1024.png', 1024, 1024, { bare: true }], ['store-assets/gamedistribution-512x512.png', 512, 512],
  ['store-assets/gamedistribution-512x384.png', 512, 384], ['store-assets/gamedistribution-200x120.png', 200, 120, { bare: true }],
  ['store-assets/gamedistribution-1280x720.png', 1280, 720], ['store-assets/gamedistribution-1280x550.png', 1280, 550],
];
const [what, which = 'all'] = process.argv.slice(2);
const put = async (file, buf) => { mkdirSync((ROOT + file).replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(ROOT + file, buf); const m = await sharp(buf).metadata(); console.log(file, `${m.width}x${m.height}`, m.channels === 3 ? 'RGB' : 'ALPHA', Math.round(buf.length / 1024) + ' KB'); };
if (what === 'banners') {
  const b = await launch();
  await pool(BANNERS.filter(([f]) => which === 'all' || which.split(',').some((q) => f.includes(q))), async ([file, w, h, o]) => {
    // (Drawn at least 1311 wide, whatever the size asked for, so that the small ones are the same picture made smaller.)
    const dpr = Math.max(1, w / 1311), k = Math.max(1, 1311 / w), cw = Math.round((w * k) / dpr), ch = Math.round((h * k) / dpr), look = lookFor(w, h, file);
    const p = await (look.men ? shots.charge(b, { ...look, side: 0, bottom: 0, w: cw, h: ch, dpr }) : shots.cover(b, { ...COVER, ...look, w: cw, h: ch, dpr })); const raw = await p.screenshot({ type: 'png' }); await p.context().close(); const [x, y, t] = look.word ?? [];
    const buf = await render(b, `<img src="${uri(raw)}" style="position:absolute;inset:0;width:100%;height:100%">${o?.bare || !look.word ? '' : `<img src="${WORDMARK}" style="position:absolute;left:${x * cw}px;top:${y * ch}px;height:${t * ch}px;transform:translateX(-50%)">`}`, cw, ch, dpr);
    await put(file, await sharp(buf).resize(w, h, { fit: 'fill', kernel: 'lanczos3' }).removeAlpha().png({ compressionLevel: 9 }).toBuffer());
  });
  await b.close();
} else if (what === 'shots') {
  const only = process.argv[4]?.split(','); let bad = 0; const b = await launch();
  for (const name of which === 'all' ? Object.keys(DEVICES) : which.split(',')) {
    const v = DEVICES[name];
    await pool(SET.filter((s) => !only || only.some((o) => s.id.includes(o))), async (s) => {
      for (let go = 1; ; go++) try {
        const raws = [], ars = [];
        for (const n of s.from) { const p = await shots[n](b, v); if (s.shift) await s.shift(p, v); raws.push(await p.screenshot({ type: 'png', ...(p.__crop ? { clip: p.__crop } : {}) })); ars.push(p.__crop ? p.__crop.width / p.__crop.height : v.w / v.h); await p.context().close(); }
        await put(`store-assets/${v.dir}/${s.id}.png`, await render(b, s.make(raws, v, ars), v.w, v.h, v.dpr)); return;
      } catch (e) { console.log(name, s.id, `try ${go}`, String(e).slice(0, 200)); if (go > 1) { bad++; return; } }
    });
  }
  await b.close(); if (bad) { console.error(`${bad} pictures failed`); process.exit(1); }
} else if (what === 'manifest') {
  mkdirSync(ROOT + 'store-assets/app-store/previews', { recursive: true });
  const files = []; const add = async (path, type) => { const buf = readFileSync(ROOT + path), m = await sharp(buf).metadata(); if (m.channels !== 3) throw new Error(`${path} is not opaque`); files.push({ path, type, width: m.width, height: m.height, bytes: buf.length, sha256: createHash('sha256').update(buf).digest('hex') }); };
  for (const [name, v] of Object.entries(DEVICES)) {
    const at = `store-assets/${v.dir}`, list = readdirSync(ROOT + at).filter((f) => f.endsWith('.png')).sort(); if (list.join() !== SET.map((s) => s.id + '.png').join()) throw new Error(`${at} does not hold the ten pictures`);
    for (const f of list) { await add(`${at}/${f}`, 'screenshot'); const m = files.at(-1); if (m.width !== v.w * v.dpr || m.height !== v.h * v.dpr) throw new Error(`${m.path} is ${m.width}x${m.height}`); }
    await sheet(await Promise.all(list.map(async (f) => [f.slice(3, -4), readFileSync(`${ROOT}${at}/${f}`)])), `${ROOT}store-assets/app-store/previews/${name}-contact.jpg`, 2, 900);
  }
  for (const [file, w, h] of BANNERS) { await add(file, 'banner'); const m = files.at(-1); if (m.width !== w || m.height !== h) throw new Error(`${file} is ${m.width}x${m.height}`); }
  writeFileSync(ROOT + 'store-assets/app-store/manifest.json', JSON.stringify({ made: new Date().toISOString(), by: 'scripts/store-art/make.mjs, from the current game', files }, null, 2) + '\n'); console.log(files.length, 'pictures checked');
} else console.log('banners [names] | shots <device|all> [ids] | manifest');
