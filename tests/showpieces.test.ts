import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHOP_CELEBRATION_IDS, type ShopCelebrationId } from '../src/core/save';
import { PF, SENT_OFF_CODE } from '../src/game/replay';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { CelebrationRig, ShowpieceStage, type CelebCue } from '../src/render/celebration';
import { CelebProps, JOINT_N, REX, readJoints } from '../src/render/celebProps';
import { CHAR_SCALE, Footballer, PSTATE, charMaterial, kitFxMaterial, type PoseInput } from '../src/render/characters';
import { FxKit } from '../src/render/fx/kit';
import { GOAL_W, HALF_L, HALF_W } from '../src/sim/constants';

const team = makeTeam(PRESET_CLUBS[0]);
const other = makeTeam(PRESET_CLUBS[1]);
const men = [...team.players.slice(0, 11), ...other.players.slice(0, 11)].map((d, i) => new Footballer(d, i < 11 ? team.kit : other.kit, i % 11 === 0));
const HERO = 9;
const DT = 1 / 60;
/** From a tap in on the line to a hit from the halfway line, both goals, both touchlines, the corners. */
const SPOTS: readonly (readonly [number, number])[] = [
  [HALF_L - 0.6, 1], [-HALF_L + 0.6, -2], [HALF_L - 5, 3.4], [HALF_L - 8, -12], [-HALF_L + 6, 20], [HALF_L - 1.5, HALF_W - 1],
  [-HALF_L + 1.5, -HALF_W + 1], [HALF_L - 14, HALF_W - 3], [-30, -HALF_W + 2], [3, 6],
];

const POSE: PoseInput = {
  state: 0, stateT: 0, speed: 0, runPhase: 0, kickT: 0, kickLeg: 1, lean: 0, diveDir: 0, headerT: 0, celebrate: 0, y: 0, keeper: false, hasBall: false, look: 0, turn: 0, dt: DT,
};

/** A match's worth of men standing about when the goal goes in, `mates` of the scorer's side still on, and the rig. */
class Goal {
  readonly rig = new CelebrationRig();
  readonly sim = new Float32Array(22 * PF);
  readonly f = new Float32Array(22 * PF);
  readonly cues: CelebCue['kind'][] = [];
  t = 0;

  constructor(readonly id: ShopCelebrationId, readonly x: number, readonly z: number, mates = 9, readonly lens = true, size = CHAR_SCALE) {
    const s = Math.sign(x) || 1;
    for (let i = 0; i < 22; i++) {
      const o = i * PF;
      const k = i % 11;
      this.sim[o] = i === HERO ? x : k === 0 ? (i < 11 ? -s : s) * (HALF_L - 1) : s * (4 + ((k * 37) % 40));
      this.sim[o + 1] = i === HERO ? z : k === 0 ? 0 : -28 + ((k * 23 + (i < 11 ? 0 : 9)) % 56);
      this.sim[o + 3] = 0.4 * k;
      this.sim[o + 4] = i < 11 ? PSTATE.celebrate : PSTATE.dejected;
    }
    let left = mates;
    for (let i = 1; i < 11; i++) if (i !== HERO && --left < 0) this.sim[i * PF + 4] = SENT_OFF_CODE;
    this.rig.size = size;
    this.rig.onCue = (c) => this.cues.push(c.kind);
    this.rig.prepare(id);
    const cast = [];
    for (let i = 1; i < 11; i++) {
      const o = i * PF;
      if (this.sim[o + 4] === PSTATE.celebrate) cast.push({ idx: i, x: this.sim[o], z: this.sim[o + 1], facing: this.sim[o + 3], vx: 0, vz: 0, runPhase: 0 });
    }
    this.rig.begin(id, HERO, cast, s);
  }

  /** One drawn frame, as MatchView draws it: the lens wide until 0.7 s, then where the move wants it. */
  step(dt = DT, pose = false): void {
    this.t += dt;
    this.f.set(this.sim);
    const R = this.rig;
    const near = this.lens && this.t > 0.72;
    const cx = near ? this.at(0) + R.heroVx * 0.35 + Math.cos(R.camLock ?? 0) * 11.4 : 0;
    const cz = near ? this.at(1) + R.heroVz * 0.35 + Math.sin(R.camLock ?? 0) * 11.4 : 62;
    R.apply(this.f, dt, cx, cz);
    this.hx = this.f[HERO * PF];
    this.hz = this.f[HERO * PF + 1];
    if (pose) this.pose(dt);
  }
  private hx = NaN;
  private hz = NaN;
  private at(k: 0 | 1): number {
    return k ? this.hz : this.hx;
  }

  pose(dt = DT, who = men): void {
    for (let i = 0; i < 22; i++) {
      const o = i * PF;
      const m = who[i];
      m.group.position.set(this.f[o], 0, this.f[o + 1]);
      m.group.rotation.y = -this.f[o + 3];
      m.scaleK = this.rig.size / CHAR_SCALE;
      Object.assign(POSE, { y: this.f[o + 2], state: this.f[o + 4], stateT: this.f[o + 5], runPhase: this.f[o + 6], speed: this.f[o + 7], kickT: this.f[o + 8], celebrate: this.f[o + 13], dt });
      m.pose(POSE, this.t + i * 0.37);
    }
    this.rig.dress(who, dt);
  }

  run(to: number, pose = false, each?: () => void): void {
    while (this.t < to) {
      this.step(DT, pose);
      each?.();
    }
  }
}

/** Every solid prop that is drawn (not the smoke and paper, nor the light), by name of its place in the tree. */
function shown(p: CelebProps): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  const see = (o: THREE.Object3D): void => {
    if (!o.visible) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && !(m as THREE.InstancedMesh).isInstancedMesh) out.push(m);
    for (const c of o.children) see(c);
  };
  see(p.group);
  // (And what he wears, which hangs on him.)
  for (const o of (p as unknown as { worn: THREE.Object3D[] }).worn) see(o);
  return out;
}

/** A shape's faces that lie in one plane, face the same way and overlap: what flickers on the screen. */
function flicker(g: THREE.BufferGeometry): string[] {
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const planes = new Map<string, number[][]>();
  for (let i = 0; i < p.count; i += 4) {
    const a = [0, 1, 2].findIndex((k) => Math.abs(n.getComponent(i, k)) > 0.999);
    if (a < 0) continue;
    const [u, v] = [0, 1, 2].filter((k) => k !== a);
    const lo = [Infinity, Infinity], hi = [-Infinity, -Infinity];
    for (let j = 0; j < 4; j++) for (const [q, k] of [u, v].entries()) {
      lo[q] = Math.min(lo[q], p.getComponent(i + j, k));
      hi[q] = Math.max(hi[q], p.getComponent(i + j, k));
    }
    const key = `${a}${n.getComponent(i, a) > 0 ? '+' : '-'}${Math.round(p.getComponent(i, a) * 2000)}`;
    const list = planes.get(key) ?? planes.set(key, []).get(key)!;
    list.push([lo[0], hi[0], lo[1], hi[1]]);
  }
  const bad: string[] = [];
  for (const [key, list] of planes) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 1e-3 && Math.min(a[3], b[3]) - Math.max(a[2], b[2]) > 1e-3) bad.push(`${key}: ${a.map((q) => q.toFixed(3))} over ${b.map((q) => q.toFixed(3))}`);
  }
  return bad;
}

const box = new THREE.Box3();
const v = new THREE.Vector3();

describe.each(SHOP_CELEBRATION_IDS)('the %s celebration', (id) => {
  it('plays from start to end with its moments, and leaves nothing behind when skipped at any of 20 moments', () => {
    const whole = new Goal(id, 44, 6);
    expect(whole.rig.holdS).toBeGreaterThan(4);
    expect(whole.rig.holdS).toBeLessThanOrEqual(4.6);
    let seen = 0;
    whole.run(6.5, true, () => { seen = Math.max(seen, shown(whole.rig.props).length); });
    expect(seen).toBeGreaterThan(0);
    expect(whole.cues).toContain('roar');
    expect(whole.rig.active).toBe(true);
    whole.rig.end();

    for (let k = 0; k < 20; k++) {
      const g = new Goal(id, k % 2 ? -45 : 45, k - 10);
      g.run(0.1 + k * 0.24, true);
      g.rig.end();
      expect(shown(g.rig.props), `${id} skipped at ${g.t.toFixed(2)}`).toEqual([]);
      const lit: string[] = [];
      g.rig.props.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) lit.push(o.type); });
      expect(lit).toEqual([]);
      for (const m of men) for (const j of Object.values(m.rig)) expect(j.children.some((c: THREE.Object3D) => c.parent === j && g.rig.props.group === c.parent)).toBe(false);
      // Every man is drawn where the match has him, as the match has him.
      g.step(DT);
      expect([...g.f]).toEqual([...g.sim]);
      g.pose(0);
      const twin = men.map((m, i) => new Footballer(m.def, i < 11 ? team.kit : other.kit, i % 11 === 0));
      g.pose(0, twin);
      const a = new Float32Array(JOINT_N), b = new Float32Array(JOINT_N);
      for (const i of [HERO, 1, 5, 8]) {
        readJoints(men[i].rig, a);
        readJoints(twin[i].rig, b);
        for (let c = 0; c < JOINT_N; c++) expect(a[c], `man ${i}, channel ${c}, skipped at ${(0.1 + k * 0.24).toFixed(2)}`).toBeCloseTo(b[c], 4);
      }
      for (const t of twin) t.dispose();
      g.rig.dispose();
    }
    whole.rig.dispose();
  }, 60000);

  it('keeps everyone and everything inside the lines and out of the goal, wherever he scored', () => {
    const out: string[] = [];
    for (const [n, [x, z]] of SPOTS.entries()) for (const lens of [true, false]) {
      const g = new Goal(id, x, z, 9, lens, n % 2 ? CHAR_SCALE : 1.3);
      let k = 0;
      g.run(5.6, false, () => {
        const bad = (what: string): void => { if (out.length < 8) out.push(`${what}, from ${x}, ${z} at ${g.t.toFixed(2)}`); };
        for (let i = 0; i < 22; i++) {
          const o = i * PF;
          if (g.f[o + 4] === SENT_OFF_CODE) continue;
          if (!Number.isFinite(g.f[o] + g.f[o + 1] + g.f[o + 2] + g.f[o + 3])) bad(`man ${i} nowhere`);
          if (Math.abs(g.f[o]) > HALF_L + 0.05 || Math.abs(g.f[o + 1]) > HALF_W + 0.05) bad(`man ${i} at ${g.f[o].toFixed(1)}, ${g.f[o + 1].toFixed(1)}`);
          if (g.f[o + 2] < 0) bad(`man ${i} under the grass`);
        }
        if (k++ % 6) return;
        g.rig.props.group.updateMatrixWorld(true);
        for (const m of shown(g.rig.props)) {
          m.geometry.computeBoundingBox();
          box.copy(m.geometry.boundingBox!).applyMatrix4(m.matrixWorld);
          // (Never within a metre and a half of a board, and never over the goal line in front of the goal.)
          const ax = Math.max(box.max.x, -box.min.x);
          if (ax > HALF_L + 2.6 || Math.max(box.max.z, -box.min.z) > HALF_W + 1.6) bad('a prop by the boards');
          if (box.min.z < GOAL_W / 2 + 0.3 && box.max.z > -GOAL_W / 2 - 0.3 && ax > HALF_L + 0.2) bad('a prop in the goal');
        }
      });
      g.rig.dispose();
    }
    expect(out).toEqual([]);
  }, 60000);

  it('works with two mates, with one and with none', () => {
    for (const mates of [2, 1, 0]) {
      const g = new Goal(id, 40, -8, mates);
      let props = 0;
      g.run(6, true, () => { props += shown(g.rig.props).length; });
      expect(props).toBeGreaterThan(0);
      expect(g.rig.active).toBe(true);
      g.rig.end();
      g.rig.dispose();
    }
  });

  it('is a handful of draws under 8,000 triangles, in looks the match already draws, with no two faces in one place', () => {
    const p = new CelebProps();
    p.dress(0xe5342f, 0xfbfbf4, 'STO');
    p.prepare(id);
    const kit = new FxKit();
    kit.prepare();
    const looks = new Set<string>();
    const lookOf = (m: THREE.Material): string => (m === charMaterial ? 'men' : m === kitFxMaterial ? 'kit' : `${m.type}/${(m as THREE.MeshBasicMaterial).vertexColors}/${m.transparent}/${m.blending}/${m.depthWrite}/${m.side}/${m.opacity}`);
    kit.group.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | undefined; if (m) looks.add(lookOf(m)); });
    let calls = 0;
    let tris = 0;
    p.group.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isMesh) return;
      calls++;
      tris += (m.geometry.index!.count / 3) * (m.isInstancedMesh ? m.instanceMatrix.count : 1);
      expect(['men', 'kit', ...looks]).toContain(lookOf(m.material as THREE.Material));
      if (m.isInstancedMesh) return;
      expect(flicker(m.geometry), `${id}: ${m.geometry.index!.count / 3} triangles`).toEqual([]);
    });
    // (There before kick-off and not one of them drawn.)
    const seen: THREE.Object3D[] = [];
    p.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) seen.push(o); });
    expect(seen).toEqual([]);
    // eslint-disable-next-line no-console
    console.log(`${id}: ${calls} draws, ${Math.round(tris)} triangles`);
    expect(calls).toBeLessThanOrEqual(12);
    expect(tris).toBeLessThan(8000);
    p.dispose();
    kit.dispose();
  });

  it('plays on the shop stage by itself: the star and his mates in it, over the middle of the stage, on a loop', () => {
    const s = new ShowpieceStage(0.9, 0xe5342f, 0xfbfbf4, 'STO');
    const cast = men.slice(0, 5);
    expect(s.play('robot', 1, DT, cast)).toBe(false);
    let most = 0;
    for (let t = DT; t < 11; t += DT) {
      expect(s.play(id, t, DT, cast)).toBe(true);
      s.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh) most++; });
      expect(Math.hypot(cast[0].group.position.x, cast[0].group.position.z)).toBeLessThan(4);
    }
    expect(most).toBeGreaterThan(0);
    // (A still, straight into the middle of it.)
    expect(s.play(id, 2.6, 0, cast)).toBe(true);
    s.stop();
    expect(s.group.visible).toBe(false);
    s.dispose();
  });
});

describe('what they hold', () => {
  it('the rider sits on the saddle the whole way, and nobody else is inside the T Rex', () => {
    const g = new Goal('trexride', 44, 6, 9, true, 1.3);
    g.run(5.4, true, () => {
      const X = g.rig.props.rex;
      if (!X.root.visible) return;
      X.root.updateMatrixWorld(true);
      if (g.t > 1.85) {
        v.set(REX.seatX, REX.seatY, 0).applyMatrix4(X.hips.matrixWorld);
        men[HERO].group.updateMatrixWorld(true);
        const hips = new THREE.Vector3().setFromMatrixPosition(men[HERO].rig.body.matrixWorld);
        expect(hips.distanceTo(v), `at ${g.t}`).toBeLessThan(0.12);
      }
      for (let i = 1; i < 11; i++) {
        if (i === HERO) continue;
        const o = i * PF;
        const p = X.root.worldToLocal(v.set(g.f[o], 0, g.f[o + 1]));
        const in_ = Math.abs(p.x) < 15 && Math.abs(p.z) < 5;
        expect(in_, `man ${i} at ${g.t.toFixed(2)}: ${p.x.toFixed(1)}, ${p.z.toFixed(1)}`).toBe(false);
      }
    });
    g.rig.dispose();
  });

  it('the bearers have the rails in their hands and walk under the throne, not in it', () => {
    const g = new Goal('throne', 40, 4, 9, true, 1.3);
    g.run(4.4, true, () => {
      if (g.t < 1.6) return;
      const T = g.rig.props.throne;
      T.root.updateMatrixWorld(true);
      let hands = 0;
      for (let i = 1; i < 11; i++) {
        if (i === HERO) continue;
        const m = men[i];
        m.group.updateMatrixWorld(true);
        for (const a of [m.rig.armL, m.rig.armR]) {
          const h = T.root.worldToLocal(a.localToWorld(v.set(0, -0.34, 0)));
          if (Math.abs(h.x) < 1.25 && Math.abs(h.y - 1.2) < 0.09 && Math.min(Math.abs(Math.abs(h.z) - 0.14), Math.abs(Math.abs(h.z) - 0.98)) < 0.08) hands++;
        }
      }
      expect(hands, `at ${g.t.toFixed(2)}`).toBe(8);
    });
    g.rig.dispose();
  });

  it('the saucer takes two up with him, one under the other, and he comes down on the top of them with antennae on', () => {
    const g = new Goal('ufolift', 40, 4, 9, true, 1.3);
    const y = (i: number): number => g.f[i * PF + 2];
    const [, a, b] = g.rig.cast;
    let up = 0;
    g.run(4.4, true, () => {
      if (g.t > 2.25 && g.t < 2.95) {
        expect(y(HERO), `at ${g.t}`).toBeGreaterThan(y(a) + 0.7);
        expect(y(a), `at ${g.t}`).toBeGreaterThan(y(b) + 0.5);
        up = Math.max(up, y(b));
      }
    });
    expect(up).toBeGreaterThan(0.1);
    expect(y(a) + y(b)).toBe(0);
    expect(y(HERO)).toBeGreaterThan(0.05);
    expect(g.rig.props.ufo.antennae.visible).toBe(true);
    expect(g.rig.props.ufo.root.visible).toBe(false);
    g.rig.dispose();
  });

  it('he rides the nose of the car all the way round and ends on the top step, a man either side', () => {
    const g = new Goal('racecar', 40, 4, 9, true, 1.3);
    let spun = 0;
    let was = NaN;
    g.run(4.4, true, () => {
      const C = g.rig.props.car;
      if (g.t < 1.75 || g.t > 3) return;
      const p = C.root.worldToLocal(v.set(g.f[HERO * PF], 0, g.f[HERO * PF + 1]));
      expect(Math.hypot(p.x, p.z), `at ${g.t}`).toBeLessThan(0.35);
      if (!Number.isNaN(was)) spun += Math.abs(C.root.rotation.y - was) > 3 ? 0 : Math.abs(C.root.rotation.y - was);
      was = C.root.rotation.y;
    });
    expect(spun).toBeGreaterThan(Math.PI * 3.6);
    const heights = g.rig.cast.map((i) => g.f[i * PF + 2]).sort((p, q) => q - p);
    expect(heights[0]).toBe(g.f[HERO * PF + 2]);
    expect(heights[2]).toBeGreaterThan(0.3);
    g.rig.dispose();
  });

  it('he goes through the middle of the hoop and into the hay', () => {
    const g = new Goal('cannon', 40, 4, 9, true, 1.3);
    let miss = Infinity;
    g.run(4.4, true, () => {
      const p = g.rig.props.gun.hoop.position;
      if (g.t > 2.75 && g.t < 3.5) miss = Math.min(miss, Math.hypot(g.f[HERO * PF] - p.x, g.f[HERO * PF + 2] + 0.4875 - p.y, g.f[HERO * PF + 1] - p.z));
    });
    expect(miss).toBeLessThan(0.25);
    expect(g.rig.props.gun.paper.visible).toBe(false);
    const hay = g.rig.props.gun.hay.position;
    expect(Math.hypot(g.f[HERO * PF] - hay.x, g.f[HERO * PF + 1] - hay.z)).toBeLessThan(0.1);
    g.rig.dispose();
  });

  it('the crowd catches him, over their heads', () => {
    const g = new Goal('rockstar', 40, 4, 9, true, 1.3);
    g.run(4.4, true, () => {
      if (g.t < 3.35) return;
      let under = 0;
      for (const i of g.rig.cast) if (i !== HERO && Math.hypot(g.f[i * PF] - g.f[HERO * PF], g.f[i * PF + 1] - g.f[HERO * PF + 1]) < 1.3) under++;
      expect(under, `at ${g.t}`).toBeGreaterThanOrEqual(4);
      expect(g.f[HERO * PF + 2]).toBeGreaterThan(1.6);
    });
    g.rig.dispose();
  });

  it('the shark is under the grass to his fin until he pops up, and nobody is in front of the bow', () => {
    const g = new Goal('surfwave', 40, 4, 9, true, 1.3);
    const shark = g.rig.cast[3];
    g.run(4.5, true, () => {
      const hips = men[shark].rig.body.position.y;
      if (g.t > 1.7 && g.t < 2.58) expect(hips, `at ${g.t}`).toBeLessThan(-1.3);
      if (g.t > 3) expect(hips, `at ${g.t}`).toBeGreaterThan(0.2);
      if (g.t < 3.8) return;
      const lens = g.rig.camLock!;
      for (const i of g.rig.cast) {
        if (i === HERO) continue;
        const dx = g.f[i * PF] - g.f[HERO * PF];
        const dz = g.f[i * PF + 1] - g.f[HERO * PF + 1];
        const to = dx * Math.cos(lens) + dz * Math.sin(lens);
        if (to > 0.2) expect(Math.abs(dz * Math.cos(lens) - dx * Math.sin(lens)), `man ${i} at ${g.t.toFixed(2)}`).toBeGreaterThan(1.2);
      }
    });
    g.rig.dispose();
  });

  it('twenty goals make nothing new', () => {
    for (const id of SHOP_CELEBRATION_IDS) {
      const g = new Goal(id, 40, 4);
      const made = (): number => { let n = 0; g.rig.props.group.traverse(() => { n++; }); return n + (g.rig.props as unknown as { own: unknown[] }).own.length; };
      const n = made();
      for (let i = 0; i < 20; i++) {
        g.rig.begin(id, HERO, [...Array(9).keys()].map((q) => ({ idx: q + 1, x: 30 + q, z: q, facing: 0, vx: 0, vz: 0, runPhase: 0 })), 1);
        for (let t = 0; t < 5; t += 0.1) g.rig.apply(g.f, 0.1, 40, 20);
        g.rig.end();
      }
      expect(made(), id).toBe(n);
      g.rig.dispose();
    }
  });

  it('nobody else is left standing between the lens and the show, or in it', () => {
    for (const id of SHOP_CELEBRATION_IDS) {
      const g = new Goal(id, 44, 6);
      for (let i = 12; i < 22; i++) {
        g.sim[i * PF] = 30 + (i % 5) * 3;
        g.sim[i * PF + 1] = -4 + (i - 12) * 2.2;
      }
      g.run(4.4, false, () => {
        if (g.t < 1.6) return;
        for (let i = 11; i < 22; i++) {
          const d = Math.hypot(g.f[i * PF] - g.f[HERO * PF], g.f[i * PF + 1] - g.f[HERO * PF + 1]);
          expect(d, `${id}: ${i} at ${g.t.toFixed(2)}`).toBeGreaterThan(1.6);
        }
      });
      g.rig.dispose();
    }
  });
});
