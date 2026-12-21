import * as THREE from 'three';
import { HALF_W } from '../../sim/constants';
import { shade } from '../palette';
import { drawWithPixelFont } from '../pixelFont';
import { CREAM, FanLine, GOLD, INK, fitText, inkOn, type FanSpot, type StageLook } from '../sceneStage';
import { trimColour } from '../unveilStage';
import { BoxBuilder, voxelMaterial } from '../voxel';
import type { SceneClub } from './ground';

/**
 * THE PARK PITCH'S OWN CROWD: what stands along the far rail before the club has built anything (render/stadium.ts level 0
 * draws the pitch, the white rail and the trees). A few dozen people who come every week, the back row up on benches and
 * crates; a tea hut, a van backed up to the rail with somebody on its roof, a stepladder with somebody on that, a dog;
 * bunting in the club's colours, and at night a string of bulbs and a pair of headlights to play by.
 */

/** The rail: where the boards of a bigger ground are (stadium.ts BOARD_Z). */
const RAIL_Z = -(HALF_W + 3.2);
/** The grass outside the pitch. */
const GRASS = -0.1;
const HUT = { x: 6.6, z: -5.3 };
const VAN = { x: -7.6, z: -4.6 };
const LADDER = { x: 2.9, z: -3.15 };

export interface ParkGap { from: number; to: number; rows: 1 | 2 }
export interface ParkOptions { night: boolean; crowd: number; clear?: ParkGap; wet?: boolean }

/** Where the first row stands behind the rail, and how high the ground and a bench are there (the ground's own space). */
export const PARK_ROW = { z: RAIL_Z - 0.95, back: RAIL_Z - 2.0, y: GRASS, bench: GRASS + 0.46 } as const;

export class ParkSide {
  /** In the ground's own space. */
  readonly group = new THREE.Group();
  /** Where everybody's head is (the ground's own space): what the lap of honour hangs its phones on. */
  readonly heads: { x: number; y: number; z: number }[] = [];
  private readonly line: FanLine;
  private readonly trash: { dispose(): void }[] = [];
  private readonly bulbs: THREE.Mesh | null = null;
  /** Up while it rains (`wet`): the scene puts them away when the sun comes out. */
  readonly umbrellas: THREE.Mesh | null = null;
  private readonly tail: THREE.Mesh;
  private seed = 23;

  constructor(club: SceneClub, look: StageLook, o: ParkOptions) {
    const low = look.quality === 'low';
    const c1 = club.kit.shirt, trim = trimColour(club.kit);
    const own = <T extends { dispose(): void }>(d: T): T => { this.trash.push(d); return d; };
    const mesh = (build: (b: BoxBuilder) => void, mat: THREE.Material = voxelMaterial): THREE.Mesh => {
      const b = new BoxBuilder();
      build(b);
      const m = new THREE.Mesh(own(b.build()), mat);
      m.receiveShadow = !low;
      this.group.add(m);
      return m;
    };
    this.group.position.set(0, 0, RAIL_Z);

    // ---- who came: a row at the rail, a row stood on whatever there was, and the three who know a better place
    const spots: FanSpot[] = [];
    const benches: [number, number][] = [];
    const free = (x: number, row: 1 | 2): boolean => !o.clear || o.clear.rows < row || x < o.clear.from || x > o.clear.to;
    const few = Math.max(0, Math.min(1, o.crowd));
    for (let x = -15.5; x < 15.5; x += (low ? 1.9 : 0.98) + this.rnd() * 0.22) if (free(x, 1) && this.rnd() < 0.9 * few) spots.push({ x, y: GRASS, z: -0.86 - this.rnd() * 0.16, rot: 0 });
    for (let x = -14.6; x < 15; x += 3.3) {
      const on: number[] = [];
      for (let i = 0; i < 3; i++) if (this.rnd() < 0.78 * few && !(low && i === 1) && free(x + i * 1.02, 2)) on.push(x + i * 1.02);
      if (Math.abs(x + 1 - LADDER.x) < 1.2) continue;
      benches.push([x + 1.02, 3.0]);
      for (const at of on) spots.push({ x: at, y: GRASS + 0.46, z: -2.0, rot: 0 });
    }
    if (few > 0.5) {
      spots.push({ x: LADDER.x, y: GRASS + 1.42, z: LADDER.z, rot: 0 });
      spots.push({ x: VAN.x + 0.5, y: GRASS + 2.14, z: VAN.z + 0.1, rot: 0.1 }, { x: VAN.x - 0.7, y: GRASS + 2.14, z: VAN.z - 0.1, rot: 0.1 });
    }
    // (Somebody makes the tea, whatever the score.)
    const server = spots.push({ x: HUT.x - 0.55, y: GRASS + 0.16, z: HUT.z + 0.25, rot: 0.1 }) - 1;
    this.line = new FanLine({ own }, spots, club.kit, !low, () => this.rnd());
    this.group.add(this.line.group);
    spots.forEach((s, i) => { if (i !== server) this.heads.push({ x: s.x, y: s.y + FanLine.TALL, z: RAIL_Z + s.z }); });

    // ---- benches and crates, the ladder, the hut, the van, the dog, the posts of the bunting
    const wood = 0xb98450, dark = 0x7a5230;
    mesh((b) => {
      benches.forEach(([x, w], i) => {
        if (i % 3 === 2) for (let k = 0; k < 3; k++) { const cx = x - 1.02 + k * 1.02; b.box(cx, GRASS + 0.22, -2.0, 0.78, 0.44, 0.62, [0xe8443a, 0x3a8fe0, 0xf2c14b][k], { top: shade([0xe8443a, 0x3a8fe0, 0xf2c14b][k], 0.72) }); b.box(cx, GRASS + 0.22, -1.68, 0.5, 0.12, 0.02, shade([0xe8443a, 0x3a8fe0, 0xf2c14b][k], 0.6)); }
        else { b.box(x, GRASS + 0.4, -2.0, w, 0.1, 0.56, wood, { top: 0xd29b62 }); for (const s of [-1, 1]) b.box(x + s * (w / 2 - 0.2), GRASS + 0.18, -2.0, 0.12, 0.36, 0.46, dark); }
      });
      if (few > 0.5) {
        // The stepladder: two rails, steps, a brace behind.
        for (const s of [-1, 1]) { b.box(LADDER.x + s * 0.32, GRASS + 0.68, LADDER.z + 0.36, 0.08, 1.36, 0.1, 0xdfe3ea); b.box(LADDER.x + s * 0.32, GRASS + 0.68, LADDER.z - 0.36, 0.07, 1.36, 0.08, 0xaeb6c2); }
        for (let i = 0; i < 4; i++) b.box(LADDER.x, GRASS + 0.26 + i * 0.32, LADDER.z + 0.36, 0.62, 0.07, 0.2, 0xf2c14b);
        b.box(LADDER.x, GRASS + 1.38, LADDER.z, 0.76, 0.08, 0.84, 0xf2c14b, { top: 0xffe08a });
      }
      // The tea hut: planks, a counter with an urn and cups on it, an awning in the club's colours.
      const { x, z } = HUT;
      for (let i = 0; i < 7; i++) b.box(x - 1.62 + i * 0.54, GRASS + 0.55, z + 0.85, 0.53, 1.1, 0.08, i % 2 ? 0xf0e6cc : 0xe2d5b4);
      b.box(x, GRASS + 1.3, z - 0.85, 3.8, 2.6, 0.1, 0x6e5238);
      for (const s of [-1, 1]) { b.box(x + s * 1.88, GRASS + 1.3, z, 0.1, 2.6, 1.8, 0xe2d5b4); b.box(x + s * 1.86, GRASS + 1.3, z + 0.87, 0.14, 2.6, 0.12, CREAM); }
      b.box(x, GRASS + 1.13, z + 0.98, 3.9, 0.1, 0.5, wood, { top: 0xd29b62 });
      b.box(x, GRASS + 2.7, z - 0.05, 4.2, 0.2, 2.3, shade(c1, 0.8), { top: c1 });
      b.box(x, GRASS + 2.9, z - 0.2, 3.2, 0.24, 1.6, shade(c1, 0.8), { top: c1 });
      for (let i = 0; i < 8; i++) { const c = i % 2 ? CREAM : trim === CREAM ? c1 : trim; b.box(x - 1.82 + i * 0.52, GRASS + 2.5, z + 1.28, 0.52, 0.09, 0.9, c); b.box(x - 1.82 + i * 0.52, GRASS + 2.36, z + 1.72, 0.52, 0.26, 0.06, c); }
      b.box(x + 0.7, GRASS + 1.42, z + 0.95, 0.4, 0.5, 0.36, 0xc9ccd4, { top: 0xf4f4f6 }); b.box(x + 0.7, GRASS + 1.73, z + 0.95, 0.2, 0.12, 0.2, 0x8a8f9c); b.box(x + 0.7, GRASS + 1.28, z + 1.17, 0.08, 0.08, 0.1, INK);
      for (let i = 0; i < 4; i++) b.box(x + 1.1 + (i % 2) * 0.2, GRASS + 1.24, z + 0.98 + (i > 1 ? 0.18 : 0), 0.13, 0.14, 0.13, 0xffffff, { top: 0x8a5a36 });
      // The van, its back to the trees and its nose at the pitch, a flag out of the window.
      const vx = VAN.x, vz = VAN.z, body = 0xf4f0e4;
      b.box(vx, GRASS + 1.24, vz - 0.3, 3.0, 1.5, 2.5, body, { top: 0xffffff });
      b.box(vx, GRASS + 0.86, vz + 1.3, 3.0, 0.76, 0.9, body, { top: 0xffffff });
      b.box(vx, GRASS + 0.66, vz + 0.1, 3.06, 0.24, 3.36, c1);
      b.box(vx, GRASS + 1.62, vz + 0.97, 2.7, 0.6, 0.08, 0x6b90a8);
      for (const s of [-1, 1]) { b.box(vx + s * 1.0, GRASS + 0.34, vz + 1.1, 0.4, 0.68, 0.7, INK); b.box(vx + s * 1.0, GRASS + 0.34, vz - 1.1, 0.4, 0.68, 0.7, INK); b.box(vx + s * 0.6, GRASS + 0.98, vz + 1.76, 0.02, 0.4, 0.04, 0xb9c0cc); }
      b.box(vx, GRASS + 0.5, vz + 1.8, 2.9, 0.18, 0.12, 0xc9ccd4);
      b.box(vx + 1.72, GRASS + 2.1, vz + 0.6, 0.05, 1.5, 0.05, dark); b.box(vx + 2.16, GRASS + 2.55, vz + 0.6, 0.86, 0.56, 0.03, c1); b.box(vx + 2.16, GRASS + 2.55, vz + 0.62, 0.86, 0.14, 0.03, trim);
      // The dog, sat this side of the rail, waiting for the ball.
      const D = 0xd9a05a, dx = -4.1, dz = 0.55;
      b.box(dx, GRASS + 0.34, dz, 0.3, 0.44, 0.32, D); b.box(dx, GRASS + 0.3, dz + 0.17, 0.18, 0.34, 0.02, CREAM); b.box(dx, GRASS + 0.72, dz + 0.1, 0.36, 0.32, 0.34, D, { top: shade(D, 1.1) }); b.box(dx, GRASS + 0.65, dz + 0.33, 0.18, 0.16, 0.16, CREAM); b.box(dx, GRASS + 0.71, dz + 0.42, 0.08, 0.07, 0.04, INK);
      for (const s of [-1, 1]) { b.box(dx + s * 0.09, GRASS + 0.78, dz + 0.275, 0.05, 0.06, 0.01, INK); b.box(dx + s * 0.2, GRASS + 0.74, dz + 0.06, 0.08, 0.3, 0.16, 0x9a6a3c); b.box(dx + s * 0.1, GRASS + 0.1, dz + 0.14, 0.1, 0.2, 0.14, D); }
      b.box(dx, GRASS + 0.53, dz + 0.02, 0.32, 0.07, 0.34, 0xe8443a);
      // Posts, and the bunting between them.
      const cols = [c1, trim, GOLD];
      for (let i = 0; i < 6; i++) {
        const px = -17.5 + i * 7;
        b.box(px, GRASS + 1.75, -0.2, 0.12, 3.5, 0.12, CREAM); b.box(px, GRASS + 3.55, -0.2, 0.2, 0.12, 0.2, c1);
        // (No bunting across a scene's own two rows: they have boards to hold up.)
        if (i === 5 || (o.clear?.rows === 2 && px >= o.clear.from && px + 7 <= o.clear.to)) continue;
        for (let k = 0; k < 14; k++) {
          const u = (k + 0.5) / 14, y = GRASS + 3.4 - 0.62 * Math.sin(u * Math.PI);
          b.box(px + u * 7, y, -0.2, 0.52, 0.03, 0.03, 0x6b6f7a);
          b.box(px + u * 7, y - 0.12, -0.2, 0.34, 0.2, 0.03, cols[k % 3]); b.box(px + u * 7, y - 0.27, -0.2, 0.18, 0.12, 0.03, cols[k % 3]);
        }
      }
    });
    // (In the club's colours, of course.)
    if (o.wet) this.umbrellas = mesh((b) => {
      spots.forEach((s, i) => {
        if (i === server || s.y > 1) return;
        const y = s.y + 2.02, c = [c1, trim, 0xf2c14b, CREAM][i % 4];
        b.box(s.x + 0.12, y - 0.4, s.z + 0.12, 0.04, 0.9, 0.04, INK);
        b.box(s.x + 0.12, y, s.z + 0.12, 1.12, 0.1, 0.8, c); b.box(s.x + 0.12, y, s.z + 0.12, 0.8, 0.1, 1.12, c); b.box(s.x + 0.12, y + 0.12, s.z + 0.12, 0.62, 0.12, 0.62, shade(c, 1.08)); b.box(s.x + 0.12, y + 0.22, s.z + 0.12, 0.1, 0.12, 0.1, INK);
      });
    });
    // ---- the words, by hand: on the hut, and on a bed sheet tied to the rail
    const board = (w: number, h: number, px: number, draw: (g: CanvasRenderingContext2D, W: number, H: number) => void): THREE.Mesh => {
      const cv = document.createElement('canvas');
      cv.width = Math.round(w * px); cv.height = Math.round(h * px);
      const tex = own(new THREE.CanvasTexture(cv));
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.anisotropy = 4;
      drawWithPixelFont(() => { draw(cv.getContext('2d')!, cv.width, cv.height); tex.needsUpdate = true; });
      const m = new THREE.Mesh(own(new THREE.PlaneGeometry(w, h)), own(new THREE.MeshLambertMaterial({ map: tex })));
      this.group.add(m);
      return m;
    };
    const tea = board(1.5, 0.5, 130, (g, w, h) => { g.fillStyle = '#26262e'; g.fillRect(0, 0, w, h); fitText(g, 'TEA', w / 2, h / 2, w * 0.8, h * 0.76, 0xffd23a); });
    tea.position.set(HUT.x, GRASS + 3.16, HUT.z + 0.7);
    const sheet = board(5.6, 0.62, 110, (g, w, h) => {
      g.fillStyle = `#${c1.toString(16).padStart(6, '0')}`;
      g.fillRect(0, 0, w, h);
      g.fillStyle = `#${trim.toString(16).padStart(6, '0')}`;
      g.fillRect(0, 0, w, 6); g.fillRect(0, h - 6, w, 6);
      fitText(g, `COME ON ${club.name.toUpperCase()}`, w / 2, h / 2, w - 36, h * 0.62, inkOn(c1));
    });
    sheet.position.set(0.9, GRASS + 0.5, 0.16);
    // ---- the lights they play by, when it is dark: bulbs along the bunting, the hut lit from inside, the van's lamps on
    if (o.night) {
      const glow = own(new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }));
      this.bulbs = mesh((b) => {
        for (let i = 0; i < 5; i++) for (let k = 0; k < 9; k++) { const u = (k + 0.5) / 9; b.box(-17.5 + (i + u) * 7, GRASS + 3.62 - 0.5 * Math.sin(u * Math.PI), -0.24, 0.13, 0.17, 0.13, [0xfff3c4, 0xffe08a, 0xffffff][k % 3]); }
        for (const s of [-1, 1]) b.box(VAN.x + s * 1.05, GRASS + 0.96, VAN.z + 1.77, 0.42, 0.34, 0.06, 0xfffbe6);
        b.box(HUT.x - 0.4, GRASS + 2.24, HUT.z - 0.78, 2.6, 0.12, 0.04, 0xfff3c4);
      }, glow);
      this.bulbs.receiveShadow = false;
    }
    this.tail = mesh((b) => { b.box(0, 0.13, 0, 0.08, 0.3, 0.08, 0xd9a05a); b.box(0, 0.3, 0, 0.09, 0.08, 0.09, CREAM); });
    this.tail.position.set(-4.1, GRASS + 0.24, 0.36);
  }

  /** `hype` 0 standing about .. 1 jumping; `sad`: hands on heads. */
  at(t: number, hype: number, sad = 0): void {
    this.line.at(t, hype, sad, 0, 1.4, 9);
    this.tail.rotation.z = 0.7 * Math.sin(t * 14) * (0.3 + 0.7 * hype);
  }

  private rnd(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const d of this.trash) d.dispose();
    this.trash.length = 0;
  }
}
