import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { DECOR_IDS, DECOR_SLOT_OF, defaultSave } from '../src/core/save';
import { LINEUP_S, lineupShot, lineupSpot } from '../src/game/showcase';
import { PF, STATE_CODE } from '../src/game/replay';
import { PHONE_PARTS, buyItem, equipItem, itemTier, shopItem, shopItems, soldHere } from '../src/meta/shop';
import type { DecorAnchors } from '../src/render/stadiumStyle';
import { LINEUP_AFTER, WALKOUT_S, Walkout, dragonMan, isWalkout, landAt, parachuteMan, throughAt, type WalkMan, type WalkoutId } from '../src/render/walkouts';
import { WORLDS, WORLD_ARRIVE_S, WORLD_CUT_S, WorldScene, worldWeather } from '../src/render/worlds';
import { MO, Shape, hash2 } from '../src/render/worldKit';
import { HALF_L, HALF_W } from '../src/sim/constants';
import type { WeatherKind } from '../src/sim/weather';

const IDS = DECOR_IDS.filter((id) => DECOR_SLOT_OF[id] === 'world');
const STYLE = { slots: {}, shirt: 0x16265c, shirt2: 0xe0b43a, short: 'STO', name: 'Stonehaven United' };
type Stand = { t1: number; t2: number; span: number } | null;
const FAR: Stand[] = [null, { t1: 7, t2: 0, span: 26 }, { t1: 7, t2: 0, span: 26 }, { t1: 14, t2: 10, span: 57.5 }, { t1: 14, t2: 10, span: 57.5 }, { t1: 14, t2: 10, span: 57.5 }];
const NEAR: Stand[] = [null, null, { t1: 4, t2: 0, span: 34 }, { t1: 4, t2: 0, span: 57.5 }, { t1: 4, t2: 0, span: 57.5 }, { t1: 4, t2: 0, span: 57.5 }];
const END: Stand[] = [null, null, null, null, { t1: 11, t2: 0, span: 38 }, { t1: 11, t2: 6, span: 38 }];

function ground(level: number): DecorAnchors {
  return {
    group: new THREE.Group(), pitch: new THREE.Group(), level, far: FAR[level], near: NEAR[level], left: END[level], right: END[level],
    standZ: HALF_W + 5.6, standX: HALF_L + 6.2, stepD: 0.86, stepH: 0.56, boardZ: HALF_W + 3.2,
    lawn: new THREE.MeshLambertMaterial(), cornerFlags: [], nets: [], lamps: [], crowd: [], bannerX: [], outside: [new THREE.Mesh(new THREE.BoxGeometry())],
  };
}
const make = (id: string, level: number): WorldScene => new WorldScene(id, ground(level), { ...STYLE, slots: { world: id } });

/** Where the vertex shader puts a vertex at `t` s (render/worldKit.ts MOVE_PARS), for the ones that travel. */
function moved(p: THREE.Vector3, kind: number, speed: number, phase: number, w: number, pv: readonly number[], t: number, out: THREE.Vector3): THREE.Vector3 {
  out.copy(p);
  const a = speed * t + phase;
  if (kind === MO.slide || kind === MO.walk) {
    const L = pv[3];
    const x = ((((pv[0] + speed * t + L) % (2 * L)) + 2 * L) % (2 * L)) - L;
    return out.add(new THREE.Vector3(x, pv[1], pv[2]));
  }
  if (kind === MO.orbit || kind === MO.wag) {
    const c = Math.cos(a), s = Math.sin(a);
    const x = out.x, z = out.z;
    out.x = x * c + z * s; out.z = -x * s + z * c;
    if (kind === MO.orbit) out.y += Math.abs(w);
  }
  if (kind === MO.jump) out.y += w;
  return out.add(new THREE.Vector3(pv[0], pv[1], pv[2]));
}

describe('the worlds', () => {
  it('are six, in the shop on the phone, each a legendary look with a line of its own', () => {
    expect(IDS).toHaveLength(6);
    expect(Object.keys(WORLDS).sort()).toEqual([...IDS].sort());
    for (const id of IDS) {
      const it = shopItem('decor', id)!;
      expect(it.slot).toBe('world');
      expect(itemTier(it)).toBe('legendary');
      expect(it.blurb).toMatch(/score/);
      expect(it.blurb).not.toMatch(/[-–—·]/);
      expect(PHONE_PARTS).toContain(`decor:${id}`);
    }
    // (A portal's shop never lists one; the shop lists worlds before the rest of the ground.)
    expect(soldHere(shopItems(), true).some((i) => i.slot === 'world')).toBe(false);
    expect(shopItems('decor')[0].slot).toBe('world');
  });

  it('are bought and worn like any look, one at a time', () => {
    const s = defaultSave();
    s.coins = 20_000;
    expect(buyItem(s, 'decor', 'worldmoon').ok).toBe(true);
    expect(buyItem(s, 'decor', 'worldneon').ok).toBe(true);
    equipItem(s, 'decor', 'worldmoon');
    equipItem(s, 'decor', 'worldneon');
    expect(s.settings.decor?.world).toBe('worldneon');
  });

  it('cost less than the park they replace, at every size of ground', () => {
    for (const id of IDS) for (const level of [0, 1, 3, 5]) {
      const w = make(id, level);
      expect(w.draws, `${id} ${level}`).toBeLessThanOrEqual(12);
      expect(w.tris, `${id} ${level}`).toBeLessThanOrEqual(level === 5 ? 76_000 : 100_000);
      w.group.traverse((o) => expect((o as THREE.Mesh).castShadow ?? false).toBe(false));
      w.dispose();
    }
  }, 30_000);

  it('take the place of everything outside, and leave when they are done with', () => {
    const a = ground(5);
    const park = a.outside![0] as THREE.Mesh;
    a.group.add(park);
    const w = new WorldScene('worlddino', a, { ...STYLE, slots: { world: 'worlddino' } });
    expect(park.parent).toBeNull();
    let made = 0, freed = 0;
    w.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      made += 2;
      m.geometry.addEventListener('dispose', () => freed++);
      (m.material as THREE.Material).addEventListener('dispose', () => freed++);
    });
    w.dispose();
    expect(w.group.parent).toBeNull();
    // (Two pieces may share a material: every one is freed at least once.)
    expect(freed).toBeGreaterThanOrEqual(made - 4);
  });

  it('put nothing on the pitch, or between it and the match lens, whatever is on the move', () => {
    // The box the match is played and filmed in: the pitch and its verges, and the lens's own ground this side of it.
    // (The skin of the sea and the stars are far over the highest lens there is.)
    const inBox = (v: THREE.Vector3) => v.y > 0.02 && v.y < 46 && ((Math.abs(v.x) < HALF_L + 3 && v.z > -(HALF_W + 2.6) && v.z < 78 && v.y > 9) || (Math.abs(v.x) < HALF_L + 4 && Math.abs(v.z) < HALF_W + 2.6));
    const p = new THREE.Vector3(), q = new THREE.Vector3();
    for (const id of IDS) for (const level of [0, 5]) {
      const w = make(id, level);
      let bad = 0, n = 0, what = '';
      w.group.traverse((o) => {
        const g = (o as THREE.Mesh).geometry;
        if (!o.visible || !g || g.getAttribute('aVel') || !o.parent || o.parent !== w.group || o.position.lengthSq() > 0) return;
        const pos = g.getAttribute('position'), mo = g.getAttribute('aMo'), pv = g.getAttribute('aPv');
        for (let i = 0; i < pos.count; i += 7) {
          p.fromBufferAttribute(pos, i);
          n++;
          if (!mo) { if (inBox(p)) { bad++; what = `still ${p.toArray().map(Math.round)}`; } continue; }
          const kind = mo.getX(i);
          const travels = kind === MO.slide || kind === MO.walk || kind === MO.orbit || kind === MO.wag;
          for (let t = 0; t < (travels ? 240 : 1); t += 11) {
            if (inBox(moved(p, kind, mo.getY(i), mo.getZ(i), mo.getW(i), [pv.getX(i), pv.getY(i), pv.getZ(i), pv.getW(i)], t, q))) { bad++; what = `${kind} ${q.toArray().map(Math.round)} from ${[pv.getX(i), pv.getY(i), pv.getZ(i)].map(Math.round)}`; break; }
          }
        }
      });
      expect(n, id).toBeGreaterThan(2000);
      expect(bad, `${id} ${level} ${what}`).toBe(0);
      w.dispose();
    }
  }, 30_000);

  it('answer a goal, and are ready to answer the next', () => {
    for (const id of IDS) {
      const w = make(id, 5);
      let heard = '';
      w.onSound = (s) => { heard = s; };
      for (let g = 0; g < 3; g++) {
        heard = '';
        w.goal(g % 2 ? -HALF_L : HALF_L, 0.2);
        for (let t = 0; t < 22; t += 1 / 20) w.update(1 / 20, t < 7, 0, 0);
        expect(heard, id).not.toBe('');
      }
      for (const tod of ['day', 'sunset', 'night'] as const) w.setTimeOfDay(tod);
      w.dispose();
    }
  }, 30_000);

  it('own their weather: no rain under the sea or on the moon, no snow in the jungle, snow on the castle', () => {
    const all: WeatherKind[] = ['clear', 'overcast', 'drizzle', 'rain', 'snow', 'blizzard'];
    for (const k of all) for (const id of ['worldmoon', 'worldreef', 'worldcandy']) expect(worldWeather(id, k)).toBe('clear');
    expect(worldWeather('worlddino', 'rain')).toBe('rain');
    expect(worldWeather('worlddino', 'blizzard')).toBe('overcast');
    expect(worldWeather('worldcastle', 'snow')).toBe('snow');
    for (const k of all) expect(worldWeather(undefined, k)).toBe(k);
  });

  it('open with one shot that ends exactly where the fly-in is', () => {
    const w = make('worldcastle', 5);
    const cam = new THREE.PerspectiveCamera(30, 2.17, 0.5, 900);
    cam.position.set(-20, 38, 60);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld();
    const at = cam.position.clone(), dir = cam.getWorldDirection(new THREE.Vector3());
    w.arrive(cam, 0);
    expect(cam.position.distanceTo(at)).toBeGreaterThan(60);
    cam.position.copy(at);
    cam.fov = 30;
    cam.lookAt(at.clone().add(dir));
    cam.updateMatrixWorld();
    w.arrive(cam, WORLD_ARRIVE_S);
    expect(cam.position.distanceTo(at)).toBeLessThan(0.01);
    expect(cam.getWorldDirection(new THREE.Vector3()).distanceTo(dir)).toBeLessThan(0.01);
    expect(WORLD_ARRIVE_S + WORLD_CUT_S).toBeLessThan(5);
    w.dispose();
  });

  it('the land is the same every time it is built', () => {
    expect(hash2(12, -7, 3)).toBe(hash2(12, -7, 3));
    const xs = Array.from({ length: 400 }, (_, i) => hash2(i, 1));
    expect(Math.min(...xs)).toBeLessThan(0.05);
    expect(Math.max(...xs)).toBeGreaterThan(0.95);
    const s = new Shape();
    s.at(5, 0, 0, () => s.box(0, 0.5, 0, 1, 1, 1, 0xffffff), Math.PI / 2, 2);
    const g = s.build();
    g.computeBoundingBox();
    expect(g.boundingBox!.min.x).toBeCloseTo(4);
    expect(g.boundingBox!.max.y).toBeCloseTo(2);
  });
});

describe('the walkouts that bring the team on', () => {
  const man = (): WalkMan => ({ x: 0, y: 0, z: 0, facing: 0, state: 'stand', k: 0 });
  const IDS3 = Object.keys(WALKOUT_S) as WalkoutId[];

  it('are three of the shows, dearer than the rest', () => {
    for (const id of IDS3) {
      expect(isWalkout(id)).toBe(true);
      expect(DECOR_SLOT_OF[id]).toBe('kickoff');
      expect(shopItem('decor', id)!.price).toBeGreaterThanOrEqual(4000);
      expect(WALKOUT_S[id]).toBeLessThanOrEqual(4);
    }
    expect(isWalkout('kickfire')).toBe(false);
  });

  it('parachutes: down out of the sky one after another, never through the grass, every man on his spot in the line', () => {
    const m = man();
    for (let i = 0; i < 11; i++) {
      expect(parachuteMan(i, 11, 0, m).y).toBeGreaterThan(4);
      let was = 99;
      for (let t = 0; t <= WALKOUT_S.kickparachute; t += 0.05) {
        parachuteMan(i, 11, t, m);
        expect(m.y).toBeGreaterThanOrEqual(0);
        expect(m.y).toBeLessThanOrEqual(was + 1e-9);
        was = m.y;
      }
      const spot = lineupSpot(i, 11);
      expect(m.x).toBeCloseTo(spot.x);
      expect(m.z).toBeCloseTo(spot.z);
      // (Neighbours never come down together: their canopies would meet. The captain is the last man down.)
      if (i) expect(Math.abs(landAt(i) - landAt(i - 1))).toBeGreaterThan(0.5);
      if (i < 10) expect(landAt(10)).toBeGreaterThan(landAt(i));
    }
  });

  it('the dragon: nobody is seen before the ring is lit, all eleven are out of it and in line by the end', () => {
    const m = man();
    for (let i = 0; i < 11; i++) {
      expect(dragonMan(i, 11, 0.9, m).state).toBe('away');
      expect(m.y).toBeLessThan(-3);
      dragonMan(i, 11, throughAt(i) + 0.05, m);
      expect(m.state).toBe('run');
      expect(Math.abs(m.z)).toBeGreaterThan(HALF_W);
      dragonMan(i, 11, WALKOUT_S.kickdragon, m);
      const spot = lineupSpot(i, 11);
      expect(m.x).toBeCloseTo(spot.x);
      expect(m.z).toBeCloseTo(spot.z);
      expect(m.facing).toBeCloseTo(Math.PI / 2);
    }
  });

  it('hand the lens to the line-up where it picks it up, and write only drawn frames', () => {
    const order = Array.from({ length: 11 }, (_, i) => i);
    for (const id of IDS3) {
      const w = new Walkout(id, 0x16265c, 0xe0b43a, 21);
      const f = new Float32Array(22 * PF + 8);
      w.begin();
      for (let t = 0; t < w.s; t += 1 / 30) {
        w.frame(f, order, t, t);
        w.update(1 / 30, t);
        for (const v of f) expect(Number.isFinite(v)).toBe(true);
      }
      expect(f[4] === STATE_CODE.move || f[4] === STATE_CODE.celebrate).toBe(true);
      const at = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 0 }, want = { ...at };
      w.shot(w.s, 11, at, 2);
      lineupShot(1 - (LINEUP_S * LINEUP_AFTER) / LINEUP_S, 11, want, 2);
      // (The jets cut back to the line: a lens looking up the row and at the sky cannot glide there.)
      if (id !== 'kickjets') expect(Math.hypot(at.px - want.px, at.py - want.py, at.pz - want.pz)).toBeLessThan(0.02);
      w.end();
      // Over the ground again, and gone by themselves.
      for (const k of ['in', 'goal', 'win'] as const) {
        w.fly(k, -1);
        for (let t = 0; t < 9; t += 1 / 30) w.update(1 / 30);
        let on = 0;
        w.group.traverseVisible((o) => { if ((o as THREE.Mesh).isMesh && !(o as THREE.InstancedMesh).isInstancedMesh) on++; });
        expect(on, `${id} ${k}`).toBe(0);
      }
      let n = 0;
      w.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
      expect(n).toBeLessThanOrEqual(7);
      w.dispose();
    }
  });
});
