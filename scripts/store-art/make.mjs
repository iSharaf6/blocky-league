#!/usr/bin/env node
/**
 * Store art: every picture a shop asks for, out of the real game.
 *
 *   node scripts/store-art/make.mjs cast [names]            the characters and the empty ground (store-assets/characters/)
 *   node scripts/store-art/make.mjs posters [names]         every banner and cover
 *   node scripts/store-art/make.mjs shots iphone-large      the ten store screenshots of one device (or: all)
 *   node scripts/store-art/make.mjs manifest                sizes, hashes and the contact sheets
 *
 * Tools and settings: scripts/store-art/stage.mjs. Order: cast, posters, shots all, manifest.
 */
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { ROOT, launch, pool, sharp, sheet } from './stage.mjs';
import { shots, shift } from './shots.mjs';
import { CREAM, YEL, framed, full, panels, render, word as W } from './compose.mjs';
import { cast, ground, rex } from './cast.mjs';
import { layFor, poster } from './poster.mjs';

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
/** Every banner and cover: file, width, height, { bare: no lettering, plain: regular players only }. */
export const POSTERS = [
  ['store-assets/app-store/creative/universal-5244x2950.png', 5244, 2950], ['store-assets/app-store/creative/header-3840x1646.png', 3840, 1646],
  ['store-assets/app-store/creative/search-3840x2560.png', 3840, 2560], ['store-assets/google-play-feature-1024x500.png', 1024, 500],
  ['store-assets/keyart-1920x1080.png', 1920, 1080], ['store-assets/ios-product-page-1200x630.png', 1200, 630],
  ['store-assets/blocky-league-logo-1200x630.png', 1200, 630], ['public/og-image.png', 1200, 630], ['store-assets/itch-cover-630x500.png', 630, 500],
  ['store-assets/poki-thumbnail-1024x1024.png', 1024, 1024, { bare: true, plain: true }], ['store-assets/gamedistribution-512x512.png', 512, 512],
  ['store-assets/gamedistribution-512x384.png', 512, 384], ['store-assets/gamedistribution-200x120.png', 200, 120, { bare: true }],
  ['store-assets/gamedistribution-1280x720.png', 1280, 720], ['store-assets/gamedistribution-1280x550.png', 1280, 550],
  ['store-assets/covers/landscape-1920x1080.png', 1920, 1080, { plain: true }], ['store-assets/covers/portrait-800x1200.png', 800, 1200, { plain: true }], ['store-assets/covers/square-800x800.png', 800, 800, { plain: true }],
];
const [what, which = 'all'] = process.argv.slice(2);
const put = async (file, buf) => { mkdirSync((ROOT + file).replace(/\/[^/]+$/, ''), { recursive: true }); writeFileSync(ROOT + file, buf); const m = await sharp(buf).metadata(); console.log(file, `${m.width}x${m.height}`, m.channels === 3 ? 'RGB' : 'ALPHA', Math.round(buf.length / 1024) + ' KB'); };
if (what === 'cast') { const b = await launch(); await cast(b, which); if (which !== 'all') { await b.close(); process.exit(0); } await rex(b); for (const t of ['day', 'sunset', 'night']) await ground(b, t); await b.close(); }
else if (what === 'posters') {
  const b = await launch();
  await pool(POSTERS.filter(([f]) => which === 'all' || which.split(',').some((q) => f.includes(q))), async ([file, w, h, o]) => { const dpr = Math.max(1, w / 1311); const cw = Math.round(w / dpr), ch = Math.round(h / dpr); const buf = await poster(b, cw, ch, layFor(w, h, o?.bare, o?.plain), dpr, o); await put(file, await sharp(buf).resize(w, h, { fit: 'fill' }).removeAlpha().png({ compressionLevel: 9 }).toBuffer()); });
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
  for (const [file, w, h] of POSTERS) { await add(file, 'poster'); const m = files.at(-1); if (m.width !== w || m.height !== h) throw new Error(`${file} is ${m.width}x${m.height}`); }
  writeFileSync(ROOT + 'store-assets/app-store/manifest.json', JSON.stringify({ made: new Date().toISOString(), by: 'scripts/store-art/make.mjs, from the current game', files }, null, 2) + '\n'); console.log(files.length, 'pictures checked');
} else console.log('cast | posters | shots <device|all> [ids] | manifest');
