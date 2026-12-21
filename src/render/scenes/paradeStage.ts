import * as THREE from 'three';
import { bump, easeOut, lerp, overshoot, ramp, ring, smooth } from '../../game/scenes/core';
import { PARADE as P } from '../../game/scenes/scripts';
import {
  CREAM, FanLine, GOLD, GOLD_L, INK, Man, SceneStage, arm, arms, blend, cheerPose, cupBoxes, fitText, head, hip, inkOn, lean, legs, newPose, rest, tip, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import { trimColour } from '../unveilStage';
import { crestOnto } from './paint';
import { HOUSE_W, houses } from './town';
import type { SceneClub } from './ground';

/**
 * GOING UP: the open top bus through a town in the club's colours, the whole street out. The captain lifts the cup in a
 * storm of paper; then a sign is strung across the road (WELCOME TO wherever you have gone up to), everybody ducks,
 * and the keeper, with his back to it, does not. And back round to the front of the bus: the captain, the cup, and the
 * keeper's boots going behind them. The bus stands still and the town goes by it.
 */

const DECK = 2.55;
const SPEED = 5;
const BLOCK = HOUSE_W * 6;
const BUS = { w: 2.7, l: 8.4 };
/** Where each stands on the top deck (the captain at the front rail, the keeper at the back with his back to the road). */
const SPOTS: readonly [number, number][] = [[0, 3.0], [-0.85, 2.05], [0.88, 1.95], [-0.45, 0.75], [0.75, 0.6], [-0.85, -0.6], [0.1, -1.9]];

export class ParadeStage extends SceneStage {
  private readonly town = new THREE.Group();
  private readonly line: FanLine;
  private readonly bus = new THREE.Group();
  private readonly wheels: THREE.Mesh[] = [];
  private readonly team: Man[] = [];
  private readonly cup: THREE.Mesh;
  private readonly sign: THREE.Group = new THREE.Group();
  private readonly a = newPose();
  private readonly b = newPose();

  /** `words`: on the front of the bus (CHAMPIONS, GOING UP); `to`: on the sign across the road. */
  constructor(club: SceneClub, words: string, to: string, look: StageLook) {
    super(look, 'day');
    this.shadowAt(0, 1, 9);
    const c1 = club.kit.shirt;
    const trim = trimColour(club.kit);
    // ---- the street: two rows of houses, bunting over the road, everybody out on the pavement
    this.add(this.prop((b) => {
      b.box(0, -0.08, 0, 9.4, 0.12, 120, 0x5f636d);
      for (const s of [-1, 1]) {
        b.box(s * 7, 0.02, 0, 4.7, 0.16, 120, 0xd9d2c4);
        b.box(s * 4.72, 0.03, 0, 0.2, 0.2, 120, 0xa8a294);
      }
    }, false));
    const block = this.prop((b) => {
      for (let z = 0; z < BLOCK; z += 4) b.box(0, -0.014, z, 0.2, 0.012, 1.8, 0xf6f2e2);
    }, false);
    const row = this.prop((b) => houses(b, 0, 6, 0, [c1, trim]), false);
    const row2 = this.prop((b) => houses(b, 0, 6, 3, [trim, c1]), false);
    const bunting = this.prop((b) => {
      const cols = [c1, trim, GOLD];
      for (const z of [6, 18]) for (let i = 0; i <= 22; i++) {
        const x = -9 + (i / 22) * 18;
        const y = 6.7 - 0.9 * Math.sin((i / 22) * Math.PI);
        b.box(x, y, z, 0.84, 0.03, 0.03, 0x55555f);
        b.box(x, y - 0.22, z, 0.42, 0.4, 0.03, cols[i % 3]);
        b.box(x, y - 0.48, z, 0.2, 0.16, 0.03, cols[i % 3]);
      }
    }, false);
    for (let i = -2; i <= 2; i++) {
      const g = new THREE.Group();
      const l = i === -2 ? row : row.clone();
      const r = i === -2 ? row2 : row2.clone();
      l.position.set(-9.4, 0, BLOCK);
      l.rotation.y = Math.PI / 2;
      r.position.set(9.4, 0, 0);
      r.rotation.y = -Math.PI / 2;
      g.add(l, r, i === -2 ? block : block.clone(), i === -2 ? bunting : bunting.clone());
      g.position.z = i * BLOCK;
      this.town.add(g);
    }
    const spots: { x: number; y: number; z: number; rot: number }[] = [];
    const step = this.low ? 2.2 : 1.05;
    for (const s of [-1, 1]) for (let r = 0; r < 2; r++) for (let z = -BLOCK * 1.5; z < BLOCK * 1.5; z += step) {
      spots.push({ x: s * (5.35 + r * 0.95), y: 0.1, z: z + (r ? step / 2 : 0), rot: -s * Math.PI / 2 });
    }
    this.line = new FanLine(this, spots, club.kit, false, () => this.rnd());
    this.town.add(this.line.group);
    this.add(this.town);

    // ---- the bus: the club's colours, its crest and name down the side, what they did on the front
    const h2 = DECK + 0.72;
    this.bus.add(this.prop((b) => {
      b.box(0, 1.5, 0, BUS.w, 2.3, BUS.l, c1);
      b.box(0, DECK - 0.03, 0, BUS.w - 0.1, 0.1, BUS.l - 0.1, 0x8a8f9c);
      b.box(0, 0.48, 0, BUS.w + 0.06, 0.34, BUS.l + 0.06, shade(c1, 0.7));
      // (The rail round the top deck: a wall in the second colour with a chrome bar on it.)
      for (const s of [-1, 1]) {
        b.box(s * (BUS.w / 2 - 0.05), DECK + 0.32, 0, 0.12, 0.7, BUS.l, trim);
        b.box(s * (BUS.w / 2 - 0.05), h2, 0, 0.16, 0.08, BUS.l, 0xf4f4f6);
        b.box(0, DECK + 0.32, s * (BUS.l / 2 - 0.05), BUS.w, 0.7, 0.12, trim);
        b.box(0, h2, s * (BUS.l / 2 - 0.05), BUS.w, 0.08, 0.16, 0xf4f4f6);
        b.box(s * (BUS.w / 2 + 0.01), 1.95, 0, 0.04, 0.72, BUS.l - 0.9, 0x31465c);
        for (let z = -3; z <= 3; z += 1.5) b.box(s * (BUS.w / 2 + 0.03), 1.95, z, 0.04, 0.72, 0.1, c1);
      }
      // The front: a windscreen, two lamps, a bumper, a yellow plate.
      b.box(0, 1.78, BUS.l / 2 + 0.01, BUS.w - 0.35, 0.95, 0.05, 0x31465c);
      b.box(0, 1.78, BUS.l / 2 + 0.05, 0.08, 0.95, 0.04, c1);
      b.box(0, 0.62, BUS.l / 2 + 0.08, BUS.w, 0.26, 0.18, 0xf4f4f6);
      b.box(0, 0.62, BUS.l / 2 + 0.19, 0.6, 0.2, 0.04, 0xffd23a);
      for (const s of [-1, 1]) {
        b.box(s * 0.98, 1.0, BUS.l / 2 + 0.04, 0.36, 0.3, 0.1, 0xfff6cf);
        b.box(s * (BUS.w / 2 + 0.2), 1.9, BUS.l / 2 - 0.1, 0.12, 0.42, 0.2, INK);
      }
    }));
    const board = this.picture(2.5, 0.62, 130, (g, w, h) => {
      g.fillStyle = '#26262e';
      g.fillRect(0, 0, w, h);
      fitText(g, words, w / 2, h / 2, w - 24, h * 0.72, 0xffd23a);
    });
    board.position.set(0, DECK + 0.28, BUS.l / 2 + 0.03);
    this.bus.add(board);
    const side = this.picture(6.6, 0.98, 80, (g, w, h) => {
      g.fillStyle = hex(c1);
      g.fillRect(0, 0, w, h);
      crestOnto(g, club.crest, 6, 4, 72, h - 8);
      fitText(g, club.name.toUpperCase(), w / 2 + 36, h / 2, w - 110, h * 0.72, inkOn(c1));
    });
    side.position.set(BUS.w / 2 + 0.025, 1.12, 0);
    side.rotation.y = Math.PI / 2;
    this.bus.add(side);
    for (const s of [-1, 1]) for (const z of [-2.6, 2.7]) {
      const w = this.prop((b) => {
        b.box(0, 0, 0, 0.34, 0.92, 0.6, INK);
        b.box(0, 0, 0, 0.33, 0.6, 0.92, INK);
        b.box(0, 0, 0, 0.32, 0.8, 0.8, INK);
        b.box(s * 0.17, 0, 0, 0.05, 0.4, 0.4, 0xc9ccd4);
        b.box(s * 0.2, 0.12, 0, 0.03, 0.1, 0.1, 0x6b7280);
      });
      w.position.set(s * (BUS.w / 2 - 0.08), 0.46, z);
      this.wheels.push(w);
      this.bus.add(w);
    }
    this.add(this.bus);

    // ---- the team on top
    const gk = club.squad.find((p) => p.role === 'GK') ?? club.squad[0];
    const rest_ = club.squad.filter((p) => p.id !== club.captain.id && p.id !== gk.id).slice(0, SPOTS.length - 2);
    for (const p of [club.captain, ...rest_, gk]) this.team.push(this.cast(p, club.strip, p.role === 'GK').ready('happy', 'shout', 'shock', 'joy'));
    this.fuse();
    this.cup = this.add(this.prop((b) => cupBoxes(b, 0.92)));

    // ---- the sign strung across the road
    const L = 6.4;
    const cloth = this.picture(L, 1.0, 110, (g, w, h) => {
      g.fillStyle = '#fbfbf4';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = hex(c1);
      g.lineWidth = 14;
      g.strokeRect(7, 7, w - 14, h - 14);
      fitText(g, to, w / 2, h / 2, w - 60, h * 0.6, INK);
    });
    this.sign.add(cloth, this.prop((b) => {
      // (Strung from the houses: a pole by the kerb would cross the lens.)
      b.box(0, 0.52, 0, 18.8, 0.05, 0.05, 0x55555f);
      for (const s of [-1, 1]) b.box(s * 3.2, 0.52, 0, 0.12, 0.16, 0.12, c1);
    }));
    this.add(this.sign);
    const paper = [c1, trim, GOLD, GOLD_L, 0xffffff];
    this.bits([
      ...this.confetti(110, P.hit, -1.5, DECK + 1.2, 3.6, 7, paper, 7.5), ...this.confetti(110, P.hit, 1.5, DECK + 1.2, 3.6, 7, paper, 7.5),
      ...this.confetti(60, 0.1, -3.4, 2.4, 3, 6, paper, 6.5), ...this.confetti(60, 0.35, 3.4, 2.4, 3, 6, paper, 6.5), ...this.confetti(70, P.sign - 0.2, 0, 4, -1, 9, paper, 6),
      ...this.confetti(70, P.front - 0.05, -2.2, DECK + 0.6, 3.2, 5, paper, 7), ...this.confetti(70, P.front - 0.05, 2.0, DECK + 0.6, 3.2, 5, paper, 7),
    ]);
  }

  /** How far the bus has come: a steady 18 km/h, then on the brakes when somebody shouts that the keeper has gone. */
  private gone_(t: number): number {
    const s = t - P.bonk;
    return s <= 0 ? t * SPEED : P.bonk * SPEED + 0.55 * s + (SPEED - 0.55) * (1 - Math.exp(-5 * s)) / 5;
  }

  protected pose(t: number): void {
    const far = this.gone_(t);
    this.town.position.z = -(far % BLOCK);
    this.line.at(t, 0.85 + 0.15 * smooth(P.lift, P.hit, t), 0, 0, 4, -this.town.position.z);
    for (const w of this.wheels) w.rotation.x = far / 0.46;
    const jolt = 0.025 * Math.abs(Math.sin(t * 9));
    this.bus.position.y = jolt;
    // The sign comes down the road at the bus, over the front rail as they duck, and into the keeper.
    const signZ = 2.9 + (P.duck + 0.3) * SPEED - far;
    const caught = t > P.bonk;
    const swing = caught ? 0.5 * Math.exp(-(t - P.bonk) * 1.4) * Math.cos((t - P.bonk) * 5) : 0;
    this.sign.visible = t > P.sign - 0.3;
    // (With a goalkeeper on it the rope gives, and then springs him up where the whole street can see.)
    const spring = caught ? 1.25 * overshoot(P.bonk + 0.08, P.bonk + 0.5, t, 2.2) : 0;
    this.sign.position.set(0, DECK + 1.62 + spring, signZ);
    // (Its poles pass either side of the bus; the cloth is at head height on the top deck.)
    this.sign.children[0].rotation.x = -swing;
    this.team.forEach((m, i) => {
      const [x, z] = SPOTS[i];
      const captain = i === 0;
      const keeper = i === SPOTS.length - 1;
      const lift = smooth(P.lift, P.hit, t);
      if (captain) {
        rest(this.a);
        arms(this.a, lerp(0.85, 2.8, lift), 0.05, 0.12 * (1 - lift));
        head(this.a, lerp(0.15, -0.18, lift));
        hip(this.a, -0.05 * bump(P.lift - 0.3, 0.35, t) + 0.05 * Math.abs(Math.sin(t * 9)) * lift);
        m.p.set(this.a);
        m.face(lift > 0.6 ? 'joy' : 'happy');
      } else {
        cheerPose(m.p, t, i);
        if (i % 3 === 1) { arm(m.p, false, 2.7, 0.5 + 0.3 * Math.sin(t * 10 + i)); arm(m.p, true, 0.4, 0.3); }
        m.face(i % 2 ? 'happy' : 'shout');
      }
      let y = DECK + jolt + (captain ? 0 : 0.2 * Math.abs(Math.sin(t * 8.5 + i * 1.1)));
      let px = x, pz = z;
      let face = captain ? 0 : keeper ? Math.PI : (x < 0 ? -0.5 : 0.5) * (i % 2 ? 1 : 0.3);
      if (!keeper) {
        // Down behind the rail as it goes over, then up again to see who got it.
        const at = P.duck + (3 - z) / SPEED - 0.06;
        const k = smooth(at - 0.16, at + 0.02, t) * (1 - smooth(P.bonk + 0.05, P.bonk + 0.3, t));
        rest(this.b);
        hip(this.b, -0.2);
        legs(this.b, 1.0, -0.7);
        lean(this.b, 0.75);
        head(this.b, 0.3);
        arms(this.b, 2.5, 0.1, 0.3);
        blend(m.p, m.p, this.b, k);
        y = lerp(y, DECK, k);
        if (t >= P.front && i < 3) {
          // (They have seen it. It is the best thing that has happened all season.)
          face = 0.32 - 0.22 * x;
          m.face('joy');
        } else if (t > P.bonk + 0.1 && !captain) {
          face = Math.PI - 0.5 * Math.sign(x);
          m.face('shock');
          rest(this.b);
          arm(this.b, x < 0, 1.6, 0.05);
          arm(this.b, x >= 0, 2.4, 0.1, 0.3);
          blend(m.p, m.p, this.b, smooth(P.bonk + 0.1, P.bonk + 0.35, t));
        }
      } else if (caught) {
        // Folded over the sign, off the back of the bus and away with it, legs going.
        rest(m.p);
        const j = Math.sin(t * 13);
        tip(m.p, -1.25 + swing * 0.6);
        arms(m.p, 0.9 + 0.2 * j, 0.7);
        legs(m.p, 0.4 * j - 0.2, -0.4 * j - 0.2);
        head(m.p, -0.55);
        px = x;
        pz = signZ - 0.05;
        y = DECK + 0.72 + spring + 0.25 * bump(P.bonk, 0.3, t);
        face = 0;
        m.face('shock');
      } else m.face('happy');
      m.put(px, pz, face, y);
      m.apply();
    });
    // The cup: in both his hands, whatever they are doing.
    const c = this.team[0];
    c.at.updateMatrixWorld(true);
    const L = c.rig.armL.localToWorld(this.h1.set(0, -0.36, 0));
    const R = c.rig.armR.localToWorld(this.h2.set(0, -0.36, 0));
    this.root.worldToLocal(L.add(R).multiplyScalar(0.5));
    // (Held up it is over his head, not in front of his face.)
    const over = smooth(P.lift + 0.1, P.hit, t);
    this.cup.position.set(L.x, L.y - 0.3 + 0.66 * over, L.z + 0.12 - 0.2 * over);
    this.cup.rotation.set(0, 0.2 * Math.sin(t * 2), 0.12 * Math.sin(t * 5) * smooth(P.hit, P.hit + 0.3, t));
    // ---- the cuts
    if (t < P.lift - 0.15) {
      const k = smooth(0, P.lift, t);
      this.look3(lerp(4.4, 3.2, k), lerp(1.5, 2.4, k), lerp(12.6, 10.8, k), 0, lerp(2.7, 3.1, k), 1.8, this.aspect > 1.9 ? 34 : 38);
    } else if (t < P.sign) {
      const k = smooth(P.lift - 0.15, P.hit + 0.2, t);
      // (He is right of the middle: the plate has the left, and the words on the front of the bus stay clear of it.)
      this.look3(0.62, lerp(3.5, 3.2, k), lerp(8.7, 7.9, k), lerp(-0.4, -0.98, k), 4.12, 2.4, this.aspect > 1.9 ? 33 : 38);
      this.shake(t, P.hit, 0.06);
    } else if (t >= P.front) {
      // The front of the bus again, from up at their height: him, the cup, everybody's face, and behind them a pair of boots.
      const k = easeOut(P.front, P.end, t);
      this.look3(lerp(2.0, 1.5, k), 4.72, lerp(8.7, 8.1, k), lerp(-0.95, -1.0, k), lerp(4.4, 4.5, k), 1.6, this.aspect > 1.9 ? 34 : 40);
    } else {
      const k = smooth(P.sign, P.bonk, t);
      const chase = 0.5 * easeOut(P.bonk, P.front, t);
      // (At the height of the top deck, so the sign goes over their heads and you see who is still standing up.)
      this.look3(lerp(6.6, 5.6, k) - 0.5 * chase, lerp(3.45, 4.95, chase), lerp(7.4, 5.2, k) + 0.3 * chase, lerp(-1.9, -1.6, chase), lerp(3.7, 3.55, chase), lerp(1.0, -2.6, ramp(P.duck, P.bonk + 0.5, t)), this.aspect > 1.9 ? 34 : 40);
      this.shake(t, P.bonk, 0.07);
    }
    void ring; void CREAM;
  }

  private readonly h1 = new THREE.Vector3();
  private readonly h2 = new THREE.Vector3();
}

const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
