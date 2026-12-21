import * as THREE from 'three';
import { bump, easeIn, easeOut, lerp, ramp, smooth } from '../../game/scenes/core';
import { DOWN as D } from '../../game/scenes/scripts';
import { HALF_W } from '../../sim/constants';
import { VU } from '../characters';
import {
  INK, Man, SceneStage, arm, arms, bit, blend, cheerPose, fanKit, head, hip, idle, lean, legs, newPose, person, rest, stride, tip, type Bit, type StageLook,
} from '../sceneStage';
import { PITCH_Y } from '../stadium';
import { SceneGround, type SceneClub } from './ground';

/**
 * GOING DOWN: a boot in a puddle; the captain sat in it, on his own, in the rain, in front of a stand with hardly
 * anybody left in it; then a small boy in a yellow rain hat runs on and holds out the ball. The sun comes out. WE GO
 * AGAIN. And the boy jumps in the puddle.
 */

const RAIN = 190;
const BOX = { x: 11, y: 7, z: 10 };

export class RelegationStage extends SceneStage {
  private readonly ground: SceneGround;
  private readonly cap: Man;
  private readonly boy: Man;
  private readonly ball: THREE.Mesh;
  private readonly rain: THREE.InstancedMesh;
  private readonly drops: Float32Array;
  private readonly o = new THREE.Object3D();
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly grey: THREE.Color;
  private readonly clear = new THREE.Color(0xa6dcf6);
  private readonly sky = new THREE.Color();
  private readonly elsewhere: boolean;
  private readonly hemi0: number;
  private readonly sun0: number;

  constructor(club: SceneClub, look: StageLook) {
    super(look, 'rain');
    this.ground = new SceneGround(this.scene, this.cam, club, look, { time: 'day', crowd: club.parts?.main || club.level > 0 ? 0.1 : 0.42, wet: true });
    this.moveTo(0, PITCH_Y, -(HALF_W - 9), 0, 7);
    this.grey = (this.scene.background as THREE.Color).clone();
    this.elsewhere = !!club.decor?.slots.world;
    this.hemi0 = this.hemi.intensity;
    this.sun0 = this.sun.intensity;
    // The puddle (flat plates, each a little bluer in the middle), and a corner flag that has had enough.
    this.add(this.prop((b) => {
      const P = 0x6f93ad, L = 0x8fb4cc;
      b.box(0, 0.012, 0.1, 2.9, 0.02, 1.3, P);
      b.box(0.2, 0.012, 0.1, 2.1, 0.02, 1.9, P);
      b.box(-0.5, 0.013, 0.35, 1.4, 0.022, 2.0, P);
      b.box(0.1, 0.016, 0.2, 1.9, 0.02, 1.0, L);
      b.box(-0.2, 0.017, 0.25, 1.0, 0.02, 1.5, L);
      b.box(2.7, 0.012, -1.1, 1.2, 0.02, 0.7, P);
      b.box(-3.1, 0.012, -0.7, 1.5, 0.02, 0.8, P);
    }, false));
    this.cap = this.cast(club.captain, club.strip).ready('sad', 'shock', 'happy', 'cry');
    this.boy = this.cast(person('rain-boy', { skin: 2, hair: 0, hairColor: 2, boots: 0xffc52e }), { ...fanKit(club.kit, 0), socks: 0xffc52e }, false, 0.68).ready('happy', 'shout');
    // (A yellow rain hat, its brim down his neck.)
    this.boy.rig.head.add(this.prop((b) => {
      b.box(0, 9.7 * VU, 0, 10.2 * VU, 3.2 * VU, 10.2 * VU, 0xffc52e, { top: 0xffd95e });
      b.box(-0.6 * VU, 7.7 * VU, 0, 13.4 * VU, 0.9 * VU, 12.6 * VU, 0xf2ae12, { top: 0xffd95e });
    }));
    this.fuse();
    this.ball = this.add(this.prop((b) => {
      const s = 0.36;
      b.box(0, 0, 0, s, s * 0.7, s * 0.7, 0xffffff);
      b.box(0, 0, 0, s * 0.7, s, s * 0.7, 0xffffff);
      b.box(0, 0, 0, s * 0.7, s * 0.7, s, 0xffffff);
      for (const k of [-1, 1]) {
        b.box(0, 0, k * s * 0.505, s * 0.3, s * 0.3, 0.012, INK);
        b.box(k * s * 0.505, 0, 0, 0.012, s * 0.3, s * 0.3, INK);
        b.box(0, k * s * 0.505, 0, s * 0.3, 0.012, s * 0.3, INK);
      }
    }));
    const n = this.low ? 90 : RAIN;
    this.rain = new THREE.InstancedMesh(this.own(new THREE.BoxGeometry(0.02, 0.34, 0.02)), this.own(new THREE.MeshLambertMaterial({ color: 0xe2f1ff, emissive: 0x5b6e80 })), n);
    this.rain.frustumCulled = false;
    this.own(this.rain);
    this.drops = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.drops.set([(this.rnd() - 0.5) * BOX.x, this.rnd() * BOX.y, (this.rnd() - 0.42) * BOX.z, 0.8 + this.rnd() * 0.4], i * 4);
    this.add(this.rain);
    const splash = (t0: number, x: number, z: number, k: number, count: number): Bit[] => Array.from({ length: count }, (_, i) => {
      const a = (i / count) * Math.PI * 2;
      return bit({
        t0, life: 0.75, x: x + Math.cos(a) * 0.12, y: 0.05, z: z + Math.sin(a) * 0.12, vx: Math.cos(a) * (0.7 + this.rnd()) * k, vy: (1.7 + this.rnd() * 1.6) * k, vz: Math.sin(a) * (0.7 + this.rnd()) * k,
        size: (0.05 + this.rnd() * 0.05) * k, color: i % 3 ? 0xa9d3ea : 0xffffff, spin: 5,
      });
    });
    this.bits([...splash(D.splash, 0.18, 0.35, 1, 26), ...splash(D.soak, 0.85, 0.45, 1.75, this.low ? 26 : 54)]);
  }

  protected pose(t: number, dt: number): void {
    const st = this.ground.stadium;
    const sun = smooth(D.sun, D.sun + 0.8, t);
    if (sun < 0.5) st.crowdMiss(0);
    this.ground.update(t, dt, lerp(0.05, 0.9, sun), sun < 0.5 ? 0.6 : 0);
    const um = this.ground.park?.umbrellas;
    if (um) um.visible = sun < 0.4;
    // ---- the weather: rain, then not
    const wet = 1 - smooth(D.sun - 0.15, D.sun + 0.45, t);
    this.rain.visible = wet > 0;
    if (wet > 0) {
      const d = this.drops;
      for (let i = 0; i < this.rain.count; i++) {
        const y = BOX.y - ((t * 13 * d[i * 4 + 3] + d[i * 4 + 1] * 3) % BOX.y);
        this.o.position.set(d[i * 4] - y * 0.06, y, d[i * 4 + 2]);
        this.o.rotation.set(0, 0, -0.06);
        this.o.scale.set(1, i / this.rain.count < wet ? 1 : 0, 1);
        this.o.updateMatrix();
        this.rain.setMatrixAt(i, this.o.matrix);
      }
      this.rain.instanceMatrix.needsUpdate = true;
    }
    // (A world of your own, a moon or a sea bed, keeps its own sky: there is no blue one to come out.)
    if (!this.elsewhere) {
      this.sky.lerpColors(this.grey, this.clear, sun);
      (this.scene.background as THREE.Color).copy(this.sky);
      (this.scene.fog as THREE.Fog).color.copy(this.sky);
    }
    this.hemi.intensity = this.hemi0;
    this.sun.intensity = lerp(this.sun0, 2.7, sun);
    // ---- the captain: into the puddle, down in it, up out of it
    const c = this.cap;
    const down = smooth(D.sit - 0.05, D.sit, t);
    const lifted = smooth(D.give - 0.1, D.give + 0.2, t);
    const up = smooth(D.up, D.up + 0.3, t);
    const step = easeIn(0.12, D.splash, t);
    rest(this.a);
    legs(this.a, lerp(0.05, -0.35, step), lerp(1.15, 0.12, step));
    hip(this.a, 0.05 * (1 - step));
    lean(this.a, 0.3);
    head(this.a, 0.45);
    rest(this.b);
    legs(this.b, 1.4, 1.4, 0.18);
    hip(this.b, -0.3);
    lean(this.b, lerp(0.42, 0.05, lifted));
    arms(this.b, lerp(0.95, 0.9, lifted), 0.05, 0.12);
    head(this.b, lerp(0.42 + 0.05 * Math.sin(t * 2), -0.1, lifted), 0.6 * lifted);
    blend(c.p, this.a, this.b, down);
    if (up > 0) {
      // On his feet, the ball under one arm, a fist up.
      idle(this.a, t);
      arm(this.a, false, 0.75, 0.25, 0.35);
      arm(this.a, true, 2.45 + 0.15 * Math.sin(t * 9), 0.75);
      head(this.a, -0.08, 0.35 * (1 - smooth(D.soak, D.soak + 0.2, t)));
      // (Then a boot full of puddle in the face.)
      rest(this.b);
      arms(this.b, 1.9, 0.6);
      lean(this.b, -0.28);
      head(this.b, -0.2, 0.3);
      blend(this.a, this.a, this.b, bump(D.soak, 0.85, t));
      blend(c.p, c.p, this.a, up);
    }
    c.put(0, 0, 0, 0);
    c.face(t < D.give + 0.05 ? 'sad' : t < D.up ? 'shock' : t > D.soak && t < D.soak + 0.45 ? 'shock' : 'happy');
    c.apply();
    // ---- the boy
    const k = this.boy;
    const run = ramp(D.boy - 0.2, D.give - 0.3, t);
    const x = lerp(5.6, 1.05, easeOut(0, 1, run));
    k.at.visible = t > D.boy - 0.2;
    stride(this.a, t * 3, 0.8 * (1 - run * 0.5));
    arms(this.a, 1.35, 0, 0.25);
    rest(this.b);
    const offer = smooth(D.give - 0.3, D.give, t);
    arms(this.b, lerp(1.1, 1.35, offer), 0, 0.2);
    lean(this.b, 0.16 * offer);
    hip(this.b, 0.02 * Math.sin(t * 10), 0.05 * offer);
    blend(k.p, this.a, this.b, smooth(D.give - 0.4, D.give - 0.25, t));
    let y = 0, kx = x, kz = 0.35, face = -Math.PI / 2 + 0.25;
    if (t > D.up) {
      cheerPose(this.a, t, 1);
      blend(k.p, k.p, this.a, smooth(D.up, D.up + 0.2, t));
      face = lerp(face, 0.15, smooth(D.up, D.up + 0.2, t));
      // One, two, and in with both boots.
      const j = ramp(D.jump, D.soak, t);
      y = 0.12 * Math.abs(Math.sin(t * 9)) * (1 - smooth(D.jump - 0.1, D.jump, t)) + 1.5 * j * (1 - j) * 2.0;
      kx = lerp(x + 0.25, 0.85, j);
      kz = lerp(0.35, 0.5, j);
      if (j > 0) {
        rest(this.a);
        arms(this.a, 2.5, 0.8);
        legs(this.a, 0.75 * (1 - j), 0.75 * (1 - j), 0.2);
        blend(k.p, k.p, this.a, smooth(0, 0.3, j));
      }
      hip(k.p, k.p[1] - 0.12 * bump(D.soak, 0.3, t));
    }
    k.put(kx, kz, face, y);
    k.face(t < D.up ? 'happy' : 'shout');
    k.apply();
    // ---- the ball: out of his arms, into the captain's
    const give = smooth(D.give + 0.15, D.up, t);
    const mid = (m: Man, out: THREE.Vector3, both: boolean) => {
      m.at.updateMatrixWorld(true);
      m.rig.armL.localToWorld(out.set(0, -0.34, 0));
      if (both) {
        const r = m.rig.armR.localToWorld(this.v2.set(0, -0.34, 0));
        out.add(r).multiplyScalar(0.5);
      }
      this.root.worldToLocal(out);
    };
    mid(k, this.v, true);
    this.ball.visible = k.at.visible;
    const bx = this.v.x - 0.12, by = this.v.y + 0.04, bz = this.v.z + 0.05;
    mid(c, this.v, false);
    this.ball.position.set(lerp(bx, this.v.x + 0.02, give), lerp(by, this.v.y + 0.1, give), lerp(bz, this.v.z + 0.16, give));
    this.ball.rotation.set(t * 0.6 * (1 - give), 0.4, 0);
    void tip;
    // ---- the cuts
    if (t < D.sit) {
      const z = smooth(0, D.sit, t);
      this.look3(0.85, 0.3, 1.95 - 0.25 * z, 0.05, 0.27, 0.1, 28);
      this.shake(t, D.splash, 0.02);
    } else if (t < D.boy) {
      const z = ramp(D.sit, D.boy, t);
      this.look3(-0.6, 1.5 + 0.12 * z, 7.0 + 0.4 * z, -0.4, 1.25, -1, 34);
    } else if (t < D.up) {
      const z = smooth(D.boy, D.give, t);
      this.look3(lerp(1.1, 0.75, z), 0.95, lerp(4.8, 4.1, z), lerp(0.7, 0.42, z), 0.76, 0, 31);
    } else {
      const z = smooth(D.up, D.up + 0.8, t);
      this.look3(-0.15, 0.95, lerp(4.5, 5.0, z), 0.0, 1.08, 0, 33);
      this.shake(t, D.soak, 0.05);
    }
  }

  override dispose(): void {
    this.ground.dispose();
    super.dispose();
  }
}
