import * as THREE from 'three';
import { bump, easeIn, easeOut, lerp, overshoot, ramp, smooth } from '../../game/scenes/core';
import { WARD as W } from '../../game/scenes/more';
import type { PlayerDef } from '../../sim/types';
import {
  GOLD, INK, Man, arm, arms, bit, blend, clapPose, head, hip, idle, lean, legs, newPose, rest, stride, tip, wavePose, type StageLook,
} from '../sceneStage';
import { shade } from '../palette';
import type { BoxBuilder } from '../voxel';
import type { SceneClub } from './ground';
import { MoreStage, roomBoxes, roundBoxes, teamOf, treeBoxes, type Lamps } from './moreKit';
import { crestOnto } from './paint';

/**
 * THE HOSPITAL VISIT: leg in plaster, hoisted on a pulley. In comes the team: one with a pen for the plaster, one
 * somewhere under a basket of fruit. The basket needs hanging up, there is a rope with a hook on the end of it, and up
 * goes the patient like a flag. Everybody looks at everybody. Then, upside down, he puts his thumb up.
 */

const WARM: Lamps = { sky: 0xbfe6f2, fog: 0xbfe6f2, near: 60, far: 200, hemiSky: 0xf6fffa, hemiGround: 0xa8c4b8, hemi: 1.95, sun: 0xfff6e2, sunI: 1.9, fill: 0.45, face: 0.35 };
const BACK = -2.3;
const BED = { x: -0.75, z: -0.9, y: 0.62 };
/** The pulley over the foot of the bed, and the wheel at the end of the arm the rope comes down from. */
const PUL = { x: 0.42, y: 3.02, z: BED.z };
const END = { x: 2.0, y: 3.02 };
/** How high his foot hangs at first, and when the basket has gone down. */
const FOOT0 = { x: 0.42, y: 1.5 };

export class HospitalStage extends MoreStage {
  private readonly him: Man;
  private readonly carrier: Man;
  private readonly artist: Man;
  private readonly third: Man;
  private readonly cast_: THREE.Mesh;
  private readonly doodle: THREE.Mesh;
  private readonly doodleN: number;
  private readonly basket: THREE.Mesh;
  private readonly ropeA: THREE.Mesh;
  private readonly ropeB: THREE.Mesh;
  private readonly ropeC: THREE.Mesh;
  private readonly wheels: THREE.Mesh[] = [];
  private readonly bag: THREE.Mesh;
  private readonly beat: THREE.Mesh;
  private readonly fruit: THREE.Mesh[] = [];
  private readonly sheet: THREE.Mesh;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();

  constructor(club: SceneClub, who: PlayerDef, look: StageLook) {
    super(look, 'room');
    this.shadowAt(0.3, -0.6, 4.4);
    const c1 = club.kit.shirt;
    // ---- the ward: mint walls, a window, a chart that is going the right way, a plant
    this.add(this.prop((b) => {
      roomBoxes(b, { w: 13, d: 10, wall: BACK, floor: [0xd4e6e0, 0xeaf4f0], paint: 0xcfeadd });
      b.box(0, 1.25, BACK + 0.02, 13, 0.12, 0.05, 0x7cc9ab);
      b.box(-3.55, 2.35, BACK + 0.04, 1.8, 1.7, 0.08, 0xffffff);
      b.box(-3.55, 2.35, BACK + 0.08, 1.58, 1.48, 0.05, 0x9fdcff);
      b.box(-3.2, 2.05, BACK + 0.11, 0.9, 0.5, 0.02, 0x86cf62);
      b.box(-3.85, 2.7, BACK + 0.11, 0.6, 0.18, 0.02, 0xffffff);
      b.box(-3.55, 2.35, BACK + 0.12, 0.07, 1.48, 0.04, 0xffffff);
      b.box(4.4, 1.35, BACK + 0.05, 1.5, 2.7, 0.12, 0x8ad0b4);
      b.box(4.4, 1.35, BACK + 0.12, 1.22, 2.4, 0.06, 0xa9e2cb);
      b.box(4.4, 1.95, BACK + 0.16, 0.6, 0.6, 0.04, 0xd8f4ff);
      b.box(3.95, 1.25, BACK + 0.2, 0.1, 0.2, 0.1, GOLD);
      // The bed: an iron frame, a mattress, pillows; the gallows over it with two wheels on it.
      b.box(BED.x, 0.34, BED.z, 2.5, 0.14, 1.3, 0xb9c4cc);
      b.box(BED.x, 0.5, BED.z, 2.44, 0.22, 1.26, 0xffffff);
      for (const [x, h] of [[-1.98, 1.35], [0.5, 1.0]] as const) { for (const z of [-0.62, 0.62]) b.box(x, h / 2, BED.z + z, 0.1, h, 0.1, 0xdfe6ea); b.box(x, h - 0.05, BED.z, 0.1, 0.1, 1.34, 0xdfe6ea); b.box(x, h - 0.4, BED.z, 0.06, 0.08, 1.24, 0xdfe6ea); }
      b.box(-1.62, 0.74, BED.z, 0.56, 0.3, 1.0, 0xffffff, { rotY: 0 });
      b.box(-1.75, 0.98, BED.z, 0.3, 0.36, 0.94, 0xf2f8ff);
      b.box(-1.98, 1.7, BED.z - 0.62, 0.1, 3.0, 0.1, 0x8fa2ae);
      b.box(0.1, 3.2, BED.z - 0.62, 4.3, 0.1, 0.1, 0x8fa2ae);
      b.box(PUL.x, 3.2, BED.z - 0.3, 0.08, 0.08, 0.7, 0x8fa2ae);
      b.box(END.x, 3.2, BED.z - 0.3, 0.08, 0.08, 0.7, 0x8fa2ae);
      // The machine that goes beep, on its trolley; a table with a get well card, a plant.
      b.box(-2.75, 0.5, -1.55, 0.7, 1.0, 0.6, 0xe6eef2);
      b.box(-2.75, 1.36, -1.55, 0.86, 0.72, 0.46, 0x3a4556);
      b.box(-2.75, 1.4, -1.31, 0.7, 0.48, 0.03, 0x102a24);
      b.box(-2.5, 1.09, -1.31, 0.08, 0.07, 0.03, 0xff5a4a);
      b.box(-2.7, 1.09, -1.31, 0.08, 0.07, 0.03, 0xffd23a);
      b.box(-4.75, 0.3, -1.85, 0.5, 0.6, 0.5, 0xc98b6b);
      treeBoxes(b, -4.75, -1.85, 0.5, 0x5fbf45, 0.3);
    }, false));
    const chart = this.picture(1.25, 0.95, 120, (g, w, h) => {
      g.fillStyle = '#fbfbf4';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#26262e';
      g.lineWidth = 8;
      g.strokeRect(4, 4, w - 8, h - 8);
      g.fillStyle = '#e8443a';
      [0.7, 0.62, 0.66, 0.5, 0.42, 0.3, 0.2].forEach((y, i) => g.fillRect(w * (0.12 + i * 0.11), h * y, w * 0.08, h * (0.86 - y)));
    });
    chart.position.set(-1.0, 2.35, BACK + 0.06);
    this.add(chart);
    const crest = this.picture(0.86, 1.0, 90, (g, w, h) => crestOnto(g, club.crest, 0, 0, w, h), true);
    crest.position.set(2.55, 2.4, BACK + 0.06);
    this.add(crest);
    // The line on the screen: one bright beat running across it.
    this.beat = this.add(this.prop((b) => {
      for (const [x, y, w, h] of [[-0.12, 0, 0.12, 0.03], [-0.05, 0.05, 0.03, 0.12], [-0.02, 0.1, 0.03, 0.1], [0.01, -0.02, 0.03, 0.24], [0.04, -0.06, 0.03, 0.12], [0.1, 0, 0.1, 0.03]]) b.box(x, y, 0, w, h, 0.02, 0x6dffb0);
    }, false));

    // ---- him, in striped pyjamas over his shirt number, and the plaster
    const pyj = { ...club.kit, shirt: 0xbfe0ff, shirt2: 0xffffff, pattern: 'stripes' as const, shorts: 0xbfe0ff, socks: 0xbfe0ff };
    this.him = this.cast({ ...who, id: `${who.id}-ward`, number: -1 }, pyj).ready('happy', 'shock', 'joy', 'worry');
    this.wear(this.him, 'head', (b) => {
      const V = 0.075;
      b.box(0, 7.6 * V, 0, 9.5 * V, 1.5 * V, 9.5 * V, 0xffffff);
      b.box(4.75 * V, 7.6 * V, 2.4 * V, 0.2 * V, 1.5 * V, 1.5 * V, 0xff6a5a);
    });
    this.cast_ = this.prop((b) => {
      const V = 0.075;
      b.box(0, -2.4 * V, 0, 4.6 * V, 5.4 * V, 4.6 * V, 0xffffff);
      b.box(0.9 * V, -5.6 * V, 0, 6.6 * V, 1.9 * V, 4.8 * V, 0xffffff);
      b.box(0, 0.1 * V, 0, 4.9 * V, 0.7 * V, 4.9 * V, 0xe6eef2);
      b.box(4.3 * V, -5.2 * V, 0, 0.5 * V, 1.2 * V, 3 * V, 0xffb9a0);
    });
    this.him.rig.legR.add(this.cast_);
    let n = 0;
    this.doodle = this.prop((b) => {
      const V = 0.075;
      const dot = (x: number, y: number, c: number, s = 0.42): void => { for (const k of [-1, 1]) { b.box(x * V, y * V, k * 2.36 * V, s * V, s * V, 0.08 * V, c); n++; } };
      for (const x of [-0.95, 0.95]) { dot(x, -0.95, 0x2f6fe0, 0.7); }
      for (let i = 0; i <= 8; i++) { const u = i / 4 - 1; dot(u * 1.35, -2.1 - (1 - u * u) * 0.85, 0x2f6fe0); }
      for (const y of [-3.2, -3.62]) for (const x of [-0.2, 0.2]) dot(x, y, 0xe8443a, 0.44);
      for (let i = 0; i < 5; i++) dot(-1.7 + i * 0.85, -4.45, i % 2 ? GOLD : 0x2fa84f, 0.5);
    }, false);
    this.doodleN = n;
    this.cast_.add(this.doodle);
    this.sheet = this.add(this.prop((b) => {
      b.box(0, 0, 0, 0.98, 0.07, 1.34, c1, { top: shade(c1, 1.08) });
      b.box(-0.46, 0.01, 0, 0.16, 0.09, 1.36, 0xffffff);
      b.box(0, -0.18, 0.67, 0.98, 0.34, 0.05, c1);
    }));

    // ---- who came
    const [p1, p2, p3] = teamOf(club, 5, false).filter((p) => p.id !== who.id);
    this.carrier = this.cast(p1, club.strip).ready('worry', 'shock', 'happy', 'joy');
    this.artist = this.cast(p2, club.strip).ready('happy', 'shock', 'joy');
    this.third = this.cast(p3, club.strip).ready('happy', 'shock', 'joy');
    const pen = this.prop((b) => { b.box(0, 0.1, 0, 0.1, 0.32, 0.1, 0x2f6fe0); b.box(0, 0.29, 0, 0.055, 0.08, 0.055, INK); });
    this.artist.hold(pen, true);
    this.fuse();

    // ---- the fruit, and what it hangs from
    this.basket = this.add(this.prop((b) => basketBoxes(b)));
    for (const [c, k] of [[0xe8443a, 1], [0xffa22e, 1], [0x86cf3a, 1.0], [0xe8443a, 0.9]] as const) this.fruit.push(this.add(this.prop((b) => { roundBoxes(b, 0.12 * k, c, 0, 0, 0, 5); b.box(0, 0.13, 0, 0.03, 0.07, 0.03, 0x6e4a28); b.box(0.05, 0.14, 0, 0.08, 0.02, 0.05, 0x4fae3a); })));
    const rope = (): THREE.Mesh => this.add(this.prop((b) => b.box(0, 0.5, 0, 0.05, 1, 0.05, 0xc9a26a)));
    this.ropeA = rope();
    this.ropeB = rope();
    this.ropeC = rope();
    for (const x of [PUL.x, END.x]) {
      const w = this.add(this.prop((b) => { b.box(0, 0, 0, 0.3, 0.14, 0.1, 0x55606e); b.box(0, 0, 0, 0.14, 0.3, 0.1, 0x55606e); b.box(0, 0, 0, 0.23, 0.23, 0.1, 0x6b7888); b.box(0, 0, 0.055, 0.08, 0.08, 0.02, GOLD); b.box(0.08, 0.08, 0.055, 0.04, 0.04, 0.02, 0xffffff); }));
      w.position.set(x, PUL.y, PUL.z);
      this.wheels.push(w);
    }
    this.bag = this.add(this.prop((b) => {
      b.box(0, 0.0, 0, 0.34, 0.3, 0.28, 0xe0b878, { top: 0xf0cf98 });
      b.box(0, 0.2, 0, 0.12, 0.1, 0.1, 0x9a6a3c);
      // (The hook that started it.)
      b.box(0, -0.2, 0, 0.05, 0.12, 0.05, 0x8a8f9c); b.box(0.06, -0.27, 0, 0.16, 0.05, 0.05, 0x8a8f9c); b.box(0.13, -0.22, 0, 0.05, 0.1, 0.05, 0x8a8f9c);
    }));
    this.bits(Array.from({ length: 18 }, (_, i) => bit({ t0: W.drop + 0.24, life: 0.8, x: END.x, y: 0.1, z: BED.z, vx: (this.rnd() - 0.5) * 4, vy: 0.6 + this.rnd() * 1.4, vz: this.rnd() * 2, g: 2, drag: 3, size: 0.13, color: i % 2 ? 0xffffff : 0xe4eee9 })));
  }

  protected pose(t: number): void {
    const { a, b, v } = this;
    this.lamps(WARM);
    // ---- how far the weight has gone down: 0 at rest, 1 on the floor, with a bounce on the rope
    const drop = easeIn(W.drop, W.top - 0.06, t);
    const yo = t > W.top - 0.06 ? 0.1 * Math.cos((t - W.top + 0.06) * 13) * Math.exp(-(t - W.top + 0.06) * 2.6) : 0;
    const down = drop - (t > W.top - 0.06 ? yo : 0);
    const footX = lerp(FOOT0.x, PUL.x, down), footY = lerp(FOOT0.y, 2.62, down);

    // ---- the patient: propped on his pillows; then hung out like washing
    const m = this.him;
    wavePose(a, t, false);
    if (t > W.come) { rest(b); arms(b, 0.5, 0.3); head(b, 0, 0); blend(a, a, b, smooth(W.come, W.come + 0.25, t)); }
    // Lying back, the plastered leg up on its rope.
    tip(a, 0.62);
    a[20] = 0.75;
    a[23] = 1.25;
    head(a, -0.02 + 0.03 * Math.sin(t * 5), lerp(-0.55, -0.95, smooth(0.3, 0.8, t)), 0);
    const up = Math.max(0, Math.min(1, down));
    if (up > 0) {
      rest(b);
      const flail = Math.sin(t * 21) * (1 - smooth(W.top + 0.2, W.still + 0.2, t));
      tip(b, Math.PI - 0.06 + 0.1 * Math.sin((t - W.top) * 3.1) * Math.exp(-(t - W.top) * 0.5));
      legs(b, 0.65 + 0.3 * flail, 0.05);
      arms(b, 2.55 + 0.4 * flail, 0.75);
      // (Hanging, his arms fall past his ears.)
      const th = overshoot(W.laugh, W.laugh + 0.28, t, 2);
      if (t > W.laugh) { arm(b, true, lerp(2.55, 1.45, th), 0.35); arm(b, false, 2.7, 0.5); }
      head(b, 0.05, 0.1 * Math.sin(t * 2.6), 0);
      blend(a, a, b, smooth(0.08, 0.85, up));
    }
    m.p.set(a);
    // The hip goes where the foot on the rope puts it.
    const hangX = footX, hangY = footY - 0.86;
    m.put(lerp(BED.x - 0.42, hangX, smooth(0.05, 0.9, up)), BED.z, lerp(Math.PI / 2, Math.PI + 0.12, smooth(0.1, 0.9, up)), lerp(BED.y - 0.26, hangY, up));
    m.face(t < W.drop ? 'happy' : t < W.laugh ? 'shock' : 'joy');
    m.apply();
    this.doodle.geometry.setDrawRange(0, Math.round(ramp(W.draw, W.drawn, t) * this.doodleN) * 36);
    // (The blanket stays where it was; he does not.)
    this.sheet.position.set(BED.x + 0.42, BED.y + 0.03, BED.z);
    this.sheet.scale.set(1, 1 + 0.03 * Math.sin(t * 2.4), 1);

    // ---- the ropes: his foot to the wheel, wheel to wheel, and down to the hook
    m.at.updateMatrixWorld(true);
    m.rig.legR.localToWorld(v.set(0, -0.36, 0));
    this.root.worldToLocal(v);
    this.rope(this.ropeA, v.x, v.y, v.z + 0.02, PUL.x, PUL.y - 0.14, PUL.z);
    this.rope(this.ropeB, PUL.x, PUL.y + 0.15, PUL.z, END.x, END.y + 0.15, PUL.z);
    const bagY = lerp(1.92, 0.62, Math.max(0, down));
    this.rope(this.ropeC, END.x + 0.14, bagY + 0.2, PUL.z, END.x + 0.14, END.y, PUL.z);
    this.bag.position.set(END.x + 0.14, bagY, PUL.z);
    this.bag.rotation.z = 0.05 * Math.sin(t * 3) + 0.1 * yo;
    for (const w of this.wheels) w.rotation.z = -down * 9;

    // ---- the one under the basket: in he comes, all legs; looks for somewhere to put it; finds the hook
    const c = this.carrier;
    const come = ramp(W.knock, W.come, t);
    const over = ramp(W.drawn - 0.3, W.hook, t);
    const cx = lerp(lerp(5.6, 3.05, easeOut(0, 1, come)), END.x + 0.62, over), cz = lerp(-0.35, BED.z + 0.42, over);
    stride(a, come * 3.4 + over * 1, 0.3);
    if ((come >= 1 && over <= 0) || over >= 1) idle(a, t, 1);
    arms(a, 1.5, 0.12, 0.05);
    lean(a, -0.2);
    head(a, -0.05, 0.3 * Math.sin(t * 2.6));
    const let_ = smooth(W.hook + 0.05, W.hook + 0.3, t);
    // He lets go, dusts his hands, all done. (It is not.)
    rest(b);
    const dust = Math.sin(t * 22);
    arms(b, 1.25 + 0.14 * dust, 0, 0.38);
    arm(b, false, 1.25 - 0.14 * dust, 0, 0.38);
    head(b, -0.04);
    blend(a, a, b, let_);
    this.gasp(a, b, t);
    c.p.set(a);
    c.put(cx + 0.35 * smooth(W.drop, W.drop + 0.15, t), cz, lerp(-1.15, -0.95, over) + 0.3 * smooth(W.top, W.top + 0.2, t), 0.04 * Math.abs(Math.sin(t * 9)) * (1 - let_) + 0.2 * bump(W.drop, 0.28, t));
    c.face(t < W.hook ? 'worry' : t < W.drop ? 'happy' : t < W.laugh + 0.15 ? 'shock' : 'joy');
    c.apply();
    // The basket: in his arms, on the hook, and on the floor with a bang.
    if (t < W.hook + 0.05) {
      this.hands(c, v);
      this.basket.position.set(v.x - 0.16, v.y + 0.06, v.z + 0.04);
      this.basket.rotation.set(0, -0.6 + c.at.rotation.y * 0, 0.07 * Math.sin(t * 9));
    } else {
      const k = smooth(W.hook + 0.05, W.hook + 0.22, t);
      this.hands(c, v);
      const hx = END.x + 0.14, hy = bagY - 0.98, hz = PUL.z;
      this.basket.position.set(lerp(this.basket.position.x, hx, k), t < W.drop ? lerp(0.9, hy, k) : Math.max(0.02, hy), lerp(this.basket.position.z, hz, k));
      this.basket.position.x = hx;
      this.basket.position.z = hz;
      this.basket.rotation.set(0, -0.5, 0.05 * Math.sin(t * 4) * (1 - drop) + 0.1 * bump(W.top, 0.3, t));
    }
    // Four of them get away.
    this.fruit.forEach((f, i) => {
      const u = t - W.top + 0.02;
      f.visible = u > 0;
      if (u <= 0) return;
      const [tx, tz] = [[0.95, 0.75], [2.9, 0.55], [1.7, 1.2], [3.4, 0.1]][i];
      const k = easeOut(0, 1.1, u);
      f.position.set(lerp(END.x + 0.14, tx, k), Math.max(0.12, 0.8 + (3.0 + i * 0.4) * u - 6 * u * u + 0) + 0.18 * bump(0.72 + i * 0.05, 0.28, u), lerp(PUL.z + 0.1, tz, k));
      f.rotation.set(k * 7, i, -k * 8);
    });

    // ---- the artist: tongue out, a face on the plaster
    const r = this.artist;
    const at = smooth(W.come - 0.5, W.draw, t);
    const off = smooth(W.drawn, W.drawn + 0.35, t);
    const walkIn = ramp(W.knock - 0.15, W.draw - 0.1, t);
    stride(a, walkIn * 3.2, 0.4);
    if (walkIn >= 1) idle(a, t, 2);
    rest(b);
    arm(b, true, 1.5 + 0.1 * Math.sin(t * 24), 0, 0.02 + 0.12 * Math.sin(t * 17));
    arm(b, false, 1.1, 0.2);
    lean(b, 0.2);
    head(b, 0.06, 0.05, 0.12 * Math.sin(t * 6));
    blend(a, a, b, at * (1 - off));
    if (off > 0) { rest(b); arms(b, 0.75, 0.85); head(b, -0.05); blend(a, a, b, off * (1 - smooth(W.drop, W.drop + 0.1, t))); }
    this.gasp(a, b, t);
    r.p.set(a);
    r.put(lerp(5.0, -0.12, easeOut(0, 1, walkIn)) - 0.5 * smooth(W.drop, W.top, t), -1.86, lerp(lerp(-Math.PI / 2 + 0.1, -0.35, at), 0.1, off), 0);
    r.face(t < W.drop ? 'happy' : t < W.laugh + 0.25 ? 'shock' : 'joy');
    r.apply();
    // ---- and one who came for the grapes
    const g = this.third;
    const wi = ramp(W.knock + 0.35, W.come + 0.35, t);
    stride(a, wi * 2.6, 0.35);
    if (wi >= 1) clapPose(a, t, 4, 8);
    this.gasp(a, b, t);
    g.p.set(a);
    g.put(lerp(6.2, 3.75, easeOut(0, 1, wi)), -1.0, lerp(-Math.PI / 2, -0.75, smooth(0.7, 1, wi)), 0);
    g.face(t < W.drop ? 'happy' : t < W.laugh + 0.35 ? 'shock' : 'joy');
    g.apply();

    // ---- the machine: beep, beep, and rather quicker once he is up there
    const rate = t < W.drop ? 1.1 : t < W.laugh ? 2.6 : 1.6;
    const q = (t * rate) % 1;
    this.beat.position.set(-2.75 + lerp(-0.26, 0.26, q), 1.4, -1.285);
    this.beat.scale.setScalar(0.8 + 0.4 * bump(0.3, 0.3, q));

    // ---- the lens
    const wide = this.aspect > 1.9;
    if (t < W.drawn) {
      const k = smooth(0, W.draw, t);
      const n_ = smooth(W.draw - 0.15, W.drawn, t);
      this.look3(lerp(1.0, 0.75, k) - 0.35 * n_, 1.65, lerp(5.6, 4.9, k) - 1.0 * n_, lerp(0.75, 0.45, k) - 0.35 * n_, lerp(1.3, 1.34, k), -0.8, wide ? 34 : 40);
    } else {
      const k = smooth(W.drawn, W.hook + 0.1, t);
      const l = smooth(W.still, W.laugh + 0.6, t);
      this.look3(lerp(lerp(0.4, 0.95, k), 0.5, l), lerp(1.65, 1.5, k), lerp(lerp(3.9, 5.3, k), 4.7, l), lerp(lerp(0.1, 0.95, k), 0.45, l), lerp(lerp(1.34, 1.5, k), 1.55, l), -0.8, wide ? 34 : 40);
      this.shake(t, W.top, 0.09);
    }
  }

  /** Everyone in the room when he goes up: hands to mouths, dead still; and then they are gone with laughing. */
  private gasp(a: Float32Array, b: Float32Array, t: number): void {
    const k = smooth(W.drop + 0.06, W.drop + 0.2, t);
    if (k <= 0) return;
    rest(b);
    arms(b, 2.05, 0.05, 0.42);
    head(b, -0.24, 0);
    lean(b, -0.06);
    blend(a, a, b, k);
    const l = smooth(W.laugh + 0.2, W.laugh + 0.45, t);
    if (l > 0) {
      rest(b);
      const j = Math.sin(t * 17 + b[0]);
      arms(b, 0.95, 0, 0.6);
      lean(b, 0.12 + 0.1 * j);
      head(b, -0.22 + 0.1 * j);
      hip(b, 0.02 * Math.abs(j));
      blend(a, a, b, l);
    }
  }

  private rope(o: THREE.Mesh, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): void {
    o.position.set(x0, y0, z0);
    this.v2.set(x1 - x0, y1 - y0, z1 - z0);
    const l = this.v2.length();
    o.quaternion.setFromUnitVectors(this.up, this.v2.multiplyScalar(1 / Math.max(1e-4, l)));
    o.scale.set(1, l, 1);
  }

  private readonly v2 = new THREE.Vector3();
  private readonly up = new THREE.Vector3(0, 1, 0);
}

/** A basket of fruit as big as the man under it, its handle at the top (0.95 m over its foot). */
function basketBoxes(b: BoxBuilder): void {
  const C = 0xd09a56, D = 0xb27c3e;
  for (let i = 0; i < 4; i++) b.box(0, 0.06 + i * 0.1, 0, 0.72 + i * 0.05, 0.098, 0.56 + i * 0.05, i % 2 ? C : D);
  b.box(0, 0.45, 0, 0.98, 0.08, 0.8, 0xe0b070);
  for (const s of [-1, 1]) { b.box(s * 0.42, 0.68, 0, 0.07, 0.46, 0.09, D); b.box(s * 0.3, 0.9, 0, 0.2, 0.07, 0.09, D); }
  b.box(0, 0.94, 0, 0.5, 0.07, 0.09, D);
  // The bow, and what is in it: apples, oranges, a pineapple, bananas.
  for (const s of [-1, 1]) b.box(s * 0.13, 0.26, 0.4, 0.2, 0.16, 0.06, 0xe8443a);
  b.box(0, 0.26, 0.42, 0.09, 0.1, 0.07, 0xb52c26);
  roundBoxes(b, 0.15, 0xe8443a, -0.27, 0.58, 0.14, 5);
  roundBoxes(b, 0.15, 0xffa22e, 0.05, 0.6, 0.2, 5);
  roundBoxes(b, 0.14, 0x86cf3a, 0.3, 0.57, 0.12, 5);
  roundBoxes(b, 0.13, 0xe8443a, 0.18, 0.66, -0.12, 5);
  b.box(-0.12, 0.74, -0.08, 0.2, 0.36, 0.2, 0xe0a02e, { top: 0xf2c14b });
  for (const [x, z, h] of [[-0.12, -0.08, 0.3], [-0.2, -0.08, 0.2], [-0.04, -0.08, 0.2], [-0.12, 0.0, 0.2]] as const) b.box(x, 0.92 + h / 2, z, 0.07, h, 0.07, 0x3f9a48);
  for (let i = 0; i < 3; i++) b.box(0.33 - i * 0.05, 0.7 + i * 0.05, -0.02 - i * 0.07, 0.1, 0.26, 0.09, 0xffdf4a, { rotY: 0.3 });
}
