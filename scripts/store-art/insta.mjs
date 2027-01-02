#!/usr/bin/env node
/**
 * Instagram: six posts (1080x1350) and a cover for each short (1080x1920), all one look: the game edge to edge, a wide headline,
 * both logos small in the corners, one line of small print.
 *   node scripts/store-art/insta.mjs <takes> [names]      takes: the folder clip.mjs filled (--tall), for the covers
 * store-assets/social/posts/, and the profile as a phone shows it (PREVIEW). Settings: stage.mjs; fonts: compose.mjs.
 */
import { execFileSync } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { ROOT, launch, pool, sharp } from './stage.mjs'; import { shots, shift } from './shots.mjs'; import { draw, fill, modern, pixelBall, uri } from './compose.mjs';
const [takes, which] = process.argv.slice(2), V = (h = 675) => ({ w: 540, h, dpr: 2, side: 0, bottom: 0, tall: true }), PHONE = { w: 852, h: 393, dpr: 2.5, side: 0, bottom: 0 };
/** As the profile shows them, newest first. take: [the take, the moment, zoom, and where it zooms in, in %] of a cover; shot: a scene of shots.mjs, tilted down (dy) and zoomed (k). */
export const GRID = [
  { id: 'cover-7-would-you-play-it', words: ['Would you', 'play it?'], take: ['surf', 2.0, 1.12, 20, 70] },
  { id: 'cover-6-away-on-the-moon', words: ['Away days', 'on the moon'], take: ['moon', 4.1, 1.55, 0, 42] },
  { id: 'cover-5-pick-one', words: ['Pick one for', 'your goals'], take: ['fx_candyrain', 0.9, 1, 50, 50] },
  { id: 'cover-4-pray-for-the-keeper', words: ['Pray for', 'the keeper'], take: ['mega', 1.05, 1.2, 65, 40] },
  { id: 'cover-3-celebrations-ranked', words: ['Celebrations', 'ranked'], take: ['cele_racecar', 1.65, 1.1, 50, 100] },
  { id: 'cover-2-rate-this-free-kick', words: ['Rate this', 'free kick'], take: ['kick', 1.25, 1.12, 50, 30] },
  { id: 'cover-1-abducted', words: ['He got', 'abducted'], take: ['cele_ufolift', 2.0] },
  { id: 'photo-6-score-screamers', words: ['Score', 'screamers'], shot: ['hero', -0.08, 1] },
  { id: 'photo-5-pick-your-squad', words: ['Pick', 'your squad'], shot: ['sq_knight', -0.16, 1.05] },
  { id: 'photo-4-build-your-club', words: ['Build', 'your club'], phone: 'hub' },
  { id: 'photo-3-win-the-cup', words: ['Win', 'the cup'], shot: ['cup', -0.13, 1.04], px: 104 },
  { id: 'photo-2-play-on-the-moon', words: ['Play on', 'the moon'], shot: ['moon', -0.17, 1.04] },
  { id: 'photo-1-ride-a-t-rex', words: ['Ride a', 'T Rex'], shot: ['trex', -0.14, 0.84], px: 104 },
];
const dir = ROOT + 'store-assets/social/posts/', raw = takes + '/_raw'; mkdirSync(dir, { recursive: true }); mkdirSync(raw, { recursive: true });
const todo = GRID.filter((g) => !which || which.split(',').some((w) => g.id.includes(w))), b = await launch(), BALL = await pixelBall(26); let bad = 0;
const take = async (n, v, dy, k, file) => { for (let go = 1; ; go++) try { const p = await shots[n](b, v); if (n === 'cup') await p.addStyleTag({ content: '#ui,#ui *{visibility:hidden!important}' }); if (dy !== undefined) await shift(p, dy, k); await p.waitForTimeout(120); writeFileSync(file, await p.screenshot({ type: 'png' })); await p.context().close(); return; } catch (e) { if (go === 3) throw e; } };
const jobs = []; for (const g of todo) if (g.shot) jobs.push(() => take(g.shot[0], V(), g.shot[1], g.shot[2], `${raw}/${g.id}.png`)); else if (g.phone) jobs.push(() => take(g.phone, PHONE, undefined, 1, `${raw}/${g.id}.png`), () => take('surf', V(), -0.02, 1.25, `${raw}/stadium.png`));
else execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', String(g.take[1]), '-i', `${takes}/${g.take[0]}.mp4`, '-frames:v', '1', `${raw}/${g.id}.png`]);
await pool(jobs, (j) => j().catch((e) => { bad++; console.log(String(e).slice(0, 200)); }));
const pic = (f) => uri(readFileSync(`${raw}/${f}.png`)), p = await (await b.newContext({ deviceScaleFactor: 2 })).newPage();
/** The phone in the hand-held tilt, its screen the game's own. */
const phone = (src) => `${fill(pic('stadium'), 'filter:blur(9px) saturate(1.15) brightness(.82);transform:scale(1.08)')}<div style="position:absolute;left:-58px;top:128px;width:690px;height:318px;transform:perspective(1500px) rotateY(16deg) rotateX(10deg) rotateZ(-9deg);border-radius:46px;background:#0b0d14;padding:11px;box-shadow:inset 0 0 0 2px #4a4f60,0 46px 70px #03061499,0 14px 22px #03061480"><img src="${src}" style="width:100%;height:100%;border-radius:36px;display:block"></div>`;
for (const g of todo) { const c = !!g.take, H = c ? 960 : 675; await draw(p, modern(g.phone ? phone(pic(g.id)) : fill(pic(g.id), c && g.take[2] ? `transform:scale(${g.take[2]});transform-origin:${g.take[3]}% ${g.take[4]}%` : ''), g.words, BALL, c ? { H, y0: 120, h: 720, px: 80, dark: 0.82 } : { px: g.px ?? 88 }), 540, H, `${dir}${g.id}.png`); }
await b.close();
const have = GRID.filter((g) => existsSync(`${dir}${g.id}.png`)), cw = 360, ch = 480;
await sharp({ create: { width: cw * 3 + 8, height: Math.ceil(have.length / 3) * (ch + 4), channels: 3, background: '#0c1014' } }).composite(await Promise.all(have.map(async (g, i) => ({ input: await sharp(readFileSync(`${dir}${g.id}.png`)).resize(cw, ch, { fit: 'cover' }).toBuffer(), left: (i % 3) * (cw + 4), top: Math.floor(i / 3) * (ch + 4) })))).jpeg({ quality: 90 }).toFile(process.env.PREVIEW ?? '/tmp/insta-grid.jpg');
process.exit(bad ? 1 : 0);
