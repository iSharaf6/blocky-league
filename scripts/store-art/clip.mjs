#!/usr/bin/env node
/**
 * A gameplay clip for posts, out of the real game with the phone's buttons on: each scene sets a moment up, then the game plays it
 * at its own speed (30 pictures a second). node scripts/store-art/clip.mjs <folder> [scenes]: one mp4 a scene, to be cut together.
 * Settings as in stage.mjs. The navy wipes between cameras are left out.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch, open, pool, sharp } from './stage.mjs';
import { club } from './shots.mjs';
// --tall: an upright Reel (1080x1920), nothing over the picture, the lens behind the striker until the goal is in.
const TALL = process.argv.includes('--tall'), SIZE = TALL ? '1080:1920' : '1280:720';
const V = TALL ? { w: 540, h: 960, dpr: 2, side: 0, bottom: 0 } : { w: 960, h: 540, dpr: 4 / 3, side: 0, bottom: 0 };
const shot = (x, z, aim, o = {}) => ({ x, z, aim, hold: [0.5, 0.82], ...o });
/** q: the match; skip: steps before the moment; kind: super | mega | freekick | party; s: how long. */
const SCENES = {
  super: { q: 'tod=day&wear=celebration:knee,ball:classic', kind: 'super', s: 4.4, shot: shot(20, 0, 0.16) },
  bend: { q: 'tod=sunset&wear=celebration:knee,ball:classic', kind: 'freekick', s: 4.6, fk: [3, 2.1, 0.8] },
  mega: { q: 'blitz=1&tod=night&wear=celebration:trexride,ball:classic', kind: 'mega', s: 5, near: 9, shot: shot(21, 0, 0.1, { hold: [0.3, 0.6] }) },
  moon: { q: 'tod=night&wear=celebration:knee,look:squadastro,decor:worldmoon,ball:classic', kind: 'super', s: 5.6, near: 1.3, shot: shot(16, 5, -0.3) },
  surf: { q: 'tod=day&wear=celebration:surfwave,look:squadpirate,ball:classic', kind: 'party', s: 5 },
  hub: { kind: 'hub', s: 1.6 },
  kick: { q: 'tod=sunset&wear=celebration:knee,ball:classic', kind: 'freekick', s: 4.4, near: 9, fk: [3, 2.1, 0.8] },
};
// The celebrations and the goal shows, one scene each (upright only): cele_surfwave, fx_whale.
const SIDES = ['squadpirate', 'squadshark', 'squaddino', 'squadrobot'], DAYS = ['day', 'sunset', 'day', 'night'];
['leapfrog', 'bowling', 'racecar', 'cannon', 'ufolift', 'jetpack', 'throne', 'rockstar', 'trexride'].forEach((c, i) => { SCENES['cele_' + c] = { q: `tod=${DAYS[i % 4]}&wear=celebration:${c},ball:classic${i % 3 === 2 ? ',look:' + SIDES[i % 4] : ''}`, kind: 'party', s: 6 }; });
['whale', 'beanstalk', 'kraken', 'jackbox', 'ghosts', 'dominoes', 'ufo', 'trex', 'planes', 'candyrain'].forEach((c, i) => { SCENES['fx_' + c] = { q: `tod=${DAYS[i % 4]}&wear=goalfx:${c},celebration:knee,ball:classic`, kind: 'party', goal: true, s: 3.6 }; });
const [out, which] = process.argv.slice(2); const DRY = out === 'try';
// try: no pictures, only whether these set ups score.
if (DRY) { const S = { ...SCENES }; for (const k of Object.keys(SCENES)) delete SCENES[k];
  for (const n of ['super', 'moon']) [[20, 0, 0.16], [18, -3, 0.2], [18, 4, -0.22], [16, 5, -0.3]].forEach(([x, z, a], i) => { SCENES[n + i] = { ...S[n], s: 2.6, shot: shot(x, z, a) }; });
  [[-3.1, 2.1, -0.8], [3.0, 2.1, 0.8], [-3.3, 1.2, -1], [3.3, 1.4, 1]].forEach((fk, i) => { SCENES['bend' + i] = { ...S.bend, s: 2.8, fk }; }); } else mkdirSync(out, { recursive: true });
async function stage(b, c) {
  if (c.kind === 'hub') { const p = await club(b, V); await p.waitForTimeout(2600); await p.evaluate(() => { window.__next = () => {}; }); return p; }
  const p = await open(b, { ...V, top: 0, q: 'quick=1&level=5&' + c.q });
  await p.addStyleTag({ content: '.trainer,.trainer-tag,.rp-key,.rp-tap{display:none!important}' });
  if (TALL) await p.addStyleTag({ content: '#ui,.hud,.touch,.trainer,.present-hud,.fun-hud,.skill-hud,#boot,#ui *,.touch *,.hud *{visibility:hidden!important}' });
  await p.evaluate(async ([c, tall]) => {
    const a = __art, { bl, s, place, HALF_L } = a, m = s.match; a.freeze(); bl.step(760);
    const X = HALF_L - (c.shot?.x ?? 21), Z = c.shot?.z ?? 0; a.open();
    const ours = [[-90, 0], [-20, -17], [-15, -7], [-16, 9], [-20, 18], [-8, -14], [-6, 11], [4, -15], [3, 10], [7, 14], [0, 0]], th = [[c.shot?.x - 1.2, 0], [9, -14], [11, -9], [9, 10], [10, 17], [-9, -7], [-10, 6], [-6, -9], [-7, 9], [-16, 1], [-22, 9]];
    const ctl = { sx: 0, sy: 0, sprint: false, pass: false, shoot: false, through: false, power: false, skill: false }; let t = 0;
    if (c.kind === 'freekick') { a.refresh(); s.cam.cut(); if (!bl.stage('freekick')) throw new Error('no free kick'); bl.step(165); const fk = m.ctl[0].fk; [fk.pen.z, fk.pen.h, fk.curl] = c.fk; if (tall) m.players.forEach((q, i) => { if (q.side === 0 && i !== m.active && Math.hypot(q.pos.x - m.ball.pos.x, q.pos.z - m.ball.pos.z) < 7) { q.pos.z += q.pos.z > m.ball.pos.z ? 9 : -9; } }); }
    else if (c.kind === 'party') { a.score(); }
    else {
      ours.forEach((q, i) => place(i, X + q[0], Z + q[1], 0)); th.forEach((q, i) => place(i + 11, X + q[0], (i ? Z : 0) + q[1], Math.PI));
      m.ball.owner = 10; m.ball.lastTouch = 10; Object.assign(m.ball.pos, { x: X + 0.65, y: a.BALL_R, z: Z }); m.ball.vel.x = m.ball.vel.y = m.ball.vel.z = 0;
      a.refresh(); s.cam.cut(); if (c.kind === 'mega') m.heldPower[0] = 'mega'; else bl.superShot(0);
    }
    let bx = m.ball.pos.x, bz = m.ball.pos.z, won = 0, lag = 0; const b0 = { x: bx, z: bz };
    const behind = () => { if (!tall) return; for (const n of ['nameTag', 'marker', 'targetRing', 'passRing', 'passArrow', 'rivalRing', 'pipEdge', 'pipFill']) if (s.view[n]) s.view[n].visible = false; for (const r of s.view.ringSets ?? []) r.mesh.visible = false;
      if (c.goal) { const k = a.w.camera, u = Math.min(1, t / 3.4); k.position.set(HALF_L - 19 + u * 2, 4.2, 5 - u * 2); k.lookAt(HALF_L + 1, c.up ?? 4.6, 0); k.fov = 43; k.updateProjectionMatrix(); k.updateMatrixWorld(true); return; }
      if (c.kind === 'party') { const k = a.w.camera; if (s.cam.mode === 'celebrate') { k.fov *= 0.62; k.updateProjectionMatrix(); } return; }
      if (c.kind === 'freekick') { const k = a.w.camera, gx = HALF_L - b0.x, gz = -b0.z, d = Math.hypot(gx, gz), u = Math.max(0, Math.min(d - 15, (m.ball.pos.x - b0.x) * 0.75)); lag += (u - lag) * 0.12; k.position.set(b0.x + (gx / d) * (lag - 6.4), 2.9 + Math.min(1.9, lag * 0.3), b0.z + (gz / d) * (lag - 6.4) - 1.2); k.lookAt(HALF_L, 2, b0.z * 0.15); k.fov = 50; k.updateProjectionMatrix(); k.updateMatrixWorld(true); return; }
      if (!c.shot) return; if (m.phase === 'goal') won += 1 / 30; if (won > (c.near ?? 0.9) || !['play', 'goal'].includes(m.phase)) return;
      bx += (Math.min(m.ball.pos.x, HALF_L - 11) - bx) * 0.16; bz += (m.ball.pos.z - bz) * 0.12; const k = a.w.camera; k.position.set(bx - 7.5, 3.7, bz * 1.15 + 1.2); k.lookAt(HALF_L, 1.9, bz * 0.35); k.fov = 56; k.updateProjectionMatrix(); k.updateMatrixWorld(true); };
    bl.input.read = () => ctl; bl.input.lastDevice = 'touch'; bl.step(1); a.full(); s.cam.cut(); behind(); a.w.render();
    const { sfx, Sfx } = await __imp('/src/audio/sfx.ts'), log = (window.__snd = []); a.Sfx = Sfx;
    for (const n of Object.getOwnPropertyNames(Sfx.prototype)) { const f = sfx[n]; if (typeof f !== 'function' || /^(constructor|unlock|attachOffline|build|captureStream|endCapture|useShell|leaveApp|backInApp|watchClock|setMuted|setMusic|startMusic|playTrack|songDeck|songHold|musicState|debugState|tick)$/.test(n)) continue; sfx[n] = (...q) => { if (window.__pic !== undefined) log.push([window.__pic / 30, n, q]); return f.apply(sfx, q); }; }
    if (c.kind === 'party') log.push([0.03, 'net', [22]], [0.05, 'goal', [0]], [0.3, 'cheer', [1]]);
    window.__next = () => {
      Object.assign(ctl, { sx: 0, sy: 0, sprint: false, shoot: false, power: false });
      if (c.kind === 'freekick') ctl.shoot = t >= 0.5 && t < 0.85;
      else if (c.shot && m.phase === 'play') { const [h0, h1] = c.shot.hold, yaw = s.cam.yaw, x = 1, z = c.shot.aim; if (t < h1) { ctl.sx = x * Math.cos(yaw) + z * Math.sin(yaw); ctl.sy = x * Math.sin(yaw) - z * Math.cos(yaw); } ctl.sprint = t < h0; ctl.power = c.kind === 'mega' && t < 0.1; ctl.shoot = t >= h0 && t < h1; }
      bl.step(2); t += 1 / 30; behind(); a.w.render(); return [t.toFixed(2), m.phase, m.score.join()];
    };
  }, [c, TALL]); await p.waitForTimeout(300);
  return p;
}
// The page's own moving letters keep the game's time: each picture is a thirtieth of a second later for them too.
const tick = () => { const r = window.__next(); for (const a of document.getAnimations()) { if (a.__t === undefined) { a.pause(); a.__t = Number(a.currentTime) || 0; } a.__t += 1000 / 30; const e = a.effect?.getComputedTiming().endTime ?? 0; if (a.__t >= e && e !== Infinity) { try { a.finish(); } catch { /* endless */ } } else a.currentTime = a.__t; } return r; };
const navy = async (f) => { const { data: d } = await sharp(f).resize(32, 18, { fit: 'fill' }).removeAlpha().raw().toBuffer({ resolveWithObject: true }); let k = 0; for (let i = 0; i < d.length; i += 3) if (Math.abs(d[i] - 33) < 14 && Math.abs(d[i + 1] - 58) < 14 && Math.abs(d[i + 2] - 120) < 18) k++; return k / (d.length / 3) > 0.14; };
/** The sound of a take, made by the game's own sfx on an offline context: the crowd from the start, then every call where it fell. */
const sound = (secs) => { const a = window.__art; return (async () => {
  const sr = 48000, off = new OfflineAudioContext(2, Math.round(sr * secs), sr), s = new a.Sfx(), q = 128 / sr, jobs = new Map(); s.sfxOn = s.crowdOn = true; s.attachOffline(off);
  const add = (t, f) => { const k = Math.max(0, Math.round(t / q)); if (k * q < secs - 0.01) (jobs.get(k) ?? jobs.set(k, []).get(k)).push(f); };
  add(0, () => { s.setStadium(4, 1); s.setAmbienceActive(true); s.setExcitement(0.6); s.setEnds(0.5, 0.5); }); for (const [t, n, v] of window.__snd) add(t, () => s[n]?.(...v));
  for (let t = 0.05; t < secs - 0.05; t += 0.05) add(t, () => { s.schedule?.(); s.tick(0.05); });
  for (const [k, fs] of jobs) { const go = () => { for (const f of fs) try { f(); } catch { /* a scene's own sound, gone */ } }; if (!k) go(); else off.suspend(k * q).then(() => { go(); off.resume(); }, () => {}); }
  const buf = await off.startRendering(), L = buf.getChannelData(0), R = buf.getChannelData(1), o = new Int16Array(L.length * 2); for (let i = 0; i < L.length; i++) { o[i * 2] = Math.max(-1, Math.min(1, L[i])) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, R[i])) * 32767; }
  let z = ''; const u = new Uint8Array(o.buffer); for (let i = 0; i < u.length; i += 32768) z += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(z); })(); };
const b = await launch(); let bad = 0;
async function film(n, take = 1) {
  const c = SCENES[n]; try {
    const p = await stage(b, c); if (DRY) { const r = await p.evaluate((n) => { let g = ''; for (let i = 0; i < n; i++) { const q = __next(); if (q[1] === 'goal') { g = q[0]; break; } } return g; }, c.s * 30); console.log(n, r ? 'GOAL at ' + r : 'no', JSON.stringify(c.fk ?? c.shot)); await p.context().close(); return; }
    // (No two runs are quite the same: a take that has not scored by `by` is dropped and the scene set up again, on a new page.)
    const log = [], pics = []; let last = '', cut = 0, goal = c.kind === 'hub';
    for (let i = 0; i < c.s * 30; i++) {
      await p.evaluate((n) => { window.__pic = n; }, pics.length); const r = await p.evaluate(tick); if (r && r.slice(1).join() !== last) { last = r.slice(1).join(); log.push(`${r[0]}@${pics.length}:${last}`); goal ||= r[1] === 'goal'; }
      if (!goal && i > (c.kind === 'freekick' ? 75 : 64)) break;
      const f = await p.screenshot({ type: 'jpeg', quality: 95 }); if (await navy(f)) cut++; else pics.push(f);
    }
    let pcm = ''; if (goal && c.kind !== 'hub') { const names = await p.evaluate(() => { window.__pic = undefined; return window.__snd.map((x) => x[1]); }); pcm = `${out}/${n}.pcm`; writeFileSync(pcm, Buffer.from(await p.evaluate(sound, pics.length / 30), 'base64')); log.push('| sounds', [...new Set(names)].join(',')); }
    await p.context().close();
    if (!goal) { if (take < 8) return film(n, take + 1); throw new Error('no goal in 8 takes'); }
    const ff = spawn('ffmpeg', ['-v', 'error', '-y', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', '30', '-i', 'pipe:0', ...(pcm ? ['-f', 's16le', '-ar', '48000', '-ac', '2', '-i', pcm, '-c:a', 'aac', '-b:a', '256k', '-shortest'] : ['-an']), '-c:v', 'libx264', '-crf', '14', '-preset', 'fast', '-vf', 'scale=' + SIZE + ':out_range=tv,setsar=1,format=yuv420p', `${out}/${n}.mp4`], { stdio: ['pipe', 'inherit', 'inherit'] });
    for (const f of pics) if (!ff.stdin.write(f)) await once(ff.stdin, 'drain');
    ff.stdin.end(); await once(ff, 'close'); console.log(n, 'take', take, pics.length, 'pictures,', cut, 'wipe;', log.join(' '));
  } catch (e) { bad++; console.log(n, String(e.stack ?? e).slice(0, 400)); }
}
await pool(Object.keys(SCENES).filter((n) => !which || which.split(',').includes(n)), (n) => film(n));
await b.close(); process.exit(bad ? 1 : 0);
