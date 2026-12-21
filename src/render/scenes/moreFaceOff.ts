import * as THREE from 'three';
import { bump, easeIn, easeOut, lerp, ramp, smooth } from '../../game/scenes/core';
import { FACE as F, type StareEnd } from '../../game/scenes/more';
import type { Kit, PlayerDef } from '../../sim/types';
import {
  FanLine, GOLD, GOLD_L, INK, Man, arm, arms, bit, blend, cheerPose, fitText, head, hip, idle, inkOn, lean, legs, newPose, rest, stride, tip,
  type Bit, type StageLook,
} from '../sceneStage';
import { SKIN, shade } from '../palette';
import { trimColour } from '../unveilStage';
import { MoreStage, hex, type Lamps } from './moreKit';
import { crestOnto } from './paint';

/**
 * THE FACE OFF: the tunnel before a derby. Two captains, foreheads together, their teams behind them, coloured smoke
 * and scarves. You watch his eyes: tap when he blinks and he goes over backwards into his own team like a row of
 * skittles. Too soon and it is yours who sneezes; wait too long and they shake hands like grown ups. Nothing is ever
 * lost here.
 */

export interface FaceSide { name: string; crest: Int32Array; kit: Kit; captain: PlayerDef; men: readonly PlayerDef[] }

const TUNNEL: Lamps = { sky: 0x1a2030, fog: 0x232a3c, near: 16, far: 90, hemiSky: 0xeef2ff, hemiGround: 0x6a6258, hemi: 1.7, sun: 0xfff0d4, sunI: 2.0, fill: 0.45, face: 0.45 };
const HOT: Lamps = { ...TUNNEL, hemiSky: 0xffd8c0, hemiGround: 0x7a4c3c, hemi: 1.8, sunI: 2.2, sun: 0xffe0b8 };

export class FaceOffStage extends MoreStage {
  private readonly mine: Man;
  private readonly his: Man;
  private readonly mates: { m: Man; x: number; z: number; side: -1 | 1; i: number }[] = [];
  private readonly lids: THREE.Mesh;
  private readonly half: THREE.Mesh;
  private readonly brow: THREE.Mesh;
  private readonly bead: THREE.Mesh;
  private readonly stars: THREE.Mesh[] = [];
  private readonly crowd: FanLine;
  private readonly a = newPose();
  private readonly b = newPose();
  private readonly v = new THREE.Vector3();
  /** How it ended, and when (the scene's own clock). */
  private end: StareEnd | null = null;
  private at = 0;

  /** `home`: is it your tunnel (the sign over it, and whose fans are at the end of it)? */
  constructor(us: FaceSide, them: FaceSide, private readonly blink: number, look: StageLook, home = true) {
    super(look, 'room');
    this.shadowAt(0, -0.6, 5);
    const c1 = us.kit.shirt, c2 = them.kit.shirt;
    const t1 = trimColour(us.kit), t2 = trimColour(them.kit);
    // ---- the tunnel: breeze blocks, a rubber floor, pipes and lamps, and the noise at the end of it
    this.add(this.prop((b) => {
      b.box(0, -0.05, -3, 8, 0.1, 22, 0x6a7080);
      b.box(0, 0.004, -3, 3.4, 0.012, 22, 0x4d5464);
      for (let z = -13; z < 8; z += 0.7) b.box(0, 0.012, z, 3.4, 0.01, 0.06, 0x5a6274);
      for (const [s, c, t] of [[-1, c1, t1], [1, c2, t2]] as const) {
        b.box(s * 3.7, 1.7, -3, 0.3, 3.4, 22, 0xd8d2c4);
        for (let z = -13; z < 7; z += 1.1) for (let r = 0; r < 5; r++) if ((r * 3 + Math.round(z * 2)) % 4 === 0) b.box(s * 3.54, 1.5 + r * 0.42, z + (r % 2) * 0.5, 0.03, 0.36, 1.0, 0xc8c1b2);
        b.box(s * 3.52, 0.62, -3, 0.06, 1.24, 22, c);
        b.box(s * 3.51, 1.28, -3, 0.08, 0.1, 22, t);
        b.box(s * 3.2, 3.2, -3, 0.16, 0.16, 22, 0x8a8f9c);
        b.box(s * 2.92, 3.24, -3, 0.1, 0.1, 22, 0xb5652f);
      }
      b.box(0, 3.45, -3, 8, 0.14, 22, 0x3b414e);
      for (let z = -11; z <= 3; z += 3.5) { b.box(0, 3.34, z, 1.8, 0.1, 0.3, 0xfff6d8); b.box(0, 3.38, z, 2, 0.08, 0.44, 0x8a8f9c); }
      // The way out: bright grass, a rail, the light.
      b.box(0, 1.6, -22, 40, 16, 0.2, 0xbfe6ff);
      b.box(0, -0.02, -16, 30, 0.06, 8, 0x8fce56);
      for (let i = 0; i < 5; i++) b.box(0, 0.4 + i * 0.7, -18.6 - i * 0.9, 26, 0.7, 0.9, 0xa7adb8);
      b.box(0, 0.02, -13.6, 30, 0.02, 0.16, 0xffffff);
    }));
    const spots = [];
    for (let r = 0; r < 5; r++) for (let i = 0; i < (this.low ? 10 : 20); i++) spots.push({ x: -9.5 + (i + (r % 2) * 0.5) * (this.low ? 2 : 1), y: 0.75 + r * 0.7, z: -18.6 - r * 0.9, rot: 0 });
    const host = home ? us : them;
    this.crowd = new FanLine(this, spots, { ...host.kit, shirt2: home ? t1 : t2 }, false, () => this.rnd());
    this.add(this.crowd.group);
    // ---- a crest on each wall, and the sign over the way out
    for (const [s, side] of [[-1, us], [1, them]] as const) {
      const p = this.picture(1.5, 1.72, 90, (g, w, h) => {
        g.fillStyle = '#fbfbf4';
        g.fillRect(0, 0, w, h);
        crestOnto(g, side.crest, 8, 8, w - 16, h - 16);
      });
      p.position.set(s * 3.5, 2.15, -1.7);
      p.rotation.y = -s * Math.PI / 2;
      this.add(p);
    }
    const sign = this.picture(3.6, 0.6, 110, (g, w, h) => {
      g.fillStyle = hex(host.kit.shirt);
      g.fillRect(0, 0, w, h);
      fitText(g, `THIS IS ${host.name.toUpperCase()}`, w / 2, h / 2, w - 30, h * 0.62, inkOn(host.kit.shirt));
    });
    sign.position.set(0, 2.94, -5.2);
    this.add(sign);

    // ---- the two of them, and who is behind them
    this.mine = this.cast(us.captain, us.kit, us.captain.role === 'GK').ready('angry', 'happy', 'shout', 'shock', 'sleep');
    this.his = this.cast(them.captain, them.kit, them.captain.role === 'GK').ready('angry', 'happy', 'shock', 'cry');
    const spot: readonly [number, number][] = [[1.42, -0.62], [2.3, -1.1], [1.66, -1.9]];
    for (const [s, side] of [[-1, us], [1, them]] as const) side.men.slice(0, this.low ? 2 : 3).forEach((p, i) => {
      this.mates.push({ m: this.cast(p, side.kit, p.role === 'GK').ready('angry', 'happy', 'shock', 'joy'), x: s * spot[i][0], z: spot[i][1], side: s, i });
    });
    // His eyes: shut, half shut, and a brow that will not keep still.
    const skin = SKIN[them.captain.look.skin % SKIN.length];
    this.lids = this.mask(this.his, [[5, -1.5, 2.4, 2.5, skin], [5, 1.5, 2.4, 2.5, skin], [4.5, -1.5, 0.55, 2.4, INK, 0.08], [4.5, 1.5, 0.55, 2.4, INK, 0.08], [6.9, -1.6, 0.6, 1.9, INK, 0.05], [6.9, 1.6, 0.6, 1.9, INK, 0.05]]);
    this.half = this.mask(this.his, [[5.8, -1.5, 1.1, 2.5, shade(skin, 0.94)], [5.8, 1.5, 1.1, 2.5, shade(skin, 0.94)], [5.2, -1.5, 0.3, 2.5, INK, 0.05], [5.2, 1.5, 0.3, 2.5, INK, 0.05]]);
    this.brow = this.mask(this.his, [[7.3, -1.5, 0.8, 2.2, INK]]);
    this.fuse();
    this.bead = this.add(this.prop((b) => { b.box(0, 0, 0, 0.075, 0.1, 0.075, 0x6fd6ff); b.box(0, 0.07, 0, 0.04, 0.05, 0.04, 0xd8f6ff); }, false));

    const bright = this.own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
    for (let i = 0; i < 4; i++) this.stars.push(this.add(this.prop((b) => { b.box(0, 0, 0, 0.08, 0.26, 0.06, GOLD_L); b.box(0, 0, 0, 0.26, 0.08, 0.06, GOLD_L); b.box(0, 0, 0, 0.16, 0.16, 0.07, GOLD); }, false)));
    for (const o of this.stars) o.material = bright;

    // ---- smoke in both colours along the floor, more as they meet; a last cloud of it as he goes
    const bits: Bit[] = [];
    const n = this.low ? 90 : 260;
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      bits.push(bit({
        t0: -1.2 + (i / n) * 8.2, life: 2.2, x: s * (1.7 + this.rnd() * 1.7), y: 0.1 + this.rnd() * 0.5, z: -2.3 - this.rnd() * 2.6, vx: -s * (0.12 + this.rnd() * 0.3), vy: 0.6 + this.rnd() * 0.7, vz: 0,
        g: -0.05, drag: 0.6, size: 0.14 + this.rnd() * 0.2, spin: 0.9, color: this.rnd() < 0.7 ? (s < 0 ? c1 : c2) : 0xd8dbe2, floor: -9,
      }));
    }
    this.bits(bits);
  }

  /** It is over: how, and at what second. */
  settle(end: StareEnd, t: number): void {
    if (this.end) return;
    this.end = end;
    this.at = t;
  }

  protected pose(t: number): void {
    const { a, b } = this;
    const end = t >= this.at ? this.end : null;
    const u = end ? t - this.at : -1;
    this.crowd.at(t, end === 'won' ? 0.5 + 0.5 * smooth(0, 0.3, u) : 0.45, 0, 0, 1, 0);
    // ---- it gets hot in there
    const heat = smooth(F.bump, F.ask + 1.2, t) * (end ? 1 - smooth(0, 0.6, u) : 1);
    this.lamps(TUNNEL, HOT, heat);
    const walk = ramp(F.step, F.bump, t);
    const press = smooth(F.bump - 0.05, F.bump + 0.04, t) * (end ? 1 - smooth(0, 0.14, u) : 1);
    const push = Math.sin(t * 5.2) * 0.02 * press + Math.sin(t * 27) * 0.005 * press;
    const fly = end === 'won' ? easeOut(0.05, 0.6, u) : 0;

    // ---- the two captains
    for (const [m, s] of [[this.mine, -1], [this.his, 1]] as const) {
      const mineSide = s < 0;
      stride(a, walk * 1.5 + (mineSide ? 0 : 0.5), 0.35);
      arms(a, 0, 0.34);
      lean(a, 0.12);
      let x = s * lerp(2.3, 0.73, easeIn(0, 1, walk) * 0.4 + walk * 0.6);
      let z = 0;
      let y = 0;
      let face = -s * 0.64;
      // Nose to nose, fists down, a little shove in it either way.
      rest(b);
      arms(b, -0.28, 0.4);
      legs(b, 0.22, -0.3, 0.06);
      lean(b, 0.3 + 0.03 * Math.sin(t * 5.2 * 1) * -s);
      head(b, 0.04 + 0.02 * Math.sin(t * 26), 0, -s * 0.0);
      blend(a, a, b, smooth(F.bump - 0.12, F.bump, t));
      x += push;
      if (end) {
        if (end === 'won' && !mineSide) {
          // Back he goes: heels, arms, over, and into the man behind him.
          rest(b);
          const flail = Math.sin(t * 26) * (1 - smooth(0.45, 0.6, u));
          arms(b, 1.9 + 0.5 * flail, 0.8);
          legs(b, 0.5 - 0.3 * flail, 0.3 + 0.3 * flail, 0.1);
          // (He ends up sat on the floor, legs out in front of him, seeing stars.)
          const sat = smooth(0.34, 0.52, u);
          legs(b, lerp(0.5 - 0.3 * flail, 1.5, sat), lerp(0.3 + 0.3 * flail, 1.42, sat), 0.16);
          arms(b, lerp(1.9 + 0.5 * flail, -0.5, sat), lerp(0.8, 0.35, sat));
          tip(b, 0.5 * bump(0.04, 0.5, u) + 0.14 * sat);
          hip(b, -0.3 * sat);
          head(b, 0.05, 0.25 * Math.sin(u * 4.2) * sat, 0.24 * Math.sin(u * 4.2 + 1) * sat);
          blend(a, a, b, smooth(0, 0.1, u));
          x = lerp(x, 0.98, fly);
          z = 0.32 * fly;
          y = 0.42 * bump(0.03, 0.46, u) + 0.06 * bump(0.52, 0.16, u);
          face = lerp(face, -0.5, fly);
        } else if (end === 'won') {
          // Arms folded. He has not moved an inch.
          rest(b);
          arms(b, 1.15, -0.02, 0.92);
          lean(b, -0.12);
          legs(b, 0, 0, 0.12);
          head(b, -0.12, 0, 0.12 * Math.sin(u * 4) * smooth(0.5, 0.7, u));
          blend(a, a, b, smooth(0.35, 0.6, u));
          face = lerp(face, 0.22, smooth(0.35, 0.7, u));
          x = lerp(x, -0.42, smooth(0.3, 0.7, u));
          y = 0.05 * bump(0.32, 0.2, u);
        } else if (end === 'early' && mineSide) {
          // Ah. Ah. ATCHOO.
          rest(b);
          const up = smooth(0, 0.4, u) * (1 - smooth(0.42, 0.5, u));
          const out = easeOut(0.44, 0.54, u) * (1 - smooth(0.95, 1.25, u));
          arms(b, lerp(0.3, 1.9, up) + 0.6 * out, 0.1, 0.45);
          lean(b, -0.3 * up + 0.75 * out);
          head(b, -0.5 * up + 0.5 * out);
          hip(b, -0.08 * out);
          blend(a, a, b, smooth(0, 0.15, u));
          x = lerp(x, -0.74, smooth(0, 0.3, u));
          y = 0.14 * bump(0.44, 0.2, u);
        } else {
          rest(b);
          idle(b, t, s);
          head(b, 0.05, 0);
          if (end === 'early') { arms(b, 1.7 * bump(0.5, 0.9, u), 0.4, 0.3); lean(b, -0.25 * bump(0.46, 0.8, u)); }
          blend(a, a, b, smooth(0.05, 0.4, u));
          x = lerp(x, s * 0.7, smooth(0, 0.45, u));
        }
        if (end !== 'won') {
          // Then they laugh, and shake on it.
          const from = end === 'early' ? 1.1 : 0.4;
          const k = smooth(from, from + 0.3, u);
          rest(b);
          const pump = 0.16 * Math.sin((u - from) * 17) * smooth(from + 0.25, from + 0.4, u) * (1 - smooth(from + 1.1, from + 1.3, u));
          // (The hands on the lens's far side would be hidden: his left, the other's right.)
          // (Turned to you, the near hands meeting in the middle.)
          arm(b, !mineSide, 0.95 + pump, 0.85);
          arm(b, mineSide, 0.1, 0.2);
          hip(b, 0.05 * Math.abs(pump));
          head(b, -0.06 + pump * 0.4, mineSide ? 0.35 : -0.35, (mineSide ? -1 : 1) * 0.08);
          blend(a, a, b, k);
          face = lerp(face, -s * 0.3, k);
          x = lerp(x, s * 0.74, k);
        }
      }
      m.p.set(a);
      m.put(x, z, face, y);
      const angry = t > F.bump - 0.3;
      if (mineSide) m.face(!end ? (angry ? 'angry' : null) : end === 'won' ? (u > 0.35 ? 'happy' : 'angry') : end === 'early' ? (u < 0.42 ? 'sleep' : u < 0.95 ? 'shout' : 'happy') : u > 0.4 ? 'happy' : 'angry');
      else m.face(!end ? (angry ? 'angry' : null) : end === 'won' ? 'shock' : end === 'early' ? (u < 0.44 ? 'angry' : u < 1.1 ? 'shock' : 'happy') : u > 0.4 ? 'happy' : null);
      m.apply();
    }

    // ---- his eyes: they water, they droop, and then they go
    const on = t > F.ask - 0.1 && (!end || end === 'missed');
    const s = t - this.blink;
    const shut = (s >= 0 && s < 0.26) || (s > 0.4 && s < 0.6);
    const lidsOn = (on && t < this.blink + F.window && shut) || (end === 'won' && u < 0.1);
    this.lids.visible = lidsOn;
    // (Two false alarms on the way: a droop, a twitch. Eyes open for both.)
    this.half.visible = on && !lidsOn && !end && ((s > -0.9 && s < -0.72) || (s > -0.34 && s < -0.12));
    this.brow.visible = on && !end && !lidsOn && Math.sin(t * 31) > 0.2 && s > -0.62 && s < -0.36;
    // A bead of sweat, all the way down.
    const drop = ramp(F.ask, this.blink, t);
    this.bead.visible = drop > 0 && !end;
    if (this.bead.visible) {
      this.onHead(this.his, 5.0, lerp(8.4, 0.8, drop), 3.3, this.v);
      this.bead.position.copy(this.v);
    }

    this.stars.forEach((o, i) => {
      o.visible = end === 'won' && u > 0.55;
      if (!o.visible) return;
      const q = u * 4.4 + (i / 4) * Math.PI * 2;
      this.onHead(this.his, 0, 11.6, 0, this.v);
      o.position.set(this.v.x + Math.cos(q) * 0.5, this.v.y + 0.05 * Math.sin(q * 2), this.v.z + Math.sin(q) * 0.5);
      o.rotation.y = -q;
      o.scale.setScalar(smooth(0.55, 0.7, u));
    });

    // ---- the ones behind: chests out; then half of them are skittles
    for (const { m, x, z, side, i } of this.mates) {
      idle(a, t, i + side);
      arms(a, 0.05, 0.36);
      lean(a, 0.06);
      head(a, 0.02, side * 0.25);
      let px = x + side * lerp(0.7, 0, easeOut(0, F.bump, t));
      let pz = z;
      let pf = -side * (end === 'won' && side < 0 ? 0.4 : 0.95);
      let y = 0;
      let mood: 'angry' | 'happy' | 'shock' | 'joy' = 'angry';
      if (end === 'won' && side < 0) {
        cheerPose(b, t, i);
        const k = smooth(0.12 + i * 0.06, 0.36 + i * 0.06, u);
        blend(a, a, b, k);
        y = 0.3 * Math.abs(Math.sin(t * 8 + i)) * k;
        mood = i % 2 ? 'happy' : 'joy';
      } else if (end === 'won') {
        // One after another, each on to the next, like skittles that will not quite lie down.
        const line = smooth(0, 0.3, u);
        px = lerp(px, 1.5 + i * 0.72, line);
        pz = lerp(z, -0.12 - i * 0.1, line);
        pf = lerp(-0.95, -1.4, line);
        const hit = 0.4 + i * 0.15;
        const k = easeIn(hit, hit + 0.2, u);
        rest(b);
        arms(b, 1.75 + 0.35 * Math.sin(t * 24 + i) * (1 - smooth(hit + 0.4, hit + 0.8, u)), 0.75);
        legs(b, 0.55 * k, 0.32 * k, 0.05);
        tip(b, 0.62 * k + 0.09 * bump(hit + 0.2, 0.2, u));
        hip(b, -0.02 * k);
        head(b, 0.12 * k, 0.55 * smooth(1.1, 1.4, u));
        blend(a, a, b, smooth(hit - 0.06, hit + 0.08, u));
        px += (0.12 + 0.05 * i) * k;
        mood = 'shock';
      } else if (end) {
        mood = u > 0.6 ? 'happy' : u > 0.4 && end === 'early' ? 'shock' : 'angry';
        if (u > 0.5 && end === 'early') { a[8] = 0; head(a, -0.2 + 0.12 * Math.sin(t * 15 + i), side * 0.2); }
      } else if (t > F.bump && t < F.bump + 0.4) a[1] += 0.03 * bump(F.bump, 0.3, t);
      m.p.set(a);
      m.put(px, pz, pf, y);
      m.face(mood);
      m.apply();
    }

    // ---- the lens: in between them, closer and closer; and back out when it breaks
    const wide = this.aspect > 1.9;
    const close = smooth(F.bump - 0.25, F.ask + 0.15, t);
    const creep = ramp(F.ask, this.blink + F.window, Math.min(t, end ? this.at : t));
    const px = 0.0, pz = lerp(lerp(6.4, 5.4, easeOut(0, F.bump, t)), lerp(3.35, 2.85, creep), close);
    const back = end ? smooth(0.02, 0.36, u) : 0;
    const tx = end === 'won' ? lerp(0, 0.35, back) : 0;
    this.look3(lerp(px, end === 'won' ? -0.35 : 0, back), lerp(lerp(0.95, 1.42, close), 1.35, back), lerp(pz, 5.1, back), tx, lerp(lerp(1.25, 1.45, close), 1.08, back), 0, lerp(lerp(33, 27, close), 33, back) * (wide ? 1 : 1.12));
    this.shake(t, F.bump, 0.07);
    if (end === 'won') this.shake(t, this.at + 0.55, 0.1);
    if (end === 'early') this.shake(t, this.at + 0.46, 0.08);
  }
}
