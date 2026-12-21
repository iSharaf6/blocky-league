import * as THREE from 'three';
import { bump, clamp01, easeIn, easeOut, lerp, ring, smooth } from '../../game/scenes/core';
import { STAND as S } from '../../game/scenes/scripts';
import type { PartId } from '../../meta/ground';
import { HALF_L, HALF_W } from '../../sim/constants';
import {
  FanLine, GOLD, GOLD_L, Man, SceneStage, arms, blend, cheerPose, fanKit, head, hip, idle, lean, legs, newPose, person, rest, tip, type FanSpot, type StageLook,
} from '../sceneStage';
import { PITCH_Y, partSpot } from '../stadium';
import { trimColour } from '../unveilStage';
import { SceneGround, type SceneClub } from './ground';

/**
 * NOW OPEN: a ribbon in the dusk, your captain with a pair of scissors as big as he is, the manager and a small boy
 * hanging on to the two ends. Snip, and they both sit down. Then the lights: clunk, clunk, clunk; the seats fill row by row;
 * and the ground goes up. Whatever part of the ground it is, it is the real one, where it stands.
 */

interface Spot { x: number; y: number; z: number; yaw: number; up: number; back: number; seats: boolean }

/** Where the ribbon goes for each part: the spot, which way it looks, and how high the lens lifts to see the thing. */
function spotOf(id: PartId, screen: { x: number; y: number } | null): Spot {
  const pitch = { y: PITCH_Y, seats: true };
  switch (id) {
    case 'near': return { ...pitch, x: 0, z: HALF_W - 3, yaw: Math.PI, up: 3.4, back: 13 };
    case 'north': return { ...pitch, x: -(HALF_L - 5.5), z: 14, yaw: Math.PI / 2, up: 6, back: 15 };
    case 'south': return { ...pitch, x: HALF_L - 5.5, z: 14, yaw: -Math.PI / 2, up: 6, back: 15 };
    // (From where the whole mast stands clear of the end of the main stand.)
    case 'lights': return { ...pitch, x: -(HALF_L - 4), z: -(HALF_W - 14), yaw: 0.516, up: 12, back: 15 };
    case 'screen': return { ...pitch, x: (screen?.x ?? HALF_L + 8) - 27, z: 0, yaw: -Math.PI / 2, up: Math.max(6, (screen?.y ?? 14) * 0.66), back: 13 };
    case 'store': case 'fanzone': case 'training': case 'academy': {
      const p = partSpot(id) ?? { x: 0, z: 0 };
      const deep = { store: 6.5, fanzone: 6.5, training: 8.5, academy: 6.5 }[id];
      return { x: p.x, y: 0, z: p.z + deep + 5, yaw: 0, up: 3.2, back: 11, seats: false };
    }
    default: return { ...pitch, x: 0, z: -(HALF_W - 3), yaw: 0, up: id === 'roof' ? 9 : 6.2, back: 15 };
  }
}

/** How high the ribbon is held (under their chins), and where it is cut. */
const HIGH = 0.84;
const CUT = 0;
const LEFT = -2.75;
const RIGHT = 2.75;

export class StandStage extends SceneStage {
  private readonly ground: SceneGround;
  private readonly at: Spot;
  private readonly cap: Man;
  private readonly boss: Man;
  private readonly boy: Man;
  private readonly mates: Man[] = [];
  private readonly half: [THREE.Mesh, THREE.Mesh];
  private readonly shears = new THREE.Group();
  private readonly blades: THREE.Mesh[] = [];
  private readonly seats: THREE.InstancedMesh | null = null;
  /** The stretch of the crowd that sits in what is opening: its first and last in the mesh. */
  private readonly rows: readonly [number, number] = [0, 0];
  private readonly late: THREE.Object3D[] = [];
  private readonly glows: THREE.Object3D[] = [];
  private readonly dim: { m: THREE.MeshLambertMaterial; on: THREE.Color; k: number }[] = [];
  private readonly line: FanLine | null = null;
  private readonly a = newPose();
  private readonly b = newPose();
  private flashed = false;

  constructor(club: SceneClub, part: PartId, look: StageLook) {
    super(look, 'night');
    const kit = club.kit;
    const trim = trimColour(kit);
    this.ground = new SceneGround(this.scene, this.cam, club, look, { time: 'night', crowd: 1 });
    const an = this.ground.stadium.decorAnchors();
    const at = (this.at = spotOf(part, an.screen ?? null));
    this.moveTo(at.x, at.y, at.z, at.yaw, 8);
    // What the lights bring up: the stands and the people in them (the night's own dark is what they start from).
    if (an.mats) {
      this.dim.push({ m: an.mats.stand, on: an.mats.stand.color.clone(), k: 8 });
      for (const m of an.mats.crowd) this.dim.push({ m, on: m.color.clone(), k: 2.9 });
      for (const m of an.mats.banners) this.dim.push({ m, on: m.color.clone(), k: 3 });
      this.dim.push({ m: an.mats.outer, on: an.mats.outer.color.clone(), k: at.seats ? 2 : 9 });
    }
    // The seats start empty: the whole crowd is one mesh, its people in the order of the rows.
    const crowd = an.crowd as readonly THREE.InstancedMesh[];
    if (at.seats && crowd[0]) {
      this.seats = crowd[0];
      const m = crowd[0].instanceMatrix.array as Float32Array;
      const v = new THREE.Vector3();
      let lo = Infinity, hi = 0;
      for (let i = 0; i < crowd[0].count; i++) {
        this.root.worldToLocal(v.set(m[i * 16 + 12], m[i * 16 + 13], m[i * 16 + 14]));
        if (v.z > -4 || v.z < -34 || Math.abs(v.x) > 26) continue;
        lo = Math.min(lo, i);
        hi = Math.max(hi, i + 1);
      }
      this.rows = lo < hi ? [lo, hi] : [0, crowd[0].count];
    }
    this.ground.stadium.group.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh && im.geometry.getAttribute('aPhase')) this.late.push(im);
      if ((o as THREE.Sprite).isSprite) this.glows.push(o);
    });
    if (!at.seats) {
      const spots: FanSpot[] = [];
      for (const s of [-1, 1]) for (let r = 0; r < 2; r++) for (let i = 0; i < (this.low ? 4 : 7); i++) spots.push({ x: s * (3.6 + i * 1.05 + r * 0.5), y: 0, z: -2.6 - r * 1.1, rot: -s * 0.35 });
      this.line = new FanLine(this, spots, kit, !this.low, () => this.rnd());
      this.add(this.line.group);
    }

    // ---- the ribbon and the shears
    const strip = (len: number, dir: number): THREE.Mesh => this.prop((b) => {
      const n = 6;
      for (let i = 0; i < n; i++) b.box(dir * (i + 0.5) * (len / n), 0, 0, len / n + 0.004, 0.2, 0.035, i % 2 ? GOLD : 0xe8443a);
    });
    this.half = [this.add(strip(CUT - LEFT, 1)), this.add(strip(RIGHT - CUT, -1))];
    this.half[0].position.set(LEFT, HIGH, 0.5);
    this.half[1].position.set(RIGHT, HIGH, 0.5);
    for (const s of [1, -1]) {
      const m = this.prop((b) => {
        b.box(0.62, 0.05 * s, 0.03 * s, 1.24, 0.13, 0.05, 0xdfe5ec, { top: 0xffffff });
        b.box(1.28, 0.075 * s, 0.03 * s, 0.14, 0.07, 0.05, 0xdfe5ec);
        b.box(-0.2, -0.05 * s, 0.03 * s, 0.42, 0.13, 0.07, trim);
        // (The handle: a square ring in the club's colour.)
        b.box(-0.62, -0.03 * s, 0.03 * s, 0.5, 0.09, 0.1, kit.shirt);
        b.box(-0.62, -0.37 * s, 0.03 * s, 0.5, 0.09, 0.1, kit.shirt);
        b.box(-0.41, -0.2 * s, 0.03 * s, 0.09, 0.3, 0.1, kit.shirt);
        b.box(-0.83, -0.2 * s, 0.03 * s, 0.09, 0.3, 0.1, kit.shirt);
      });
      this.blades.push(m);
      this.shears.add(m);
    }
    this.shears.add(this.prop((b) => b.box(0, 0, 0.09, 0.13, 0.13, 0.05, GOLD)));
    this.shears.rotation.order = 'YXZ';
    this.add(this.shears);

    // ---- who came
    this.cap = this.cast(club.captain, club.strip).ready('happy', 'shout', 'shock');
    const suit = { shirt: 0x2e3446, shirt2: kit.shirt, pattern: 'sash' as const, shorts: 0x2e3446, socks: 0x2e3446, gk: 0x2e3446 };
    this.boss = this.cast(person('the-boss', { skin: 1, hair: 0, hairColor: 5, beard: 1, boots: 0x1c1c22 }), suit).ready('happy', 'shock', 'shout');
    this.boy = this.cast(person('ribbon-boy', { skin: 4, hair: 3, hairColor: 0, boots: 0xf6f4ec }), fanKit(kit, 0), false, 0.7).ready('happy', 'shock', 'shout');
    for (const p of club.squad.filter((q) => q.id !== club.captain.id && q.role !== 'GK').slice(0, this.low ? 0 : 2)) this.mates.push(this.cast(p, club.strip).ready('happy', 'shout'));
    this.fuse();
    const paper = [kit.shirt, trim, GOLD, GOLD_L, 0xffffff];
    this.bits([
      ...this.confetti(130, S.roar - 0.05, -3.6, 0.3, 1.6, 8, paper, 9), ...this.confetti(130, S.roar - 0.05, 3.6, 0.3, 1.6, 8, paper, 9), ...this.confetti(14, S.snip, CUT, HIGH, 0.5, 2.4, [0xe8443a, GOLD], 2.6),
    ]);
  }

  protected pose(t: number, dt: number): void {
    // ---- the lights, a third at a time; then the seats
    const lit = t < S.lights ? 0 : t < S.lights + 0.22 ? 0.34 : t < S.lights + 0.44 ? 0.67 : 1;
    const flick = t > S.lights ? 1 + 0.35 * ring(S.lights + (lit > 0.9 ? 0.44 : lit > 0.5 ? 0.22 : 0), t, 14, 12) : 1;
    for (const d of this.dim) d.m.color.copy(d.on).multiplyScalar(lerp(0.9, d.k, lit) * flick);
    this.sun.intensity = t < S.lights - 0.1 ? 1.5 : lerp(0.5, 2.3, lit) * flick;
    this.hemi.intensity = t < S.lights - 0.1 ? 0.95 : lerp(0.5, 1.15, lit);
    this.faceLight(t < S.lights - 0.1 ? 0.8 : lerp(0.35, 0.75, lit));
    this.glows.forEach((g, i) => { g.visible = lit > (i % 3) * 0.33 + 0.01; });
    const fill = smooth(S.fill, S.roar + 0.35, t);
    if (this.seats) this.seats.count = Math.max(1, Math.round(lerp(this.rows[0], this.rows[1], fill)));
    for (const o of this.late) o.visible = fill > 0.95;
    const hype = lerp(0.25, 1, smooth(S.roar - 0.2, S.roar + 0.1, t));
    this.ground.update(t, dt, hype);
    if (dt > 0 && !this.flashed && t > S.roar) {
      this.flashed = true;
      this.ground.stadium.flashBurst(this.look.calm ? 30 : 90);
    }
    if (this.line) {
      this.line.at(t, hype, 0, 0, 1.4, 3);
      this.line.group.visible = fill > 0.02;
      this.line.group.scale.y = lerp(0.05, 1, easeOut(S.fill, S.fill + 0.4, t));
    }
    // ---- the captain and the shears: open wide, a breath, and shut
    const c = this.cap;
    const open = 0.1 + 0.36 * smooth(S.open, S.open + 0.3, t) + 0.05 * Math.sin(t * 7) * smooth(S.open + 0.3, S.open + 0.4, t);
    const shut = easeIn(S.snip - 0.1, S.snip, t);
    const gape = lerp(open, 0.02, shut);
    const after = smooth(S.fall + 0.1, S.fall + 0.45, t);
    const party = smooth(S.roar - 0.25, S.roar, t);
    rest(this.a);
    arms(this.a, 1.2, 0.05, 0.36);
    lean(this.a, 0.1 + 0.16 * bump(S.snip - 0.15, 0.4, t));
    head(this.a, 0.12 + 0.1 * bump(S.snip - 0.15, 0.4, t));
    legs(this.a, 0.12, -0.18, 0.1);
    cheerPose(this.b, t, 0);
    arms(this.b, 2.75, 0.45);
    blend(c.p, this.a, this.b, party);
    c.put(0, -0.98 - 0.35 * after, 0, 0.22 * Math.abs(Math.sin(t * 8.5)) * party);
    c.face(t < S.snip ? null : 'shout');
    c.apply();
    // (In his two hands, the blades out in front of him either side of the ribbon; then flat over his head like a cup.)
    this.shears.position.set(0, lerp(HIGH, 1.98, party) + c.at.position.y, lerp(-0.12 + 0.1 * shut, c.at.position.z, party));
    this.shears.rotation.set(0, lerp(-Math.PI / 2, 0, party), lerp(0.02, 0.1 * Math.sin(t * 6), party));
    const snap = gape + 0.3 * party * Math.max(0, Math.sin(t * 12));
    this.blades[0].rotation.z = -snap;
    this.blades[1].rotation.z = snap;
    // ---- the ribbon: tight, cut, gone
    const drop = easeIn(S.snip, S.fall, t);
    this.half[0].rotation.z = -1.45 * drop;
    this.half[1].rotation.z = 1.45 * drop;
    const tug = 0.02 * Math.sin(t * 21) * (1 - shut);
    // ---- the two on the ends: leaning back on it, and then there is nothing to lean on
    for (const [m, s] of [[this.boss, -1], [this.boy, 1]] as const) {
      const down = easeIn(S.snip + 0.02, S.fall + 0.05, t);
      const sat = t > S.fall + 0.05;
      rest(this.a);
      tip(this.a, 0.3 + tug);
      arms(this.a, 1.75, 0, 0.12);
      legs(this.a, 0.55, 0.2, 0.1);
      head(this.a, 0.15);
      rest(this.b);
      tip(this.b, 0.28 + 0.3 * bump(S.fall, 0.35, t));
      legs(this.b, 1.35, 1.35, 0.22);
      hip(this.b, -0.3);
      arms(this.b, sat && t > S.roar - 0.2 ? 2.6 + 0.2 * Math.sin(t * 11) : lerp(1.6, 0.4, clamp01((t - S.fall) * 4)), 0.8);
      head(this.b, -0.05);
      blend(m.p, this.a, this.b, down);
      const x = (s < 0 ? LEFT : RIGHT) + s * (0.52 + 0.35 * down);
      m.put(x, 0.42, lerp(-s * 1.25, 0.12 * -s, smooth(S.fall + 0.3, S.fall + 0.6, t)));
      m.face(t < S.snip + 0.05 ? 'happy' : t < S.roar - 0.3 ? 'shock' : 'shout');
      m.apply();
    }
    this.mates.forEach((m, i) => {
      const x = i ? 1.5 : -1.5;
      idle(this.a, t, i);
      cheerPose(this.b, t, i + 1);
      blend(m.p, this.a, this.b, smooth(S.snip, S.snip + 0.2, t));
      m.put(x, -1.7, i ? -0.2 : 0.2, 0.2 * Math.abs(Math.sin(t * 8 + i)) * smooth(S.snip, S.snip + 0.2, t));
      m.face(t < S.snip ? 'happy' : 'shout');
      m.apply();
    });
    // ---- the cuts
    const wide = this.aspect > 1.9;
    if (t < S.lights - 0.1) {
      // (From the side of it: the blades open towards you, and the ribbon runs across them.)
      const k = smooth(0, S.snip, t);
      this.look3(lerp(3.2, 2.5, k), lerp(1.5, 1.3, k), lerp(6.3, 5.5, k), lerp(0.2, 0.3, k), 0.98, -0.1, wide ? 33 : 40);
      this.shake(t, S.fall, 0.03);
    } else {
      const { up, back } = this.at;
      const k = smooth(S.lights + 0.2, S.roar + 1.2, t);
      if (up <= 6.5) {
        // Up at the thing as its lights come on; then in on the people in front of it, their faces and the full stand behind
        // them in one picture. (They end up right of the middle: the plate has the left.)
        this.look3(lerp(1.2, -1.0, k), lerp(1.5, 1.05, k), lerp(back - 5.5, Math.min(7.2, back - 5), k), lerp(-0.4, -2.15, k), lerp(up * 0.86, Math.min(up * 0.6, 3.5), k), -7, wide ? 42 : 48);
      } else if (up === 12) {
        // (A mast: low at their feet, so the lamps at the top of it and the faces at the bottom are both in.)
        this.look3(lerp(0.9, -0.9, k), 0.95, lerp(8.6, 7.0, k), lerp(-0.4, -3.1, k), lerp(4.6, 4.1, k), -7, 50);
      } else this.look3(lerp(1.4, -1.3, k), lerp(1.5, 1.8, k), lerp(back - 5.5, back - 3.5, k), lerp(-0.4, -2.6, k), lerp(up * 0.86, up * 0.6, k), -7, wide ? 42 : 48);
      this.shake(t, S.roar, 0.05);
    }
  }

  override dispose(): void {
    this.ground.dispose();
    super.dispose();
  }
}
