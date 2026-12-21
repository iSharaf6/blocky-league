import * as THREE from 'three';
import { bump, easeOut, lerp, ramp, ring, smooth } from '../../game/scenes/core';
import { CUP as C, LOST as L } from '../../game/scenes/scripts';
import { HALF_W } from '../../sim/constants';
import { VU } from '../characters';
import {
  GOLD, GOLD_D, GOLD_L, Man, SceneStage, arms, bit, blend, cheerPose, clapPose, cupBoxes, head, hip, idle, lean, legs, lidBoxes, newPose, person, rest, stride, tip,
  type StageLook,
} from '../sceneStage';
import { PITCH_Y } from '../stadium';
import { trimColour } from '../unveilStage';
import { SceneGround, type SceneClub } from './ground';

/**
 * THE CUP, under the lights at the big bowl. Won: the captain comes along to it beaming at us, lifts it, the sky goes gold,
 * the whole team is off the podium and jumping round him, and it stays up there; the lid, which nobody thought to hold on
 * to, comes down on one of them. Lost: the others trudge past it; the captain gives it a hug, will not let go, and has to be
 * pulled off it by a steward, longer and longer, until he pops. Filmed from the cup's side, so it is his face you see.
 */

const PLINTH = { x: 0, z: 0.15, top: 0.98 };
const KC = 1.0;
/** Where they end up jumping round him, the podium's left to its right, and which of them the lid finds. */
const JUMP: readonly (readonly [number, number])[] = [[-2.45, 0.35], [-1.15, 1.0], [-0.62, -0.35], [0.95, -0.3], [1.35, 1.05], [2.6, 0.45]];
const HATTED = 4;

export class CupStage extends SceneStage {
  private readonly ground: SceneGround;
  private readonly cap: Man;
  private readonly team: Man[] = [];
  private readonly steward: Man | null = null;
  private readonly cup: THREE.Mesh;
  private readonly lid: THREE.Mesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private flashed = 0;

  constructor(club: SceneClub, private readonly won: boolean, look: StageLook) {
    super(look, 'night');
    const kit = club.kit;
    const trim = trimColour(kit);
    // (A final is at the big bowl, whatever you have built: both ends yours for the night.)
    this.ground = new SceneGround(this.scene, this.cam, { ...club, parts: undefined, decor: null }, look, { time: 'night', crowd: 1, level: 5, lit: 1.9 });
    this.moveTo(0, PITCH_Y, -(HALF_W - 6), 0, 7);
    this.sun.intensity = 2.5;
    this.hemi.intensity = 0.95;
    this.faceLight(0.85);
    this.add(this.prop((b) => {
      // The podium: charcoal steps edged in gold, the club's colour along the front when it is theirs.
      const c = won ? kit.shirt : 0x3a4152;
      b.box(0, 0.16, -1.75, 8.4, 0.32, 1.5, 0x2a2b33, { top: 0x3a3b46 });
      b.box(0, 0.16, -0.98, 8.4, 0.2, 0.06, c);
      b.box(0, 0.32, -0.99, 8.44, 0.04, 0.08, GOLD);
      b.box(PLINTH.x, PLINTH.top / 2, PLINTH.z, 0.62, PLINTH.top, 0.62, 0xf4f0e4, { top: GOLD });
      b.box(PLINTH.x, 0.06, PLINTH.z, 0.8, 0.12, 0.8, GOLD_D, { top: GOLD });
      b.box(PLINTH.x, PLINTH.top - 0.05, PLINTH.z, 0.7, 0.1, 0.7, GOLD, { top: GOLD_L });
      b.box(PLINTH.x, 0.52, PLINTH.z + 0.32, 0.36, 0.4, 0.02, won ? trim : 0xc9ccd4);
    }));
    this.cup = this.add(this.prop((b) => cupBoxes(b, KC)));
    this.lid = this.add(this.prop((b) => lidBoxes(b, KC)));
    this.cap = this.cast(club.captain, club.strip).ready('happy', 'joy', 'shock', 'sad', 'cry', 'shout');
    const n = this.low ? 4 : 6;
    for (const p of club.squad.filter((q) => q.id !== club.captain.id).slice(0, n)) this.team.push(this.cast(p, club.strip, p.role === 'GK').ready('happy', 'shout', 'sad', 'shock'));
    if (!won) {
      this.steward = this.cast(person('steward', { skin: 1, hair: 0, hairColor: 0, beard: 2, boots: 0x1c1c22 }), { shirt: 0xf5e13a, shirt2: 0xff8a2b, pattern: 'hoops', shorts: 0x2a2b33, socks: 0x2a2b33, gk: 0xf5e13a }).ready('angry', 'shout', 'shock');
    }
    this.fuse();
    if (won) {
      const paper = [kit.shirt, trim, GOLD, GOLD_L, 0xffffff];
      const jets = [-3.6, -2.4, 2.4, 3.6].flatMap((x, j) => Array.from({ length: this.low ? 18 : 40 }, (_, i) => bit({
        t0: C.hit + i * 0.03 + (j % 2) * 0.05, life: 0.75, x, y: 0.1, z: -0.3, vx: (this.rnd() - 0.5) * 0.9, vy: 8 + this.rnd() * 2.4, vz: (this.rnd() - 0.5) * 0.9, g: 12, size: 0.13, color: i % 3 ? 0xffe28a : 0xffffff, spin: 8,
      })));
      this.bits([...jets, ...this.confetti(110, C.hit, -2.6, 1.2, 0.2, 7, paper, 9), ...this.confetti(110, C.hit, 2.6, 1.2, 0.2, 7, paper, 9)]);
    }
  }

  /** Between his two hands, in the scene's space. */
  private hands(m: Man, out: THREE.Vector3): THREE.Vector3 {
    m.at.updateMatrixWorld(true);
    m.rig.armL.localToWorld(out.set(0, -0.36, 0));
    m.rig.armR.localToWorld(this.v2.set(0, -0.36, 0));
    return this.root.worldToLocal(out.add(this.v2).multiplyScalar(0.5));
  }

  protected pose(t: number, dt: number): void {
    const hype = this.won ? lerp(0.6, 1, smooth(C.lift, C.hit, t)) : 0.3;
    this.ground.update(t, dt, hype);
    if (dt > 0) {
      const due = this.won ? (t > C.hit ? 2 : 1) : 1;
      if (this.flashed < due) {
        this.flashed = due;
        this.ground.stadium.flashBurst(this.look.calm ? 20 : due === 2 ? 120 : 40);
      }
    }
    if (this.won) this.lift(t);
    else this.hug(t);
  }

  private lift(t: number): void {
    const c = this.cap;
    // Along the front to it with his face to us the whole way; both hands on it, down low so the grin is over the top of it;
    // a breath, and up. And there it stays: over his head, to the last frame.
    const walk = ramp(C.walk - 0.25, C.grab, t);
    const held = smooth(C.grab, C.grab + 0.12, t);
    const front = smooth(C.grab + 0.12, C.lift - 0.12, t);
    const dip = bump(C.lift - 0.16, 0.4, t);
    const up = smooth(C.lift + 0.05, C.hit, t);
    const party = smooth(C.hit, C.hit + 0.35, t);
    const hop = Math.abs(Math.sin((t - C.hit) * 6.6)) * party;
    stride(this.a, walk * 2.4 + front * 1.2, 0.32 * (1 - 0.6 * held));
    arms(this.a, lerp(0.35, 1.05, smooth(C.grab - 0.25, C.grab, t)), 0.1, 0.1);
    // (Looking over at us as he comes, then down at it, then at us again.)
    const down = bump(C.grab - 0.2, 0.6, t);
    head(this.a, 0.1 * down - 0.04, 0.42 * (1 - front), 0.05 * Math.sin(t * 9) * (1 - held));
    rest(this.b);
    arms(this.b, lerp(0.86, 2.72, up) - 0.3 * dip, lerp(0.05, 0.4, up), 0.14 * (1 - up));
    hip(this.b, -0.13 * dip + 0.02 * hop);
    legs(this.b, 0.3 * dip + 0.24 * hop * Math.sign(Math.sin((t - C.hit) * 6.6)), -0.2 * dip - 0.24 * hop * Math.sign(Math.sin((t - C.hit) * 6.6)), 0.08);
    head(this.b, 0.2 * dip - 0.1 * up, 0.1 * Math.sin(t * 2.4) * party, 0.06 * Math.sin(t * 6.6) * party);
    blend(c.p, this.a, this.b, smooth(C.grab + 0.3, C.lift - 0.1, t));
    c.put(
      lerp(lerp(2.9, 0.62, easeOut(0, 1, walk)), 0.1, front), lerp(lerp(-0.5, 0.42, smooth(0.3, 1, walk)), 1.45, front),
      lerp(lerp(-0.95, -1.15, smooth(0.7, 1, walk)), 0, smooth(C.grab, C.grab + 0.4, t)), 0.16 * bump(C.hit - 0.12, 0.3, t) + 0.1 * hop,
    );
    c.face(t < C.lift - 0.05 ? 'happy' : 'joy');
    c.apply();
    // ---- the cup: on its plinth, then his (over his head it stands on it: his arms are not that long)
    this.hands(c, this.v);
    const y = lerp(this.v.y - 0.62, c.at.position.y + c.p[1] + 1.86, up);
    this.cup.position.set(lerp(PLINTH.x, this.v.x, held), lerp(PLINTH.top, y, held), lerp(PLINTH.z, lerp(this.v.z + 0.16, c.at.position.z, up), held));
    this.cup.rotation.set(0, 0, 0.09 * Math.sin(t * 6) * up);
    // ---- the others: clapping on the podium behind; down off it as it goes up, and round him, jumping. The last one there gets the lid
    const on = t >= C.lid;
    const n = this.team.length;
    const hatted = Math.min(HATTED, n - 1);
    this.team.forEach((m, i) => {
      const x0 = (i - (n - 1) / 2) * 1.12;
      const [x1, z1] = JUMP[i % JUMP.length];
      const come = smooth(C.lift + 0.05 + i * 0.03, C.hit + 0.42 + i * 0.03, t);
      const hat = i === hatted;
      clapPose(this.a, t, i);
      cheerPose(this.b, t, i);
      blend(m.p, this.a, this.b, smooth(C.lift, C.hit, t));
      if (hat && t > C.lid - 0.45) {
        // (Looks up at it, too late; then stands there with it, and the stars go round.)
        rest(this.a);
        arms(this.a, 1.9 * (on ? 1 - smooth(C.lid + 0.05, C.lid + 0.3, t) : 1), 0.7);
        head(this.a, on ? 0.1 - 0.12 * ring(C.lid, t, 4, 3) : -0.35, 0, 0.18 * ring(C.lid, t, 4, 2.4) + (on ? 0.1 * Math.sin(t * 5) : 0));
        hip(this.a, -0.12 * bump(C.lid, 0.22, t));
        blend(m.p, m.p, this.a, smooth(C.lid - 0.45, C.lid - 0.25, t) * (1 - smooth(C.lid + 0.75, C.lid + 1.0, t)));
      }
      const leap = come < 1 ? 0.5 * Math.sin(come * Math.PI) : 0;
      const calm = hat ? 1 - smooth(C.lid - 0.45, C.lid - 0.25, t) * (1 - smooth(C.lid + 0.75, C.lid + 1.0, t)) : 1;
      m.put(lerp(x0, x1, come), lerp(-1.75, z1, come), -0.13 * x1 * come, lerp(0.32, 0, come) + leap + 0.34 * Math.abs(Math.sin((t - C.hit) * 6.6 + i * 0.5)) * smooth(C.hit, C.hit + 0.3, t) * calm);
      m.face(t < C.hit ? 'happy' : hat && t > C.lid - 0.3 && t < C.lid + 0.75 ? 'shock' : i % 2 ? 'happy' : 'shout');
      m.apply();
    });
    // ---- its lid: rides on it, hops off at the top of the lift, up, up, over, and down on the one who was last to look
    const off = C.hit;
    const poor = this.team[hatted];
    if (t < off) {
      this.lid.position.set(this.cup.position.x, this.cup.position.y + 0.8 * KC, this.cup.position.z);
      this.lid.rotation.copy(this.cup.rotation);
      this.lid.scale.setScalar(1);
      return this.lens_(t);
    }
    poor.rig.head.localToWorld(this.v.set(-0.02, 9.7 * VU, 0));
    this.root.worldToLocal(this.v);
    if (!on) {
      const u = ramp(off, C.lid, t);
      this.lid.position.set(lerp(0.1, this.v.x, u), lerp(2.75, this.v.y, u) + 4 * 1.15 * u * (1 - u), lerp(1.45, this.v.z, u));
      this.lid.rotation.set(u * 12.57, u * 4, 0);
      this.lid.scale.setScalar(1 + 0.35 * u);
    } else {
      this.lid.position.copy(this.v);
      this.lid.rotation.set(0.04, 0, -0.16 + 0.2 * ring(C.lid, t, 5, 3) + poor.p[9]);
      this.lid.scale.setScalar(1.35);
    }
    this.lens_(t);
  }

  /** The cuts: him coming to it; then low in front as it goes up, the whole team round him, and the plate's corner left free. */
  private lens_(t: number): void {
    const wide = this.aspect > 1.9;
    if (t < C.lift - 0.24) {
      const k = smooth(0, C.lift - 0.24, t);
      this.look3(lerp(-1.5, -0.7, k), lerp(1.1, 1.2, k), lerp(5.7, 5.3, k), lerp(0.55, 0.05, k), 1.16, 0, wide ? 33 : 38);
    } else {
      const k = smooth(C.lift - 0.1, C.hit + 0.5, t);
      const q = smooth(C.hit + 0.5, C.end, t);
      this.look3(lerp(0.3, -0.1, k), lerp(0.75, 0.95, k), lerp(5.2, 7.0, k) - 0.35 * q, lerp(0.1, -0.62, k), lerp(1.3, 1.62, k), 0.6, wide ? 35 : 42);
      this.shake(t, C.hit, 0.08);
      this.shake(t, C.lid, 0.04);
    }
  }

  private hug(t: number): void {
    const c = this.cap;
    const s = this.steward!;
    const walk = ramp(L.walk - 0.1, L.hug - 0.25, t);
    const hugK = smooth(L.hug - 0.25, L.hug, t);
    const pull = smooth(L.pull, L.pull + 0.3, t);
    const popped = t >= L.pop;
    const heave = Math.max(0, Math.sin((t - L.pull - 0.05) * 9.5));
    // ---- the captain: along with the others, back for one look, both arms round it; then out flat, a foot in the steward's hands
    // (Head down with the others; then he sees it, and that is that. Cheek to cheek with it, on our side of it.)
    const seen = smooth(0.3, 0.6, t);
    stride(this.a, walk * 2.4, 0.2);
    head(this.a, lerp(0.4, -0.04, seen), 0.12 * seen);
    lean(this.a, lerp(0.22, 0.1, seen));
    arms(this.a, 0.9 * smooth(L.hug - 0.6, L.hug - 0.25, t), 0.15);
    rest(this.b);
    arms(this.b, 1.5, 0, 0.42);
    lean(this.b, 0.16);
    head(this.b, 0.0, 0.32, -0.2 + 0.05 * Math.sin(t * 3));
    blend(c.p, this.a, this.b, hugK);
    let x = lerp(3.6, 0.52, easeOut(0, 1, walk));
    let y = 0;
    if (pull > 0 && !popped) {
      rest(this.b);
      tip(this.b, -1.36);
      arms(this.b, 2.95, 0, 0.16);
      legs(this.b, -0.1 - 0.12 * Math.sin(t * 19), 0.12 * Math.sin(t * 19), 0.05);
      // (Chin up and round to us, cheek on the cup: it is his face we are here for.)
      head(this.b, -1.25, 0.1 * Math.sin(t * 15), -0.72);
      // (Longer and longer.)
      this.b[24] = 1 + lerp(0.1, 0.75, ramp(L.pull, L.pop, t)) * (0.65 + 0.35 * heave);
      blend(c.p, c.p, this.b, pull);
      x = lerp(0.52, 1.18 + (this.b[24] - 1) * 0.62, pull);
      y = 0.74 * pull;
    } else if (popped) {
      const u = easeOut(L.pop, L.pop + 0.35, t);
      rest(this.b);
      tip(this.b, 0.55 * bump(L.pop, 0.4, t) + 0.12);
      legs(this.b, 1.4, 1.4, 0.2);
      hip(this.b, -0.3);
      arms(this.b, lerp(2.4, 0.5, smooth(L.pop + 0.3, L.pop + 0.6, t)), 0.7);
      head(this.b, 0.1, 0.35);
      c.p.set(this.b);
      x = lerp(1.6, 2.05, u);
      y = 0.9 * bump(L.pop, 0.35, t);
    }
    c.put(x, PLINTH.z + lerp(0.34 * smooth(0.2, L.hug - 0.25, t), 0.12, pull), popped ? lerp(-Math.PI / 2, -0.2, smooth(L.pop, L.pop + 0.45, t)) : -Math.PI / 2 + 0.12 * hugK * (1 - pull), y);
    c.face(t < L.hug - 0.3 ? 'sad' : t < L.pull ? 'happy' : popped ? (t < L.pop + 0.5 ? 'shock' : 'cry') : heave > 0.55 ? 'shout' : 'cry');
    c.apply();
    // ---- the steward: in at a run, a boot in each hand, heaving
    const inn = smooth(L.pull - 0.55, L.pull, t);
    const sx = popped ? lerp(3.5, 3.75, easeOut(L.pop, L.pop + 0.35, t)) : lerp(5.6, 2.5, inn) + pull * ((c.p[24] - 1) * 0.72 + 0.06 * heave);
    if (popped) {
      rest(s.p);
      tip(s.p, 1.1 * smooth(L.pop, L.pop + 0.25, t) - 0.75 * smooth(L.pop + 0.35, L.pop + 0.6, t));
      legs(s.p, 1.35, 1.35, 0.3);
      hip(s.p, -0.3 * smooth(L.pop, L.pop + 0.2, t));
      arms(s.p, 1.9, 0.8);
    } else {
      stride(this.a, t * 3, 0.8);
      rest(this.b);
      tip(this.b, 0.32 + 0.16 * heave);
      arms(this.b, 1.5, 0, 0.1);
      legs(this.b, 0.65, 0.25, 0.12);
      blend(s.p, this.a, this.b, pull);
    }
    s.at.visible = t > L.pull - 0.6;
    s.put(sx, PLINTH.z, -Math.PI / 2);
    s.face(popped ? 'shock' : heave > 0.4 ? 'shout' : 'angry');
    s.apply();
    // ---- the cup: rocked by it, and still standing at the end
    const rock = pull * (popped ? 0 : 0.07 * Math.sin(t * 19)) + 0.3 * ring(L.pop, t, 2.6, 2.2);
    this.cup.position.set(PLINTH.x, PLINTH.top, PLINTH.z);
    this.cup.rotation.set(0, 0, -rock);
    this.lid.position.set(PLINTH.x + 0.8 * KC * Math.sin(rock), PLINTH.top + 0.8 * KC * Math.cos(rock) + 0.05 * Math.abs(ring(L.pop, t, 5, 3)), PLINTH.z);
    this.lid.rotation.set(0, 0, -rock);
    // ---- the others go by behind, heads down, then turn to watch
    this.team.forEach((m, i) => {
      const w = t * 0.95 - i * 0.62;
      const stop = -2.9 + i * 1.12;
      const mx = Math.max(stop, 4.6 - w * 2.2);
      const moving = mx > stop + 0.01;
      const turn = smooth(L.pull, L.pull + 0.3, t);
      if (moving) stride(this.a, w * 1.2, 0.2);
      else idle(this.a, t, i);
      lean(this.a, 0.22 * (1 - turn));
      head(this.a, 0.45 * (1 - turn), 0);
      m.p.set(this.a);
      if (t > L.pop + 0.55) { clapPose(this.b, t, i, 9); blend(m.p, m.p, this.b, smooth(L.pop + 0.55, L.pop + 0.8, t)); }
      m.put(mx, -1.75, moving ? -Math.PI / 2 : lerp(0, Math.atan2(PLINTH.x + 0.8 - mx, 3), turn), 0.32);
      m.face('sad');
      m.apply();
    });
    // ---- the cuts: from the cup's side of it, so he comes to it, and is dragged off it, face first; then the front of it all
    const wide = this.aspect > 1.9;
    if (t < L.hug - 0.3) {
      const k = smooth(0, L.hug - 0.3, t);
      this.look3(lerp(-2.9, -2.5, k), 1.3, lerp(3.5, 3.1, k), lerp(0.75, 0.2, k), 1.2, lerp(-0.15, 0.15, k), wide ? 35 : 41);
    } else if (t < L.pull - 0.25) {
      const k = ramp(L.hug - 0.3, L.pull - 0.25, t);
      this.look3(-1.75, 1.42, 2.35 - 0.15 * k, 0.16, 1.36, 0.3, wide ? 34 : 38);
    } else if (t < L.pop + 0.04) {
      const k = smooth(L.pull - 0.25, L.pop, t);
      this.look3(lerp(-2.75, -2.45, k), 1.3, lerp(3.4, 3.7, k), lerp(0.62, 0.86, k), 1.08, lerp(0.1, 0, k), wide ? 34 : 40);
      this.shake(t, L.pop, 0.04);
    } else {
      const k = smooth(L.pop, L.end, t);
      this.look3(1.2, 1.2, lerp(5.6, 5.3, k), lerp(1.02, 0.98, k), 1.05, 0, wide ? 34 : 40);
      this.shake(t, L.pop + 0.3, 0.06);
    }
  }

  override dispose(): void {
    this.ground.dispose();
    super.dispose();
  }
}
