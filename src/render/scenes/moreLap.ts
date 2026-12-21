import * as THREE from 'three';
import { bump, easeOut, lerp, ramp, smooth } from '../../game/scenes/core';
import { LAP as L } from '../../game/scenes/more';
import { HALF_W } from '../../sim/constants';
import {
  GOLD, GOLD_L, Man, arm, arms, blend, cheerPose, clapPose, fanKit, fanLook, fitText, head, inkOn, lean, legs, newPose, person, rest, stride, tip, wavePose, type StageLook,
} from '../sceneStage';
import { trimColour } from '../unveilStage';
import { PITCH_Y } from '../stadium';
import { SceneGround, type SceneClub } from './ground';
import { MoreStage, hex, teamOf, type Lamps } from './moreKit';
import { crestOnto } from './paint';

/**
 * THE LAP OF HONOUR: night, your own ground, and every phone in it lit up like a star. The captain goes by on two
 * pairs of shoulders with a scarf over his head; and behind him comes the kit man with a flag the size of the penalty
 * box, which is a very good idea until the wind gets up.
 */

const LINE = -(HALF_W - 2.4);
const NIGHT: Lamps = { sky: 0x0e1638, fog: 0x0b1030, near: 160, far: 480, hemiSky: 0x8a9ce0, hemiGround: 0x2e4a38, hemi: 1.15, sun: 0xfff2dc, sunI: 2.3, fill: 0.7, face: 0.85 };
const PACE = 1.35;
const FLAG = { w: 4.3, h: 2.5, pole: 4.0 };

export class LapStage extends MoreStage {
  private readonly ground: SceneGround;
  private readonly cap: Man;
  private readonly under: Man[] = [];
  private readonly mates: { m: Man; dx: number; z: number }[] = [];
  private readonly flagMan: Man;
  private readonly fans: { m: Man; x: number }[] = [];
  private readonly flag = new THREE.Group();
  private readonly cloth: THREE.Mesh;
  private readonly rest_: Float32Array;
  private readonly scarf: THREE.Mesh;
  private readonly phones: THREE.InstancedMesh;
  private readonly spots: { x: number; y: number; z: number; p: number }[] = [];
  private readonly o = new THREE.Object3D();
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'night');
    this.ground = new SceneGround(this.scene, this.cam, club, look, { time: 'night', crowd: 1, clear: { from: -3.4, to: 8.6, rows: 1 } });
    this.moveTo(0, PITCH_Y, LINE, 0, 8);
    const kit = club.kit;
    const c1 = kit.shirt;
    const trim = trimColour(kit);
    // ---- the phones: a light in every other hand, all along the stand behind them
    const st = this.ground.stadium;
    const stand = st.decorAnchors();
    const f = stand.far;
    const rows: { d: number; h: number }[] = [];
    if (f) {
      for (let i = 0; i < f.t1; i++) rows.push({ d: i * stand.stepD, h: 0.9 + i * stand.stepH });
      for (let j = 0; j < f.t2; j++) rows.push({ d: f.t1 * stand.stepD + 1.7 + j * stand.stepD * 1.05, h: 0.9 + f.t1 * stand.stepH + 2.4 + j * stand.stepH * 1.25 });
    }
    const many = Math.max(1, Math.ceil(rows.length / 9));
    rows.forEach(({ d, h }, r) => {
      if (r % many) return;
      for (let i = 0; i < (this.low ? 22 : 44); i++) {
        const x = -26 + i * (this.low ? 2.6 : 1.3) + this.rnd() * 0.7;
        if (f && Math.abs(x) < f.span - 0.5) this.spots.push({ x, y: h + 1.5 + this.rnd() * 0.3 - PITCH_Y, z: -stand.standZ - d - LINE + 0.35, p: this.rnd() * 6.28 });
      }
    });
    // (On a park pitch: the few dozen at the rail, and every one of them has a phone.)
    this.ground.park?.heads.forEach(({ x, y, z }, i) => this.spots.push({ x: x + (i % 2 ? 0.34 : -0.34), y: y + 0.24 - PITCH_Y, z: z - LINE + 0.2, p: this.rnd() * 6.28 }));
    this.phones = new THREE.InstancedMesh(this.own(new THREE.BoxGeometry(0.13, 0.2, 0.05)), this.own(new THREE.MeshBasicMaterial({ color: 0xf4f8ff, fog: false })), Math.max(1, this.spots.length));
    this.phones.frustumCulled = false;
    this.own(this.phones);
    this.add(this.phones);

    // ---- the flag: the club's colours, its crest, and a pole like a mast
    this.cloth = this.picture(FLAG.w, FLAG.h, 90, (g, w, h) => {
      g.fillStyle = hex(c1);
      g.fillRect(0, 0, w, h);
      g.fillStyle = hex(trim);
      g.fillRect(0, h * 0.1, w, h * 0.09);
      g.fillRect(0, h * 0.81, w, h * 0.09);
      crestOnto(g, club.crest, w * 0.05, h * 0.2, w * 0.38, h * 0.6);
      fitText(g, club.name.toUpperCase(), w * 0.7, h * 0.5, w * 0.5, h * 0.24, inkOn(c1));
    });
    const geo = this.own(new THREE.PlaneGeometry(FLAG.w, FLAG.h, 16, 4));
    geo.translate(-FLAG.w / 2, 0, 0);
    this.cloth.geometry = geo;
    this.rest_ = (geo.attributes.position.array as Float32Array).slice();
    this.cloth.position.set(-0.06, FLAG.pole - FLAG.h / 2 - 0.1, 0);
    this.cloth.castShadow = !this.low;
    this.flag.add(this.cloth, this.prop((b) => { b.box(0, FLAG.pole / 2, 0, 0.09, FLAG.pole, 0.09, 0xd8b06a); b.box(0, FLAG.pole + 0.08, 0, 0.2, 0.2, 0.2, GOLD, { top: GOLD_L }); }));
    this.add(this.flag);

    // ---- the captain, the two under him, three dancing along, and the kit man
    const team = teamOf(club, 6);
    this.cap = this.cast(club.captain, club.strip, club.captain.role === 'GK').ready('joy', 'happy');
    const rest_ = team.filter((p) => p.id !== club.captain.id);
    rest_.slice(0, 2).forEach((p) => this.under.push(this.cast(p, club.strip, p.role === 'GK').ready('happy', 'joy')));
    rest_.slice(2, this.low ? 4 : 5).forEach((p, i) => this.mates.push({ m: this.cast(p, club.strip, p.role === 'GK').ready('joy', 'happy', 'shock'), dx: [-1.75, 1.7, 2.75][i], z: [0.75, -1.05, -0.5][i] }));
    const coat = { shirt: 0x9a7b52, shirt2: 0x9a7b52, pattern: 'plain' as const, shorts: 0x9a7b52, socks: 0x4a4d58, gk: 0x9a7b52 };
    this.flagMan = this.cast(person('kit-man', { skin: 1, hair: 5, hairColor: 5, beard: 1, boots: 0x3a2c20 }), coat, false, 0.88).ready('happy', 'shock', 'joy');
    const V = 0.075;
    this.wear(this.flagMan, 'head', (b) => {
      b.box(0.2 * V, 9.4 * V, 0, 10 * V, 1.6 * V, 10 * V, 0x6b6f58, { top: 0x7d8268 });
      b.box(5.2 * V, 8.9 * V, 0, 2.6 * V, 0.8 * V, 7.6 * V, 0x5b5f4a);
      b.box(4.9 * V, 2.9 * V, 0, 0.7 * V, 1 * V, 4.4 * V, 0xf2efe6);
    });
    for (let i = 0; i < (this.low ? 5 : 9); i++) this.fans.push({ m: this.cast(person(`lap-fan-${i}`, fanLook(i + 1)), fanKit(kit, i)).ready('joy', 'happy'), x: -4.4 + i * (this.low ? 2.1 : 1.35) });
    this.fuse();
    this.scarf = this.add(this.prop((b) => { for (let i = 0; i < 9; i++) b.box((i - 4) * 0.15, 0.035 * Math.sin(i * 0.8), 0, 0.152, 0.2, 0.06, i % 2 ? trim : c1); for (const s of [-1, 1]) b.box(s * 0.7, -0.03, 0, 0.05, 0.14, 0.05, trim); }));
    const paper = [c1, trim, GOLD, 0xffffff];
    this.bits([...this.confetti(90, 0.0, 1.2, 4.4, -0.6, 9, paper, 2.5), ...this.confetti(90, 1.2, 3.6, 4.4, -0.6, 9, paper, 2.5), ...this.confetti(90, 2.6, 1.6, 4.6, -0.6, 10, paper, 2.5), ...this.confetti(70, 4.2, 2.6, 4.6, -0.6, 10, paper, 2.5)]);
  }

  protected pose(t: number, dt: number): void {
    const { a, b, v, v2 } = this;
    this.lamps(NIGHT);
    this.ground.update(t, dt, 0.95);
    // (Round he comes; then the noise behind him stops them, and they turn to see what it is.)
    const halt = L.gust + 0.1;
    const go = PACE * (Math.min(t, halt) + 0.3 * easeOut(halt, halt + 0.9, t));
    const on = 1 - smooth(halt, halt + 0.7, t);
    const step = Math.min(t, halt) * 1.5 + 0.45 * easeOut(halt, halt + 0.9, t);

    // ---- the phones: every light swaying to the same song
    this.spots.forEach((s, i) => {
      const w = Math.sin(t * 2.1 + s.x * 0.05);
      this.o.position.set(s.x + 0.22 * w, s.y + 0.05 * Math.cos(t * 4.2 + s.p), s.z);
      this.o.rotation.set(0, 0, -0.35 * w);
      this.o.scale.setScalar((Math.sin(t * 1.7 + s.p) > -0.86 ? 1 : 0.2) * (i % 9 === 0 ? 1.5 : 1));
      this.o.updateMatrix();
      this.phones.setMatrixAt(i, this.o.matrix);
    });
    this.phones.instanceMatrix.needsUpdate = true;

    // ---- the two underneath, in step, one arm each up round his legs
    const bob = 0.05 * Math.abs(Math.cos(step * Math.PI * 2));
    const face = lerp(lerp(Math.PI / 2 - 0.55, 0.5, smooth(L.wide - 0.3, L.wide + 0.6, t)), -0.42, smooth(L.off - 0.15, L.off + 0.45, t));
    const fx = Math.sin(face), fz = Math.cos(face);
    this.under.forEach((m, i) => {
      const s = i ? 1 : -1;
      stride(a, step, 0.28 * on);
      if (on < 1) { a[20] *= on; a[23] *= on; }
      arm(a, s < 0, 2.55, 0.12, 0.1);
      arm(a, s > 0, 0.9 + 0.2 * Math.sin(t * 9), 0.5);
      lean(a, 0.04);
      head(a, -0.05, 0.06 * Math.sin(t * 4 + i));
      m.p.set(a);
      // (Side by side across the way they are going.)
      m.put(go + s * 0.56 * fz, -s * 0.56 * fx, face);
      m.face(i ? 'happy' : 'joy');
      m.p[1] += 0.05 * Math.abs(Math.sin(t * 7)) * (1 - on);
      m.apply();
    });
    // ---- the captain up top: a scarf over his head, side to side
    const c = this.cap;
    const sway = Math.sin(t * 5.2);
    rest(a);
    legs(a, 1.02, 1.02, -0.02);
    arms(a, 2.45, 0.72 + 0.05 * sway);
    lean(a, 0.02);
    a[6] = 0.12 * sway;
    head(a, -0.1, 0.12 * Math.sin(t * 2.6), 0.08 * sway);
    // (What a sight: he has to laugh, rocking up there, his heels going.)
    const laugh = smooth(L.grab, L.grab + 0.4, t);
    a[8] += (0.1 + 0.07 * Math.sin(t * 15)) * laugh;
    a[20] += 0.2 * Math.sin(t * 13) * laugh;
    a[23] -= 0.2 * Math.sin(t * 13) * laugh;
    c.p.set(a);
    c.put(go - 0.06 * fx, -0.06 * fz, face, 0.98 + bob + 0.04 * Math.abs(sway));
    c.face('joy');
    c.apply();
    this.hand(c, false, v);
    this.hand(c, true, v2);
    // (Well up over his hair as he rocks back: never across his eyes.)
    this.scarf.position.set((v.x + v2.x) / 2, (v.y + v2.y) / 2 + 0.42 + 0.16 * laugh, (v.z + v2.z) / 2 - 0.1 * laugh);
    this.scarf.rotation.set(0, Math.atan2(-(v.z - v2.z), v.x - v2.x), Math.atan2(v.y - v2.y, Math.hypot(v.x - v2.x, v.z - v2.z)));

    // ---- the ones dancing along beside them; two of them go for his ankles
    const lift = smooth(L.off, L.grab - 0.1, t) * (1 - smooth(L.pull, L.pull + 0.8, t) * 0.55);
    const gust = smooth(L.gust - 0.1, L.gust + 0.4, t);
    // (The wind stops him where he is; the captain goes on without him.)
    const fmx = PACE * (Math.min(t, L.gust) + 0.4 * easeOut(L.gust, L.gust + 0.8, t)) - lerp(5.2, 3.1, smooth(0.8, L.gust, t)), fmz = 0.75;
    this.mates.forEach(({ m, dx, z }, i) => {
      const grab = i === 0 ? smooth(L.off + 0.25, L.grab, t) : i === 1 ? smooth(L.grab - 0.1, L.pull, t) : 0;
      let x = go + (i === 2 ? lerp(1.5, dx, on) : dx), y = 0.24 * Math.abs(Math.sin(t * 6.2 + i * 1.4)), f = face - 0.15 * i;
      if (i % 2) clapPose(a, t, i, 12); else cheerPose(a, t, i);
      stride(b, step + i * 0.3, 0.3);
      a[20] = b[20] * on;
      a[23] = b[23] * on;
      let zz = i === 2 ? lerp(-1.15, z, on) : z;
      if (grab > 0) {
        // The first jumps for his boots, and goes up as well. The second gets hold of the first, and digs his heels in.
        const ky = 1.95 * lift + 0.1 * Math.sin(t * 5) * lift;
        rest(b);
        if (i === 0) {
          const kick = Math.sin(t * 17);
          // (By one boot, with both hands, swung out to the side: you can see all of both of them.)
          arms(b, 2.7, 0.35, 0);
          legs(b, 0.4 + 0.45 * kick * lift, 0.4 - 0.45 * kick * lift, 0.12);
          head(b, -0.12, 0.1);
          tip(b, 0, 0.42 + 0.12 * Math.sin(t * 4.2));
          x = lerp(x, fmx + 0.72, grab);
          zz = lerp(z, fmz + 0.12, grab);
          y = lerp(0.6 * bump(L.off + 0.4, 0.5, t), Math.max(0, ky - 1.2), smooth(L.off + 0.55, L.grab, t));
          f = lerp(f, 0.2, grab);
        } else {
          arms(b, 1.5, 0.12, 0.05);
          lean(b, -0.42);
          legs(b, 0.62, 0.42, 0.14);
          head(b, 0.05, 0);
          x = lerp(x, fmx + 1.78, grab);
          zz = lerp(z, fmz + 0.1, grab);
          y = 0.02 * Math.abs(Math.sin(t * 21));
          f = lerp(f, -Math.PI / 2 + 0.5, grab);
        }
        blend(a, a, b, grab);
      }
      m.p.set(a);
      m.put(x, zz, f, y);
      m.face(grab > 0.4 && t < L.pull + 0.3 ? 'shock' : i % 2 ? 'happy' : 'joy');
      m.apply();
    });

    // ---- the kit man and the flag: wrestling with it, winning, and then not
    const k = this.flagMan;
    const kick = Math.sin(t * 19);
    stride(a, step * 1.15, 0.4);
    arms(a, 1.6, 0.02, 0.42);
    lean(a, -0.16);
    head(a, -0.06, 0.3 * Math.sin(t * 3));
    if (lift > 0.02 || t > L.gust) {
      rest(b);
      arms(b, 2.75, 0.05, 0.36);
      legs(b, 0.35 + 0.55 * kick * lift, 0.35 - 0.55 * kick * lift, 0.12);
      head(b, 0.1, 0);
      blend(a, a, b, smooth(L.off - 0.12, L.off + 0.12, t));
      // (Heels dug in, sliding, just before he goes.)
      if (t < L.off + 0.05) { a[20] = lerp(a[20], 0.7, gust); a[23] = lerp(a[23], 0.55, gust); a[8] = lerp(a[8], 0.5, gust); }
    }
    k.p.set(a);
    const ky = 1.95 * lift + 0.1 * Math.sin(t * 5) * lift;
    k.put(fmx, fmz, lerp(face, 0.25, smooth(L.off, L.off + 0.3, t)), ky);
    k.face(t < L.gust + 0.05 ? 'happy' : t < L.pull + 0.5 ? 'shock' : 'joy');
    k.apply();
    this.hands(k, v);
    const wave = Math.sin(t * 2.5) * 0.22 * (1 - gust);
    this.flag.position.set(v.x + 0.05, v.y - lerp(0.75, 0.55, gust), v.z + 0.06);
    // The pole leans back over his shoulder, then the wind has it.
    this.flag.rotation.set(0.05 * Math.sin(t * 1.9), -0.18, lerp(0.12 + wave, 0.62 + 0.05 * Math.sin(t * 9), gust) - 0.12 * lift);
    // The cloth: a wave running out along it, quicker and flatter in the gust.
    const pos = this.cloth.geometry.attributes.position as THREE.BufferAttribute;
    const nor = this.cloth.geometry.attributes.normal as THREE.BufferAttribute;
    const speed = 1;
    const ph = t * 6.2 * speed + 4 * smooth(L.gust, L.gust + 1.5, t);
    for (let i = 0; i < pos.count; i++) {
      const x = this.rest_[i * 3], y = this.rest_[i * 3 + 1];
      const u = -x / FLAG.w;
      const amp = lerp(0.44, 0.24, gust) * u;
      const arg = u * 7.2 - ph + y * 0.5;
      pos.setXYZ(i, x * lerp(0.93, 0.99, gust), y - lerp(0.5, 0.05, gust) * u * u + 0.09 * Math.sin(arg * 0.7) * u, amp * Math.sin(arg));
      const dz = (amp * Math.cos(arg) * 7.2) / FLAG.w;
      const l = Math.hypot(1, dz);
      nor.setXYZ(i, -dz / l, 0, 1 / l);
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;

    // ---- the fans at the boards
    this.fans.forEach(({ m, x }, i) => {
      if (i % 3 === 0) wavePose(m.p, t + i, i % 2 === 0); else if (i % 3 === 1) cheerPose(m.p, t, i); else clapPose(m.p, t, i, 12);
      m.put(x + 1.5, -6.6, 0.25 * Math.sign(go - x - 1.5), 0.1 + 0.16 * Math.abs(Math.sin(t * 7 + i * 1.3)));
      m.face(i % 2 ? 'joy' : 'happy');
      m.apply();
    });

    // ---- the lens: backing away in front of them; then out wide enough for the flag
    const wide = this.aspect > 1.9;
    const w = smooth(L.wide - 0.35, L.wide + 0.55, t);
    const u = smooth(L.off - 0.1, L.grab, t);
    const push = easeOut(0, 1, ramp(0, L.wide, t));
    // (The flag, the two hanging off it and the captain's face, all in the one picture, and the bottom left left free for the plate.)
    const fx_ = fmx - 0.25;
    const near = smooth(L.pull, L.pull + 0.9, t);
    this.look3(
      lerp(go + lerp(lerp(3.2, 2.6, push), 0.2, w), fx_ + 0.5, u), lerp(lerp(0.95, 1.2, push), 1.35, w) + 0.1 * u, lerp(lerp(4.9, 4.4, push), 8.4, w) - 0.2 * near,
      lerp(go + lerp(0.15, -1.3, w), fx_, u), lerp(1.72, 2.15, w) + 0.45 * u - 0.45 * near, lerp(-0.6, -0.4, w), wide ? lerp(35, 36, w) : lerp(41, 42, w),
    );
  }

  dispose(): void {
    this.ground.dispose();
    super.dispose();
  }
}
