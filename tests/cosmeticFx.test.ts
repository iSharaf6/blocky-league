import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BALL_LOOK_IDS, GOAL_FX_IDS, TRAIL_IDS } from '../src/core/save';
import { BALL_SKINS, buildBallGeometry } from '../src/render/characters';
import { goalFxColors, trailColors } from '../src/render/cosmetics';
import { GOAL_SHOWS, goalShow } from '../src/render/fx/goals';
import { FxKit, TrailState } from '../src/render/fx/kit';
import { rehearseLooks } from '../src/render/fx/rehearse';
import { SH, SHAPE_COUNT, shapeGeometry, type ShapeId } from '../src/render/fx/shapes';
import { TRAILS, emitTrail, trailDef } from '../src/render/fx/trails';

/**
 * The shop's cosmetics are effects, not colour swaps (owner: "every other thing looks like a different colour"):
 * every goal explosion and trail has its own script, runs clean (no NaN, nothing left behind) and every ball
 * look is its own model.
 */

const camera = new THREE.PerspectiveCamera(30, 16 / 9, 0.1, 400);
camera.position.set(0, 24, 40);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();

const m4 = new THREE.Matrix4();

/** The number of instances drawn (-1 if any matrix isn't finite). */
function drawnFinite(kit: FxKit): number {
  let n = 0;
  for (const o of kit.group.children) {
    const mesh = o as THREE.InstancedMesh;
    const a = mesh.instanceMatrix.array;
    for (let i = 0; i < mesh.count * 16; i++) if (!Number.isFinite(a[i])) return -1;
    n += mesh.count;
  }
  return n;
}

describe('goal explosions', () => {
  it('every one but Club Colours has its own show, its own script', () => {
    const paid = GOAL_FX_IDS.filter((id) => id !== 'club');
    for (const id of paid) expect(goalShow(id), id).not.toBeNull();
    expect(goalShow('club')).toBeNull();
    expect(goalShow('nope')).toBeNull();
    expect(goalShow(undefined)).toBeNull();
    // Not one script reused under another name (that would be a colourway again).
    expect(new Set(paid.map((id) => GOAL_SHOWS[id].run)).size).toBe(paid.length);
    expect(Object.keys(GOAL_SHOWS).sort()).toEqual([...paid].sort());
  });

  it('each goes off big within its first second, reads for 2 to 3 s, and leaves nothing behind', { timeout: 60_000 }, () => {
    for (const id of GOAL_FX_IDS) {
      const def = goalShow(id);
      if (!def) continue;
      expect(def.dur).toBeGreaterThanOrEqual(1.5);
      expect(def.dur).toBeLessThanOrEqual(3.5);
      expect(def.still).toBeLessThan(def.dur);
      const kit = new FxKit();
      kit.play(def.run, def.dur, 52.5, 0, 0, -1, 0, 1, goalFxColors(id, [1, 2, 3]), 0.5);
      let peak = 0;
      let early = 0;
      let bad = false;
      const dt = 1 / 60;
      for (let t = 0; t < def.dur + 4; t += dt) {
        kit.update(dt, camera);
        const n = drawnFinite(kit);
        if (n < 0) bad = true;
        peak = Math.max(peak, n);
        if (t < 1) early = Math.max(early, n);
      }
      expect(bad, id).toBe(false);
      // (Some shows are a few big props, a searchlight show's beams; most are hundreds of bits.)
      expect(early, id).toBeGreaterThan(8);
      expect(peak, id).toBeGreaterThan(12);
      expect(kit.running, id).toBe(0);
      expect(kit.live, id).toBe(0);
      kit.dispose();
    }
  });

  it('a show at the stage scale stays the stage size', { timeout: 20_000 }, () => {
    const def = goalShow('fireworks')!;
    const kit = new FxKit();
    kit.play(def.run, def.dur, 0, 0, 0, 1, 0, 0.34, [0xffffff], 0);
    let top = 0;
    for (let t = 0; t < 2.5; t += 1 / 60) {
      kit.update(1 / 60, camera);
      for (const o of kit.group.children) {
        const mesh = o as THREE.InstancedMesh;
        for (let i = 0; i < mesh.count; i++) {
          mesh.getMatrixAt(i, m4);
          top = Math.max(top, m4.elements[13]);
        }
      }
    }
    // A real show's bursts go off ~10 m up; a third the size stays inside the showcase.
    expect(top).toBeGreaterThan(1.5);
    expect(top).toBeLessThan(6);
    kit.dispose();
  });
});

describe('T Rex, Kraken and Candy Rain: creatures posed joint by joint', () => {
  const start = (id: string, side: number, cam: THREE.Camera): FxKit => {
    const def = goalShow(id)!;
    const kit = new FxKit();
    kit.update(1 / 60, cam);
    kit.play(def.run, def.dur, side * 48, 0, 0, -side, 0, 1, goalFxColors(id, [0xffffff]), 1);
    return kit;
  };
  const drawnOf = (kit: FxKit, shape: ShapeId): number =>
    (kit.group.children as THREE.InstancedMesh[]).filter((m) => m.geometry === shapeGeometry(shape)).reduce((n, m) => n + m.count, 0);
  const behind = new THREE.PerspectiveCamera(40, 9 / 16, 0.1, 400);
  behind.position.set(-20, 26, 0);
  behind.lookAt(48, 0, 0);
  behind.updateMatrixWorld();

  it('one of each part a frame, whatever the frame rate, held still in a pause, and gone at a cut', () => {
    for (const cam of [camera, behind]) for (const side of [-1, 1]) for (const dt of [1 / 120, 1 / 60, 1 / 30]) {
      const kit = start('trex', side, cam);
      let seen = 0;
      for (let t = 0; t < 1.5; t += dt) {
        kit.update(dt, cam);
        expect(drawnOf(kit, SH.rexhead)).toBe(1);
        expect(drawnOf(kit, SH.rexjaw)).toBe(1);
        expect(drawnOf(kit, SH.rexleg)).toBe(2);
        expect(drawnFinite(kit)).toBeGreaterThan(0);
        seen++;
      }
      expect(seen).toBeGreaterThan(40);
      // (The hit stop and the pause menu: nothing moves, nothing goes.)
      for (let i = 0; i < 3; i++) kit.update(0, cam);
      expect(drawnOf(kit, SH.rexhead)).toBe(1);
      kit.clear();
      expect(kit.live).toBe(0);
      kit.update(dt, cam);
      expect(drawnFinite(kit)).toBe(0);
      kit.dispose();
    }
  });

  it('no show fills a pool (a full one drops props without a word), and none is a crowd next to its neighbours', () => {
    for (const id of ['trex', 'kraken', 'candyrain']) for (const cam of [camera, behind]) {
      const kit = start(id, 1, cam);
      let peak = 0;
      for (let t = 0; t < 4; t += 1 / 60) {
        kit.update(1 / 60, cam);
        peak = Math.max(peak, kit.live);
        for (const m of kit.group.children as THREE.InstancedMesh[]) expect(m.count, `${id} ${m.geometry.uuid}`).toBeLessThan(m.instanceMatrix.count);
      }
      // (Volcano peaks at about 320.)
      expect(peak, id).toBeLessThan(260);
      kit.dispose();
    }
  });

  it('the match has every prop of every show and trail built before it begins (render/fx/rehearse.ts)', () => {
    const played = (go: (kit: FxKit) => void, goalFx: string | undefined, trail: string | undefined): void => {
      const kit = new FxKit();
      kit.prepare();
      rehearseLooks(kit, camera, goalFx, trail);
      const built = kit.group.children.length;
      go(kit);
      expect(kit.group.children.length, goalFx ?? trail).toBe(built);
      kit.dispose();
    };
    for (const id of Object.keys(GOAL_SHOWS)) {
      const def = goalShow(id)!;
      played((kit) => {
        kit.play(def.run, def.dur, 48, 0, 0, -1, 0, 1, goalFxColors(id, [0xffffff]), 0);
        for (let t = 0; t < def.dur + 1; t += 1 / 60) kit.update(1 / 60, camera);
      }, id, undefined);
    }
    for (const id of Object.keys(TRAILS)) {
      played((kit) => {
        const st = new TrailState();
        for (let t = 0; t < 6; t += 1 / 60) {
          const air = t > 3;
          emitTrail(kit, st, id, trailColors(id), t * 8, air ? 3 : 0, 0, 1, 0, 8, 1 / 60, 1, air);
          kit.update(1 / 60, camera);
        }
      }, undefined, id);
    }
  });
});

describe('trails', () => {
  it('the shoal turns when the runner turns', () => {
    const kit = new FxKit();
    const st = new TrailState();
    let x = 0, z = 0;
    const dt = 1 / 60;
    const run = (secs: number, ux: number, uz: number) => {
      for (let t = 0; t < secs; t += dt) {
        x += ux * 8 * dt;
        z += uz * 8 * dt;
        emitTrail(kit, st, 'fishschool', trailColors('fishschool'), x, 0, z, ux, uz, 8, dt);
        kit.update(dt, camera);
      }
    };
    run(1, 1, 0);
    const corner = x;
    run(1.7, 0, 1);
    // Every fish has come round after him: near his new line, none swum on past the corner.
    const mesh = (kit.group.children as THREE.InstancedMesh[]).find((m) => m.geometry === shapeGeometry(SH.fish))!;
    expect(mesh.count).toBeGreaterThan(4);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m4);
      expect(Math.abs(m4.elements[12] - corner)).toBeLessThan(3.5);
      expect(m4.elements[14]).toBeLessThan(z + 1);
    }
    kit.dispose();
  });

  it('every one but Chalk has its own emitter', () => {
    const paid = TRAIL_IDS.filter((id) => id !== 'white');
    for (const id of paid) expect(trailDef(id), id).not.toBeNull();
    expect(trailDef('white')).toBeNull();
    expect(new Set(paid.map((id) => TRAILS[id].run)).size).toBe(paid.length);
    expect(Object.keys(TRAILS).sort()).toEqual([...paid].sort());
  });

  it('each streams behind a sprinter and behind a ball, then clears away', { timeout: 60_000 }, () => {
    for (const id of TRAIL_IDS) {
      if (!trailDef(id)) continue;
      for (const air of [false, true]) {
        const kit = new FxKit();
        const st = new TrailState();
        let x = 0;
        let peak = 0;
        let bad = false;
        const dt = 1 / 60;
        const speed = air ? 24 : 8;
        for (let t = 0; t < 1.5; t += dt) {
          x += speed * dt;
          expect(emitTrail(kit, st, id, trailColors(id), x, air ? 1 : 0, 3, 1, 0, speed, dt, 1.2, air)).toBe(true);
          kit.update(dt, camera);
          const n = drawnFinite(kit);
          if (n < 0) bad = true;
          peak = Math.max(peak, n);
        }
        expect(bad, id).toBe(false);
        expect(peak, `${id} ${air ? 'ball' : 'runner'}`).toBeGreaterThan(3);
        // Readable, never a wall: a sprinter's trail stays a modest crowd of bits.
        expect(peak, id).toBeLessThan(260);
        for (let t = 0; t < 4; t += dt) kit.update(dt, camera);
        expect(kit.live, id).toBe(0);
        kit.dispose();
      }
    }
    expect(emitTrail(new FxKit(), new TrailState(), 'white', [0xffffff], 0, 0, 0, 1, 0, 8, 1 / 60)).toBe(false);
  });
});

describe('the props and the balls', () => {
  it('every prop builds', () => {
    for (let i = 0; i < SHAPE_COUNT; i++) {
      const g = shapeGeometry(i as ShapeId);
      expect(g.getAttribute('position').count).toBeGreaterThan(0);
      expect(g.getAttribute('color')).toBeDefined();
    }
  });

  it('every ball look is its own model (a shape or a pattern, not the same ball recoloured)', () => {
    expect([...BALL_SKINS].sort()).toEqual([...BALL_LOOK_IDS].sort());
    const sig = (id: (typeof BALL_SKINS)[number]) => {
      const g = buildBallGeometry(0.5, id);
      const pos = g.getAttribute('position');
      const col = g.getAttribute('color');
      // Shape: the vertex count; pattern: how many distinct colours, and where they sit.
      const tones = new Set<string>();
      let where = 0;
      for (let i = 0; i < col.count; i++) {
        tones.add(`${col.getX(i).toFixed(2)},${col.getY(i).toFixed(2)},${col.getZ(i).toFixed(2)}`);
        where += (col.getX(i) * 3 + col.getY(i) * 5 + col.getZ(i) * 7) * (pos.getX(i) + 2 * pos.getY(i) + 3 * pos.getZ(i));
      }
      return { verts: pos.count, tones: tones.size, where: where.toFixed(3) };
    };
    const sigs = BALL_SKINS.map((id) => sig(id));
    const keys = new Set(sigs.map((s) => `${s.verts}|${s.where}`));
    expect(keys.size).toBe(BALL_SKINS.length);
    // Shape changes: the spiky ice ball, the cut diamond, the melon's stalk and the planet's ring aren't plain spheres.
    const classic = sig('classic');
    for (const id of ['ice', 'diamond', 'planet'] as const) expect(sig(id).verts, id).not.toBe(classic.verts);
  });
});
