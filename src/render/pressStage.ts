import * as THREE from 'three';
import { CREST_H, CREST_W, crestFor, crestPixels } from '../core/crest';
import { stripeSafeKit } from '../core/noStripeClash';
import {
  BACK_Z, REPORTERS, REPORTER_AT, SEAT_X, TABLE, WALL_Z, newPressFrame, pressFrame, type PressCue, type PressFace, type PressFrame,
} from '../game/pressRoom';
import type { PuppetPose } from '../game/sideShow';
import type { PressMood } from '../meta/press';
import type { Kit, PlayerDef } from '../sim/types';
import { CHAR_SCALE, Footballer, HAND_Y, VU, charMaterialFor, type FootballerRig } from './characters';
import { shadesGeometry } from './looks';
import { drawWithPixelFont, pxFont } from './pixelFont';
import { SKIN } from './palette';
import { faceGeometry } from './sceneStage';
import { trimColour } from './unveilStage';
import { BoxBuilder } from './voxel';
import { drawOnce } from './warm';

/**
 * THE PRESS CONFERENCE's room (game/pressRoom.ts says where everyone is and what the lens sees): the manager and your
 * own captain, in your kit and everything the shop has put on it, behind a table in your club's colours with a wall of
 * your sponsors and your crest behind them; seven reporters with pads, microphones, a camera and a phone; the sound
 * man's furry microphone hanging over it all.
 *
 * Its own scene, drawn by the game's own renderer over the whole frame (World.overlay, like render/unveilStage.ts): no
 * second WebGL context. Nothing here casts a shadow, nothing is allocated per frame, and all of it goes with dispose().
 */

const INK = 0x1c1c22;
const CREAM = 0xfbfbf4;
const STEEL = 0x8f939c;
const STATS = { pace: 30, shooting: 1, passing: 1, dribbling: 1, defending: 1, keeping: 1, stamina: 90 };
const suit = (shirt: number): Kit => ({ shirt, shirt2: shirt, pattern: 'plain', shorts: 0x20232c, socks: 0x20232c, gk: shirt });
const person = (id: string, skin: number, hair: number, hairColor: number, beard: number): PlayerDef => ({
  id: `press-${id}`, name: id, number: 0, role: 'MF', stats: STATS, look: { skin, hair, hairColor, beard, boots: INK },
});
/** The same manager as in the dugout (render/sideStage.ts). */
const MANAGER: [PlayerDef, Kit] = [person('manager', 0, 2, 5, 0), suit(0x343844)];
/** The reporters, as game/pressRoom.ts REPORTERS lists them. */
const CREW: readonly [PlayerDef, Kit][] = [
  [person('dot', 1, 7, 4, 0), suit(0x8a5cf6)],
  [person('max', 4, 3, 0, 1), suit(0x2bb5a8)],
  [person('iris', 3, 4, 6, 0), suit(0xf4f1e4)],
  [person('click', 0, 6, 3, 0), suit(0x3a3f4e)],
  [person('bert', 1, 0, 5, 2), suit(0xb98a4e)],
  [person('pip', 2, 7, 1, 0), suit(0x5cc8f5)],
  [person('viv', 5, 8, 0, 0), suit(0xff8a2b)],
];
/** Pip's size beside the others'. */
const SMALL = 0.74;
const HIP_M = 5 * VU * CHAR_SCALE;

const css = (hex: number): string => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;
const lum = (hex: number): number => (((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114) / 255;
const shade = (hex: number, f: number): number => {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
};

/** The boards behind them: invented sponsors, as the career's own (meta/events.ts). */
const SPONSORS = ['PIXEL PIZZA', 'BLOCK JUICE', 'VOXEL TOYS', 'CUBE CARS', 'BRICK BIKES', 'SQUARE SNACKS'] as const;

export interface PressClub {
  name: string;
  short: string;
  kit: Kit;
  /** The shirt sponsor running now, if any: it gets the most tiles. */
  sponsor?: string;
}

function crestInto(g: CanvasRenderingContext2D, crest: Int32Array, x: number, y: number, k: number): void {
  for (let v = 0; v < CREST_H; v++) for (let u = 0; u < CREST_W; u++) {
    const c = crest[v * CREST_W + u];
    if (c < 0) continue;
    g.fillStyle = css(c);
    g.fillRect(x + u * k, y + v * k, k, k);
  }
}

/** Text in the pixel face, as big as fits `w`. */
function fitText(g: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, size: number): void {
  g.font = pxFont(size);
  const m = g.measureText(text).width;
  if (m > w) g.font = pxFont(Math.floor((size * w) / m));
  g.fillText(text, x, y);
}

/** The wall of sponsors: cream tiles, your crest and a sponsor turn about, a band of your colour along the top. */
function paintWall(g: CanvasRenderingContext2D, club: PressClub, kit: Kit, crest: Int32Array): void {
  const W = g.canvas.width, H = g.canvas.height;
  g.fillStyle = css(CREAM);
  g.fillRect(0, 0, W, H);
  const band = 46;
  g.fillStyle = css(kit.shirt);
  g.fillRect(0, 0, W, band);
  g.fillStyle = css(lum(kit.shirt) > 0.6 ? INK : CREAM);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const cw = 176, chh = 104;
  for (let x = cw; x < W; x += cw * 2.4) fitText(g, club.name.toUpperCase(), x, band / 2 + 2, cw * 2.1, 26);
  const names = club.sponsor ? [club.sponsor, SPONSORS[0], club.sponsor, SPONSORS[2]] : SPONSORS;
  let n = 0;
  for (let r = 0; band + r * chh < H; r++) {
    for (let c = -1; c * cw < W; c++) {
      const x = c * cw + (r % 2 ? cw / 2 : 0);
      const y = band + r * chh;
      g.fillStyle = (c + r) % 2 ? '#fbfbf4' : '#efeadc';
      g.fillRect(x, y, cw, chh);
      if ((c + r) % 2 === 0) {
        // (Printed pale: the two men in front of it are what is looked at.)
        g.globalAlpha = 0.5;
        crestInto(g, crest, Math.round(x + cw / 2 - CREST_W * 1.5), Math.round(y + chh / 2 - CREST_H * 1.5), 3);
        g.globalAlpha = 1;
      } else {
        const [a, b] = names[n++ % names.length].split(' ');
        g.fillStyle = '#a7a294';
        fitText(g, a, x + cw / 2, y + chh / 2 - 13, cw - 22, 30);
        if (b) fitText(g, b, x + cw / 2, y + chh / 2 + 17, cw - 22, 30);
      }
    }
  }
}

/** The cloth on the front of the table: your colour, your crest in the middle, your name either side of it. */
function paintCloth(g: CanvasRenderingContext2D, club: PressClub, kit: Kit, trim: number, crest: Int32Array): void {
  const W = g.canvas.width, H = g.canvas.height;
  g.fillStyle = css(kit.shirt);
  g.fillRect(0, 0, W, H);
  g.fillStyle = css(shade(kit.shirt, 0.86));
  for (let x = 0; x < W; x += 64) g.fillRect(x, 0, 6, H);
  g.fillStyle = css(trim);
  g.fillRect(0, 0, W, 12);
  g.fillRect(0, H - 10, W, 10);
  crestInto(g, crest, W / 2 - (CREST_W * 5) / 2, H / 2 - (CREST_H * 5) / 2 + 2, 5);
  g.fillStyle = css(lum(kit.shirt) > 0.6 ? INK : CREAM);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const s of [-1, 1]) fitText(g, club.name.toUpperCase(), W / 2 + s * (W * 0.275), H / 2 + 6, W * 0.38, 60);
}

/** A soft round flash with a thin star across it. */
function flashTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.24, 'rgba(255,255,250,0.95)');
  r.addColorStop(0.5, 'rgba(220,235,255,0.32)');
  r.addColorStop(1, 'rgba(200,220,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  g.fillStyle = 'rgba(255,255,255,0.85)';
  g.fillRect(2, 31, 60, 2);
  g.fillRect(31, 2, 2, 60);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

class Puppet {
  readonly rig: FootballerRig;
  private readonly faces = new Map<PressFace, THREE.Mesh>();
  private on: PressFace | null = null;

  constructor(readonly fb: Footballer, private readonly k = 1) {
    this.rig = fb.rig;
    if (k !== 1) fb.group.scale.setScalar(CHAR_SCALE * k);
  }

  /** The faces he will need. A squad skin with a head of its own (a shark, a robot) keeps its own face: its body says it. */
  ready(make: (m: PressFace) => THREE.Mesh, ...moods: PressFace[]): this {
    if (this.fb.squadSkin && this.fb.squadSkin !== 'squadgold') return this;
    for (const m of moods) {
      const mesh = make(m);
      mesh.visible = false;
      this.rig.head.add(mesh);
      this.faces.set(m, mesh);
    }
    return this;
  }

  face(m: PressFace | null): void {
    if (m === this.on) return;
    const was = this.on && this.faces.get(this.on);
    if (was) was.visible = false;
    const now = m && this.faces.get(m);
    if (now) now.visible = true;
    this.on = m;
  }

  apply(p: PuppetPose): void {
    const g = this.fb.group;
    const r = this.rig;
    g.position.set(p.x, p.y + (1 - this.k) * HIP_M * p.sit, p.z);
    g.rotation.y = -Math.PI / 2 + p.yaw;
    r.body.rotation.set(p.roll, 0, p.lean);
    r.torso.rotation.set(0, p.twist, p.torso);
    r.head.rotation.set(p.headRoll, p.headYaw, p.head);
    r.armL.rotation.set(p.alx, p.aly, p.alz);
    r.armR.rotation.set(p.arx, p.ary, p.arz);
    r.legL.rotation.set(p.spread, 0, p.sit * 1.5 + p.legL);
    r.legR.rotation.set(-p.spread, 0, p.sit * 1.5 + p.legR);
  }
}

/** The squarest frame (width over height) the shots are used in as they are: see aim(). */
const WIDE = 1.9;
/** The share of the frame's right the shots leave to the cards: past it (a phone's notch pushes them in) see aim(). */
const CARDS = 0.375;

/** `next`: how much waiting it has left (it runs down faster the busier the cameras are); `size`: 1 as it goes off, 0 out. */
interface Flash { sprite: THREE.Sprite; next: number; size: number }

const NOTES = 22;
const FLASHES = 9;

export class PressStage {
  /** The whole frame is this picture (World.overlay): nothing of the menu's pitch is drawn under it. */
  readonly full = true;
  /** Run before each draw with the frame's step (s): one clock, the world's own. */
  onFrame: ((dt: number) => void) | null = null;
  /** What to draw: the runner keeps it up to date (ui/pressRoom.ts). */
  readonly cue: PressCue = { phase: 'intro', t: 0, time: 0, mood: 'nervous', tone: 'balanced', act: 0, fit: 'fine', asker: 0, good: 1 };
  /** The share of the frame's width, from the right, that the answer cards take (ui/pressRoom.ts measures it). */
  cards = 0;
  private readonly frame: PressFrame = newPressFrame();
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(30, 2, 0.1, 60);
  private readonly mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly lit = new THREE.MeshBasicMaterial({ vertexColors: true });
  private readonly flashMat: THREE.SpriteMaterial;
  private readonly free: { dispose(): void }[] = [];
  private readonly geos = new Map<string, THREE.BufferGeometry>();
  private readonly flashLight = new THREE.DirectionalLight(0xffffff, 0);
  private readonly manager: Puppet;
  private readonly captain: Puppet;
  private readonly crew: Puppet[] = [];
  /** The front row's hands: the table's lens stands in among the reporters, so there they are all that is seen of them. */
  private readonly hands: THREE.Mesh[] = [];
  private readonly shades: THREE.Mesh | null = null;
  private readonly mics: THREE.Mesh[] = [];
  private readonly bottle: THREE.Mesh;
  private readonly fist: THREE.Mesh;
  private readonly mug: THREE.Mesh;
  private readonly papers: THREE.Mesh;
  private readonly boom: THREE.Mesh;
  private readonly weed: THREE.Mesh;
  private readonly moodAt = new THREE.Group();
  private readonly moods: Record<PressMood, THREE.Mesh[]>;
  private readonly notes: THREE.InstancedMesh;
  private readonly flashes: Flash[] = [];
  private readonly size = new THREE.Vector2();
  private readonly v = new THREE.Vector3();
  private readonly tmp = new THREE.Object3D();
  private readonly capTop: number;
  private glow = 0;
  private seed = 11;
  private last = -1;
  private warmed = false;

  /** `kit`: your kit as worn (meta/style.ts styleSide: the design, the looks, the squad skin). `calm`: no light pulses. */
  constructor(captain: PlayerDef, kit: Kit, club: PressClub, private readonly calm = false) {
    const safe = stripeSafeKit(club.kit);
    const trim = trimColour(safe);
    const crest = crestPixels(crestFor(club.name, club.short, club.kit), club.short, club.name);
    const s = this.scene;
    s.background = new THREE.Color(0x2b3140);
    s.add(new THREE.HemisphereLight(0xffffff, 0x8d93a6, 1.75));
    const key = new THREE.DirectionalLight(0xfff4e2, 1.75);
    key.position.set(1.6, 4.4, 6);
    const back = new THREE.DirectionalLight(0xe6efff, 1.15);
    back.position.set(-1.2, 4, -5);
    this.flashLight.position.set(0.4, 1.6, 6);
    s.add(key, back, this.flashLight);

    // ---- the room
    s.add(this.mesh('room', () => this.room(safe.shirt, trim)));
    s.add(this.mesh('lamps', () => this.lamps(), this.lit));
    const wall = this.board(1408, 464, 11, 3.62, (g) => paintWall(g, club, safe, crest));
    wall.position.set(0, 2.02, WALL_Z + 0.06);
    const cloth = this.board(1408, 288, TABLE.w, 0.9, (g) => paintCloth(g, club, safe, trim, crest));
    cloth.position.set(0, 0.45, TABLE.z + TABLE.d / 2 + 0.012);
    s.add(wall, cloth);

    // ---- the two behind the table
    this.manager = new Puppet(new Footballer(MANAGER[0], MANAGER[1], false));
    this.manager.rig.torso.add(this.mesh('tie', () => this.tie(trim === CREAM || trim === INK ? safe.shirt : trim)));
    this.captain = new Puppet(new Footballer(captain, kit, captain.role === 'GK'));
    this.capTop = this.captain.fb.topUp;
    this.manager.ready((m) => this.faceOf(m, MANAGER[0]), 'shock', 'shout', 'happy', 'worry', 'joy');
    this.captain.ready((m) => this.faceOf(m, captain), 'worry', 'angry', 'happy', 'sad', 'joy', 'shock');
    s.add(this.manager.fb.group, this.captain.fb.group);
    this.fist = this.mesh('fist', () => this.gear('mic', 0xffd23a));
    this.manager.rig.armR.add(this.fist);
    const sg = shadesGeometry('shades', VU);
    if (sg) {
      this.shades = new THREE.Mesh(sg, charMaterialFor(sg));
      this.shades.visible = false;
      this.manager.rig.head.add(this.shades);
    }

    // ---- the reporters, each with a lanyard and their own tools
    CREW.forEach(([def, k], i) => {
      const r = REPORTERS[i];
      const p = new Puppet(new Footballer(def, k, false), r.small ? SMALL : 1);
      p.rig.torso.add(this.mesh(`pass${i}`, () => this.pass(r.colour)));
      if (r.gear === 'camera') p.rig.head.add(this.mesh('camera', () => this.camera()));
      else {
        const tool = r.gear;
        p.rig.armR.add(this.mesh(`gear${i}`, () => this.gear(tool, r.colour)));
        if (tool === 'notepad' || tool === 'pencil') p.rig.armL.add(this.mesh('pad', () => new BoxBuilder().box(0.02, HAND_Y - 0.06, 0.1, 0.3, 0.03, 0.24, CREAM, { top: 0xffffff }).box(0.16, HAND_Y - 0.055, 0.1, 0.03, 0.05, 0.24, 0xec4a3e)));
      }
      // (A camera at the eye has no face behind it to see.)
      if (r.gear !== 'camera') p.ready((m) => this.faceOf(m, def), 'shock', 'joy', ...(i === 4 ? ['sleep' as const] : []));
      s.add(p.fb.group);
      this.crew.push(p);
    });
    // (Theirs, seen from the table's side of the lens: along the foot of the frame.)
    [[-1.86, 'mic', 0xff8a2b], [-1.2, 'phone', 0x5cc8f5], [1.12, 'phone', 0xff5ca8], [1.8, 'mic', 0xffd23a]].forEach(([x, kind, c], i) => {
      const m = this.mesh(`hand${i}`, () => this.hand(kind as 'phone' | 'mic', c as number, SKIN[(i * 2 + 1) % SKIN.length]));
      m.position.set(x as number, 0, 2.55 + (i % 2) * 0.16);
      this.hands.push(m);
      s.add(m);
    });

    // ---- on the table
    const cubes = [0xff8a2b, 0x2bb5a8, 0xffd23a, 0x8a5cf6, 0xff5ca8, 0x5cc8f5];
    [-1.32, -0.42, -0.14, 0.15, 0.44, 1.3].forEach((x, i) => {
      const m = this.mesh(`mic${i}`, () => this.tableMic(cubes[i]));
      m.position.set(x, TABLE.y, TABLE.z + 0.02 + (i % 2) * 0.1);
      m.rotation.y = x < 0 ? 0.25 : -0.25;
      this.mics.push(m);
      s.add(m);
    });
    this.bottle = this.mesh('bottle', () => new BoxBuilder().box(0, 0.12, 0, 0.11, 0.24, 0.11, 0x7fd0f5).box(0, 0.13, 0, 0.116, 0.09, 0.116, CREAM).box(0, 0.27, 0, 0.07, 0.06, 0.07, 0x2f7be8));
    this.mug = this.mesh('mug', () => new BoxBuilder().box(0, 0.075, 0, 0.15, 0.15, 0.15, safe.shirt).box(0, 0.152, 0, 0.11, 0.01, 0.11, 0x7a4a26).box(0.1, 0.08, 0, 0.05, 0.09, 0.04, safe.shirt));
    this.papers = this.mesh('papers', () => new BoxBuilder().box(0, 0, 0, 0.34, 0.035, 0.25, 0xf7f7f2, { top: 0xffffff }).box(0, 0.02, -0.06, 0.24, 0.006, 0.02, STEEL).box(0, 0.02, 0, 0.24, 0.006, 0.02, STEEL));
    s.add(this.bottle, this.mug, this.papers);

    // ---- over it: the sound man's microphone; across it, on a bad day, the tumbleweed
    this.boom = this.mesh('boom', () => {
      const b = new BoxBuilder();
      b.box(0, 0, 0, 0.62, 0.22, 0.24, 0x6d7280, { top: 0x8a90a0 });
      b.box(-0.33, 0, 0, 0.08, 0.16, 0.18, 0x5b606d);
      b.box(0.33, 0, 0, 0.08, 0.16, 0.18, 0x5b606d);
      for (let i = 0; i < 16; i++) b.box(-0.28 + (i % 8) * 0.08, i < 8 ? -0.13 : 0.13, ((i * 5) % 3 - 1) * 0.07, 0.03, 0.05, 0.03, 0x9aa0ae);
      for (let i = 0; i < 12; i++) b.box(0.42 + i * 0.3, 0.06 + i * 0.12, 0, 0.32, 0.05, 0.05, INK);
      return b;
    });
    this.weed = this.mesh('weed', () => {
      const b = new BoxBuilder();
      for (let i = 0; i < 46; i++) {
        const a = i * 2.399;
        const y = 1 - (2 * (i + 0.5)) / 46;
        const r = Math.sqrt(1 - y * y);
        const k = 0.3 + (i % 3) * 0.05;
        b.box(Math.cos(a) * r * k, y * k, Math.sin(a) * r * k, 0.2, 0.045, 0.045, [0xb98a4e, 0xd9ac68, 0x8f6636][i % 3], { rotY: a });
      }
      return b;
    });
    s.add(this.boom, this.weed);

    // ---- what the captain is feeling
    const each = (n: number, name: string, make: () => BoxBuilder): THREE.Mesh[] => Array.from({ length: n }, () => {
      const m = this.mesh(name, make);
      this.moodAt.add(m);
      return m;
    });
    this.moods = {
      nervous: each(6, 'drop', () => new BoxBuilder().box(0, 0, 0, 0.12, 0.13, 0.12, 0x5cc8f5, { top: 0xbfeaff }).box(0, 0.1, 0, 0.06, 0.08, 0.06, 0x9adcfb)),
      angry: each(6, 'puff', () => new BoxBuilder().box(0, 0, 0, 0.22, 0.16, 0.16, 0xffffff).box(0, 0, 0, 0.16, 0.22, 0.16, 0xf4f6fa).box(0, 0, 0, 0.16, 0.16, 0.22, 0xf4f6fa)),
      buzzing: each(4, 'star', () => new BoxBuilder().box(0, 0, 0, 0.34, 0.1, 0.09, 0xffd23a).box(0, 0.02, 0, 0.1, 0.32, 0.09, 0xffd23a).box(0, 0, 0, 0.2, 0.2, 0.1, 0xffe58a).box(-0.09, -0.12, 0, 0.09, 0.1, 0.09, 0xffd23a).box(0.09, -0.12, 0, 0.09, 0.1, 0.09, 0xffd23a)),
      down: [
        ...each(1, 'cloud', () => new BoxBuilder().box(0, 0, 0, 0.96, 0.24, 0.5, 0x8f97a8, { top: 0xb9c0ce }).box(-0.14, 0.16, 0, 0.5, 0.22, 0.42, 0x9aa2b2, { top: 0xc6ccd8 }).box(0.24, 0.13, 0.02, 0.34, 0.18, 0.38, 0x9aa2b2, { top: 0xc6ccd8 })),
        ...each(7, 'rain', () => new BoxBuilder().box(0, 0, 0, 0.045, 0.15, 0.045, 0x5cc8f5)),
      ],
    };
    s.add(this.moodAt);

    // ---- notes in the air, cameras going off
    const note = this.geo('note', () => new BoxBuilder().box(0, 0, 0, 0.2, 0.012, 0.26, CREAM));
    this.notes = new THREE.InstancedMesh(note, this.mat, NOTES);
    this.notes.frustumCulled = false;
    this.notes.visible = false;
    s.add(this.notes);
    const tex = flashTexture();
    this.flashMat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.free.push(tex, this.flashMat);
    for (let i = 0; i < FLASHES; i++) {
      const sprite = new THREE.Sprite(this.flashMat);
      sprite.visible = false;
      s.add(sprite);
      this.flashes.push({ sprite, next: 0.05 + i * 0.07, size: 0 });
    }
  }

  // ---------------------------------------------------------------- made of boxes

  private geo(name: string, make: () => BoxBuilder): THREE.BufferGeometry {
    let g = this.geos.get(name);
    if (!g) {
      g = make().build();
      this.geos.set(name, g);
    }
    return g;
  }

  private faceOf(m: PressFace, def: PlayerDef): THREE.Mesh {
    const skin = SKIN[def.look.skin % SKIN.length];
    const key = `face-${m}-${m === 'sleep' ? skin : ''}`;
    let g = this.geos.get(key);
    if (!g) this.geos.set(key, (g = faceGeometry(m, skin)));
    return new THREE.Mesh(g, this.mat);
  }

  private mesh(name: string, make: () => BoxBuilder, mat: THREE.Material = this.mat): THREE.Mesh {
    return new THREE.Mesh(this.geo(name, make), mat);
  }

  private board(w: number, h: number, wide: number, high: number, paint: (g: CanvasRenderingContext2D) => void): THREE.Mesh {
    const cv = document.createElement('canvas');
    cv.width = w;
    cv.height = h;
    const ctx = cv.getContext('2d')!;
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    let gone = false;
    drawWithPixelFont(() => {
      if (gone) return;
      paint(ctx);
      tex.needsUpdate = true;
    });
    const mat = new THREE.MeshLambertMaterial({ map: tex });
    const g = new THREE.PlaneGeometry(wide, high);
    this.free.push({ dispose: () => { gone = true; } }, tex, mat, g);
    return new THREE.Mesh(g, mat);
  }

  private room(shirt: number, trim: number): BoxBuilder {
    const b = new BoxBuilder();
    // The floor, a carpet in your colour under the table, the walls either side.
    b.box(0, -0.05, 3, 16, 0.1, 14, 0x565e72, { top: 0x5d6579 });
    b.box(0, 0.006, 0.4, 6.2, 0.012, 3.1, shade(shirt, 0.72), { top: shade(shirt, 0.8) });
    b.box(0, 2.1, WALL_Z - 0.05, 16, 4.4, 0.1, 0x39405a);
    for (const x of [-5.6, 5.6]) b.box(x, 2.1, WALL_Z + 0.02, 0.18, 4.2, 0.16, STEEL);
    b.box(0, 0.17, WALL_Z + 0.05, 11.1, 0.1, 0.12, STEEL);
    for (const x of [-7.4, 7.4]) b.box(x, 2.1, 3, 0.1, 4.4, 14, 0x6b7794);
    // Behind the reporters: a panelled wall, two windows on the floodlights, a door, a row of club photographs.
    b.box(0, 2.1, BACK_Z, 16, 4.4, 0.1, 0x8794b4);
    b.box(0, 0.5, BACK_Z - 0.07, 16, 1.0, 0.06, 0x5d6885);
    b.box(0, 1.03, BACK_Z - 0.09, 16, 0.07, 0.08, 0xe9e4d4);
    for (const x of [-4.4, 4.4]) {
      b.box(x, 2.45, BACK_Z - 0.07, 2.0, 1.5, 0.06, CREAM);
      b.box(x, 2.45, BACK_Z - 0.1, 1.8, 1.3, 0.05, 0x7ecbf4);
      b.box(x, 1.95, BACK_Z - 0.13, 1.8, 0.3, 0.05, 0x7fb843);
      b.box(x - 0.45, 2.55, BACK_Z - 0.13, 0.07, 1.0, 0.04, 0xe6ecf4);
      b.box(x - 0.45, 2.95, BACK_Z - 0.14, 0.46, 0.24, 0.05, 0xffffff);
      b.box(x, 2.45, BACK_Z - 0.16, 0.07, 1.3, 0.04, CREAM);
    }
    for (const [x, c] of [[-1.9, shirt], [0, trim], [1.9, shirt]] as const) {
      b.box(x, 2.5, BACK_Z - 0.07, 1.05, 0.8, 0.06, INK);
      b.box(x, 2.5, BACK_Z - 0.11, 0.9, 0.65, 0.05, 0xa2d65c);
      for (let k = 0; k < 4; k++) {
        b.box(x - 0.3 + k * 0.2, 2.42, BACK_Z - 0.145, 0.14, 0.26, 0.03, c);
        b.box(x - 0.3 + k * 0.2, 2.62, BACK_Z - 0.145, 0.13, 0.14, 0.03, SKIN[(k * 2 + 1) % SKIN.length]);
      }
    }
    // Two television cameras on their legs at the back.
    for (const x of [-3.2, 3.2]) {
      const z = BACK_Z - 1.1;
      b.box(x, 1.62, z, 0.36, 0.36, 0.62, 0x2a2e3b, { top: 0x3b4152 });
      b.box(x, 1.62, z - 0.42, 0.24, 0.24, 0.24, INK);
      b.box(x + 0.2, 1.72, z + 0.1, 0.06, 0.22, 0.3, STEEL);
      b.box(x, 1.36, z, 0.1, 0.2, 0.1, STEEL);
      for (const [dx, dz] of [[-0.24, 0.18], [0.24, 0.18], [0, -0.26]] as const) b.box(x + dx, 0.64, z + dz, 0.07, 1.3, 0.07, INK);
    }
    // The table's top and body (its cloth is a picture of its own), and the two chairs behind it.
    b.box(0, 0.44, TABLE.z, TABLE.w, 0.88, TABLE.d, shade(shirt, 0.8));
    b.box(0, TABLE.y - 0.02, TABLE.z, TABLE.w + 0.12, 0.06, TABLE.d + 0.1, 0xe8e2d0, { top: 0xf7f3e6 });
    for (const x of [-SEAT_X, SEAT_X]) {
      b.box(x, 1.02, -0.42, 0.94, 1.1, 0.12, 0x2a2e3b, { top: 0x4a5164 });
      b.box(x, 0.5, -0.1, 0.8, 0.1, 0.62, 0x3b4152);
      b.box(x, 0.24, -0.1, 0.12, 0.48, 0.12, INK);
    }
    // The reporters' chairs.
    for (const at of REPORTER_AT) {
      b.box(at.x, 0.52, at.z, 0.68, 0.08, 0.6, 0xd9dde4);
      b.box(at.x, 0.9, at.z + 0.32, 0.68, 0.66, 0.08, 0xd9dde4);
      for (const [dx, dz] of [[-0.28, -0.24], [0.28, -0.24], [-0.28, 0.24], [0.28, 0.24]] as const) b.box(at.x + dx, 0.25, at.z + dz, 0.06, 0.5, 0.06, STEEL);
    }
    return b;
  }

  /** The strip lights, the exit sign, the red lamps on the television cameras: always lit. */
  private lamps(): BoxBuilder {
    const b = new BoxBuilder();
    for (const z of [2.2, 5.2]) for (const x of [-2.6, 2.6]) b.box(x, 4.05, z, 2.2, 0.06, 0.3, 0xffffff);
    for (const x of [-3.2, 3.2]) b.box(x, 1.86, BACK_Z - 1.3, 0.1, 0.1, 0.1, 0xff3b30);
    return b;
  }

  /** In the torso's own space (the chest faces +x): a cream shirt front under the chin, the tie down it. */
  private tie(colour: number): BoxBuilder {
    const u = VU;
    return new BoxBuilder()
      .box(2.56 * u, 5.4 * u, 0, 0.14 * u, 3.2 * u, 2.6 * u, 0xf4f1e4)
      .box(2.66 * u, 6.5 * u, 0, 0.16 * u, 1.0 * u, 1.3 * u, colour)
      .box(2.66 * u, 4.6 * u, 0, 0.16 * u, 3.4 * u, 0.9 * u, colour);
  }

  /** A press pass on a ribbon. */
  private pass(colour: number): BoxBuilder {
    const u = VU;
    const b = new BoxBuilder();
    for (const s of [-1, 1]) b.box(2.57 * u, 5.8 * u, s * 1.1 * u, 0.14 * u, 2.4 * u, 0.5 * u, colour);
    b.box(2.62 * u, 3.9 * u, 0, 0.18 * u, 1.9 * u, 2.6 * u, CREAM);
    b.box(2.74 * u, 4.3 * u, 0, 0.1 * u, 0.6 * u, 2.0 * u, colour);
    return b;
  }

  /** At his eye (in the head's own space, the face at +x). */
  private camera(): BoxBuilder {
    const u = VU;
    return new BoxBuilder()
      .box(6.4 * u, 4.6 * u, 0, 3.0 * u, 4.6 * u, 6.8 * u, 0x2a2e3b, { top: 0x4a5164 })
      .box(8.8 * u, 4.4 * u, 0, 2.2 * u, 3.4 * u, 3.4 * u, INK)
      .box(9.96 * u, 4.4 * u, 0, 0.2 * u, 2.4 * u, 2.4 * u, 0x7fd0f5)
      .box(6.4 * u, 8.0 * u, 0, 1.8 * u, 2.2 * u, 3.6 * u, STEEL)
      .box(7.4 * u, 8.0 * u, 0, 0.24 * u, 1.7 * u, 3.1 * u, 0xffffff);
  }

  /** In the arm's own space: the hand is at HAND_Y, and with the arm held out -y points away from him and +x is up. */
  private gear(kind: 'notepad' | 'mic' | 'phone' | 'pencil', colour: number): BoxBuilder {
    const b = new BoxBuilder();
    const y = HAND_Y;
    if (kind === 'mic') {
      b.box(0.03, y - 0.16, 0, 0.06, 0.34, 0.06, INK);
      b.box(0.03, y - 0.3, 0, 0.18, 0.13, 0.18, colour);
      b.box(0.03, y - 0.44, 0, 0.15, 0.16, 0.15, 0x3a3f4e);
    } else if (kind === 'phone') {
      b.box(0.14, y - 0.05, 0, 0.36, 0.05, 0.21, INK);
      b.box(0.14, y - 0.022, 0, 0.3, 0.01, 0.17, 0x7fe0ff);
    } else if (kind === 'pencil') {
      b.box(0.1, y - 0.03, -0.06, 0.52, 0.09, 0.09, 0xffd23a);
      b.box(0.39, y - 0.03, -0.06, 0.08, 0.1, 0.1, 0xff8ab0);
      b.box(-0.19, y - 0.03, -0.06, 0.07, 0.06, 0.06, INK);
    } else {
      b.box(0.06, y - 0.03, -0.05, 0.26, 0.035, 0.035, 0x2f7be8);
    }
    return b;
  }

  /** A front row hand at the foot of the frame, holding something out at the table. */
  private hand(kind: 'phone' | 'mic', colour: number, skin: number): BoxBuilder {
    const b = new BoxBuilder();
    b.box(0, 0.42, 0, 0.2, 0.86, 0.22, shade(colour, 0.62));
    b.box(0, 0.9, 0, 0.19, 0.14, 0.21, skin);
    if (kind === 'phone') {
      b.box(0, 1.13, -0.06, 0.25, 0.44, 0.045, INK);
      // (The two of them, live on its little screen.)
      b.box(0, 1.13, -0.032, 0.21, 0.38, 0.01, 0xe9e4d4);
      for (const s of [-1, 1]) {
        b.box(s * 0.05, 1.16, -0.024, 0.075, 0.08, 0.008, SKIN[s < 0 ? 1 : 3]);
        b.box(s * 0.05, 1.09, -0.024, 0.075, 0.06, 0.008, s < 0 ? 0x343844 : colour);
      }
      b.box(0, 1.0, -0.024, 0.19, 0.08, 0.008, colour);
    } else {
      b.box(0, 1.02, -0.05, 0.07, 0.24, 0.07, INK);
      b.box(0, 1.12, -0.05, 0.19, 0.13, 0.19, colour);
      b.box(0, 1.25, -0.05, 0.16, 0.16, 0.16, 0x3a3f4e, { top: 0x565c6e });
    }
    return b;
  }

  /** On the table, its head leaning at the men (back, -z). */
  private tableMic(colour: number): BoxBuilder {
    return new BoxBuilder()
      .box(0, 0.02, 0, 0.18, 0.04, 0.16, INK)
      .box(0, 0.13, -0.02, 0.04, 0.2, 0.04, STEEL)
      .box(0, 0.25, -0.05, 0.13, 0.11, 0.13, colour)
      .box(0, 0.35, -0.08, 0.11, 0.12, 0.12, 0x2a2e3b, { top: 0x4a5164 });
  }

  // ---------------------------------------------------------------- every frame

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  private place(dt: number): void {
    const c = this.cue;
    const f = pressFrame(c, this.frame);
    const time = c.time;
    this.manager.apply(f.manager);
    this.captain.apply(f.captain);
    this.manager.face(f.managerFace);
    this.captain.face(f.captainFace);
    f.crew.forEach((p, i) => {
      this.crew[i].apply(p);
      this.crew[i].face(f.crewFace[i]);
    });
    for (const p of this.crew) p.fb.group.visible = !f.onTable;
    this.hands.forEach((h, i) => {
      h.visible = f.onTable;
      h.position.y = 0.06 + Math.sin(time * (1.6 + i * 0.23) + i) * 0.035 + f.hop * 0.25;
      h.rotation.z = Math.sin(time * 1.3 + i * 2) * 0.05;
    });
    if (this.shades) {
      this.shades.visible = f.shades > 0;
      this.shades.position.y = Math.max(0, f.shades - 1) * 0.62;
      this.shades.rotation.z = Math.max(0, f.shades - 1) * 0.5;
    }
    // The table's things, and the microphone he has picked up off it.
    this.fist.visible = f.fist > 0.3;
    this.mics.forEach((m, i) => {
      m.position.y = TABLE.y + 0.01 + f.hop * (0.75 + ((i * 37) % 10) * 0.06);
      m.rotation.z = f.hop * (i % 2 ? 1.6 : -1.4);
      m.rotation.x = f.hop * 0.9;
    });
    this.bottle.position.set(-0.74 - f.topple * 0.12, TABLE.y + 0.01 + f.hop * 0.8 + 0.055 * f.topple, TABLE.z + 0.12);
    this.bottle.rotation.z = (Math.PI / 2) * f.topple;
    const mug = f.mug;
    // (At his mouth it is in front of the face, tipped back at him.)
    this.mug.position.set(-1.62 + 0.62 * mug, TABLE.y + 0.01 + f.hop * 0.7 + 0.5 * mug, TABLE.z + 0.02 - 0.1 * mug);
    this.mug.rotation.x = -0.75 * mug;
    const pk = f.papers;
    this.papers.position.set(-SEAT_X, TABLE.y + 0.03 + f.hop * 0.4 + pk * 0.13 + (pk ? Math.max(0, Math.sin((c.t - 0.24) * 17)) * 0.09 * pk : 0), TABLE.z - 0.06);
    this.papers.rotation.x = -1.1 * pk;
    // The boom.
    const b = f.boom;
    // (Down on to the captain's head, wherever that has got to.)
    const headY = f.captain.y - (0.62 - HIP_M) + 2.02 + this.capTop;
    this.boom.position.set(
      0.1 + (SEAT_X * f.boomX - 0.1) * b + Math.sin(time * 0.9) * 0.05,
      2.72 + (headY + 0.12 - 2.72) * b + Math.sin(time * 1.7) * 0.03, 0.12,
    );
    this.boom.rotation.z = -0.05 + Math.sin(time * 1.1) * 0.02 - 0.12 * b;
    // The captain's mood, over his head wherever it goes.
    const p = f.captain;
    this.moodAt.visible = f.mood > 0.02;
    this.moodAt.position.set(p.x - Math.sin(p.headRoll) * 0.3, p.y - (0.62 - HIP_M) + 1.98 + this.capTop, p.z + p.lean * -0.8);
    this.moodAt.scale.setScalar(Math.max(0.001, f.mood));
    for (const k of Object.keys(this.moods) as PressMood[]) for (const m of this.moods[k]) m.visible = k === c.mood;
    this.moodPieces(c.mood, time);
    // The tumbleweed: across in front of the table's side of the reporters, hopping.
    const w = f.weed;
    this.weed.visible = w >= 0 && w < 1;
    if (this.weed.visible) {
      this.weed.position.set(2.2 - w * 5.4, 0.85 + Math.abs(Math.sin(w * 11)) * 0.55, 2.15);
      this.weed.rotation.set(0.3, 0.2, w * 17);
    }
    // Notes in the air.
    const n = f.notes;
    this.notes.visible = n >= 0 && n < 1.8;
    if (this.notes.visible) {
      for (let i = 0; i < NOTES; i++) {
        const r = REPORTER_AT[i % REPORTER_AT.length];
        const up = 3.4 + ((i * 13) % 7) * 0.32;
        const h = Math.max(0, n - 0.1 - (i % 5) * 0.03);
        const o = this.tmp;
        o.position.set(r.x + (((i * 29) % 11) / 5 - 1) * 0.6 * h * 1.4, 1.5 + up * h - 3.1 * h * h, r.z - 0.35 - ((i * 7) % 5) * 0.1 * h);
        o.rotation.set(h * (5 + (i % 4)), h * 3 + i, h * (4 + (i % 3)));
        o.scale.setScalar(h > 0 && o.position.y > 0.02 ? 1 : 0.0001);
        o.updateMatrix();
        this.notes.setMatrixAt(i, o.matrix);
      }
      this.notes.instanceMatrix.needsUpdate = true;
    }
    this.flash(f, dt);
  }

  private moodPieces(mood: PressMood, time: number): void {
    const list = this.moods[mood];
    switch (mood) {
      case 'nervous':
        // Drops flung off him, three a side, one after another.
        list.forEach((m, i) => {
          const u = (time * 1.25 + i / list.length) % 1;
          const s = i % 2 ? 1 : -1;
          m.position.set(s * (0.34 + u * 0.5), 0.02 + u * 0.62 - u * u * 0.72, 0.3);
          m.rotation.z = -s * (0.5 + u);
          m.scale.setScalar(u < 0.12 ? u / 0.12 : u > 0.8 ? (1 - u) / 0.2 : 1);
        });
        break;
      case 'angry':
        // Steam out of both ears.
        list.forEach((m, i) => {
          const u = (time * 1.5 + Math.floor(i / 2) / 3) % 1;
          const s = i % 2 ? 1 : -1;
          m.position.set(s * (0.46 + u * 0.46), -0.28 + u * 0.5, 0.05);
          m.rotation.set(u * 2, u * 3, 0);
          m.scale.setScalar(0.35 + u * 1.15 - Math.max(0, u - 0.78) * 5);
        });
        break;
      case 'buzzing':
        // Stars going round his head.
        list.forEach((m, i) => {
          const a = time * 3.1 + (i / list.length) * Math.PI * 2;
          m.position.set(Math.cos(a) * 0.62, 0.16 + Math.sin(a * 2) * 0.06, Math.sin(a) * 0.4);
          m.rotation.y = a * 1.6;
          m.scale.setScalar(0.85 + Math.sin(a) * 0.15);
        });
        break;
      case 'down':
        // His own little cloud, raining on him.
        list.forEach((m, i) => {
          if (i === 0) {
            m.position.set(Math.sin(time * 0.9) * 0.05, 0.3, 0.06);
            return;
          }
          const u = (time * 1.7 + i * 0.37) % 1;
          m.position.set(-0.42 + ((i * 3) % 7) * 0.14, 0.2 - u * 0.8, 0.46 - (i % 3) * 0.05);
          m.scale.setScalar(u > 0.85 ? 0.01 : 1);
        });
        break;
    }
  }

  private flash(f: PressFrame, dt: number): void {
    this.glow = Math.max(0, this.glow - dt * 8);
    const rate = this.calm ? f.flash * 0.35 : f.flash;
    for (const fl of this.flashes) {
      if (fl.size > 0) {
        fl.size -= dt / 0.17;
        const k = Math.min(1, Math.max(0, fl.size) * 1.8);
        fl.sprite.scale.setScalar((f.onTable ? 0.62 : 0.95) * (0.35 + 0.65 * k));
        fl.sprite.visible = k > 0;
        continue;
      }
      fl.sprite.visible = false;
      fl.next -= dt * rate ** 1.5;
      if (fl.next > 0) continue;
      fl.size = 1;
      fl.next = 0.12 + this.rand() * 0.5;
      if (f.onTable) {
        // Between the lens and the table, at the edges, never in front of a face.
        const side = this.rand() < 0.5 ? -1 : 1;
        fl.sprite.position.set(side * (1.15 + this.rand() * 0.75), 0.98 + this.rand() * 0.3, 2.7 + this.rand() * 0.4);
      } else {
        const at = REPORTER_AT[Math.floor(this.rand() * REPORTER_AT.length)];
        fl.sprite.position.set(at.x + (this.rand() - 0.5) * 0.7, 1.55 + this.rand() * 0.75, at.z - 0.55);
      }
      if (!this.calm && this.glow < 0.25) this.glow = 0.45 + 0.4 * rate;
    }
    this.flashLight.intensity = f.onTable && !this.calm ? this.glow : this.glow * 0.4;
  }

  /** Where the captain's head is on the frame (0..1 across and down). */
  captainAt(out: { x: number; y: number }): void {
    const p = this.frame.captain;
    this.v.set(p.x, p.y + 1.5, p.z).project(this.cam);
    out.x = this.v.x * 0.5 + 0.5;
    out.y = 0.5 - this.v.y * 0.5;
  }

  // ---------------------------------------------------------------- World.overlay

  private aim(): void {
    const l = this.frame.lens;
    const { x: w, y: h } = this.size;
    this.cam.aspect = w / h;
    // (The shots are made for a wide frame. On a squarer one, an iPad's, keep their width and let more of the room in
    // above and below: with the height kept instead, the sides went, and the captain was behind the cards.)
    // (The cards have the right of the frame: the picture's middle goes to the middle of what is left. Where they come
    // further in than that, on a phone with a notch, it goes further too and steps back a little: they were on his face.)
    const over = l.shift > 0 ? Math.min(0.12, Math.max(0, this.cards - CARDS)) : 0;
    const back = Math.max(1, WIDE / this.cam.aspect) * (1 + over * 1.7);
    this.cam.fov = back === 1 ? l.fov : (2 * Math.atan(Math.tan((l.fov * Math.PI) / 360) * back) * 180) / Math.PI;
    this.cam.setViewOffset(w, h, (l.shift + over * 0.55) * w, 0, w, h);
    this.cam.position.set(l.px, l.py, l.pz);
    this.cam.lookAt(l.tx, l.ty, l.tz);
    this.cam.updateMatrixWorld();
  }

  draw(r: THREE.WebGLRenderer): void {
    const now = performance.now();
    const dt = this.last < 0 ? 0 : Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    r.getSize(this.size);
    if (this.size.x < 2 || this.size.y < 2) return;
    this.onFrame?.(dt);
    this.place(dt);
    this.aim();
    r.setViewport(0, 0, this.size.x, this.size.y);
    if (!this.warmed) {
      // Everything of the whole conference once, into a pixel: no hitch when the shades drop or the notes fly.
      this.warmed = true;
      drawOnce(r, this.scene, this.cam);
      this.last = performance.now();
    }
    r.render(this.scene, this.cam);
  }

  dispose(): void {
    this.onFrame = null;
    this.manager.fb.dispose();
    this.captain.fb.dispose();
    for (const p of this.crew) p.fb.dispose();
    this.notes.dispose();
    for (const g of this.geos.values()) g.dispose();
    this.geos.clear();
    for (const f of this.free) f.dispose();
    this.free.length = 0;
    this.mat.dispose();
    this.lit.dispose();
    this.scene.clear();
  }
}
