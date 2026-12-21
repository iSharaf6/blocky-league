import * as THREE from 'three';
import type { DecorStyle } from '../meta/style';
import { HALF_L, HALF_W } from '../sim/constants';
import { mix, shade } from './palette';
import { FLOODLIGHT_TOWERS } from './stadium';
import type { DecorAnchors } from './stadiumStyle';
import { WorldScene } from './worlds';
import { Shape, hash2 } from './worldKit';
import type { WorldMood } from './worldSite';

/**
 * A WORLD on show in the shop (ui/shopStage.ts): the world itself, all of it, exactly as the match builds it, round a
 * simple model of a full ground in your colours, from the match's own opening shot; every few seconds it does what it
 * does when you score. The picture fills the frame, sky and all.
 */
const STEP_D = 0.86, STEP_H = 0.56;
const STAND_Z = HALF_W + 5.6, STAND_X = HALF_L + 6.2;
/** Its answer to a goal, again and again (s). */
const AGAIN = 9;
/** A tile's moment: the answer in full cry, a second and a half into it. */
export const WORLD_STILL_S = 1.55;

/** The ground, in a few hundred boxes: lawn and lines, four stands full of people in your colours, roofs, lamps. */
function modelGround(shirt: number, shirt2: number): THREE.BufferGeometry {
  const s = new Shape();
  const LINE = 0xfbfbf4, WALL = 0xcfcbc1, ROOF = 0xf4f2eb;
  s.box(0, -0.02, 0, HALF_L * 2 + 12, 0.1, HALF_W * 2 + 10, 0x7db843);
  for (let i = 0; i < 14; i++) s.box(-HALF_L + (i + 0.5) * (HALF_L / 7), 0.06, 0, HALF_L / 7, 0.1, HALF_W * 2 + 3, i % 2 ? 0xa2d65c : 0x88c247);
  const line = (x: number, z: number, w: number, d: number) => s.box(x, 0.13, z, w, 0.04, d, LINE);
  for (const k of [-1, 1]) {
    line(0, k * HALF_W, HALF_L * 2, 0.36);
    line(k * HALF_L, 0, 0.36, HALF_W * 2);
    line(k * (HALF_L - 16.5), 0, 0.36, 40.3);
    for (const q of [-1, 1]) line(k * (HALF_L - 8.25), q * 20.15, 16.5, 0.36);
    for (const q of [-1, 1]) s.box(k * HALF_L, 1.2, q * 3.7, 0.3, 2.4, 0.3, 0xffffff);
    s.box(k * HALF_L, 2.5, 0, 0.3, 0.3, 7.7, 0xffffff);
  }
  line(0, 0, 0.36, HALF_W * 2);
  for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2; s.box(Math.cos(a) * 9.15, 0.13, Math.sin(a) * 9.15, 0.36, 0.04, 2.1, LINE, { rotY: -a }); }
  // A stand: each row a step, its people a run of coloured blocks along it.
  const SKINS = [0xf8dcc0, 0xdca577, 0x8c5634, 0xf0c49c];
  const stand = (alongX: boolean, front: number, dir: number, span: number, t1: number, t2: number, roof: boolean) => {
    const at = (t: number, d: number, y: number, w: number, dd: number, h: number, c: number, top?: number) => {
      const o = dir * (front + d);
      if (alongX) s.box(t, y, o, w, h, dd, c, { top });
      else s.box(o, y, t, dd, h, w, c, { top });
    };
    let d = 0, h = 0.9;
    for (let r = 0; r < t1 + t2; r++) {
      if (r === t1) { d += 1.7; h += 2.4; }
      at(0, d + STEP_D / 2, h / 2, span * 2, STEP_D, h, shade(shirt, 0.9), WALL);
      for (let t = -span + 1; t < span - 1; t += 2.6) {
        const q = hash2(Math.round(t * 10), r, front > 50 ? 3 : 4);
        if (q < 0.1) continue;
        at(t + 0.6, d + STEP_D / 2, h + 0.55, 2.2, 0.6, 0.9, q < 0.55 ? shirt : q < 0.8 ? shirt2 : LINE, SKINS[Math.floor(q * 40) % 4]);
      }
      d += STEP_D;
      h += r >= t1 ? STEP_H * 1.25 : STEP_H;
    }
    if (roof) {
      const y = h + 3.6;
      at(0, d + 0.3, y / 2, span * 2, 0.6, y, WALL);
      at(0, d / 2 - 0.5, y + 1, span * 2 + 1, d + 2, 2, ROOF, 0xe6f0f6);
      at(0, -0.9, y + 1, span * 2 + 1, 0.5, 2.6, shade(shirt, 0.85));
    } else at(0, d + 0.3, h / 2 + 0.4, span * 2, 0.6, h + 0.8, 0x1d1f27);
  };
  stand(true, STAND_Z, -1, HALF_L + 5, 14, 10, true);
  stand(true, STAND_Z, 1, HALF_L + 5, 4, 0, false);
  for (const k of [-1, 1]) stand(false, STAND_X, k, HALF_W + 4, 11, 6, true);
  for (const x of [-1, 1]) {
    s.box(x * 68, 8.6, -51, 17, 17.2, 26, WALL, { top: ROOF });
    s.box(x * 70, 8.6, 42.6, 13, 17.2, 9, WALL, { top: ROOF });
  }
  const BOARDS = [0x2f6fe0, 0xfbfbf4, 0xe8443a, 0xffd23a, 0x2fae5a, 0xff8a2b, 0x8a55d8];
  for (let i = 0; i < 18; i++) s.box(-52 + i * 6.1, 0.55, -(HALF_W + 3.2), 5.9, 0.95, 0.24, BOARDS[i % 7]);
  for (const t of FLOODLIGHT_TOWERS) {
    s.box(t.x, t.h / 2, t.z, 0.9, t.h, 0.9, 0x5a6270);
    s.box(t.x, t.h, t.z, 6, 3.4, 0.7, 0xfffbe0, { rotY: Math.atan2(-t.x, -t.z) });
  }
  // The two sides, out on the grass.
  for (let i = 0; i < 20; i++) {
    const x = (hash2(i, 1, 8) - 0.5) * 78, z = (hash2(i, 2, 8) - 0.5) * 50;
    const c = i % 2 ? shirt : mix(shirt2, 0xffffff, 0.5);
    s.box(x, 0.9, z, 0.9, 1.5, 0.7, c);
    s.box(x, 2, z, 0.8, 0.8, 0.8, SKINS[i % 4]);
  }
  return s.build();
}

/** The city's screen shows a score here too. */
function boardTexture(shirt: number, short: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 160;
  const g = c.getContext('2d')!;
  g.fillStyle = '#15151b'; g.fillRect(0, 0, 512, 160);
  g.fillStyle = `#${shirt.toString(16).padStart(6, '0')}`; g.fillRect(16, 30, 170, 100);
  g.fillStyle = '#5a6270'; g.fillRect(326, 30, 170, 100);
  g.fillStyle = '#fbfbf4';
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.font = '900 60px "Lilita One", "Arial Black", sans-serif';
  g.fillText(short.slice(0, 3), 101, 84);
  g.fillText('CPU', 411, 84);
  g.font = '900 84px "Lilita One", "Arial Black", sans-serif';
  g.fillText('3:0', 256, 84);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class WorldStage {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 1, 900);
  private readonly world: WorldScene;
  private readonly frees: { dispose(): void }[] = [];
  private readonly hemi = new THREE.HemisphereLight(0xd6e8ff, 0x7a9a5c, 1.3);
  private readonly sun = new THREE.DirectionalLight(0xfff6e6, 2.8);
  private t = 0;
  private nextGoal = 1.6;

  constructor(readonly id: string, style: Pick<DecorStyle, 'shirt' | 'shirt2' | 'short' | 'name' | 'crest'>, night = false) {
    const s = this.scene;
    s.fog = new THREE.Fog(0xffffff, 100, 500);
    this.sun.position.set(-44, 48, 30);
    s.add(this.hemi, this.sun);
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    const geo = modelGround(style.shirt, style.shirt2);
    const ground = new THREE.Mesh(geo, mat);
    s.add(ground);
    const board = boardTexture(style.shirt, style.short);
    this.frees.push(mat, geo, board);
    const anchors: DecorAnchors = {
      group: new THREE.Group(), pitch: new THREE.Group(), level: 5,
      far: { t1: 14, t2: 10, span: HALF_L + 5 }, near: { t1: 4, t2: 0, span: HALF_L + 5 },
      left: { t1: 11, t2: 6, span: HALF_W + 4 }, right: { t1: 11, t2: 6, span: HALF_W + 4 },
      standZ: STAND_Z, standX: STAND_X, stepD: STEP_D, stepH: STEP_H, boardZ: HALF_W + 3.2,
      lawn: mat, cornerFlags: [], nets: [], lamps: [], crowd: [], bannerX: [], board,
    };
    this.world = new WorldScene(id, anchors, { ...style, slots: { world: id } }, { wearSky: (m) => this.wearSky(m) });
    s.add(anchors.group);
    this.world.setTimeOfDay(night ? 'night' : 'day');
    if (night) {
      // (The match's floodlit night: little light from the sky, the lamps on the ground itself.)
      this.hemi.intensity = 0.7;
      this.sun.intensity = 1.9;
      mat.color.setRGB(0.6, 0.62, 0.72);
    }
  }

  private wearSky(m: WorldMood): void {
    const c = document.createElement('canvas');
    c.width = 2; c.height = 128;
    const g = c.getContext('2d')!;
    const grad = g.createLinearGradient(0, 0, 0, 128);
    const css = (h: number) => `#${h.toString(16).padStart(6, '0')}`;
    grad.addColorStop(0, css(m.skyTop)); grad.addColorStop(0.62, css(m.skyMid)); grad.addColorStop(1, css(m.skyBottom));
    g.fillStyle = grad; g.fillRect(0, 0, 2, 128);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    this.frees.push(t);
    this.scene.background = t;
    const fog = this.scene.fog as THREE.Fog;
    fog.color.setHex(m.fog); fog.near = m.near; fog.far = m.far;
    if (m.hemi !== undefined) this.hemi.color.setHex(m.hemi);
    if (m.ground !== undefined) this.hemi.groundColor.setHex(m.ground);
  }

  /** On by `dt` s: every so often it does what it does for a goal. */
  update(dt: number): void {
    this.t += dt;
    if (this.t >= this.nextGoal) {
      this.nextGoal = this.t + AGAIN;
      this.world.goal(HALF_L);
    }
    this.world.update(dt, this.t < this.nextGoal - AGAIN + 5 && this.t > 1.6, 0, -10);
  }

  /** A tile's moment, from wherever it stands: its answer to a goal in full cry. */
  toStill(): void {
    if (this.t > 0) return;
    this.world.update(2.4, false, 0, -10);
    this.world.goal(HALF_L);
    for (let i = 0; i < 31; i++) this.world.update(WORLD_STILL_S / 30, true, 0, -10);
  }

  /** The opening shot, drifting a little; `w` x `h` of any shape (a tall one keeps the ground and the hero of the picture in). */
  aim(w: number, h: number): void {
    const cam = this.camera;
    const f = this.world.def.arrive;
    cam.aspect = w / h;
    const a = Math.sin(this.t * 0.16) * 0.09;
    const dx = f.px - f.tx, dz = f.pz - f.tz;
    cam.position.set(f.tx + dx * Math.cos(a) - dz * Math.sin(a), f.py + Math.sin(this.t * 0.21) * 3, f.tz + dx * Math.sin(a) + dz * Math.cos(a));
    cam.fov = Math.min(66, Math.max(f.fov, 2 * Math.atan(Math.tan((62 * Math.PI) / 360) / cam.aspect) * (180 / Math.PI)));
    cam.updateProjectionMatrix();
    cam.lookAt(f.tx, f.ty, f.tz);
  }

  dispose(): void {
    this.world.dispose();
    for (const f of this.frees) f.dispose();
  }
}
