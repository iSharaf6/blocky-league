#!/usr/bin/env node
/**
 * Upright shorts with sound, for TikTok, Reels and YouTube Shorts: one joke or question each, on screen from the first picture.
 *   node scripts/store-art/clip.mjs <takes> <scenes> --tall     the takes (each with the game's own sound)
 *   node scripts/store-art/shorts.mjs <takes> [names]            store-assets/social/shorts/
 * The words keep clear of what the apps draw over a video (the top 220 px, the bottom 380, the right 120 from half way down).
 * Music: the game's own goal songs, so nothing here belongs to anybody else.
 */
import { execFile } from 'node:child_process'; import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'; import { promisify } from 'node:util';
import { ROOT, launch, open, pool, sharp } from './stage.mjs'; import { layers, shots } from './shots.mjs'; import { LEGAL, POP, calynx, draw, fill, logoTall, logoWide, pixelBall, pop, uri } from './compose.mjs';
const run = promisify(execFile), [takes, which] = process.argv.slice(2), out = ROOT + 'store-assets/social/shorts/'; mkdirSync(out, { recursive: true });
/** cuts: [take, from, to, the headline's lines (or 0), its number and name in a list]. bed: the song, from the hook; at: when it starts. The
 *  headline is there from the first picture and gone before the thing it promises, so nothing covers that. */
export const SHORTS = {
  '1-abducted': { bed: 'songchip', at: 1.9, cuts: [['super', 0.45, 2.5, ['He scored', 'then got', 'abducted']], ['cele_ufolift', 1.15, 4.35]] },
  '2-rate-this-free-kick': { bed: 'songtrumpet', at: 2.1, cuts: [['kick', 0.2, 3.7, ['Rate this free', 'kick out of 10']]] },
  '3-celebrations-ranked': { bed: 'songsamba', at: 0, cuts: [['cele_racecar', 1.45, 3.6, ['Celebrations', 'ranked'], [5, 'Race car']], ['cele_cannon', 1.75, 4.0, 0, [4, 'Cannon']], ['cele_trexride', 1.9, 4.0, 0, [3, 'T Rex']], ['surf', 1.3, 3.3, 0, [2, 'Surfing']], ['cele_ufolift', 1.3, 2.3, 0, [1, 'Abducted']], ['cele_ufolift', 2.3, 4.35]] },
  '4-pray-for-the-keeper': { bed: 'songrock', at: 1.3, cuts: [['mega', 0.1, 3.0, ['Pray for', 'the keeper']]] },
  '5-pick-one': { bed: 'songdrop', at: 0, cuts: [['fx_whale', 0.25, 1.95, ['Pick one for', 'your goals'], [1, 'Whale']], ['fx_beanstalk', 0.45, 2.05, 0, [2, 'Beanstalk']], ['fx_kraken', 0.15, 1.85, 0, [3, 'Kraken']], ['fx_jackbox', 0.5, 2.15, 0, [4, 'Jack in the box']], ['fx_candyrain', 0.5, 2.1, 0, [5, 'Candy machine']], ['fx_trex', 0.05, 1.8, 0, [6, 'T Rex']]] },
  '6-away-on-the-moon': { bed: 'songdisco', at: 1.7, cuts: [['moon', 0.3, 3.0, ['Away days', 'on the moon']], ['moon', 3.95, 5.1]] },
  '7-would-you-play-it': { bed: 'songrock', at: 0, cuts: [['super', 0.9, 2.5, ['I made a', 'football game']], ['cele_cannon', 2.1, 3.4, ['I made a', 'football game']], ['kick', 1.1, 2.7], ['cele_racecar', 1.6, 2.8], ['mega', 0.5, 2.2], ['surf', 1.5, 2.6, ['Would you', 'play it?']], ['moon', 4.1, 5.0, ['Would you', 'play it?']]] },
};
const TAIL = 1.5, names = Object.keys(SHORTS).filter((n) => !which || which.split(',').some((w) => n.includes(w)));
const b = await launch(), tmp = takes + '/_w'; mkdirSync(tmp, { recursive: true });
// The songs, from the hook, sixteen seconds of each (once: they stay in the folder).
const need = [...new Set(names.map((n) => SHORTS[n].bed))].filter((s) => !existsSync(`${takes}/${s}.pcm`));
if (need.length) {
  const p = await open(b, { w: 400, h: 300, q: 'quick=1&level=5' });
  for (const id of need) writeFileSync(`${takes}/${id}.pcm`, Buffer.from(await p.evaluate(async (id) => {
    const { renderSong } = await import('/src/audio/songSynth.ts'), r = await renderSong(id, 48000), off = new OfflineAudioContext(2, 48000 * 16, 48000), s = off.createBufferSource(); s.buffer = r.buffer; s.loop = true; s.loopStart = r.loopFrom; s.loopEnd = r.loopTo; s.connect(off.destination); s.start(0, r.hook);
    const q = await off.startRendering(), L = q.getChannelData(0), R = q.getChannelData(q.numberOfChannels - 1), o = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
    let z = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 32768) z += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(z);
  }, id), 'base64'));
  await p.context().close();
}
const BALL = await pixelBall(26), team = `${tmp}/team.png`;
if (!existsSync(team)) { const q = await shots.cup(b, { w: 540, h: 675, dpr: 2, side: 0, bottom: 0, tall: true }); writeFileSync(team, (await layers(q, sharp, 0.15, 0.98, 12))[1]); await q.context().close(); }
const p = await (await b.newContext({ deviceScaleFactor: 2 })).newPage();
// The end: the team with the cup, under the logo.
await draw(p, `<div style="position:absolute;inset:0;background:radial-gradient(circle at 50% 40%,#ffffff47,#ffffff00 62%),#19a7ff"></div><img src="${uri(readFileSync(team))}" style="position:absolute;left:0;bottom:-40px;width:540px"><div style="position:absolute;left:0;right:0;top:112px;text-align:center"><div style="transform:rotate(-3deg)">${logoTall(BALL, 250)}</div><div style="margin-top:22px">${pop([['Play free on', '#fff'], ['CrazyGames', POP]], 56, -3)}</div><div style="margin-top:20px;font:600 17px/1 Clash">iPhone and Android soon</div><div style="margin-top:9px;font:600 10.5px/1 Clash">${LEGAL}</div></div><div style="position:absolute;right:30px;top:118px;filter:drop-shadow(0 1px 2px #0006)">${calynx(18, '#fff')}</div>`, 540, 960, `${tmp}/end.png`);
for (const n of names) { const s = SHORTS[n]; for (let i = 0; i < s.cuts.length; i++) { const [, , , h, l] = s.cuts[i]; await draw(p, `<div style="position:absolute;left:36px;right:36px;top:112px;display:flex;justify-content:${h ? 'center' : 'flex-start'}">${logoWide(BALL, 20)}</div><div style="position:absolute;left:0;right:0;top:152px;text-align:center">${h ? pop(h, s.px ?? 78, -3, 450) : ''}${l ? `<div style="margin-top:${h ? 22 : 2}px">${pop([[`${l[0]}. ${l[1]}`, h ? '#7ff0ff' : POP]], h ? 44 : 64, -3, 450)}</div>` : ''}</div>`, 540, 960, `${tmp}/${n}_${i}.png`, true); } }
await b.close();
await pool(names, async (n) => {
  const s = SHORTS[n], k = s.cuts.length, len = s.cuts.reduce((t, c) => t + c[2] - c[1], 0), all = len + TAIL, a = ['-v', 'error', '-y'];
  s.cuts.forEach(([f]) => a.push('-i', `${takes}/${f}.mp4`)); s.cuts.forEach((_, i) => a.push('-i', `${tmp}/${n}_${i}.png`)); a.push('-loop', '1', '-t', String(TAIL), '-framerate', '30', '-i', `${tmp}/end.png`, '-f', 's16le', '-ar', '48000', '-ac', '2', '-i', `${takes}/${s.bed}.pcm`);
  const g = s.cuts.map(([, x, z], i) => `[${i}:v]trim=${x}:${z},setpts=PTS-STARTPTS,setsar=1[v${i}];[v${i}][${k + i}:v]overlay=0:0,format=yuv420p[o${i}];[${i}:a]atrim=${x}:${z},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${(z - x - 0.05).toFixed(3)}:d=0.05[a${i}]`).join(';')
    + `;[${2 * k}:v]scale=1080:1920:out_range=tv,setsar=1,format=yuv420p[e];anullsrc=r=48000:cl=stereo,atrim=0:${TAIL}[q];${s.cuts.map((_, i) => `[o${i}][a${i}]`).join('')}[e][q]concat=n=${k + 1}:v=1:a=1[v][sfx];[${2 * k + 1}:a]atrim=0:${(all - s.at).toFixed(3)},volume=${s.vol ?? 0.7},adelay=${Math.round(s.at * 1000)}:all=1,afade=t=out:st=${(all - 0.5).toFixed(3)}:d=0.5[bed];[sfx][bed]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`;
  await run('ffmpeg', [...a, '-filter_complex', g, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-crf', '20', '-preset', 'medium', '-r', '30', '-c:a', 'aac', '-b:a', '192k', '-movflags', '+faststart', `${out}${n}.mp4`]); console.log(n, all.toFixed(1) + ' s');
});
process.exit(0);
