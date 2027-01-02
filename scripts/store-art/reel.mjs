#!/usr/bin/env node
/**
 * The upright Reel: the takes of `clip.mjs <folder> super,surf,mega,moon --tall`, a headline on each, and the end card.
 *   node scripts/store-art/reel.mjs <folder> <out.mp4>
 * The headlines keep clear of what Instagram draws over a Reel (its top 220 px and bottom 380).
 */
import { execFileSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs';
import { ROOT, launch } from './stage.mjs'; import { YEL, headline, uri, word as W } from './compose.mjs';
const [dir, out] = process.argv.slice(2), logo = uri(readFileSync(ROOT + 'store-assets/logo/blocky-league-logo-stacked.svg'), 'svg+xml');
const CUTS = [['super', 0.25, 2.65, 'SCORE|SCREAMERS'], ['surf', 2.5, 4.2, 'SURF|THE PITCH'], ['mega', 0.15, 3.3, 'POWER UP'], ['moon', 0.3, 2.85, 'PLAY ON|THE MOON'], ['moon', +(process.env.EARTH ?? 4.25), +(process.env.EARTH ?? 4.25) + 1.15, 'PLAY ON|THE MOON', 'crop=778:1382:0:100,scale=1080:1920:flags=lanczos,']];
const font = readFileSync(ROOT + 'node_modules/@fontsource/silkscreen/files/silkscreen-latin-700-normal.woff2').toString('base64');
const b = await launch(), cx = await b.newContext({ viewport: { width: 540, height: 960 }, deviceScaleFactor: 2 }), p = await cx.newPage();
const draw = async (html, file, clear) => { await p.setContent(`<style>@font-face{font-family:Silk;src:url(data:font/woff2;base64,${font});font-weight:700}body{margin:0;width:540px;height:960px;position:relative;overflow:hidden}</style>${html}`); await p.evaluate(() => document.fonts.load('700 40px Silk').then(() => document.fonts.ready)); await p.waitForTimeout(200); writeFileSync(file, await p.screenshot({ type: 'png', omitBackground: clear })); };
const mid = (top, words, px, c) => `<div style="position:absolute;left:0;right:0;top:${top}px;text-align:center">${headline(words.split('|').map((t) => [W(t, c)]), px)}</div>`;
for (let i = 0; i < CUTS.length; i++) await draw(mid(128, CUTS[i][3], 60), `${dir}/t${i}.png`, true);
await draw(`<div style="position:absolute;inset:0;background:#5cc8f5;background-image:linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%),linear-gradient(45deg,#ffffff24 25%,transparent 25%,transparent 75%,#ffffff24 75%);background-size:64px 64px;background-position:0 0,32px 32px"></div><img src="${logo}" style="position:absolute;left:95px;top:150px;width:350px">${mid(535, 'PLAY FREE NOW|ON CRAZYGAMES', 44, YEL)}${mid(660, 'IPHONE AND|ANDROID SOON', 32)}`, `${dir}/end.png`, false);
await b.close();
const n = CUTS.length, T = 1.9, args = ['-v', 'error', '-y']; CUTS.forEach(([f]) => args.push('-i', `${dir}/${f}.mp4`)); CUTS.forEach((_, i) => args.push('-i', `${dir}/t${i}.png`)); args.push('-loop', '1', '-t', String(T), '-framerate', '30', '-i', `${dir}/end.png`);
const g = CUTS.map(([, a, z, , near = ''], i) => `[${i}:v]trim=${a}:${z},setpts=PTS-STARTPTS,${near}setsar=1[v${i}];[v${i}][${n + i}:v]overlay=0:0,format=yuv420p[o${i}]`).join(';') + `;[${2 * n}:v]scale=1080:1920:out_range=tv,setsar=1,format=yuv420p[e];${CUTS.map((_, i) => `[o${i}]`).join('')}[e]concat=n=${n + 1}:v=1:a=0,fps=30[v]`;
execFileSync('ffmpeg', [...args, '-filter_complex', g, '-map', '[v]', '-c:v', 'libx264', '-crf', '19', '-preset', 'medium', '-movflags', '+faststart', out], { stdio: 'inherit' }); process.exit(0);
