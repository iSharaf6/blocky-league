import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOOK_SLOT_OF, SQUAD_SKIN_IDS } from '../src/core/save';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { BodyBones } from '../src/render/bodyBones';
import { Footballer, VU, charMaterial, footballerTopVoxels, kitFxMaterial, paintFootballerFront } from '../src/render/characters';
import { designKit, type LookSet, type StyledKit } from '../src/render/kitDesigns';
import { squadKeepsHeadgear, squadKey, squadSkinOf, squadVariant } from '../src/render/squadSkins';
import type { PlayerDef } from '../src/sim/types';
import { ShopStage } from '../src/ui/shopStage';

/**
 * SQUAD SKINS (render/squadSkins.ts): the whole side as something else, the headline of every big set. Whatever they turn
 * a man into, he costs a phone little more than a man (one or two draws, a triangle budget), his kit and number still
 * show, no two of a side are alike, and no face of him lies in a face of another part (it would flicker).
 */

const team = makeTeam(PRESET_CLUBS[0]);
const xi = team.players.slice(0, 11);
type Inner = { parts: THREE.Mesh[]; fused: { mesh: THREE.SkinnedMesh }[]; shades: THREE.Mesh | null; torso: THREE.Mesh; head: THREE.Mesh; armL: THREE.Mesh; armR: THREE.Mesh };
const inner = (f: Footballer): Inner => f as unknown as Inner;

const made: Footballer[] = [];
afterEach(() => {
  for (const f of made.splice(0)) f.dispose();
});
/** `def` in kit `kitId` with these looks on (`captain`: he is the captain). */
function man(def: PlayerDef, looks: LookSet | undefined, kitId = 'club', keeper = false, captain = false): Footballer {
  const kit: StyledKit = { ...designKit(kitId, team.kit), ...(looks ? { looks, captain: captain ? def.id : 'somebody else' } : {}) };
  const f = new Footballer(def, kit, keeper);
  made.push(f);
  return f;
}
const drawn = (f: Footballer): THREE.Mesh[] => inner(f).parts.filter((m) => m !== inner(f).shades);
const triangles = (f: Footballer): number => drawn(f).reduce((n, m) => n + m.geometry.getIndex()!.count / 3, 0);

/** The faces of a mesh: which way each looks, where it is (in voxels) and its colour as it was painted. */
interface Face {
  ax: number;
  s: number;
  lo: number[];
  hi: number[];
  c: string;
}
function faces(m: THREE.Mesh): Face[] {
  const p = m.geometry.getAttribute('position'), n = m.geometry.getAttribute('normal'), col = m.geometry.getAttribute('color');
  const out: Face[] = [];
  for (let q = 0; q < p.count / 4; q++) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    let best = -1, bright = -1;
    for (let i = q * 4; i < q * 4 + 4; i++) {
      [p.getX(i), p.getY(i), p.getZ(i)].forEach((v, a) => { lo[a] = Math.min(lo[a], v / VU); hi[a] = Math.max(hi[a], v / VU); });
      const b = col.getX(i) + col.getY(i) + col.getZ(i);
      if (b > bright) { bright = b; best = i; }
    }
    // (Its hue: the corner shading scales all three channels alike.)
    const c = [col.getX(best), col.getY(best), col.getZ(best)];
    const most = Math.max(...c, 1e-6);
    const nn = [n.getX(q * 4), n.getY(q * 4), n.getZ(q * 4)];
    const ax = nn.findIndex((v) => Math.abs(v) > 0.5);
    out.push({ ax, s: Math.sign(nn[ax]), lo, hi, c: `${c.map((v) => (v / most).toFixed(2)).join()} ${most > 0.02 ? 1 : 0}` });
  }
  return out;
}

/** Pairs of faces of different parts that look the same way from the same plane and overlap: they would flicker. */
function sharedFaces(parts: THREE.Mesh[]): string[] {
  const all = parts.flatMap((m, k) => {
    m.updateWorldMatrix(true, false);
    const e = m.matrixWorld.elements;
    const sc = Math.hypot(e[0], e[1], e[2]) / 1.15;
    const at = [e[12], e[13], e[14]].map((v) => v / VU / 1.15);
    return faces(m).map((f) => ({ k, ax: f.ax, s: f.s, lo: f.lo.map((v, a) => v * sc + at[a]), hi: f.hi.map((v, a) => v * sc + at[a]) }));
  });
  const hits: string[] = [];
  const by = new Map<string, typeof all>();
  for (const f of all) {
    const key = `${f.ax}${f.s}${Math.round(f.lo[f.ax] * 20)}`;
    if (!by.has(key)) by.set(key, []);
    by.get(key)!.push(f);
  }
  for (const list of by.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const a = list[i], b = list[j];
    if (a.k === b.k) continue;
    if ([0, 1, 2].every((d) => d === a.ax || Math.min(a.hi[d], b.hi[d]) - Math.max(a.lo[d], b.lo[d]) > 0.05)) hits.push(`${a.k}/${b.k} ${a.lo.map((v) => v.toFixed(1))}`);
  }
  return hits;
}

/** A headgear look each one keeps on (none: it has its own), and all of them it keeps. */
const HATS: { readonly [skin: string]: string } = { squadgold: 'crown', squadastro: 'halo', squadginger: 'icecreamhat', squadknight: 'crown', squadpanda: 'halo', squadalien: 'halo', squadskeleton: 'crown' };
const ALL_HATS = ['crown', 'icecrown', 'halo', 'icecreamhat', 'dinohood', 'diverhelm'];
const KEEPS: { readonly [skin: string]: readonly string[] } = { squadgold: ALL_HATS, squadskeleton: ALL_HATS, squadknight: ['crown', 'icecrown', 'halo'] };
const keepsHat = (squad: string, head: string): boolean => (KEEPS[squad] ?? [HATS[squad]]).includes(head);
/** The skins whose numbers show on something he carries on his back: how many rows the number sits lower on it. */
const CARRIED: { readonly [skin: string]: number } = { squadastro: 1, squadknight: 0 };
/** Cells of the back of his shirt a skin may cover (never a cell of the number): a tail's root, a sheath's edge. */
const COVERED: { readonly [skin: string]: number } = { squaddino: 2, squadninja: 7 };
/** The skins that paint his own face, so eleven men are never one mould. */
const EVERY_MAN = ['squadrobot', 'squadginger', 'squadknight', 'squadpirate', 'squadpanda', 'squadalien', 'squadskeleton'] as const;

const SECOND: ReadonlySet<string> = new Set(['squadknight', 'squadninja', 'squadpirate', 'squadpanda', 'squadalien', 'squadskeleton']);

describe('squad skins', () => {
  it('build for every hair, beard and skin, outfield and in goal, and fuse into one or two meshes', () => {
    const bones = new BodyBones(1);
    for (const squad of SQUAD_SKIN_IDS) {
      expect(LOOK_SLOT_OF[squad]).toBe('squad');
      expect(squadSkinOf(squad)).toBe(squad);
      for (let hair = 0; hair < 9; hair++) for (let skin = 0; skin < 6; skin++) for (const keeper of [false, true]) {
        const def: PlayerDef = { ...xi[5], id: `m${hair}${skin}`, number: 1 + ((hair * 11 + skin * 5) % 99), look: { ...xi[5].look, hair, skin, beard: (hair + skin) % 3 as 0 | 1 | 2 } };
        const f = man(def, { squad }, hair % 2 ? 'galaxy' : 'club', keeper);
        expect(drawn(f).length).toBe(6);
        for (const m of drawn(f)) {
          expect(m.geometry.getAttribute('position').count).toBeGreaterThan(0);
          expect(m.material === (m.geometry.getAttribute('aFx') ? kitFxMaterial : charMaterial)).toBe(true);
        }
        f.fuse(bones, 0);
        expect(inner(f).fused.length).toBeGreaterThan(0);
        expect(inner(f).fused.length).toBeLessThanOrEqual(2);
        const points = (list: THREE.Mesh[]) => list.reduce((n, m) => n + m.geometry.getAttribute('position').count, 0);
        expect(points(inner(f).fused.map((x) => x.mesh))).toBe(points(drawn(f)));
        expect(f.squadSkin).toBe(squad);
        made.splice(made.indexOf(f), 1);
        f.dispose();
      }
    }
    // (648 men: a second on a quiet machine, a good deal more on a busy one.)
  }, 60_000);

  it('cost at most 1.6 of a normal man in a premium kit', () => {
    const normal = xi.reduce((n, p, i) => n + triangles(man(p, undefined, 'galaxy', i === 0)), 0) / 11;
    const table = [`normal ${normal.toFixed(0)}`];
    for (const squad of SQUAD_SKIN_IDS) {
      const each = xi.map((p, i) => triangles(man(p, { squad }, 'galaxy', i === 0)));
      const mean = each.reduce((a, b) => a + b) / 11;
      table.push(`${squad} ${mean.toFixed(0)} (${(mean / normal).toFixed(2)}x)`);
      expect(Math.max(...each) / normal, squad).toBeLessThanOrEqual(1.6);
      // (Whatever number he is given: only the pirates' captain, under the biggest hat of all, is a little more.)
      if (!SECOND.has(squad)) continue;
      const any = Array.from({ length: 30 }, (_, n) => triangles(man({ ...xi[5], number: n }, { squad }, 'galaxy')));
      expect(Math.max(...any) / normal, `${squad}, any number`).toBeLessThanOrEqual(1.6);
      const captain = Array.from({ length: 30 }, (_, n) => triangles(man({ ...xi[5], number: n }, { squad }, 'galaxy', false, true)));
      expect(Math.max(...captain) / normal, `${squad}, captain`).toBeLessThanOrEqual(squad === 'squadpirate' ? 1.75 : 1.6);
    }
    console.log(`triangles a man: ${table.join(', ')}`);
  });

  it('no two of a side are the same: any two shirt numbers make two different men of it', () => {
    for (const squad of EVERY_MAN) {
      const keys = new Set(Array.from({ length: 100 }, (_, n) => {
        const v = squadVariant({ id: 'one man', number: n });
        return squadKey(squad, v);
      }));
      expect(keys.size, squad).toBe(100);
      const heads = new Set(xi.map((p) => inner(man(p, { squad })).head.geometry));
      expect(heads.size, squad).toBe(new Set(xi.map((p) => p.number)).size);
    }
    const [a, b] = [xi[5], xi[6]].map((p) => faces(inner(man(p, { squad: 'squadrobot' })).head).map((f) => `${f.lo}${f.c}`).sort().join('|'));
    expect(a).not.toBe(b);
    // His for good: the same man is the same robot next week.
    expect(squadVariant(xi[5])).toEqual(squadVariant({ ...xi[5] }));
  });

  it('the kit still shows: the shirt down his front and sides, the sleeves, and the number on his back', () => {
    for (const kitId of ['club', 'galaxy', 'crest']) for (const p of [xi[5], { ...xi[7], number: 88 }]) {
      const plain = man(p, undefined, kitId);
      const was = faces(inner(plain).torso);
      const sleeve = faces(inner(plain).armR).filter((f) => f.lo[1] >= -2.01);
      for (const squad of SQUAD_SKIN_IDS) {
        const f = man(p, { squad }, kitId);
        const now = new Set(faces(inner(f).torso).map((q) => `${q.ax}${q.s}${q.lo.map((v) => v.toFixed(1))}${q.c}`));
        const seen = was.filter((q) => (q.ax === 0 && q.s > 0) || q.ax === 2);
        const kept = seen.filter((q) => now.has(`${q.ax}${q.s}${q.lo.map((v) => v.toFixed(1))}${q.c}`)).length;
        expect(kept / seen.length, `${squad} ${kitId}`).toBeGreaterThan(0.8);
        // The number: the same back, colour for colour, five rows of it (on the astronaut's pack a row lower).
        const back = (list: Face[], top: number) => list.filter((q) => q.ax === 0 && q.s < 0 && q.lo[1] > top - 5.01 && q.hi[1] < top + 0.01);
        const far = (list: Face[]) => {
          const x = Math.min(...list.map((q) => q.lo[0]));
          return list.filter((q) => q.lo[0] < x + 0.01).map((q) => `${(q.lo[1] - Math.min(...list.map((r) => r.lo[1]))).toFixed(1)},${q.lo[2].toFixed(1)},${q.c}`).sort();
        };
        const mine = back(faces(inner(f).torso), 7 - (CARRIED[squad] ?? 0));
        const spine = squad in CARRIED ? mine : mine.filter((q) => q.lo[0] > -2.6 && q.lo[0] < -2.4);
        const wanted = far(back(was, 7));
        const got = new Set(far(spine));
        const lost = wanted.filter((q) => !got.has(q));
        expect(lost.length, `${squad} ${kitId} number`).toBeLessThanOrEqual(COVERED[squad] ?? 0);
        // (The two digits are seven cells across: what a sheath covers is the eighth.)
        if (squad === 'squadninja') expect(lost.every((q) => q.split(',')[1] === '3.0' || q.split(',')[0] === '0.0'), lost.join(' ')).toBe(true);
        const arm = new Set(faces(inner(f).armR).map((q) => `${q.ax}${q.s}${q.lo.map((v) => v.toFixed(1))}${q.c}`));
        expect(sleeve.every((q) => arm.has(`${q.ax}${q.s}${q.lo.map((v) => v.toFixed(1))}${q.c}`)), `${squad} ${kitId} sleeve`).toBe(true);
      }
    }
  });

  it('changes his outline: something sticks out where a normal man has nothing', () => {
    const box = (m: THREE.Mesh) => {
      m.geometry.computeBoundingBox();
      return m.geometry.boundingBox!;
    };
    const plain = box(inner(man({ ...xi[5], look: { ...xi[5].look, hair: 0 } }, undefined)).head);
    for (const squad of SQUAD_SKIN_IDS) for (const p of xi) {
      const b = box(inner(man({ ...p, look: { ...p.look, hair: 0 } }, { squad })).head);
      const out = Math.max(b.max.x - plain.max.x, plain.min.x - b.min.x, b.max.y - plain.max.y, b.max.z - plain.max.z, plain.min.z - b.min.z) / VU;
      expect(out, `${squad} ${p.number}`).toBeGreaterThanOrEqual(1.99);
      // (Never so tall that he reaches the marker over the man you control.)
      expect(b.max.y / VU, squad).toBeLessThan(16.01);
    }
  });

  it('no face of one part lies in a face of another (they would flicker), hats and all', () => {
    // The check itself: a part laid over its twin is caught.
    const twin = man(xi[5], undefined);
    expect(sharedFaces([inner(twin).torso, inner(twin).torso]).length).toBeGreaterThan(50);
    for (const squad of SQUAD_SKIN_IDS) for (const p of xi) for (const head of [undefined, HATS[squad]]) {
      const f = man(p, { squad, head }, 'galaxy', p === xi[0], !!head);
      f.group.updateMatrixWorld(true);
      expect(sharedFaces(drawn(f)), `${squad} ${p.number} ${head ?? ''}`).toEqual([]);
    }
  });

  it('no finger lies in the plane of his chest beside his body (his arms swing across it, and it would flicker)', () => {
    for (const squad of SECOND) for (const p of xi) {
      const f = inner(man(p, { squad }, 'club', p === xi[0]));
      for (const [arm, s] of [[f.armL, -1], [f.armR, 1]] as const) {
        const chest = faces(arm).filter((q) => q.ax === 0 && q.s > 0 && Math.abs(q.lo[0] - 2.5) < 0.01);
        expect(chest.every((q) => (s > 0 ? q.lo[2] >= -0.01 : q.hi[2] <= 0.01)), `${squad} ${p.number}`).toBe(true);
      }
    }
  });

  it('the hit flash and the look by the lens have been drawn on their shapes before the match (hidden twins on the first man)', () => {
    const bones = new BodyBones(2);
    const men = xi.slice(5, 7).map((p, i) => { const f = man(p, { squad: 'squadskeleton' }); f.fuse(bones, i); return f; });
    const twins = men.map((f) => f.group.children.filter((o) => !o.visible && (o as THREE.Mesh).geometry?.getAttribute('aFx')) as THREE.Mesh[]);
    expect(twins.map((t) => t.length)).toEqual([2, 0]);
    // (Set by hand, like his own: three.js would measure a skin it knows nothing of, and stop the whole warm up.)
    expect((twins[0].find((o) => (o as THREE.SkinnedMesh).isSkinnedMesh) as THREE.SkinnedMesh).boundingSphere).not.toBeNull();
  });

  it('what rests under one: hair, hats, gloves and shades where they would clip; the armband never', () => {
    const cap = (looks: LookSet, keeper = false) => man(xi[8], looks, 'club', keeper, true);
    for (const squad of SQUAD_SKIN_IDS) {
      const f = cap({ squad, arm: 'armrainbow', shades: 'shades', hair: 'afro' });
      expect(inner(f).armL.geometry).not.toBe(inner(cap({ squad })).armL.geometry);
      const band = new Set(faces(inner(f).armL).map((q) => q.c));
      expect(faces(inner(cap({ squad })).armL).every((q) => band.has(q.c)) && band.size > 4, squad).toBe(true);
      expect(!!inner(f).shades, squad).toBe(squad === 'squadgold' || squad === 'squadskeleton');
      for (const head of ALL_HATS) {
        const keeps = keepsHat(squad, head);
        expect(squadKeepsHeadgear(squad, head)).toBe(keeps);
        expect(drawn(cap({ squad, head })).length, `${squad} ${head}`).toBe(keeps ? 7 : 6);
      }
      // Everyone in one counts as wearing his own headgear: the roaming hat never lands on a fin.
      expect(man(xi[4], { squad, head: 'crown' }).hasHeadgear).toBe(true);
      // The statue is cast from the hair he has on; nobody else has any.
      const head = (hair?: string) => inner(cap({ squad, hair })).head.geometry;
      expect(head('afro') !== head()).toBe(squad === 'squadgold');
      // Boots stay on a robot; gloves on nobody.
      const legs = (boots?: string) => drawn(cap({ squad, boots }))[4].geometry;
      expect(faces(new THREE.Mesh(legs('bootgold'))).map((q) => q.c).join() !== faces(new THREE.Mesh(legs())).map((q) => q.c).join(), squad).toBe(squad === 'squadrobot');
    }
    expect(man(xi[4], { head: 'crown' }).hasHeadgear).toBe(false);
  });

  it('a substitute brings no new material on with him: every man of a side wears the same ones', () => {
    for (const squad of SQUAD_SKIN_IDS) for (const kitId of ['club', 'galaxy']) {
      const sets = new Set(xi.slice(1).map((p) => [...new Set(drawn(man(p, { squad }, kitId)).map((m) => (m.material === kitFxMaterial ? 'fx' : 'plain')))].sort().join()));
      expect(sets.size, `${squad} ${kitId}`).toBe(1);
    }
  });

  it('a kit with a skin this build does not know is just a kit', () => {
    const f = man(xi[5], { squad: 'squadunicorn' });
    expect(f.squadSkin).toBeNull();
    expect(inner(f).torso.geometry).toBe(inner(man(xi[5], undefined)).torso.geometry);
    expect(f.hasHeadgear).toBe(false);
  });

  it('the giant on the tifo is him in it, as tall as he really is', () => {
    for (const squad of SQUAD_SKIN_IDS) {
      const kit: StyledKit = { ...team.kit, looks: { squad } };
      const f = man(xi[9], { squad });
      const g = inner(f).head.geometry;
      g.computeBoundingBox();
      expect(footballerTopVoxels(xi[9], kit)).toBeCloseTo(12 + g.boundingBox!.max.y / VU, 3);
      const used = new Set<string>();
      let cells = 0;
      const ctx = {
        save() {}, restore() {}, translate() {}, scale() {}, rotate() {},
        set fillStyle(c: string) { used.add(c); },
        fillRect() { cells++; },
      };
      paintFootballerFront(ctx as unknown as CanvasRenderingContext2D, xi[9], kit, 100, 200, 4, 0.5);
      expect(cells, squad).toBeGreaterThan(150);
      expect(used.has(`#${team.kit.shirt.toString(16).padStart(6, '0')}`), squad).toBe(true);
    }
  });

  it('the shop shows five of them at once, all different, and all of them moving', () => {
    // (No browser here: a canvas nobody looks at. The stage does without a renderer.)
    const pen: unknown = new Proxy(() => pen, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : pen), set: () => true });
    vi.stubGlobal('document', { createElement: () => ({ width: 1, height: 1, getContext: () => pen }) });
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const st = new ShopStage({ kit: team.kit, short: team.short, star: xi[9], mates: xi.slice(5, 9), keeper: xi[0] });
    const on = st as unknown as { hero: Footballer; mates: Footballer[]; frame(t: number, dt: number): void };
    st.set({ cat: 'look', id: 'squadrobot' });
    const men = [on.hero, ...on.mates];
    expect(men.every((f) => f.group.visible && f.squadSkin === 'squadrobot')).toBe(true);
    expect(new Set(men.map((f) => inner(f).head.geometry)).size).toBe(5);
    const turned = men.map(() => ({ lo: Infinity, hi: -Infinity }));
    for (let t = 0; t < 8; t += 1 / 30) {
      on.frame(t, 1 / 30);
      men.forEach((f, i) => { turned[i].lo = Math.min(turned[i].lo, f.group.rotation.y); turned[i].hi = Math.max(turned[i].hi, f.group.rotation.y); });
      for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) expect(men[i].group.position.distanceTo(men[j].group.position)).toBeGreaterThan(1.1);
    }
    for (const w of turned) expect(w.hi - w.lo).toBeGreaterThan(Math.PI);
    // Back to a hat, and the captain is alone again.
    st.set({ cat: 'look', id: 'crown' });
    expect(on.mates.some((f) => f.group.visible)).toBe(false);
    st.dispose();
    vi.unstubAllGlobals();
  });
});
