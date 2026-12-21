import * as THREE from 'three';
import { bump, clamp01, easeIn, easeOut, lerp, ramp, ring, smooth } from '../../game/scenes/core';
import { FORFEIT as F } from '../../game/scenes/scripts';
import { HALF_W } from '../../sim/constants';
import { VU } from '../characters';
import {
  CREAM, INK, Man, SceneStage, arm, arms, bit, blend, booPose, despairPose, fanKit, fanLook, fitText, head, hip, idle, lean, legs, newPose, person, rest, stride, tip,
  type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { PITCH_Y } from '../stadium';
import { Mascot, mascotKind } from '../stadiumStyle';
import type { BoxBuilder } from '../voxel';
import type { TimeOfDay } from '../world';
import { SceneGround, type SceneClub } from './ground';
import { PARK_ROW } from './park';

/**
 * WALKED OFF: the referee waves it away; your own fans at the boards let you know, thumbs down, a scarf and a few paper
 * planes coming your way; a small boy's ice cream slides off its cone; and the captain, his shirt pulled over his
 * face, walks into a goalpost while the mascot sits with its head in its hands. Cross and funny, never nasty.
 */

/** The touchline in front of the main stand; the fans are behind the boards, 3.9 m further back. */
const LINE = -(HALF_W - 1.2);
const RAIL = -5.35;

type Job = 'boo' | 'thumb' | 'sign' | 'scarf' | 'plane' | 'despair';
const ROW: readonly { job: Job; x: number; back?: boolean }[] = [
  { job: 'boo', x: -3.45 }, { job: 'thumb', x: -2.25 }, { job: 'sign', x: -1.05 }, { job: 'scarf', x: 0.2 }, { job: 'boo', x: 1.35 }, { job: 'thumb', x: 2.55 }, { job: 'plane', x: 3.7 },
  { job: 'boo', x: -2.85, back: true }, { job: 'despair', x: -0.45, back: true }, { job: 'sign', x: 1.95, back: true }, { job: 'boo', x: 3.2, back: true },
];
const KID = { x: 9.5, z: -2.6 };
const POST = { x: -7.35, z: -1.1 };
const SULK = { x: -11.35, z: -2.5 };

export class ForfeitStage extends SceneStage {
  private readonly ground: SceneGround;
  private readonly ref: Man;
  private readonly fans: Man[] = [];
  private readonly kid: Man;
  private readonly cap: Man;
  private readonly hood: THREE.Mesh;
  private readonly grip: THREE.Mesh;
  private readonly scoop: THREE.Mesh;
  private readonly cone: THREE.Mesh;
  private readonly scarf: THREE.Mesh;
  private readonly planes: THREE.Mesh[] = [];
  private readonly post: THREE.Mesh;
  private readonly mascot: Mascot;
  private readonly a = newPose();
  private readonly b = newPose();

  constructor(club: SceneClub, time: TimeOfDay, look: StageLook) {
    super(look, time);
    this.ground = new SceneGround(this.scene, this.cam, club, look, { time, clear: { from: -4.6, to: 4.8, rows: 2 } });
    // (Behind the boards they stand on the first step; on a park pitch on the grass, the back ones on a bench.)
    if (this.ground.park) this.steps = [PARK_ROW.y - PITCH_Y, PARK_ROW.bench - PITCH_Y];
    this.moveTo(0, PITCH_Y, LINE, 0, 14);
    const kit = club.kit;
    const trim = this.ground.trim;
    const refKit = { shirt: 0x2a2b33, shirt2: 0xffd23a, pattern: 'sleeves' as const, shorts: 0x1c1c22, socks: 0x1c1c22, gk: 0x2a2b33 };
    this.ref = this.cast(person('forfeit-ref', { skin: 2, hair: 1, hairColor: 6, boots: 0x111118 }), refKit).ready('shout', 'angry');
    ROW.forEach((f, i) => {
      const m = this.cast(person(`fan-${i}`, fanLook(i + 1)), fanKit(kit, i)).ready('shout', 'angry', 'cry', 'sad');
      m.put(f.x, f.back ? RAIL - 1.05 : RAIL, 0, this.steps[f.back ? 1 : 0]);
      this.fans.push(m);
    });
    // The boy and his ice cream.
    this.kid = this.cast(person('ice-cream-boy', { skin: 1, hair: 6, hairColor: 4, boots: 0xf6f4ec }), fanKit(kit, 0), false, 0.72).ready('happy', 'shock', 'cry');
    this.kid.put(KID.x, KID.z, 0);
    // The captain, his own shirt up over his head: bare to the waist, the shirt a hood he is holding up.
    const skin = [0xf8dcc0, 0xf0c49c, 0xdca577, 0xb97b4c, 0x8c5634, 0x5c3721][club.captain.look.skin % 6];
    this.cap = this.cast({ ...club.captain, id: `${club.captain.id}-hooded`, number: -1 }, { ...fanKit(kit), shirt: skin, shirt2: skin, pattern: 'sash', shorts: kit.shorts, socks: kit.socks }).ready('shock', 'worry');
    this.hood = this.prop((b) => {
      const c = kit.shirt;
      // (From his chest to over his eyes; the hair sticks out of the top, and his own two hands have hold of the hem.)
      b.box(0, 9.3 * VU, 0, 10.4 * VU, 8.0 * VU, 9.7 * VU, c, { top: shade(c, 0.7) });
      b.box(0, 13.1 * VU, 0, 10.8 * VU, 0.9 * VU, 10.1 * VU, trim, { top: shade(trim, 0.7) });
      b.box(0, 5.05 * VU, 0, 6.0 * VU, 1.2 * VU, 9.0 * VU, shade(c, 0.86));
      b.box(5.3 * VU, 8.2 * VU, -2.2 * VU, 0.4 * VU, 1.6 * VU, 1.6 * VU, 0xffd23a);
    });
    this.grip = this.prop((b) => { for (const s of [-1, 1]) b.box(4.0 * VU, 12.2 * VU, s * 5.4 * VU, 2.4 * VU, 2.2 * VU, 1.7 * VU, skin); });
    this.cap.rig.torso.add(this.hood, this.grip);
    this.fuse();

    // What they hold: foam hands thumbs down, signs that say it.
    ROW.forEach((f, i) => {
      if (f.job === 'thumb') {
        const o = this.add(this.prop((b) => foamHand(b, 0xffd23a)));
        this.thumbs.push({ o, fan: i });
      }
      if (f.job === 'sign') {
        const pole = this.prop((b) => b.box(0, 0.35, 0, 0.05, 0.8, 0.05, 0x8a5a36));
        const card = this.picture(1.15, 0.72, 160, (g, w, h) => {
          g.fillStyle = '#fbfbf4';
          g.fillRect(0, 0, w, h);
          g.strokeStyle = '#26262e';
          g.lineWidth = 10;
          g.strokeRect(5, 5, w - 10, h - 10);
          fitText(g, f.back ? 'OH NO' : 'BOO!', w / 2, h / 2, w * 0.8, h * 0.62, f.back ? 0x26262e : 0xe8443a);
        });
        card.position.set(0, 0.95, 0.04);
        card.name = 'card';
        pole.add(card);
        pole.name = 'sign';
        this.add(pole);
        this.signs.push({ pole, fan: i });
      }
    });
    this.scarf = this.add(this.prop((b) => {
      for (let i = 0; i < 7; i++) b.box((i - 3) * 0.24, Math.sin(i * 1.4) * 0.05, 0, 0.25, 0.26, 0.06, i % 2 ? CREAM : kit.shirt);
    }));
    for (let i = 0; i < (this.low ? 4 : 7); i++) {
      this.planes.push(this.add(this.prop((b) => {
        // A paper dart, its nose at +x.
        b.box(0, 0, 0, 0.5, 0.03, 0.07, 0xffffff);
        b.box(-0.08, 0.04, 0.1, 0.34, 0.025, 0.16, 0xf0f3f6);
        b.box(-0.08, 0.04, -0.1, 0.34, 0.025, 0.16, 0xf0f3f6);
        b.box(-0.2, -0.05, 0, 0.12, 0.09, 0.03, 0xd8dee4);
      })));
    }
    this.cone = this.prop((b) => {
      b.box(0, 0.02, 0, 0.1, 0.12, 0.1, 0xd99a4e);
      b.box(0, 0.13, 0, 0.16, 0.12, 0.16, 0xe8b066);
      b.box(0, 0.24, 0, 0.23, 0.11, 0.23, 0xf0bd78, { top: 0x9a6a3c });
    });
    this.kid.hold(this.cone);
    this.cone.rotation.z = 0;
    this.scoop = this.add(this.prop((b) => {
      b.box(0, 0.1, 0, 0.25, 0.2, 0.25, 0xff8ab8, { top: 0xffa9cb });
      b.box(0, 0.24, 0, 0.17, 0.1, 0.17, 0xff9cc4, { top: 0xffc0da });
      b.box(0, 0.33, 0, 0.08, 0.08, 0.08, 0xe8443a);
    }));
    // The goalpost he does not see: a training goal parked by the line.
    this.post = this.add(this.prop((b) => {
      b.box(0, 1.22, 0, 0.13, 2.44, 0.13, 0xffffff);
      b.box(2.3, 2.38, 0, 4.7, 0.13, 0.13, 0xffffff);
      b.box(4.6, 1.22, 0, 0.13, 2.44, 0.13, 0xffffff);
      b.box(2.3, 0.05, -1.3, 4.7, 0.1, 0.1, 0xdfe3e8);
      for (const x of [0, 4.6]) b.box(x, 0.05, -0.65, 0.1, 0.1, 1.3, 0xdfe3e8);
    }));
    this.post.position.set(POST.x, 0, POST.z);
    const M = this.mascot = new Mascot(club.decor?.slots.mascot ? mascotKind(club.decor.slots.mascot) : 'bear', kit.shirt, trim, SULK.x, SULK.z, -Math.PI / 2 + 0.55);
    this.add(M.group);
    this.own({ dispose: () => M.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()) });
    // Torn paper over the fans, the splat, dust off the post.
    this.bits([
      ...this.confetti(60, F.fans - 0.2, -1.5, 2.6, RAIL + 0.8, 9, [0xffffff, CREAM, kit.shirt], 3.4),
      ...this.confetti(50, F.fans + 0.4, 2, 2.6, RAIL + 0.8, 9, [0xffffff, CREAM, kit.shirt], 3.4),
      ...Array.from({ length: 16 }, () => bit({
        t0: F.splat, life: 2, x: KID.x + 0.33, y: 0.04, z: KID.z + 0.42, vx: (this.rnd() - 0.5) * 2.2, vy: 1 + this.rnd() * 1.4, vz: (this.rnd() - 0.3) * 2, size: 0.05 + this.rnd() * 0.06, color: 0xff9cc4, floor: 0.03, stay: true,
      })),
    ]);
  }

  private steps: readonly [number, number] = [0.12, 0.42];
  private readonly signs: { pole: THREE.Mesh; fan: number }[] = [];
  private readonly thumbs: { o: THREE.Mesh; fan: number }[] = [];

  protected pose(t: number, dt: number): void {
    const st = this.ground.stadium;
    // Everyone behind them has their hands on their heads.
    st.crowdMiss(0);
    this.ground.update(t, dt, 0.34);
    // ---- the referee: a blast, then both arms scissoring over his head: that's it, off
    const r = this.ref;
    r.put(0, -0.6, 0);
    idle(this.a, t);
    arm(this.a, true, 2.25, 0, 0.52);
    head(this.a, -0.05);
    rest(this.b);
    const w = Math.sin((t - F.wave) * 9.5);
    arms(this.b, 2.5, 0.62 + 0.5 * w);
    legs(this.b, 0, 0, 0.12);
    head(this.b, -0.05, 0, 0.09 * w);
    hip(this.b, 0.03 * Math.abs(w));
    blend(r.p, this.a, this.b, smooth(F.wave, F.wave + 0.16, t));
    r.face(t < F.wave ? null : 'shout');
    r.at.visible = t < F.fans;
    r.apply();
    // ---- the fans
    const mad = smooth(F.fans - 0.25, F.fans, t);
    this.fans.forEach((m, i) => {
      const job = ROW[i].job;
      const y0 = this.steps[ROW[i].back ? 1 : 0];
      if (job === 'boo') booPose(m.p, t, i);
      else if (job === 'thumb') {
        // (Both hands up under the big foam one, jabbing it down.)
        rest(m.p);
        arms(m.p, 2.85, 0.35);
        head(m.p, -0.05, 0, 0.12 * Math.sin(t * 6.4 + i * 4));
      }
      else if (job === 'despair') despairPose(m.p, t, i);
      else if (job === 'sign') {
        const up = Math.sin(t * 8 + i);
        rest(m.p);
        arms(m.p, 2.75 + 0.1 * up, 0, 0.32);
        hip(m.p, 0.05 * Math.max(0, up));
      } else {
        // A big throw: wind up, let go, and shake a fist after it.
        const at = job === 'scarf' ? F.throwAt : F.throwAt + 0.12;
        const wind = smooth(at - 0.45, at - 0.12, t);
        const let_ = easeOut(at - 0.12, at + 0.08, t);
        rest(m.p);
        arm(m.p, true, lerp(lerp(1.2, 3.5, wind), 1.15, let_) + (t > at + 0.3 ? 0.3 * Math.sin(t * 15) : 0), 0.15);
        arm(m.p, false, 0.9 * wind * (1 - let_), 0.4);
        lean(m.p, lerp(-0.25 * wind, 0.4, let_));
      }
      m.at.position.y = y0 + 0.13 * Math.abs(Math.sin(t * 8.5 + i * 1.3)) * mad * (job === 'despair' ? 0 : 1);
      m.face(job === 'despair' ? 'cry' : job === 'thumb' ? 'angry' : 'shout');
      m.apply();
    });
    for (const s of this.signs) {
      const m = this.fans[s.fan];
      const up = Math.sin(t * 8 + s.fan);
      s.pole.position.set(m.at.position.x, m.at.position.y + 1.72 + 0.06 * up, m.at.position.z + 0.12);
      s.pole.rotation.set(0, 0, 0.09 * Math.sin(t * 6 + s.fan * 2));
    }
    // (The foam hands: palm to you, the thumb down, jabbing.)
    for (const h of this.thumbs) {
      const m = this.fans[h.fan];
      const j = Math.max(0, Math.sin(t * 6.4 + h.fan * 4));
      h.o.position.set(m.at.position.x, m.at.position.y + 2.42 - 0.24 * j, m.at.position.z + 0.1);
      h.o.rotation.set(0, 0, 0.12 * Math.sin(t * 6.4 + h.fan * 4 + 1));
    }
    // The scarf comes at the lens, turning over; the darts wobble out in all directions.
    const sc = t - F.throwAt;
    this.scarf.visible = sc > 0 && sc < 1.3;
    if (this.scarf.visible) {
      this.scarf.position.set(0.2 - 0.55 * sc, 2.1 + 3.4 * sc - 4.4 * sc * sc, RAIL + 0.4 + 5.4 * sc);
      this.scarf.rotation.set(sc * 5, sc * 3, sc * 7);
    }
    this.planes.forEach((p, i) => {
      const s = t - F.throwAt - 0.1 + i * 0.13;
      const last = i === 0;
      p.visible = s > 0 && s < (last ? 9 : 2.4);
      if (!p.visible) return;
      const dir = [0.1, -0.55, 0.45, -0.2, 0.7, -0.8, 0.25][i];
      p.position.set([3.6, -3, 1.4, -1, 2.6, 0.4, -2.2][i] + dir * 3.2 * s, 2.3 + 1.5 * s - 0.85 * s * s + 0.12 * Math.sin(s * 7 + i), RAIL + 0.5 + 3.1 * s);
      p.rotation.set(0.35 * Math.sin(s * 6 + i), -Math.PI / 2 + dir * 0.8, -0.35 + 0.35 * s);
    });
    // ---- the boy: a lick coming, the scoop slides, and it is gone
    const k = this.kid;
    const off = smooth(F.drop - 0.3, F.drop, t);
    const gone = smooth(F.splat + 0.05, F.splat + 0.25, t);
    rest(k.p);
    arm(k.p, true, lerp(1.5, 1.35, off), 0, -0.25 * (1 - gone));
    arm(k.p, false, 0.3 + 1.7 * gone, 0.3 * (1 - gone), 0.35 * gone);
    head(k.p, lerp(0.05, 0.48, gone) * (1 - smooth(F.splat + 0.42, F.splat + 0.55, t)), lerp(-0.2, -0.1, gone));
    p24(k.p, t);
    k.face(t < F.drop - 0.05 ? 'happy' : t < F.splat + 0.42 ? 'shock' : 'cry');
    k.apply();
    // (The cone stays level in his fist; the scoop sits on it until it goes.)
    k.at.updateMatrixWorld(true);
    this.cone.rotation.z = -k.p[17] + Math.PI * 2;
    this.cone.updateWorldMatrix(true, false);
    const top = this.kv.set(0, 0.29, 0);
    this.cone.localToWorld(top);
    this.root.worldToLocal(top);
    const fall = easeIn(F.drop, F.splat, t);
    const tilt = off * 0.5;
    this.scoop.position.set(top.x + 0.05 * off + 0.12 * fall, lerp(top.y - 0.03 - 0.03 * off, 0.02, fall), top.z + 0.2 * fall);
    this.scoop.rotation.set(0.3 * off, 0, -tilt - fall * 1.6);
    const flat = smooth(F.splat - 0.02, F.splat + 0.05, t);
    this.scoop.scale.set(1 + 0.7 * flat, 1 - 0.55 * flat, 1 + 0.7 * flat);
    if (flat > 0.5) this.scoop.rotation.set(0, 0, 0);
    // ---- the captain under his shirt, and the post
    const c = this.cap;
    const go = ramp(F.walk - 1.2, F.bonk, t);
    const hit = t > F.bonk;
    const x = lerp(POST.x - 3.6, POST.x - 0.5, go);
    stride(c.p, t * 1.25, 0.3);
    arms(c.p, 2.3, 0.12);
    lean(c.p, 0.2);
    if (hit) {
      // Bonk: stopped dead, a wobble, and down on his backside.
      const d = smooth(F.bonk + 0.16, F.bonk + 0.42, t);
      rest(this.b);
      tip(this.b, 0.32 * d + 0.25 * ring(F.bonk, t, 5, 5));
      legs(this.b, 1.4 * d, 1.4 * d, 0.15 * d);
      hip(this.b, -0.3 * d);
      arms(this.b, lerp(2.6, 0.6, d), 0.3 + 0.8 * d);
      head(this.b, -0.05, 0, 0.16 * Math.sin((t - F.bonk) * 9) * d);
      c.p.set(this.b);
    }
    // (And down comes the shirt: so that is who it was. He looks round at us, very red.)
    const bare = smooth(F.bonk + 0.08, F.bonk + 0.3, t);
    this.hood.position.y = -7.0 * VU * bare;
    this.hood.scale.set(lerp(1, 0.66, bare), lerp(1, 0.8, bare), lerp(1, 0.94, bare));
    this.grip.visible = !hit;
    c.face(!hit ? null : t < F.bonk + 0.42 ? 'shock' : 'worry');
    c.put(x - (hit ? 0.35 * easeOut(F.bonk, F.bonk + 0.3, t) : 0), POST.z + 0.1, lerp(Math.PI / 2, 0.12, smooth(F.bonk + 0.12, F.bonk + 0.42, t)));
    c.apply();
    this.post.rotation.z = 0.05 * ring(F.bonk, t, 9, 4);
    // ---- the mascot, sat on the grass with its head in its hands
    const j = this.mascot.joints;
    const sob = Math.sin(t * 6) * 0.03;
    j.rig.position.y = -0.52;
    j.legL.rotation.set(0.25, 0, 1.45);
    j.legR.rotation.set(-0.25, 0, 1.45);
    j.torso.rotation.set(0, 0, -0.24 + sob);
    j.head.rotation.set(0.05 * Math.sin(t * 1.7), 0.14 * Math.sin(t * 1.3), -0.34 + sob * 2);
    j.armL.rotation.set(-0.12, -0.55, 2.2);
    j.armR.rotation.set(0.12, 0.55, 2.2);

    // ---- the cuts
    if (t < F.fans - 0.03) {
      const z = smooth(0, F.fans, t);
      this.look3(0.55, 0.72, 4.3 - 0.5 * z, 0.3, 1.32, -0.6, 32);
      this.shake(t, F.whistle, 0.02);
    } else if (t < F.kid) {
      const z = ramp(F.fans, F.kid, t);
      this.look3(lerp(-0.5, 0.35, z), 1.5, lerp(1.2, 0.5, z), lerp(-0.2, 0.3, z), 1.72, RAIL, 34);
      this.shake(t, F.fans, 0.03);
    } else if (t < F.walk) {
      const z = smooth(F.kid, F.walk, t);
      this.look3(KID.x - 0.1, 0.95, KID.z + 3.5 - 0.35 * z, KID.x - 0.28, 0.64, KID.z, 28);
    } else {
      const z = smooth(F.walk, F.bonk, t);
      const w = this.aspect > 1.9 ? 32 : 40;
      this.look3(POST.x - 1.0 + 0.35 * z, 1.1, POST.z + 6.7 - 0.6 * z, POST.x - 1.25 + 0.35 * z, 1.12, POST.z, w);
      this.shake(t, F.bonk, 0.06);
    }
    void clamp01; void bump; void INK;
  }

  private readonly kv = new THREE.Vector3();

  override dispose(): void {
    this.ground.dispose();
    super.dispose();
  }
}

function p24(p: Float32Array, t: number): void {
  p[24] = 1 + Math.sin(t * 2.6) * 0.012;
}

/** A big foam hand, flat to the lens, its fist at the origin and its thumb straight down. */
function foamHand(b: BoxBuilder, c: number): void {
  const d = shade(c, 0.78);
  b.box(0, 0.06, 0, 0.62, 0.44, 0.2, c, { top: shade(c, 1.1) });
  for (let i = 0; i < 3; i++) b.box(-0.05, -0.02 + i * 0.13 - 0.03, 0.105, 0.42, 0.03, 0.02, d);
  b.box(-0.2, -0.38, 0, 0.24, 0.5, 0.2, c, { top: d });
  b.box(-0.2, -0.66, 0, 0.18, 0.08, 0.17, c);
  b.box(-0.2, -0.17, 0.105, 0.24, 0.03, 0.02, d);
  b.box(0.38, 0.06, 0, 0.16, 0.36, 0.24, CREAM);
}
