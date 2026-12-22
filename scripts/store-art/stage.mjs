/**
 * Store art, part 1: a browser on the real game, and the hooks that set a moment up in it (window.__art).
 * Tools: playwright + sharp. BLOCKY_ART_NODE_MODULES=/path/to/node_modules when the project has no playwright of its own,
 * BLOCKY_ART_CHROME=/path/to/chrome for a browser that is already there, BLOCKY_ART_URL for a dev server that is running.
 */
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..') + '/';
/** The characters cut out of the game, for the posters (and anything else that wants one). */
export const CAST_DIR = ROOT + 'store-assets/characters/';
mkdirSync(CAST_DIR, { recursive: true });
const need = (name) => { for (const base of [process.env.BLOCKY_ART_NODE_MODULES && join(process.env.BLOCKY_ART_NODE_MODULES, 'x.cjs'), import.meta.url]) { if (!base) continue; try { return createRequire(base)(name); } catch { /* the next place */ } } throw new Error(`Store art needs ${name}: see the top of scripts/store-art/stage.mjs`); };
const { chromium } = need('playwright');
export const sharp = need('sharp');
let URL_ = process.env.BLOCKY_ART_URL, server;
export async function launch() {
  if (!URL_) { const { createServer } = await import('vite'); server = await createServer({ root: ROOT, server: { host: '127.0.0.1', port: 4192, strictPort: true } }); await server.listen(); URL_ = 'http://127.0.0.1:4192'; }
  const b = await chromium.launch({ headless: true, executablePath: process.env.BLOCKY_ART_CHROME || undefined, args: ['--use-gl=angle', '--use-angle=metal', '--ignore-gpu-blocklist'] });
  const close = b.close.bind(b); b.close = async () => { await close(); await server?.close(); }; return b;
}
/** Jobs three at a time (one GPU). */
export async function pool(jobs, run, n = 3) { let k = 0; const out = []; await Promise.all(Array.from({ length: n }, async () => { while (k < jobs.length) { const i = k++; out[i] = await run(jobs[i], i); } })); return out; }
/** A page of the game. o: w,h,dpr,top,side,bottom (safe area), q (query), state (storage file), club, opp */
export async function open(b, o) {
  const ctx = await b.newContext({ viewport: { width: o.w, height: o.h }, deviceScaleFactor: o.dpr ?? 1, isMobile: true, hasTouch: true, ...(o.state ? { storageState: o.state } : {}) });
  const p = await ctx.newPage(); await ctx.routeWebSocket(/.*/, () => {});
  p.on('pageerror', (e) => console.log('ERR', String(e).slice(0, 300)));
  await p.addInitScript((o) => {
    let seed = o.seed ?? 31; if (!o.state) Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    if (!o.state && !localStorage.getItem('blocky-league-save-v1')) localStorage.setItem('blocky-league-save-v1', JSON.stringify({ version: 1, clubIdx: o.club ?? 5, opponentIdx: o.opp ?? 6,
      settings: { quality: 'high', qualityPicked: true, commentary: false, camZoom: 'close', celebration: 'knee', music: false, sfx: false, crowd: false, stick: 'floating', roadIntroSeen: true, textSize: 'medium' },
      record: { played: 10, won: 6, drawn: 2, lost: 2, goalsFor: 14, goalsAgainst: 8 }, seenTutorial: true, progress: { xp: 3800, streak: 2, bestStreak: 3, stars: 20 } }));
  }, { seed: o.seed, state: !!o.state, club: o.club, opp: o.opp });
  const cdp = await ctx.newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: o.top ?? 0, left: o.side ?? 0, right: o.side ?? 0, bottom: o.bottom ?? 0 } });
  await p.goto(URL_ + '/?' + (o.q ?? ''));
  await p.waitForFunction((m) => (m ? window.__bl?.session : window.__bl?.app && document.querySelector('#ui')?.innerText.trim()), /quick/.test(o.q ?? ''), { timeout: 60000 });
  await p.waitForTimeout(o.settle ?? 1200);
  if (/quick/.test(o.q ?? '')) await p.evaluate(async (dpr) => {
    const bl = window.__bl, s = bl.session, w = bl.world; const url = (n) => performance.getEntriesByType('resource').map((e) => e.name).find((x) => new URL(x).pathname === n) ?? n; window.__imp = (n) => import(url(n));
    const { writeFrame } = await __imp('/src/game/replay.ts'); const { HALF_L, BALL_R } = await __imp('/src/sim/constants.ts');
    const raf = window.requestAnimationFrame; const a = (window.__art = { bl, s, w, HALF_L, BALL_R });
    a.freeze = () => { window.requestAnimationFrame = (f) => raf((t) => (a.hold ? (a.q = f) : f(t))); a.hold = true; };
    a.full = () => { w.renderer.setPixelRatio(dpr); w.renderer.setSize(innerWidth, innerHeight, false); w.camera.aspect = innerWidth / innerHeight; w.camera.updateProjectionMatrix(); };
    s.endLineup(); s.introLeft = 0; s.holdFirst = false; s.hud?.hideIntro(); s.hud?.setSkippable(false); s.present?.hidePlate(); s.hud?.setCommentary(false); s.trainer?.hide(); bl.input.lastDevice = 'touch';
    a.refresh = () => { writeFrame(s.match, s.cur, s.time); s.prev.set(s.cur); s.view.ballGlide.x = s.view.ballGlide.y = s.view.ballGlide.z = 0; s.view.apply(s.prev, s.cur, 1, s.time, 0); w.render(); };
    a.place = (i, x, z, f = 0) => { const p = s.match.players[i]; p.pos.x = x; p.pos.z = z; p.vel.x = p.vel.z = 0; p.facing = p.drawFacing = f; p.state = 'move'; p.stateT = 0; p.order = null; p.y = 0; p.wantX = p.wantZ = 0; p.runPhase = (i * 0.137) % 1; p.sentOff = false; };
    a.open = () => { const m = s.match; m.phase = 'play'; m.phaseT = 0; m.restart = null; m.events.length = 0; m.offWatch = null; m.clock = 62; m.ball.held = false; m.active = 10; s.eatButtons = false; s.hitStopT = 0; s.replay = null; s.paused = false; };
    a.score = () => { const m = s.match; a.open(); m.players.forEach((p, i) => a.place(i, p.side === 0 ? 5 - (i % 5) * 4 : HALF_L - 8 + (i % 4) * 2, p.side === 0 ? ((i % 7) - 3) * 4 : -15 + (i % 4) * 3, p.side === 0 ? 0 : Math.PI));
      a.place(0, -50, 0); a.place(11, HALF_L - 1, 0, Math.PI); a.place(10, HALF_L - 16, 1.3, 0); a.place(9, 34, -4, 0); a.place(8, 30, 6, 0); a.place(7, 28, 1, 0); a.place(6, 26, -8, 0); a.place(5, 24, 9, 0);
      m.ball.owner = -1; m.ball.lastTouch = 10; m.shooter = 10; m.shotSide = 0; m.shotWasOnTarget = true; m.shotKick = m.kickId; m.shotDist = 16; m.shotSpeed = 28; m.shotStyle = null; m.kickKind = 'shot';
      m.ball.pos.x = HALF_L - 0.2; m.ball.pos.y = 1.7; m.ball.pos.z = -2.6; m.ball.vel.x = 24; m.ball.vel.y = 0; m.ball.vel.z = 0; a.refresh(); m.goal(0); bl.step(1); if (m.phase !== 'goal') throw new Error('no goal ' + m.phase); };
  }, o.dpr ?? 1);
  return p;
}
/** A contact sheet: [label, picture] in rows. */
export async function sheet(shots, file, cols = 4, w = 480) {
  const m = await sharp(shots[0][1]).metadata(); const h = Math.round(w * m.height / m.width);
  const c = []; for (let i = 0; i < shots.length; i++) { const x = (i % cols) * (w + 6), y = Math.floor(i / cols) * (h + 6); c.push({ input: await sharp(shots[i][1]).resize(w, h).toBuffer(), left: x, top: y }, { input: Buffer.from(`<svg width="120" height="20"><rect width="120" height="20" fill="#000"/><text x="4" y="15" font-size="14" font-family="Arial" fill="#ff0">${shots[i][0]}</text></svg>`), left: x, top: y }); }
  await sharp({ create: { width: cols * (w + 6), height: Math.ceil(shots.length / cols) * (h + 6), channels: 3, background: '#222' } }).composite(c).jpeg({ quality: 85 }).toFile(file);
}
