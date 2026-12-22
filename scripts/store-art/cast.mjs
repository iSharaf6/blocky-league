/**
 * Store art, part 4: the cast. The game's own models, posed and cut out: each is drawn over black and over white, and
 * the see-through part is worked out from the two. Written to store-assets/characters/.
 */
import { CAST_DIR, open, pool, sharp } from './stage.mjs';
const S = 1300, DPR = 2;
const CAST = {
  hero: { mood: 'shout', face: 0.12, pose: `P.legs(p, -0.75, 1.25, 0.05); P.arm(p, true, -0.7, 0.75); P.arm(p, false, 1.0, 0.9); P.lean(p, -0.22); P.head(p, 0.1, 0, 0.06); P.hip(p, 0.02);` },
  // (Regular players, for the shops whose build does not sell the squads: CrazyGames and Poki.)
  mate: { n: 9, mood: 'joy', face: 0.4, pose: `P.legs(p, 0.7, -0.55); P.arm(p, true, 2.6, 0.7); P.arm(p, false, 0.7, 0.7); P.lean(p, 0.06); P.head(p, -0.08, 0, 0.05);` },
  mate2: { n: 7, mood: 'joy', face: 0.2, pose: `P.legs(p, -0.5, 0.6); P.arms(p, 2.5, 0.8); P.head(p, -0.1, 0, -0.05);` },
  rival: { team: 1, n: 5, mood: 'shock', face: -0.45, pose: `P.legs(p, 0.5, -0.4); P.arms(p, 1.9, 0.9); P.lean(p, -0.16); P.head(p, -0.06, 0, 0.1);` },
  keeper: { team: 1, n: 0, gk: true, mood: 'shock', face: -0.35, pose: `P.legs(p, 0.25, -0.3, 0.25); P.arms(p, 2.7, 0.65); P.lean(p, -0.1); P.head(p, -0.12);` },
  shark: { squad: 'squadshark', face: 0.35, pose: `P.legs(p, 0.7, -0.5); P.arm(p, true, 2.5, 0.95); P.arm(p, false, 0.6, 0.7); P.lean(p, 0.05); P.head(p, -0.06, 0, 0.05);` },
  dino: { squad: 'squaddino', face: 0.4, pose: `P.legs(p, 0.55, -0.65); P.arms(p, 1.5, 0.3); P.lean(p, 0.12); P.head(p, -0.12);` },
  robot: { squad: 'squadrobot', n: 8, face: -0.35, pose: `P.legs(p, -0.5, 0.6); P.arm(p, true, 0.5, 0.9); P.arm(p, false, 2.5, 0.95); P.head(p, -0.04, 0, -0.06);` },
  knight: { squad: 'squadknight', face: -0.3, pose: `P.legs(p, 0.35, -0.45); P.arm(p, true, 2.5, 0.95); P.arm(p, false, 0.35, 0.8); P.head(p, -0.08);` },
  astro: { squad: 'squadastro', face: -0.4, pose: `P.legs(p, 0.5, -0.4); P.arms(p, 2.4, 1.0); P.head(p, -0.1, 0, 0.1);` },
  pirate: { squad: 'squadpirate', n: 8, face: 0.3, pose: `P.legs(p, -0.4, 0.5); P.arm(p, true, 0.4, 0.9); P.arm(p, false, 2.5, 0.95); P.head(p, -0.06, 0, -0.08);` },
  gold: { squad: 'squadgold', n: 9, mood: 'joy', face: 0.15, pose: `P.legs(p, 0.3, -0.3, 0.1); P.arms(p, 2.75, 0.55); P.head(p, -0.12);` },
  ginger: { squad: 'squadginger', n: 7, face: 0.2, pose: `P.legs(p, 0.45, -0.45); P.arms(p, 2.4, 0.8); P.head(p, -0.1);` },
};
const alpha = async (blk, wht, file) => { const A = await sharp(blk).removeAlpha().raw().toBuffer({ resolveWithObject: true }), B = await sharp(wht).removeAlpha().raw().toBuffer(); const { width: w, height: h } = A.info, a = A.data; const out = Buffer.alloc(w * h * 4); const w0 = Math.max(1, B[0] - a[0]);
  for (let i = 0, j = 0; i < w * h * 3; i += 3, j += 4) { const d = ((B[i] - a[i]) + (B[i + 1] - a[i + 1]) + (B[i + 2] - a[i + 2])) / 3; const al = Math.max(0, Math.min(1, 1 - d / w0)); out[j + 3] = Math.round(al * 255); if (al > 0.004) for (let c = 0; c < 3; c++) out[j + c] = Math.max(0, Math.min(255, Math.round((a[i + c] - a[c] * (1 - al)) / al))); }
  const t = await sharp(out, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer(); const r = await sharp(t).trim({ threshold: 1 }).png().toFile(file); return [r.width, r.height]; };
const twice = async (p, file) => { const s = []; for (const c of [0x000000, 0xffffff]) { await p.evaluate((c) => __iso(c), c); s.push(await p.screenshot({ type: 'png' })); } return alpha(s[0], s[1], file); };
const isoFn = `window.__iso = (c) => { const w = __art.w, sc = w.scene; if (!window.__kept) { const keep = new Set(); for (const r of window.__roots) r.traverse((o) => keep.add(o)); sc.traverse((o) => { if ((o.isMesh || o.isPoints || o.isSprite || o.isLine) && !keep.has(o)) o.visible = false; }); window.__kept = keep; sc.fog = null; } let C; sc.traverse((o) => { if (o.isLight) C = o.color.constructor; }); sc.background = new C(c); w.renderer.setClearColor(c, 1); w.renderer.setRenderTarget(null); w.renderer.clear(); w.renderer.render(sc, w.camera); }`;
/** Every character, one picture each. */
export const cast = (b, only = 'all') => pool(Object.keys(CAST).filter((n) => only === 'all' || only.split(',').includes(n)), async (n) => {
  const c = CAST[n];
  const p = await open(b, { w: S, h: S, dpr: DPR, q: 'quick=1&level=5&tod=day&wear=ball:classic' }); await p.addStyleTag({ content: '#ui,.touch{display:none!important}' });
    await p.evaluate(async ({ c }) => { const a = __art, { bl, s, w } = a; a.freeze(); bl.step(60); a.open(); const P = await __imp('/src/render/sceneStage.ts');
      const ch = await __imp('/src/render/characters.ts'); ch.setCharacterFill(0.2); const T = c.team ?? 0; const kit = { ...s.match.teams?.[T]?.kit ?? s.cfg?.teams?.[T]?.kit ?? s.match.cfg.teams[T].kit }; kit.looks = c.squad ? { squad: c.squad } : {}; const def = s.match.players[T * 11 + (c.n ?? 10)].def;
      const man = new P.Man({ own: (g) => g }, def, kit, !!c.gk, 1); if (c.mood) man.ready(c.mood).face(c.mood); man.put(0, 0, c.face); const p = man.p; P.rest(p); new Function('P', 'p', c.pose)(P, p); man.apply(); w.scene.add(man.at); window.__roots = [man.at];
      if (c.ball) { const ball = s.view.ball.clone(true); ball.traverse((o) => { o.visible = true; }); ball.position.set(c.ball[0], c.ball[1], c.ball[2]); ball.scale.setScalar(c.ball[3]); w.scene.add(ball); window.__roots.push(ball); }
      w.sunOffset.set(-16, 26, 34); w.setShadowSize(6); w.focusShadows(0, 0); a.full(); const k = w.camera; k.clearViewOffset(); k.position.set(0, 1.5, 9.5); k.lookAt(0, 1.75, 0); k.fov = 28; k.updateProjectionMatrix(); w.scene.updateMatrixWorld(true); }, { c });
    await p.evaluate(isoFn);
  await twice(p, `${CAST_DIR}${n}.png`); await p.context().close(); return n;
});
/** The T Rex mid roar with his rider, out of the real celebration. */
export async function rex(b) {
  const p = await open(b, { w: 1300, h: 1300, dpr: 2, q: 'quick=1&level=5&tod=day&wear=celebration:trexride,ball:classic' }); await p.addStyleTag({ content: '#ui,.touch{display:none!important}' });
    await p.evaluate(() => { const a = __art; a.freeze(); __bl.step(420); a.score(); __bl.step(222); const w = a.w, v = a.s.view; let props; w.scene.traverse((o) => { if (o.name === 'celebration props') props = o; }); let rider = null, best = 9; const box = props.children.filter((o) => o.visible && o.type === 'Group')[0]; const at = box.getWorldPosition(box.position.clone());
      v.players.forEach((f, i) => { const d = Math.hypot(f.group.position.x - at.x, f.group.position.z - at.z); if (d < best && f.group.position.y > 0.5) { best = d; rider = f; } }); if (!rider) { v.players.forEach((f) => { const d = Math.hypot(f.group.position.x - at.x, f.group.position.z - at.z); if (d < best) { best = d; rider = f; } }); }
      props.children.forEach((o) => { if (o !== box) o.visible = false; }); window.__roots = [box, rider.group]; a.full(); const k = w.camera; k.clearViewOffset(); const f = box.rotation.y, ang = -f + 0.72, r = 15; const m = box.matrixWorld.elements; const fx = m[0], fz = m[2]; const n = Math.hypot(fx, fz); const dx = fx / n, dz = fz / n; const cx = dx * Math.cos(0.75) - dz * Math.sin(0.75), cz = dx * Math.sin(0.75) + dz * Math.cos(0.75);
      w.sunOffset.set(cx * 34 - 14 * cz, 30, cz * 34 + 14 * cx); w.focusShadows(at.x, at.z); k.position.set(at.x + cx * r, 1.4, at.z + cz * r); k.lookAt(at.x, 2.3, at.z); k.fov = 27; k.updateProjectionMatrix(); w.scene.updateMatrixWorld(true); });
    await p.evaluate(isoFn);
  await twice(p, CAST_DIR + 'trex.png'); await p.context().close();
}
/** The empty ground, for behind them. */
export async function ground(b, tod = 'day') {
  const p = await open(b, { w: 1600, h: 1000, dpr: 2, q: `quick=1&level=5&tod=${tod}&wear=ball:classic` }); await p.addStyleTag({ content: '#ui,#ui *,.touch,.touch *{visibility:hidden!important}' });
  await p.evaluate(() => { const a = __art; a.freeze(); __bl.step(760); a.open(); a.refresh(); a.full(); }); await p.waitForTimeout(800);
  await p.evaluate(() => { const a = __art, v = a.s.view, w = a.w; w.scene.traverse((o) => { if (o.name === 'footballer') o.visible = false; }); v.players.forEach((f) => { f.group.visible = false; }); v.referee.group.visible = false; Object.values(v).forEach((o) => { if (o?.isObject3D && o !== w.scene && !o.isCamera) o.visible = false; }); a.s.effects?.clear?.();
    const k = w.camera; k.clearViewOffset(); k.position.set(10, 1.5, 24); k.lookAt(-4, 9.4, -30); k.fov = 58; k.updateProjectionMatrix(); w.renderer.render(w.scene, k); });
  await sharp(await p.screenshot({ type: 'png' })).removeAlpha().jpeg({ quality: 95 }).toFile(`${CAST_DIR}ground-${tod}.jpg`); await p.context().close();
}
