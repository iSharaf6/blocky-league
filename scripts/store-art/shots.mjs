import { open } from './stage.mjs';
/**
 * Store art, part 2: the moments. Each opens the game, sets its moment up and leaves the page ready to photograph.
 * v = { w, h, dpr, side, bottom, tall }: the device in CSS pixels, its safe area, and whether it is a squarer (iPad) one.
 */
const hideUi = (p) => p.addStyleTag({ content: '#ui,.hud,.touch,.trainer,.present-hud,.fun-hud,.skill-hud,#boot{visibility:hidden!important}#ui *,.touch *{visibility:hidden!important}' });
const match = (b, v, q, top = 0, o = {}) => open(b, { ...v, top, q: 'quick=1&level=5&' + q, ...o });
// Slide the picture down (dy: share of the height) and pull it back (k), to leave the headline its sky.
export const shift = (p, dy, k = 1) => p.evaluate(([dy, k]) => { const st = __bl.session ? null : __bl.world.overlay, c = st?.cam ?? st?.stage?.cam;
  if (c) { const W = innerWidth, H = innerHeight; c.setViewOffset(W, H, (W * (1 - k)) / 2, H * ((1 - k) / 2 - dy * k), W * k, H * k); c.updateProjectionMatrix(); return; }
  const m = __art.w.camera, T = Math.PI / 360; const f = 2 * Math.atan(Math.tan(m.fov * T) * k); m.rotateX(Math.atan(2 * dy * Math.tan(f / 2))); m.fov = f / (2 * T); m.updateProjectionMatrix(); m.updateMatrixWorld(true); const g = __art.w.renderer; g.setRenderTarget(null); const draw = g.render.bind(g); draw(__art.w.scene, m); __art.w.render = () => {}; g.render = () => {}; __art.w.renderer.clear = () => {}; }, [dy, k]);
/** The picture in two layers: everything, and only what stands nearer than `far` metres (clear of the grass), cut out on nothing: for words that go
 *  behind the players. dy, k: as in shift. Two flat grounds, black and white, give the cut out its soft edges. floor: what is fainter than this is not there (a
 *  vignette). Returns two PNG buffers. */
export async function layers(p, sharp, dy = 0, k = 1, far = 12, floor = 0.04, lift = 0.05) {
  const got = await p.evaluate(async ([dy, k, far, lift]) => {
    const st = __bl.session ? null : __bl.world.overlay, q = st?.stage ?? st, over = !__bl.session && q?.cam, cam = over ? q.cam : __art.w.camera, scene = over ? q.scene : __art.w.scene, g = __bl.world.renderer, THREE = await __imp('/node_modules/.vite/deps/three.js').catch(() => null);
    const W = innerWidth, H = innerHeight; g.setPixelRatio(3); g.setSize(W, H, false);
    if (over) { cam.setViewOffset(W, H, (W * (1 - k)) / 2, H * ((1 - k) / 2 - dy * k), W * k, H * k); cam.updateProjectionMatrix(); } else { const T = Math.PI / 360, f = 2 * Math.atan(Math.tan(cam.fov * T) * k); cam.rotateX(Math.atan(2 * dy * Math.tan(f / 2))); cam.fov = f / (2 * T); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); }
    const snap = () => { g.setRenderTarget(null); g.render(scene, cam); return g.domElement.toDataURL('image/png').split(',')[1]; };
    const all = snap(), was = [scene.background, scene.fog, cam.far]; const C = (was[0]?.isColor ? was[0] : scene.children.find((c) => c.isLight).color).constructor, Pl = cam.position.constructor; scene.fog = null; cam.far = far; cam.updateProjectionMatrix();
    const plane = { normal: new Pl(0, 1, 0), constant: -lift, isPlane: true }; plane.copy = (o) => { plane.normal.copy(o.normal); plane.constant = o.constant; return plane; }; if (THREE?.Plane) g.clippingPlanes = [new THREE.Plane(new THREE.Vector3(0, 1, 0), -lift)]; else g.clippingPlanes = [plane];
    scene.background = new C(0x000000); const dark = snap(); scene.background = new C(0xffffff); const light = snap(); return [all, dark, light, !!THREE?.Plane];
  }, [dy, k, far, lift]);
  const [a, b] = await Promise.all([got[1], got[2]].map((s) => sharp(Buffer.from(s, 'base64')).removeAlpha().raw().toBuffer({ resolveWithObject: true }))), n = a.info.width * a.info.height, o = Buffer.alloc(n * 4);
  for (let i = 0; i < n; i++) { const d = (b.data[i * 3] - a.data[i * 3] + b.data[i * 3 + 1] - a.data[i * 3 + 1] + b.data[i * 3 + 2] - a.data[i * 3 + 2]) / 3, raw = Math.max(0, Math.min(1, 1 - d / 250)), al = Math.max(0, (raw - floor) / (1 - floor)); for (let c = 0; c < 3; c++) o[i * 4 + c] = raw > 0.02 ? Math.min(255, a.data[i * 3 + c] / raw) : 0; o[i * 4 + 3] = al * 255; }
  return [Buffer.from(got[0], 'base64'), await sharp(o, { raw: { width: a.info.width, height: a.info.height, channels: 4 } }).png().toBuffer(), got[3]];
}
const camAt = `(c,abs)=>{const a=__art,k=a.w.camera,G=abs?0:-a.HALF_L;k.position.set(G+c[0],c[1],c[2]);k.lookAt(G+c[3],c[4],c[5]);k.fov=c[6];k.updateProjectionMatrix();a.w.render();}`;
export const shots = {
  async hero(b, v) {
    const p = await match(b, v, 'tod=day&wear=ball:classic,goalfx:club'); await hideUi(p);
    await p.evaluate(async (tall) => { const a = __art, { bl, s, place, open: go, HALF_L } = a, G = -HALF_L; a.freeze(); bl.step(560); const m = s.match; go(); a.full();
      m.players.forEach((q, i) => place(i, G + 15 + (i % 5) * 5, -16 + (i * 7) % 30, Math.PI));
      place(10, G + 5.2, -2.2, 3.6); Object.assign(m.players[10], { state: 'kick', stateT: 0.27, kickT: 0.45, kickLeg: 1 });
      place(11, G + 1.2, -0.5, -Math.PI / 2); Object.assign(m.players[11], { state: 'dive', stateT: 0.3, y: 1.0, diveDir: -1 });
      place(12, G + 7.6, 0.6, 3.6); place(13, G + 9, 3.6, 3.4); place(9, G + 11.5, -1.5, 3.2); place(14, G + 5.8, 6, 3.9); place(8, G + 13, 5.5, 3.1); place(15, G + 9.6, 7.5, 3.6);
      m.ball.owner = -1; m.ball.lastTouch = 10; Object.assign(m.ball.pos, { x: G + 2.75, y: 2.0, z: -3.1 }); m.ball.vel.x = m.ball.vel.y = m.ball.vel.z = 0;
      const { setCharacterFill, voxelMaterial } = await __imp('/src/render/characters.ts'); setCharacterFill(0.22); const { faceGeometry } = await __imp('/src/render/sceneStage.ts'); const { SKIN } = await __imp('/src/render/palette.ts'); const V = await __imp('/src/render/voxel.ts');
      a.w.sunOffset.set(-44, 48, -30); a.w.setShadowSize(15); a.w.focusShadows(G + 5, 0); a.refresh();
      ['marker', 'rivalRing', 'markerRing', 'arrow', 'powerBar', 'targetRing', 'aim', 'pipFill', 'pipEdge', 'passBar', 'passFill', 'passRing', 'passArrow', 'landingRing', 'reticle', 'nameTag'].forEach((k) => { if (s.view[k]) s.view[k].visible = false; }); s.view.setTeamRings(false); s.view.setMarkerVisible(false);
      const mat = voxelMaterial ?? V.voxelMaterial; s.view.players[10].group.scale.multiplyScalar(1.12); s.view.ball.scale.setScalar(1.45);
      const put = (i, mood) => { const hd = s.view.players[i].rig.head; hd.updateWorldMatrix(true, false); const me = new hd.constructor(faceGeometry(mood, SKIN[m.players[i].def.look.skin % SKIN.length]), mat); me.matrixAutoUpdate = false; me.matrix.copy(hd.matrixWorld); me.frustumCulled = false; a.w.scene.add(me); me.updateMatrixWorld(true); };
      put(10, 'shout'); put(11, 'shock'); put(12, 'shock'); put(13, 'worry');
      const h = s.view.players[10].group.position, bb = s.view.ball.position; s.effects.clear();
      for (let i = 0; i < 150; i++) { const t = (i + 1) / 156, j = (k) => Math.sin(i * 12.9898 + k * 7.7) * (0.03 + 0.3 * t * t); s.effects.trailBit(h.x - 0.7 + (bb.x - h.x + 0.7) * t + j(1), 0.45 + (bb.y - 0.45) * t + j(2), h.z + 0.1 + (bb.z - h.z - 0.1) * t + j(3), [0xffd23a, 0xff8a2b, 0xfff3b0, 0xe8443a, 0xffb52e][i % 5], 0.04 + 0.17 * t * (0.6 + 0.4 * Math.sin(i * 5.1)), 1); }
      s.effects.update(0.03); }, v.tall);
    await p.evaluate(`(${camAt})(${JSON.stringify(v.tall ? [6.0, 0.6, -9.6, 2.9, 2.35, 0, 46] : [5.5, 0.6, -8.4, 2.45, 2.2, 0, 41])})`); return p;
  },
  /** The owner's cover: our striker facing us, the keeper at full stretch, the ball going in. v.cam: [x, y, z, tx, ty, tz, fov] from the goal. */
  async cover(b, v) {
    const p = await open(b, { ...v, top: 0, q: 'quick=1&level=' + (v.level ?? 4) + '&tod=day&wear=ball:classic' }); await hideUi(p);
    await p.evaluate(async (v) => { const a = __art, { bl, s, place, open: go, HALF_L } = a, G = -HALF_L; a.freeze(); bl.step(760); const m = s.match; go(); a.full();
      m.players.forEach((q, i) => place(i, 0, 25 + i, 0)); const [sx, sz, sf] = v.man;
      place(9, G + sx, sz, sf); Object.assign(m.players[9], { state: 'kick', stateT: 0.27, kickT: 0.45, kickLeg: 1 });
      place(11, G + 0.9, v.keep, v.kf ?? 0); Object.assign(m.players[11], { state: 'dive', stateT: 0.3, y: 1.0, diveDir: v.dir ?? -1 });
      m.ball.owner = -1; m.ball.lastTouch = 9; Object.assign(m.ball.pos, { x: G + 0.75, y: v.ball[0], z: v.ball[1] }); m.ball.vel.x = m.ball.vel.y = m.ball.vel.z = 0;
      const { setCharacterFill } = await __imp('/src/render/characters.ts'); setCharacterFill(0.25); a.w.sunOffset.set(26, 44, -22); a.w.setShadowSize(16); a.w.focusShadows(G + 5, 0); a.refresh();
      ['marker', 'rivalRing', 'markerRing', 'arrow', 'powerBar', 'targetRing', 'aim', 'pipFill', 'pipEdge', 'passBar', 'passFill', 'passRing', 'passArrow', 'landingRing', 'reticle', 'nameTag'].forEach((k) => { if (s.view[k]) s.view[k].visible = false; }); s.view.setTeamRings(false); s.view.setMarkerVisible(false); s.view.referee.group.visible = false; s.view.ball.scale.setScalar(1.35);
      m.players.forEach((q, i) => { if (i !== 9 && i !== 11) s.view.players[i].group.visible = false; }); s.effects.clear(); s.effects.update(0.03);
      // (No photographers: at this size they read as people cut off at the waist.)
      a.w.scene.traverse((o) => { if (o.name === 'photographers') o.visible = false; }); }, v);
    await p.evaluate(`(${camAt})(${JSON.stringify(v.cam)})`); return p;
  },
  /**
   * The App Store banners: our striker roaring, the ball on fire coming out of the picture, two team mates charging in behind.
   * v.men: [player, x, z from the goal, facing, face, legs]; v.ball: [x, y, z, size]; v.from: where the fire starts; v.cam as cover's, then the tilt.
   */
  async charge(b, v) {
    const p = await open(b, { ...v, top: 0, q: 'quick=1&level=4&tod=day&wear=ball:classic' }); await hideUi(p);
    await p.evaluate(async (v) => { const a = __art, { bl, s, place, open: go, HALF_L } = a, G = -HALF_L; a.freeze(); bl.step(760); const m = s.match; go(); a.full();
      m.players.forEach((q, i) => place(i, 0, 25 + i, 0)); const [bx, by, bz, size] = v.ball;
      v.men.forEach(([i, x, z, f, , run], n) => { place(i, G + x, z, f); const q = m.players[i]; if (n) { q.runPhase = run; q.vel.x = Math.cos(f) * 6; q.vel.z = -Math.sin(f) * 6; } else Object.assign(q, { state: 'kick', stateT: 0.27, kickT: 0.45, kickLeg: 1 }); });
      m.ball.owner = -1; m.ball.lastTouch = v.men[0][0]; Object.assign(m.ball.pos, { x: G + bx, y: by, z: bz }); m.ball.vel.x = m.ball.vel.y = m.ball.vel.z = 0;
      const { setCharacterFill, voxelMaterial } = await __imp('/src/render/characters.ts'); setCharacterFill(0.36); const { faceGeometry } = await __imp('/src/render/sceneStage.ts'); const { SKIN } = await __imp('/src/render/palette.ts'); const V = await __imp('/src/render/voxel.ts');
      a.w.sunOffset.set(36, 38, -24); a.w.setShadowSize(16); a.w.focusShadows(G + 5, 0); a.refresh();
      ['marker', 'rivalRing', 'markerRing', 'arrow', 'powerBar', 'targetRing', 'aim', 'pipFill', 'pipEdge', 'passBar', 'passFill', 'passRing', 'passArrow', 'landingRing', 'reticle', 'nameTag'].forEach((k) => { if (s.view[k]) s.view[k].visible = false; }); s.view.setTeamRings(false); s.view.setMarkerVisible(false); s.view.referee.group.visible = false;
      s.view.ball.scale.setScalar(size); s.view.ball.rotation.set(0.8, 0.2, 0.35); m.players.forEach((q, i) => { if (!v.men.some((x) => x[0] === i)) s.view.players[i].group.visible = false; });
      v.men.forEach(([i, , , , mood], n) => { const g = s.view.players[i], hd = g.rig.head; if (!n) { hd.rotation.y += 0.2; g.rig.legR.rotation.set(0, 0, 0.7); } g.group.updateMatrixWorld(true);
        const me = new hd.constructor(faceGeometry(mood, SKIN[m.players[i].def.look.skin % SKIN.length]), voxelMaterial ?? V.voxelMaterial); me.matrixAutoUpdate = false; me.matrix.copy(hd.matrixWorld); me.frustumCulled = false; a.w.scene.add(me); me.updateMatrixWorld(true); });
      s.effects.clear(); const o = s.view.ball.position, [fx, fy, fz] = v.from, k = 0.62;
      for (let i = 0; i < 210; i++) { const t = (i + 1) / 216, j = (q) => Math.sin(i * 12.9898 + q * 7.7) * (0.03 + 0.3 * t * t) * k; s.effects.trailBit(G + fx + (o.x - G - fx) * t + j(1), fy + (o.y - fy) * t + j(2), fz + (o.z - fz) * t + j(3), [0xffd23a, 0xff8a2b, 0xfff3b0, 0xe8443a, 0xffb52e][i % 5], (0.04 + 0.17 * t * (0.6 + 0.4 * Math.sin(i * 5.1))) * k, 1); }
      s.effects.update(0.03); a.w.scene.traverse((q) => { if (q.name === 'photographers') q.visible = false; });
      const c = a.w.camera, [x, y, z, tx, ty, tz, fov, tilt] = v.cam; c.position.set(G + x, y, z); c.lookAt(G + tx, ty, tz); c.rotateZ(tilt); c.fov = fov; c.updateProjectionMatrix(); a.w.render(); }, v); return p;
  },
  async trex(b, v) {
    const p = await match(b, v, 'tod=day&wear=celebration:trexride,look:squadshark,ball:classic'); await hideUi(p);
    await p.evaluate(() => { __art.freeze(); __bl.step(420); __art.score(); __bl.step(224); __art.full();
      // (Without its roar's rings of sound: in a still they read as a scribble.)
      __art.s.view.celeb.props.rings.clear(); __art.w.render(); }); return p;
  },
  /** Astronauts running at us across the moon's pitch, the Earth coming up over the far stand. */
  async moon(b, v) {
    const p = await match(b, v, 'tod=night&wear=look:squadastro,decor:worldmoon,ball:classic'); await hideUi(p);
    await p.evaluate(async ([up, back, ty, fov, cx]) => { const a = __art, { bl, s, place, open: go, HALF_L } = a, X = 60 - HALF_L, Z = 24; a.freeze(); bl.step(760); const m = s.match; go(); a.full();
      m.players.forEach((q, i) => place(i, 0, -20 - i, 0)); const men = [[10, 0, 0, 0], [9, 1.6, -1.7, 0.12], [8, 1.6, 1.7, -0.13], [7, 3.4, -3.2, 0.07], [6, 3.4, 3.2, -0.08], [5, 3.8, 0.2, 0]];
      men.forEach(([i, d, x, t]) => { place(i, X + x, Z - d, Math.PI / 2 + t); m.players[i].runPhase = (i * 0.23) % 1; m.players[i].vel.z = 6; });
      m.ball.owner = -1; Object.assign(m.ball.pos, { x: X + 0.75, y: 0.35, z: Z + 1.1 }); m.ball.vel.x = m.ball.vel.y = m.ball.vel.z = 0;
      const { setCharacterFill } = await __imp('/src/render/characters.ts'); setCharacterFill(0.5); a.w.sunOffset.set(-14, 34, 44); a.w.setShadowSize(15); a.w.focusShadows(X, Z); a.refresh();
      ['marker', 'rivalRing', 'markerRing', 'arrow', 'powerBar', 'targetRing', 'aim', 'pipFill', 'pipEdge', 'passBar', 'passFill', 'passRing', 'passArrow', 'landingRing', 'reticle', 'nameTag'].forEach((k) => { if (s.view[k]) s.view[k].visible = false; }); s.view.setTeamRings(false); s.view.setMarkerVisible(false); s.view.referee.group.visible = false; s.view.ball.scale.setScalar(1.25);
      m.players.forEach((q, i) => { if (!men.some((x) => x[0] === i)) s.view.players[i].group.visible = false; }); a.w.scene.traverse((o) => { if (o.isMesh && /Ring/.test(o.geometry?.type ?? '')) o.visible = false; });
      const k = a.w.camera; k.position.set(X + cx, up, Z + back); k.lookAt(X + cx, ty, Z); k.fov = fov; k.updateProjectionMatrix(); a.w.render(); }, v.moon ?? (v.tall ? [0.6, 5.7, 2.3, 50, 0.95] : [0.6, 6.6, 2.5, 45, 1.0])); return p;
  },
  async surf(b, v) {
    const p = await match(b, v, 'tod=day&wear=celebration:surfwave,look:squadpirate,ball:classic'); await hideUi(p);
    await p.evaluate(() => { __art.freeze(); __bl.step(420); __art.score(); __bl.step(140); __art.full(); __art.w.render(); }); return p;
  },
  async bend(b, v) {
    const p = await match(b, v, 'tod=day&wear=ball:classic', 0);
    await p.evaluate((n) => { window.__fk = n; }, v.fk ?? (v.tall ? 780 : 760)); await p.evaluate(() => { const a = __art; a.freeze(); __bl.step(window.__fk ?? 760); a.open(); a.refresh(); if (!__bl.stage('freekick')) throw new Error('no free kick'); __bl.input.lastDevice = 'touch'; __bl.step(170); a.full(); a.w.render(); }); await p.waitForTimeout(500); await p.evaluate(() => { const h = __bl.session.hud; h.placeHint(true); }); await p.waitForTimeout(500); return p;
  },
  async blitz(b, v) {
    const p = await match(b, v, 'blitz=1&tod=day&wear=ball:classic', 0);
    await p.evaluate(() => { const a = __art, { bl, s, place, open: go, HALF_L } = a, m = s.match; a.freeze(); bl.step(760); go();
      const X = HALF_L - 28; const ours = [[-90, 0], [-16, -14], [-12, -6], [-12, 7], [-16, 15], [-3, -10], [-5, 9], [8, -9], [6, 7], [12, 1], [0, 0]], th = [[26.5, 0], [12, -14], [15, -5], [16, 8], [10, 13], [-5, -5], [-6, 5], [5, -4], [4.2, 3.6], [-9, 0], [-12, 10]];
      ours.forEach((q, i) => place(i, X + q[0], q[1], 0)); th.forEach((q, i) => place(i + 11, X + q[0], q[1], Math.PI));
      m.powerups.length = 0; m.powerups.push({ id: 901, kind: 'turbo', x: X + 5, z: -4, t: 1 }, { id: 902, kind: 'mega', x: X + 8, z: 3.4, t: 1 }, { id: 903, kind: 'freeze', x: X - 4, z: 4.4, t: 1 }); m.heldPower[0] = 'mega';
      m.ball.owner = 10; m.ball.lastTouch = 10; Object.assign(m.ball.pos, { x: X + 0.65, y: a.BALL_R, z: 0 }); m.ball.vel.x = m.ball.vel.y = m.ball.vel.z = 0; bl.input.touch.sx = 0.9; a.refresh(); bl.step(14); a.full(); a.w.render(); }); await p.waitForTimeout(700); return p;
  },
  async squad(b, v, id = 'squadshark', tod = 'day', extra = '') {
    const p = await match(b, v, `tod=${tod}&wear=look:${id},ball:classic${extra}`); await hideUi(p); await p.evaluate(() => { window.__one = true; });
    await p.evaluate(async () => { const a = __art, { bl, s, place, open: go, HALF_L } = a, G = -HALF_L; a.freeze(); bl.step(760); const m = s.match; go(); a.full();
      m.players.forEach((q, i) => place(i, 0, 20 + i, 0)); const at = [[10, 12, 0, 1.57], [9, 13.6, -1.7, 1.45], [8, 13.6, 1.7, 1.7], [7, 15.4, -3.2, 1.5], [6, 15.4, 3.2, 1.65], [5, 15.8, 0.2, 1.57]];
      at.forEach(([i, d, x, f]) => { place(i, G + 24 + x, -14 + d, -f); m.players[i].runPhase = (i * 0.23) % 1; m.players[i].vel.z = -6; }); m.ball.owner = -1; Object.assign(m.ball.pos, { x: G + 24, y: 0.3, z: -14 });
      const { setCharacterFill } = await __imp('/src/render/characters.ts'); setCharacterFill(0.24); a.w.sunOffset.set(-24, 44, -40); a.w.setShadowSize(15); a.w.focusShadows(G + 24, 0); a.refresh();
      ['marker', 'rivalRing', 'markerRing', 'arrow', 'powerBar', 'targetRing', 'aim', 'pipFill', 'pipEdge', 'passBar', 'passFill', 'passRing', 'passArrow', 'landingRing', 'reticle', 'nameTag'].forEach((k) => { if (s.view[k]) s.view[k].visible = false; }); s.view.setTeamRings(false); s.view.setMarkerVisible(false);
      const k = a.w.camera; s.view.referee.group.visible = false; a.w.scene.traverse((o) => { if (o.isMesh && /Ring/.test(o.geometry?.type ?? '')) o.visible = false; }); const one = window.__one; k.position.set(G + 24, 0.95, one ? -8.4 : -9.2); k.lookAt(G + 24, one ? 1.78 : 1.75, 0); k.fov = one ? 33 : 38; k.updateProjectionMatrix(); a.w.render(); }); return p;
  },
  sq_dino: (b, v) => shots.squad(b, v, 'squaddino'), sq_robot: (b, v) => shots.squad(b, v, 'squadrobot'), sq_knight: (b, v) => shots.squad(b, v, 'squadknight'),
  async cup(b, v) { const p = await club(b, v); await scene(p, `__U.playCup(__bl.app.save, __st, true, 'BLOCKY CUP', 'k1', ()=>{})`, 4.6); await p.addStyleTag({ content: '.sc-skip{visibility:hidden!important}' }); return p; },
  async hub(b, v) { const p = await club(b, v); await p.waitForTimeout(2600); p.__crop = v.tall ? await p.evaluate(() => { const e = [...document.querySelectorAll('#ui .screen *')].filter((x) => { const r = x.getBoundingClientRect(), c = getComputedStyle(x); return r.width > innerWidth * 0.5 && r.width < innerWidth * 0.98 && r.height > innerHeight * 0.5 && c.backgroundColor !== 'rgba(0, 0, 0, 0)'; })[0].getBoundingClientRect(); return { x: e.left, y: e.top, width: e.width, height: e.height }; }) : null; return p; },
  async press(b, v) {
    const p = await club(b, v, 0, { kind: 'derby', results: [[2, 0], [0, 1], [1, 1]] }); await p.evaluate(() => { __bl.app.save.settings.scenes = 'off'; });
    await p.evaluate(async () => { await __imp('/src/ui/pressRoom.ts'); __pressNow(__bl.app, __st, () => {}); }); await p.waitForFunction(() => window.__press?.clock.phase === 'choose', null, { timeout: 9000 }).catch(async (e) => { await p.screenshot({ path: 'dbg.png' }); console.log(await p.evaluate(() => JSON.stringify([!!window.__press, window.__press?.clock, window.__scenes?.active, document.querySelector('#ui').innerText.slice(0, 200)]))); throw e; }); await p.waitForTimeout(1400); return p;
  },
};
export async function club(b, v, top = 0, o = {}) {
  const p = await open(b, { ...v, top, q: 'iap=dev' }); await past(p); await career(p, { kind: 'plain', results: [[3, 1], [2, 0], [2, 1]], name: 'Stonehaven', ...o });
  await p.evaluate(async () => { const url = (n) => performance.getEntriesByType('resource').map((e) => e.name).find((x) => new URL(x).pathname === n) ?? n; window.__imp = (n) => import(url(n)); const D = await __imp('/src/meta/data.ts'); const K = await __imp('/src/ui/club.ts'); const st = (window.__st = K.careerState(__bl.app)); const src = Object.values(D).find((x) => Array.isArray(x) && x.some?.((c) => c?.short === 'STO')).find((c) => c.short === 'STO'); st.club.name = src.name; st.club.short = 'STO'; st.club.kit = src.kit; __bl.app.save.settings.scenes = 'full'; await __imp('/src/ui/scenesMore.ts'); window.__U = await __imp('/src/ui/scenes.ts'); const U = await __imp('/src/ui/career.ts'); U.openCareer(__bl.app); });
  await p.waitForTimeout(900); return p;
}
async function scene(p, js, t) {
  await p.evaluate(() => __scenes.hold(0)); const r = await p.evaluate(`(async()=>{ try { ${js}; return __scenes.active; } catch (e) { return String(e.stack).slice(0,400); } })()`); if (r !== true) throw new Error('scene ' + r);
  await p.evaluate(() => { const l = document.querySelector('.sc-layer .sc-wipe'); if (l) l.style.display = 'none'; }); for (let k = 0; k <= t; k += 0.4) await p.evaluate((x) => __scenes.hold(x), k); await p.evaluate((x) => __scenes.hold(x), t); await p.waitForTimeout(900);
}
/** Past the title screen. */
const past = async (p) => { await p.evaluate(() => [...document.querySelectorAll('#ui .btn-xl')].find((x) => /TAP TO PLAY/.test(x.innerText))?.click()); await p.waitForTimeout(700); };
/** A career in a situation: kind 'derby' | 'cup' | 'plain'; results: [my, their][] for the matches before. */
const career = (p, o) => p.evaluate(async (o) => {
  const C = await import('/src/meta/career.ts'); const S = await import('/src/meta/story.ts'); const U = await import('/src/ui/career.ts'); const P = await import('/src/meta/press.ts'); const K = await import('/src/ui/club.ts');
  const save = __bl.app.save; save.settings.roadIntroSeen = true; save.record.played = 9; save.progress.xp = 9000;
  save.career = C.defaultCareer(o.seed ?? 77); __bl.app.mainMenu(); const st = K.careerState(__bl.app);
  st.club = C.createClub({ name: (o.name ?? 'Harbour Town').replace('_', ' '), short: 'HAR', kit: { shirt: o.shirt ?? 0x2bb5a8, shirt2: 0xfbfbf4, pattern: 'plain', shorts: 0xfbfbf4, socks: 0x2bb5a8, gk: 0xffd23a }, formation: '4-4-2' }, 5);
  C.newSeason(st, 5, 1); if (o.kind !== 'winter') st.season.winter = null; st.events.open = ['talk', 'staff', 'focus', 'rotate', 'scouts', 'sim', 'mentors'];
  let i = 0;
  for (let g = 0; g < 40; g++) {
    const nm = C.nextMatch(st); if (!nm) break;
    const derby = S.isDerby(st, nm.rival.id) && nm.competition === 'league';
    if (g > 0 && (o.kind === 'derby' ? derby : o.kind === 'cup' ? nm.competition === 'cup' : !derby && nm.competition === 'league' && st.events.played >= (o.after ?? 3))) break;
    const [my, their] = o.results?.[i++ % o.results.length] ?? [1, 1];
    st.events.queue = []; st.story.moments = [];
    if (nm.competition === 'cup') C.resolveCupTie(st, my, their, my > their); else if (nm.competition === 'winter') { const W = await import('/src/meta/winterCup.ts'); W.resolveWinterTie(st, save, 0, 3, false); } else C.resolveMatchday(st, save, nm.md, nm.userHome ? my : their, nm.userHome ? their : my);
  }
  st.events.queue = []; st.story.moments = []; st.board.owed = 0;
  Object.assign(P.pressOf(st), o.press ?? {}); const pr = P.pressOf(st); const form = [...st.story.form];
  if (o.wear) { const L = o.wear; save.settings.looks = { ...L.looks }; (save.shop.owned ??= {}); }
  save.settings.scenes = 'off'; save.settings.cutscenes = 'off'; save.career = st;
  U.openCareer(__bl.app);
  const nm = C.nextMatch(st);
  return { next: nm.label, rival: nm.rival.name, due: P.pressDue(st, nm), ctx: P.pressContext(st, nm) };
}, o);
