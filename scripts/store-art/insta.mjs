#!/usr/bin/env node
/**
 * Instagram: six posts (1080x1350) and a cover for each short (1080x1920), all one look: the game edge to edge, a funny line in the
 * game's own lettering with the players standing in front of it, both logos small in the corners, one line of small print.
 *   node scripts/store-art/insta.mjs <takes> [names]      takes: the folder clip.mjs filled (--tall), for the covers
 * store-assets/social/posts/, and the profile as a phone shows it (PREVIEW). Settings: stage.mjs; fonts: compose.mjs.
 */
import { execFileSync } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, launch, pool, sharp } from './stage.mjs'; import { layers, shots } from './shots.mjs'; import { draw, fill, pixelBall, pop, post, uri } from './compose.mjs';
const [takes, which] = process.argv.slice(2), V = (h = 675) => ({ w: 540, h, dpr: 2, side: 0, bottom: 0, tall: true }), PHONE = { w: 852, h: 393, dpr: 2.5, side: 0, bottom: 0 };
/** As the profile shows them, newest first. take: [the take, the moment, zoom, and where it zooms in, in %] of a cover;
 *  shot: a scene of shots.mjs [name, down, zoom, how far the cut out reaches, its floor]; flat: on this colour, not in the ground. */
export const GRID = [
  { id: 'cover-7-would-you-play-it', words: ['Would you', 'play it?'], px: 104, top: 84, take: ['surf', 2.0, 1.1, 20, 28] },
  { id: 'cover-6-away-on-the-moon', words: ['Away days', 'on the moon'], px: 96, low: 62, take: ['moon', 4.1, 1.5, 0, 40] },
  { id: 'cover-5-pick-one', words: ['Pick one for', 'your goals'], px: 90, low: 62, take: ['fx_trex', 0.9, 1.12, 60, 34] },
  { id: 'cover-4-pray-for-the-keeper', words: ['Pray for', 'the keeper'], px: 104, top: 84, take: ['mega', 1.05, 1.35, 68, 62] },
  { id: 'cover-3-celebrations-ranked', words: ['Celebrations', 'ranked'], px: 88, top: 84, take: ['cele_racecar', 1.65, 1.1, 50, 90] },
  { id: 'cover-2-rate-this-free-kick', words: ['Rate this', 'free kick'], px: 104, top: 84, take: ['kick', 1.25, 1.1, 50, 90] },
  { id: 'cover-1-abducted', words: ['He got', 'abducted'], px: 104, low: 58, take: ['cele_ufolift', 2.0, 1.04, 50, 0] },
  { id: 'photo-6-sorry-keeper', words: ['Sorry', 'keeper'], px: 124, rot: -5, top: 82, shot: ['hero', 0.17, 0.98, 12] },
  { id: 'photo-5-the-duck', words: ["Don't mention", 'the duck'], px: 92, rot: -3, top: 92, shot: ['sq_knight', 0.14, 0.98, 14] },
  { id: 'photo-4-screenshot-the-table', words: ['Screenshot', 'the table'], px: 100, top: 84, phone: 'hub', flat: '#12b76a' },
  { id: 'photo-3-never-giving-it-back', words: ["We're never", 'giving it back'], px: 90, rot: -3, top: 90, shot: ['cup', 0.15, 0.98, 12], flat: '#7b4dff' },
  { id: 'photo-2-tough-place-to-go', words: ['Tough place', 'to go'], px: 100, top: 84, shot: ['moon', 0.1, 1, 12, 0.45] },
  { id: 'photo-1-normal-celebration', words: ['Normal goal', 'celebration'], px: 94, top: 84, shot: ['trex', 0.14, 0.86, 14] },
];
const dir = ROOT + 'store-assets/social/posts/', raw = takes + '/_raw'; mkdirSync(dir, { recursive: true }); mkdirSync(raw, { recursive: true });
const todo = GRID.filter((g) => !which || which.split(',').some((w) => g.id.includes(w))), b = await launch(), BALL = await pixelBall(26); let bad = 0;
const again = async (f) => { for (let go = 1; ; go++) try { return await f(); } catch (e) { if (go === 3) { bad++; console.log(String(e).slice(0, 200)); return; } } };
await pool(todo, (g) => again(async () => {
  if (g.take) { execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(g.take[1]), '-i', `${takes}/${g.take[0]}.mp4`, '-frames:v', '1', `${raw}/${g.id}.png`]); return; }
  const p = await shots[g.phone ?? g.shot[0]](b, g.phone ? PHONE : V()); if (g.phone) { writeFileSync(`${raw}/${g.id}.png`, await p.screenshot({ type: 'png' })); const q = await shots.cup(b, V()); writeFileSync(`${raw}/${g.id}-cut.png`, (await layers(q, sharp, 0.15, 1.22, 12))[1]); await q.context().close(); } else { const [n, ...o] = g.shot; const [all, cut] = await layers(p, sharp, ...o); writeFileSync(`${raw}/${g.id}.png`, all); writeFileSync(`${raw}/${g.id}-cut.png`, cut); } await p.context().close();
}));
const pic = (f) => uri(readFileSync(`${raw}/${f}.png`)), p = await (await b.newContext({ deviceScaleFactor: 2 })).newPage(), VIVID = 'filter:saturate(1.14) brightness(1.04)';
const flat = (c) => `<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 42%,#ffffff47,#ffffff00 62%),${c}"></div>`;
/** A phone, a little crooked, its screen the game's own, and the team with the cup jumping up under it. */
const phone = (src) => `<div style="position:absolute;left:14px;top:262px;width:512px;height:240px;transform:rotate(4deg);border-radius:36px;background:#14151f;padding:10px;box-shadow:0 0 0 4px #1b1b2b,0 16px 0 4px #1b1b2b"><img src="${src}" style="width:100%;height:100%;border-radius:27px;display:block"></div>`;
for (const g of todo) { const c = !!g.take, H = c ? 960 : 675, at = c ? { H, y0: 120, h: 720, top: g.top, low: g.low } : { top: g.top }, z = g.take?.[2] ? `;transform:scale(${g.take[2]});transform-origin:${g.take[3]}% ${g.take[4]}%` : '';
  await draw(p, post(g.flat ? flat(g.flat) : fill(pic(g.id), VIVID + z), pop(g.words, g.px, g.rot), g.phone ? phone(pic(g.id)) + `<img src="${pic(g.id + '-cut')}" style="position:absolute;left:0;top:190px;width:540px;${VIVID}">` : g.shot ? fill(pic(g.id + '-cut'), VIVID) : '', BALL, at), 540, H, `${dir}${g.id}.png`); }
await b.close();
const have = GRID.filter((g) => existsSync(`${dir}${g.id}.png`)), cw = 360, ch = 480;
await sharp({ create: { width: cw * 3 + 8, height: Math.ceil(have.length / 3) * (ch + 4), channels: 3, background: '#0c1014' } }).composite(await Promise.all(have.map(async (g, i) => ({ input: await sharp(readFileSync(`${dir}${g.id}.png`)).resize(cw, ch, { fit: 'cover' }).toBuffer(), left: (i % 3) * (cw + 4), top: Math.floor(i / 3) * (ch + 4) })))).jpeg({ quality: 90 }).toFile(process.env.PREVIEW ?? '/tmp/insta-grid.jpg');
process.exit(bad ? 1 : 0);
