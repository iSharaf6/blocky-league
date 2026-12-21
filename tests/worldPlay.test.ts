import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BED_PEAK, BED_RATE, BED_RMS, BED_S, worldBed } from '../src/audio/worldSound';
import type { DecorAnchors } from '../src/render/stadiumStyle';
import { Clay, Shape } from '../src/render/worldKit';
import { LAWNS, SHADE_DIM, TURF_DIM, WorldLawn, dye } from '../src/render/worldLawn';
import { LANES, PETS, PET_OF, WorldPets, type PetKind } from '../src/render/worldPets';
import { TRIM_TRIS } from '../src/render/worldTrim';
import { WORLDS, WorldScene } from '../src/render/worlds';
import { HALF_L, HALF_W } from '../src/sim/constants';

const IDS = Object.keys(WORLDS);
type Stand = { t1: number; t2: number; span: number } | null;
const FAR: Stand[] = [null, { t1: 7, t2: 0, span: 26 }, { t1: 7, t2: 0, span: 26 }, { t1: 14, t2: 10, span: 53 }, { t1: 14, t2: 10, span: 53 }, { t1: 14, t2: 10, span: 53 }];
const NEAR: Stand[] = [null, null, { t1: 4, t2: 0, span: 34 }, { t1: 4, t2: 0, span: 53 }, { t1: 4, t2: 0, span: 53 }, { t1: 4, t2: 0, span: 53 }];
const END: Stand[] = [null, null, null, null, { t1: 11, t2: 0, span: 34 }, { t1: 11, t2: 6, span: 34 }];

/** A match's own ground: what a stage has not got, its materials (the lawn's among them) and a crowd. */
function ground(level: number, crowd: THREE.InstancedMesh[] = []): DecorAnchors {
  const m = () => new THREE.MeshLambertMaterial();
  return {
    group: new THREE.Group(), pitch: new THREE.Group(), level, far: FAR[level], near: NEAR[level], left: END[level], right: END[level],
    standZ: HALF_W + 5.6, standX: HALF_L + 6.2, stepD: 0.86, stepH: 0.56, boardZ: HALF_W + 3.2, lawn: m(), cornerFlags: [], nets: [], lamps: [], crowd,
    bannerX: [-30, -4, 22, 42], outside: [], screen: level >= 4 ? { x: 61, y: 24, z: 0, w: 15.6, h: 5.4 } : null,
    mats: { lawn: m(), line: m(), stand: m(), glass: new THREE.MeshBasicMaterial(), outer: m(), crowd: [], banners: [] },
  };
}
const make = (id: string, a: DecorAnchors): WorldScene => new WorldScene(id, a, { slots: { world: id }, shirt: 0x16265c, shirt2: 0xe0b43a, short: 'STO', name: 'Stonehaven United' });

/** How bright a colour looks on the screen, 0..1. */
const seen = (hex: number): number => (((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114) / 255;

describe('a world while the ball is in play', () => {
  it('costs one draw more than the world did, and a park in a world stays under 70 000 triangles', () => {
    for (const id of IDS) for (const level of [0, 2, 5]) {
      const a = ground(level);
      const w = make(id, a);
      let added = 0;
      a.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && !w.group.getObjectById(o.id)) added++; });
      expect(added, id).toBe(1);
      const pets = w.pets!.tris * LANES.length;
      expect(w.inside, `${id} ${level}`).toBeLessThanOrEqual(TRIM_TRIS);
      expect(pets).toBeLessThanOrEqual(2700);
      if (level === 0) expect(w.tris + pets, `${id} park`).toBeLessThan(70_000);
      else expect(w.tris + pets, `${id} ${level}`).toBeLessThan(73_000);
      expect(w.pets!.mesh.castShadow).toBe(false);
      w.dispose();
      expect(a.group.children, id).toHaveLength(0);
    }
  }, 60_000);

  it('darkens the lawn no more than 12 per cent, and never by two things at once', () => {
    expect(SHADE_DIM).toBeLessThanOrEqual(0.12);
    expect(TURF_DIM).toBeLessThanOrEqual(0.12);
    expect(Object.keys(LAWNS).sort()).toEqual([...IDS].sort());
    for (const id of IDS) {
      const m = new THREE.MeshLambertMaterial();
      m.customProgramCacheKey = () => 'snow-grass';
      const lawn = new WorldLawn(id, LAWNS[id], m);
      const sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
      m.onBeforeCompile(sh as never, null as never);
      // (The turf's marks give way to a shadow, and what is left is measured against the grass as it was.)
      expect(sh.fragmentShader).toContain(`${TURF_DIM} * clamp(dim, 0.0, 1.0) * (1.0 - over.r)`);
      expect(sh.fragmentShader).toContain('float now = was / max(0.001, lwSeen(c));');
      expect(sh.vertexShader).toContain('vLw = (modelMatrix');
      expect(m.customProgramCacheKey()).toBe(`snow-grass-${id}`);
      lawn.dispose();
    }
    // A hue is as bright as what it colours.
    const d = dye(0xff4fd8);
    expect(d.x * 0.2126 + d.y * 0.7152 + d.z * 0.0722).toBeCloseTo(1);
  });

  it('has somebody over the pitch in any ten seconds or so, wherever the play goes, and says so when he comes', () => {
    for (const id of IDS) {
      const lawn = new WorldLawn(id, LAWNS[id], null);
      const heard: string[] = [];
      lawn.onPass = (s) => heard.push(s);
      let gap = 0, worst = 0;
      for (let t = 0; t < 180; t += 1 / 20) {
        lawn.update(1 / 20, Math.sin(t * 0.2) * 34, Math.cos(t * 0.31) * 18);
        gap = lawn.over > 0.2 ? 0 : gap + 1 / 20;
        worst = Math.max(worst, gap);
        expect(lawn.over).toBeLessThanOrEqual(1);
      }
      expect(worst, id).toBeLessThan(10);
      expect(new Set(heard).size, id).toBeGreaterThanOrEqual(id === 'worldcandy' || id === 'worldneon' ? 1 : 2);
      lawn.dispose();
    }
  });

  it('puts nothing in the air that could be taken for the ball', () => {
    for (const id of IDS) {
      const m = WORLDS[id].motes;
      for (const c of m.colors) expect(seen(c) * m.alpha + 0.62 * (1 - m.alpha), `${id} ${c.toString(16)}`).toBeLessThan(0.78);
      // (The ball is 0.44 m across. A speck is far smaller, or long and thin, or a bubble twice as big you can see through.)
      const small = m.size[1] <= 0.2, big = m.size[0] >= 0.5 && m.alpha < 0.4;
      expect(small || big, id).toBe(true);
    }
  });

  it('the visitors empty the seats they sit in, and nobody else’s', () => {
    const n = 400;
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), n);
    const at = new THREE.Matrix4();
    for (let i = 0; i < n; i++) im.setMatrixAt(i, at.makeTranslation(-52 + (i % 100) * 1.05, 0.9 + Math.floor(i / 100) * 0.56, -(HALF_W + 5.6 + (Math.floor(i / 100) + 0.45) * 0.86)));
    const w = make('worldreef', ground(5, [im]));
    let empty = 0;
    for (let i = 0; i < n; i++) if ((im.instanceMatrix.array as Float32Array)[i * 16 + 5] === 0) empty++;
    expect(empty).toBeGreaterThan(8);
    expect(empty).toBeLessThan(90);
    w.dispose();
  });
});

describe('the locals', () => {
  const live = (kind: PetKind) => new WorldPets(kind, 0x16265c, 0xe0b43a, { uT: { value: 0 }, uParty: { value: 0 }, uSnow: { value: 0 } });
  const kinds = Object.keys(PETS) as PetKind[];

  it('are one for each world', () => {
    expect(IDS.map((id) => PET_OF[id]).sort()).toEqual([...kinds].sort());
  });

  it('never set foot on the pitch, or in the boards, whatever happens', () => {
    const m = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
    for (const kind of kinds) {
      const w = live(kind);
      for (let t = 0; t < 90; t += 1 / 20) {
        const x = Math.sin(t * 0.9) * (HALF_L + 2), z = Math.cos(t * 0.7) * (HALF_W + 2);
        w.play(x, z, t % 9 > 5, x, Math.sign(z) * HALF_W, true);
        w.update(1 / 20, x * 0.8, z * 0.8, t > 80 ? 1 : 0);
        for (let i = 0; i < LANES.length; i++) {
          w.mesh.getMatrixAt(i, m);
          m.decompose(p, q, s);
          expect(Math.abs(p.x) > HALF_L + 1 || Math.abs(p.z) > HALF_W + 1, kind).toBe(true);
          expect(Math.abs(p.x) < HALF_L + 2.4 && Math.abs(p.z) < HALF_W + 2.4, kind).toBe(true);
          expect(p.y).toBeLessThan(3.2);
          for (const v of m.elements) expect(Number.isFinite(v)).toBe(true);
        }
      }
      w.dispose();
    }
  }, 60_000);

  it('have a moment when the ball goes out by them, only in the live match, and keep off whoever takes it', () => {
    for (const kind of kinds) {
      const w = live(kind);
      const heard: string[] = [];
      w.onAct = (k) => heard.push(k);
      for (let i = 0; i < 60; i++) { w.play(20, -10, false, 20, -10, true); w.update(1 / 30, 20, -10, 0); }
      const x = w.places()[1].x + 3;
      // (A replay of it: nobody stirs.)
      w.play(x, -HALF_W, true, x, -HALF_W, false);
      expect(heard).toHaveLength(0);
      w.play(20, -10, false, 20, -10, true);
      w.play(x, -HALF_W - 0.4, true, x, -HALF_W, true);
      expect(heard, kind).toEqual([kind]);
      const from = w.places()[1].x;
      let far = 0;
      for (let i = 0; i < 90; i++) { w.play(x, -HALF_W - 0.4, true, x, -HALF_W, true); w.update(1 / 30, x, -20, 0); far = Math.max(far, Math.abs(w.places()[1].x - x)); }
      const at = w.places()[1].x;
      if (PETS[kind].act === 'flee') expect(far).toBeGreaterThan(Math.abs(from - x) + 4);
      if (PETS[kind].act === 'bring') { expect(Math.abs(at - x)).toBeGreaterThan(1.8); expect(Math.abs(at - x)).toBeLessThan(4); }
      if (PETS[kind].act === 'chase') expect(Math.abs(at - x)).toBeLessThan(3);
      w.dispose();
    }
  });
});

describe('what a world is drawn from', () => {
  it('leaves out only what no lens could see', () => {
    const s = new Shape();
    // A house behind the far stand: its back wall and underside go, its front, sides and roof stay.
    s.box(0, 4, -120, 8, 8, 8, 0xffffff);
    expect(s.unseen().tris).toBe(12 - 4);
    // One on the near side keeps the face it turns to the pitch, and the one the opening shot sees.
    const n = new Shape().box(0, 4, 90, 8, 8, 8, 0xffffff).unseen();
    expect(n.tris).toBe(12 - 2);
    // What turns shows every side sooner or later.
    const m = new Shape(true);
    m.move('orbit', { pivot: [0, 30, 0] }, () => m.box(0, 30, -120, 4, 4, 4, 0xffffff));
    expect(m.unseen().tris).toBe(12);
  });

  it('joins voxels of one colour into the biggest pieces they make, and loses none of the surface', () => {
    const g = new Clay(6, 5, 4);
    g.box(0, 0, 0, 6, 5, 4, 0x808080);
    // (A wall's bottom row is a shade darker, and so are its own pieces: 2 a side, 1 each above and below.)
    const s = new Shape().clay(g, 1);
    expect(s.tris).toBeLessThanOrEqual(2 * (4 * 2 + 2));
    const b = s.build(), p = b.getAttribute('position'), ix = b.index!;
    let area = 0;
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    for (let i = 0; i < ix.count; i += 3) { A.fromBufferAttribute(p, ix.getX(i)); B.fromBufferAttribute(p, ix.getX(i + 1)); C.fromBufferAttribute(p, ix.getX(i + 2)); area += B.sub(A).cross(C.sub(A)).length() / 2; }
    expect(area).toBeCloseTo(2 * (6 * 5 + 6 * 4 + 5 * 4));
  });
});

describe('what a world sounds like', () => {
  it('is a quiet loop of its own, as loud as the next, that joins without a click', () => {
    for (const id of IDS) {
      const [l, r] = worldBed(id)!;
      expect(l.length).toBe(BED_RATE * BED_S);
      let sum = 0, peak = 0, step = 0;
      for (const d of [l, r]) for (let i = 0; i < d.length; i++) { sum += d[i] * d[i]; peak = Math.max(peak, Math.abs(d[i])); if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1])); }
      const rms = Math.sqrt(sum / (l.length * 2));
      expect(rms, id).toBeGreaterThan(BED_RMS * 0.6);
      expect(rms, id).toBeLessThanOrEqual(BED_RMS * 1.001);
      expect(peak, id).toBeLessThanOrEqual(BED_PEAK * 1.001);
      // (End to start is no bigger a step than the loop makes of itself.)
      for (const d of [l, r]) expect(Math.abs(d[0] - d[d.length - 1]), id).toBeLessThanOrEqual(step);
    }
    expect(worldBed('')).toBeNull();
  });
});
