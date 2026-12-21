import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { goalSongs, isGoalSong, type GoalSongId } from '../audio/goalSongs';
import { FOIL, GOLD, GOLD_DARK, GOLD_LIT, INK, LIT, PALE, PARTY, STEEL, WOOD, boxes, pair, plate, tube, wheel, type Box } from './celebBoxes';
import { charMaterialFor } from './characters';

/**
 * A GOAL SONG on the shop's stage (ui/shopStage.ts): a boombox as big as a man, its speakers punching and its lights
 * jumping to the beat, notes floating up out of it, and what the song is made of on top: a golden trumpet, a game pad, a
 * carnival's feathers and drum, an electric guitar, a mirror ball, a rack of lasers. While the song is being tried it
 * moves to the song itself (audio/goalSongs.ts says where the beat is); the rest of the time to a beat of its own.
 *
 * It stands on the ground, 2.3 m wide and 2.7 m tall with its topper, already turned to the stage's lens (YAW: a touch
 * towards the sun, so its front is lit).
 */

interface Look {
  bpm: number;
  /** The case, its trim, the rings round the speakers, and the lights (the meters, the caps, the notes). */
  body: number; trim: number; ring: number;
  lights: readonly number[];
  /** What sits on it, about its own middle, `y` m up; how it moves: nods to the beat, or turns. */
  top: () => THREE.BufferGeometry;
  y: number;
  turns?: boolean;
  /** Something behind it all that stays put (feathers, lasers). */
  back?: () => THREE.BufferGeometry;
}

/** A shape made of boxes, turned about x (leaning across the picture) and moved. */
function leant(list: readonly Box[], roll: number, y = 0, z = 0, x = 0, fx = true): THREE.BufferGeometry {
  const g = boxes(list, fx);
  g.rotateX(roll);
  g.translate(x, y, z);
  return g;
}

function join(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

/** A trumpet as long as the boombox, its bell to the right of the picture and up. */
const goldTrumpet = (): THREE.BufferGeometry => leant([
  // The bell, opening out.
  ...[0.1, 0.12, 0.15, 0.2, 0.27, 0.36].flatMap((r, i): Box[] => wheel(0, 0, -0.5 - i * 0.085, r, i > 3 ? 7 : 5, 0.087, i === 5 ? GOLD_LIT : GOLD, FOIL)),
  ...wheel(0, 0, -1.01, 0.26, 7, 0.02, GOLD_DARK, FOIL),
  // The tube there, back, and there again.
  [0, 0, 0.12, 0.13, 0.13, 1.2, GOLD, FOIL], [0, -0.32, 0.02, 0.11, 0.11, 0.86, GOLD, FOIL],
  [0, -0.16, 0.46, 0.11, 0.42, 0.11, GOLD, FOIL], [0, -0.16, -0.42, 0.11, 0.42, 0.11, GOLD, FOIL],
  [0, 0, 0.8, 0.09, 0.09, 0.3, GOLD_LIT, FOIL], ...wheel(0, 0, 0.98, 0.1, 5, 0.09, PALE, FOIL),
  // Three valves and their buttons.
  ...[-0.17, 0.02, 0.21].flatMap((z): Box[] => [[0, -0.12, z, 0.17, 0.5, 0.14, GOLD_DARK, FOIL], [0, 0.19, z, 0.07, 0.12, 0.07, PALE, FOIL], [0, 0.27, z, 0.14, 0.05, 0.13, PALE, FOIL]]),
], 0.33);

/** A game pad, held up to the lens: a cross, two buttons, and the little lights between them. */
const gamePad = (): THREE.BufferGeometry => leant([
  [0, 0, 0, 0.2, 0.62, 1.5, 0x6a35d8], [0, 0, 0, 0.2, 0.44, 1.72, 0x6a35d8], [-0.02, -0.02, 0, 0.18, 0.7, 1.4, 0x4a1fa8],
  [0.105, 0, 0, 0.02, 0.46, 1.42, 0x2a1466],
  [0.13, 0, 0.44, 0.06, 0.14, 0.4, 0xffd23a, LIT], [0.13, 0, 0.44, 0.06, 0.4, 0.14, 0xffd23a, LIT], [0.165, 0, 0.44, 0.02, 0.1, 0.1, 0xc98512],
  ...plate(0.14, -0.06, -0.34, 0.12, 5, 0.08, 0xff3d8a, false, LIT), ...plate(0.14, 0.08, -0.6, 0.12, 5, 0.08, 0x28c8ff, false, LIT),
  [0.125, -0.12, 0.05, 0.03, 0.06, 0.13, PALE], [0.125, -0.12, -0.12, 0.03, 0.06, 0.13, PALE],
], -0.12);

/** The drum of the parade on its side, green and gold, with a pair of maracas crossed in front. */
const paradeDrum = (): THREE.BufferGeometry => {
  const shake = (roll: number, z: number, c: number): THREE.BufferGeometry => leant([
    ...plate(0, 0.36, 0, 0.19, 7, 0.3, c), ...plate(0, 0.36, 0, 0.13, 5, 0.36, c), [0, 0.36, 0, 0.32, 0.06, 0.39, PALE], [0, 0.0, 0, 0.09, 0.42, 0.09, WOOD],
  ], roll, -0.12, z, 0.44, false);
  return join([
    boxes([
      ...tube(-0.3, 0.3, 0.38, 0.46, 9, (r) => (r % 2 ? 0x18a558 : 0xffd23a)),
      ...plate(0.29, 0, 0, 0.41, 9, 0.04, PALE), ...plate(0.32, 0, 0, 0.14, 5, 0.03, 0xff8a2b), ...plate(-0.2, 0, 0, 0.4, 9, 0.04, INK),
    ], false),
    shake(0.75, 0.16, 0xff3d8a), shake(-0.75, -0.16, 0x28c8ff),
  ]);
};
/** A carnival headdress behind everything: a fan of feathers, each with its eye. */
const feathers = (): THREE.BufferGeometry => join(Array.from({ length: 9 }, (_, i) => {
  const a = ((i - 4) / 4) * 1.18;
  const c = [0xff3d8a, 0xffd23a, 0x20c464, 0x28c8ff][i % 4];
  const d = [0x8a1450, 0xff8a2b, 0x0f6a3a, 0x1a4fb8][i % 4];
  const h = 1.78 - Math.abs(i - 4) * 0.07;
  return leant([
    [0, h * 0.4, 0, 0.05, h * 0.8, 0.06, PALE], [0, h * 0.52, 0, 0.09, 0.2, 0.2, c], [0, h * 0.66, 0, 0.1, 0.28, 0.34, c],
    [0, h * 0.84, 0, 0.11, 0.36, 0.44, c], [0, h * 0.99, 0, 0.1, 0.16, 0.3, c], [0.03, h * 0.83, 0, 0.1, 0.24, 0.22, d], [0.05, h * 0.83, 0, 0.1, 0.1, 0.1, PALE],
  ], a, 0.86, 0, -0.34 - (i % 2) * 0.08, false);
}));

/** An electric guitar with horns, thrown across the front of the amp. */
const guitar = (): THREE.BufferGeometry => {
  const red = 0xe5203c, dark = 0x8e0f24;
  return leant([
    // The body: two horns and a tail.
    [0, -0.5, 0, 0.15, 0.36, 0.5, red], [0, -0.34, 0.24, 0.15, 0.36, 0.2, red], [0, -0.38, -0.23, 0.15, 0.26, 0.2, red], [0, -0.14, 0.31, 0.15, 0.2, 0.13, red],
    [0, -0.72, 0.17, 0.15, 0.26, 0.28, red], [0, -0.72, -0.17, 0.15, 0.24, 0.28, red], [0, -0.88, 0.25, 0.15, 0.16, 0.2, red], [0, -0.86, -0.25, 0.15, 0.14, 0.18, red],
    [-0.05, -0.55, 0, 0.12, 0.6, 0.62, dark],
    // Its plate, pickups, bridge and knobs.
    [0.085, -0.5, 0.02, 0.02, 0.44, 0.34, PALE], [0.1, -0.38, 0, 0.03, 0.09, 0.22, INK], [0.1, -0.55, 0, 0.03, 0.09, 0.22, INK], [0.11, -0.7, 0, 0.04, 0.05, 0.24, STEEL],
    [0.1, -0.68, -0.24, 0.05, 0.07, 0.07, GOLD_LIT, FOIL], [0.1, -0.82, -0.27, 0.05, 0.07, 0.07, GOLD_LIT, FOIL],
    // The neck, its frets, and a head cut like a bolt.
    [0.04, 0.32, 0, 0.09, 1.3, 0.13, 0x5a3216], ...Array.from({ length: 8 }, (_, i): Box => [0.088, -0.16 + i * 0.14, 0, 0.015, 0.02, 0.125, GOLD_LIT, FOIL]),
    [0.02, 1.06, 0.03, 0.1, 0.26, 0.24, INK], [0.02, 1.22, 0.1, 0.1, 0.14, 0.2, INK],
    ...[0, 1, 2].map((i): Box => [0.02, 1.0 + i * 0.09, -0.13 + i * 0.03, 0.07, 0.05, 0.07, PALE]),
    // Strings.
    ...[-0.035, 0, 0.035].map((z): Box => [0.1, 0.18, z, 0.012, 1.72, 0.012, PALE]),
  ], -0.72);
};

/** A mirror ball: rings of little mirrors, pinks and blues among the silver. */
const mirrorBall = (): THREE.BufferGeometry => {
  const list: Box[] = [];
  const R = 0.52, n = 9, cell = (2 * R) / n;
  for (let j = 0; j < n; j++) {
    const y = (j - 4) * cell;
    const r = Math.sqrt(Math.max(0.02, R * R - y * y));
    const m = Math.max(4, Math.round((2 * Math.PI * r) / cell));
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      const k = (i * 7 + j * 5) % 11;
      const c = k === 0 ? 0xff7ab8 : k === 3 ? 0x7ad8ff : k === 6 ? 0xffe07a : (i + j) % 2 ? 0xdfe6f4 : 0xb4bfd6;
      list.push([Math.cos(a) * (r - 0.05), y, Math.sin(a) * (r - 0.05), cell * 0.94, cell * 0.92, cell * 0.94, c, k === 0 || k === 3 || k === 6 ? LIT : FOIL]);
    }
  }
  list.push([0, R + 0.03, 0, 0.16, 0.1, 0.16, STEEL], [0, R + 0.55, 0, 0.03, 1, 0.03, STEEL]);
  return boxes(list, true);
};

/** The great arrow of light everybody is waiting for, pointing down. */
const dropArrow = (): THREE.BufferGeometry => {
  const list: Box[] = [];
  const cy = 0x28e0ff, pk = 0xff3da8;
  [0, 1, 2, 3, 4].forEach((i) => pair([[0, -0.42 + i * 0.13, 0.065 + i * 0.13, 0.16, 0.15, 0.17, cy, LIT]]).forEach((b) => list.push(b)));
  [0, 1, 2, 3, 4].forEach((i) => pair([[0, -0.08 + i * 0.13, 0.065 + i * 0.13, 0.16, 0.15, 0.17, pk, LIT]]).forEach((b) => list.push(b)));
  return boxes(list, true);
};
/** Lasers: a fan of thin beams out of a rail behind it. */
const lasers = (): THREE.BufferGeometry => join([
  leant([[0, 0, 0, 0.2, 0.16, 2.1, INK]], 0, 1.24, 0, -0.32),
  ...Array.from({ length: 9 }, (_, i) => {
    const s = (i - 4) / 4;
    return leant([[0, 0.8, 0, 0.035, 1.6, 0.045, PARTY[i % 6], LIT], [0, 0.04, 0, 0.1, 0.12, 0.1, STEEL]], -s * 0.7, 1.3, -s * 0.8, -0.32);
  }),
]);

const LOOKS: { readonly [k in GoalSongId]: Look } = {
  songtrumpet: { bpm: 126, body: 0xfff3d6, trim: 0x20202a, ring: 0xffbe22, lights: [0xffd23a, 0xff8a2b, 0xffe07a], top: goldTrumpet, y: 1.78 },
  songchip: { bpm: 150, body: 0x2be08a, trim: 0x143c5a, ring: 0x6a35d8, lights: [0xff3d8a, 0xffd23a, 0x28c8ff], top: gamePad, y: 1.78 },
  songsamba: { bpm: 128, body: 0xffa03a, trim: 0x18733e, ring: 0xffe07a, lights: [0x5bf06a, 0xffd23a, 0xff3d8a], top: paradeDrum, y: 1.76, back: feathers },
  songrock: { bpm: 118, body: 0x2c2c36, trim: 0x111118, ring: 0xf4f1e6, lights: [0xff5a2b, 0xffbe22, 0xffffff], top: guitar, y: 1.42 },
  songdisco: { bpm: 122, body: 0xe03aa8, trim: 0x5a1a8a, ring: 0xffe07a, lights: [0x28c8ff, 0xff7ab8, 0xffd23a], top: mirrorBall, y: 1.98, turns: true },
  songdrop: { bpm: 128, body: 0x1b1f4a, trim: 0x0c0e24, ring: 0x28e0ff, lights: [0x28e0ff, 0xff3da8, 0xa8ff3a], top: dropArrow, y: 2.02, back: lasers },
};

const YAW = -1.24;
const SPK_Z = 0.74;
const SPK_Y = 0.64;
const BARS = 7;
const NOTES = 9;

/** The case, with everything on it that doesn't move. */
function caseGeometry(k: Look): THREE.BufferGeometry {
  return boxes([
    [0, 0.68, 0, 0.5, 1.1, 2.3, k.body], [0, 0.68, 0, 0.44, 1.18, 2.22, k.trim], [0, 0.68, 0, 0.42, 1.02, 2.4, k.trim],
    // Feet, handle.
    ...pair([[0, 0.05, 0.85, 0.4, 0.1, 0.3, INK], [0, 1.34, 0.86, 0.14, 0.24, 0.13, k.trim]]), [0, 1.44, 0, 0.16, 0.11, 1.86, k.trim],
    // The speakers' rings and the dark behind the cones, a bolt at each corner.
    ...[-SPK_Z, SPK_Z].flatMap((z): Box[] => [...plate(0.255, SPK_Y, z, 0.45, 11, 0.05, k.ring, false, k.ring === 0xffbe22 || k.ring === 0xffe07a ? FOIL : 0), ...plate(0.285, SPK_Y, z, 0.38, 11, 0.02, INK)]),
    // The deck: a window with a tape in it, and the dark strip the meters jump in.
    [0.255, 0.99, 0, 0.03, 0.3, 0.52, INK], [0.27, 0.99, 0, 0.02, 0.18, 0.42, PALE], ...pair(plate(0.285, 0.99, 0.11, 0.06, 3, 0.02, INK)), [0.285, 0.92, 0, 0.02, 0.03, 0.36, k.lights[0], LIT],
    [0.255, 0.5, 0, 0.03, 0.56, 0.52, INK],
    // Buttons along the top edge.
    ...[0, 1, 2, 3, 4].map((i): Box => [0.26, 1.17, -0.2 + i * 0.1, 0.05, 0.05, 0.075, k.lights[i % 3], LIT]),
  ], true);
}

/** A quaver as chunky as everything else: a head, a stem and a flag. */
const quaver = (): THREE.BufferGeometry => boxes([
  [0, 0, 0.02, 0.09, 0.14, 0.2, 0xffffff], [0, 0.02, 0.02, 0.1, 0.1, 0.24, 0xffffff], [0, 0.22, -0.08, 0.08, 0.42, 0.055, 0xffffff],
  [0, 0.4, -0.14, 0.08, 0.09, 0.16, 0xffffff], [0, 0.32, -0.21, 0.08, 0.12, 0.07, 0xffffff],
], false);

export class SongProp {
  readonly group = new THREE.Group();
  private readonly look: Look;
  private readonly cones: THREE.Mesh[] = [];
  private readonly top: THREE.Mesh;
  private readonly box = new THREE.Group();
  private readonly bars: THREE.InstancedMesh;
  private readonly notes: THREE.InstancedMesh;
  private readonly free: { dispose(): void }[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(readonly id: string) {
    const k = (this.look = LOOKS[isGoalSong(id) ? id : 'songtrumpet']);
    const add = (geo: THREE.BufferGeometry, to: THREE.Object3D = this.group): THREE.Mesh => {
      const m = new THREE.Mesh(geo, charMaterialFor(geo));
      m.castShadow = true;
      to.add(m);
      this.free.push(geo);
      return m;
    };
    this.group.rotation.y = YAW;
    this.group.add(this.box);
    add(caseGeometry(k), this.box);
    const cone = boxes([
      ...plate(0, 0, 0, 0.33, 9, 0.05, STEEL), ...plate(0.03, 0, 0, 0.25, 7, 0.05, k.trim === 0x111118 ? 0x3a3a46 : k.trim), ...plate(0.07, 0, 0, 0.14, 5, 0.06, k.lights[0], false, LIT),
    ], true);
    for (const z of [-SPK_Z, SPK_Z]) {
      const c = add(cone, this.box);
      c.position.set(0.3, SPK_Y, z);
      this.cones.push(c);
    }
    if (k.back) add(k.back());
    this.top = add(k.top());
    this.top.position.y = k.y;
    if (id === 'songrock') this.top.position.set(0.42, k.y, 0.1);
    const lit = new THREE.MeshBasicMaterial();
    const unit = new THREE.BoxGeometry(0.03, 1, 0.054);
    unit.translate(0, 0.5, 0);
    this.bars = new THREE.InstancedMesh(unit, lit, BARS);
    const noteGeo = quaver();
    this.notes = new THREE.InstancedMesh(noteGeo, lit, NOTES);
    this.free.push(unit, noteGeo, lit, this.bars, this.notes);
    const c = new THREE.Color();
    for (let i = 0; i < BARS; i++) this.bars.setColorAt(i, c.setHex(k.lights[Math.min(2, Math.abs(i - 3))]));
    for (let i = 0; i < NOTES; i++) this.notes.setColorAt(i, c.setHex(i % 4 === 3 ? 0xffffff : k.lights[i % 3]));
    this.notes.frustumCulled = false;
    this.box.add(this.bars);
    this.group.add(this.notes);
    this.update(0.4);
  }

  /** `t` seconds on the stage. While this song is playing (the shop's preview) everything moves to it. */
  update(t: number): void {
    const k = this.look;
    const on = goalSongs.playing;
    const live = !!on && on.id === this.id;
    const b = live ? on.beat : (t * k.bpm) / 60;
    // The kick: hard on the beat, gone by the next. In the pickup, a build.
    const f = b - Math.floor(b);
    const force = live ? (on.ending ? 0.7 : b < 0 ? 0.45 : 1) : 0.6;
    const hit = Math.exp(-f * 5) * force;
    const n = Math.floor(b);
    for (const c of this.cones) {
      c.position.x = 0.3 + 0.1 * hit;
      c.scale.set(1, 1 + 0.14 * hit, 1 + 0.14 * hit);
    }
    this.box.scale.set(1, 1 + 0.05 * hit, 1 + 0.025 * hit);
    this.box.rotation.x = Math.sin((b * Math.PI) / 2) * 0.02 * force;
    const T = this.top;
    T.position.y = k.y + 0.07 * hit;
    if (k.turns) T.rotation.y = t * 0.9;
    else {
      T.rotation.x = Math.sin((b * Math.PI) / 2) * 0.09 * (0.4 + force);
      T.scale.setScalar(1 + 0.05 * hit);
    }
    for (let i = 0; i < BARS; i++) {
      // (Each its own dance, quicker at the ends: it reads as music, not as a pulse.)
      const w = 0.5 + 0.5 * Math.sin(b * (2.1 + (i % 3) * 1.3) + i * 1.9);
      const h = 0.06 + 0.42 * Math.min(1, (0.25 + 0.75 * w) * (0.45 + 0.75 * hit) * (0.6 + 0.4 * force));
      this.p.set(0.29, 0.25, (3 - i) * 0.068);
      this.bars.setMatrixAt(i, this.m.compose(this.p, this.q.identity(), this.s.set(1, h, 1)));
    }
    this.bars.instanceMatrix.needsUpdate = true;
    // Notes: one leaves a speaker on every beat, up and outwards, swinging, small and then big and then gone.
    for (let i = 0; i < NOTES; i++) {
      const u = ((((b + i) / NOTES) % 1) + 1) % 1;
      const side = i % 2 ? 1 : -1;
      const born = n - Math.floor(u * NOTES);
      const wob = ((born * 37) % 11) / 11;
      const grow = Math.min(1, u * 6) * Math.min(1, (1 - u) * 4);
      this.p.set(0.42 + 0.25 * u, 0.95 + u * 1.75, side * (0.75 + 0.5 * u + wob * 0.35) + Math.sin(u * 9 + i) * 0.09);
      this.e.set(Math.sin(u * 8 + i * 2) * 0.35, 0, 0);
      this.s.setScalar(Math.max(0.001, grow * (0.85 + wob * 0.4)));
      this.notes.setMatrixAt(i, this.m.compose(this.p, this.q.setFromEuler(this.e), this.s));
    }
    this.notes.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const f of this.free) f.dispose();
    this.free.length = 0;
  }
}
