import * as THREE from 'three';
import type { WorldVoice } from '../audio/worldSound';
import { crestFor, crestPixels } from '../core/crest';
import { stripeSafeSecond } from '../core/noStripeClash';
import { Rng } from '../core/rng';
import type { DecorStyle } from '../meta/style';
import type { WeatherKind } from '../sim/weather';
import { mix } from './palette';
import type { DecorAnchors } from './stadiumStyle';
import type { TimeOfDay } from './world';
import { Motes, Shape, glowMaterial, litMaterial, sheerMaterial, type Burst, type WorldClock } from './worldKit';
import { LAWNS, WorldLawn } from './worldLawn';
import { PET_OF, WorldPets } from './worldPets';
import { siteOf, type GroundSound, type WorldBuild, type WorldDef, type WorldLife, type WorldMood, type WorldShot } from './worldSite';
import { dressInside } from './worldTrim';
import { CANDY } from './worlds/candy';
import { CASTLE } from './worlds/castle';
import { DINO } from './worlds/dino';
import { MOON } from './worlds/moon';
import { NEON } from './worlds/neon';
import { REEF } from './worlds/reef';

/**
 * WORLDS (the shop's dearest looks, slot 'world'): your home ground somewhere else altogether. The stands, the pitch,
 * the roof and the boards stay as you built them; everything outside them is replaced, never covered: the land, the sky
 * and its haze, the trees, the roads, what is alive out there. It is there at every ground from a park pitch (the
 * world stands right behind the fans at the fence) to the full bowl (over the roof, along the eaves and the boards, in
 * the air), in the opening shot that comes in from outside, in every replay; and it answers your goals.
 *
 * Football first: the lawn keeps its lines and its contrast (a tint, no more), the key light on the players is the
 * match's own, and nothing of a world is ever on the pitch or between it and the match lens.
 *
 * The cost: one mesh for all that stands, one for all that moves, one that shines, the sky, the light beams, the motes,
 * a burst or two and a hero of its own: twelve draws at most, where the park outside was thirty eight.
 */
export const WORLDS: { readonly [id: string]: WorldDef } = {
  worldmoon: MOON,
  worldreef: REEF,
  worldcandy: CANDY,
  worlddino: DINO,
  worldcastle: CASTLE,
  worldneon: NEON,
};

/** The weather to draw (and hear): a world may own its own. What is played in never changes. */
export function worldWeather(id: string | undefined, kind: WeatherKind): WeatherKind {
  return id && WORLDS[id] ? WORLDS[id].weather(kind) : kind;
}

/** Whoever holds the sky the ground is under: the match (render/world.ts World), or a stage of its own. */
export interface SkyHolder { wearSky(m: WorldMood): void }

/** ...or any scene of its own with your ground in it (a signing, a cut scene): `root` is the scene, or anything in it. */
export function sceneSky(root: THREE.Object3D): SkyHolder {
  return {
    wearSky: (m) => {
      let o: THREE.Object3D = root;
      while (o.parent) o = o.parent;
      const s = o as THREE.Scene;
      if (!s.isScene) return;
      s.background = new THREE.Color(mix(m.skyMid, m.skyTop, 0.3));
      s.fog = new THREE.Fog(m.fog, m.near, m.far);
    },
  };
}

/** How long the opening shot is on the world before the fly-in takes over, and how long the lens is on its answer to a goal (s). */
export const WORLD_ARRIVE_S = 2.6;
export const WORLD_CUT_S = 1.9;

const ease = (k: number): number => { const t = Math.max(0, Math.min(1, k)); return t * t * (3 - 2 * t); };

export class WorldScene {
  readonly group = new THREE.Group();
  readonly def: WorldDef;
  private readonly clock: WorldClock = { uT: { value: 0 }, uParty: { value: 0 }, uSnow: { value: 0 } };
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly frees: { dispose(): void }[] = [];
  private readonly bursts: Burst[] = [];
  private readonly life: WorldLife;
  /** Its turf, and whoever's shadow goes over it: what a match in this world looks like while the ball is in play. */
  readonly lawn: WorldLawn | null;
  /** The locals along the edge of the pitch, who follow the ball (one draw). */
  readonly pets: WorldPets | null;
  private readonly motes: Motes;
  private readonly lit: THREE.MeshLambertMaterial[] = [];
  private readonly shine: THREE.MeshBasicMaterial[] = [];
  private readonly heaven: THREE.MeshBasicMaterial;
  private tod: TimeOfDay = 'day';
  /** How far the weather has greyed its sky (0..1). */
  private grey = 0;
  private snowing = false;
  /** Triangles and draws, for the tests; and how many of them dress the inside of the ground. */
  readonly tris: number;
  readonly inside: number;
  private readonly shot: WorldShot = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 40 };
  private readonly dir = new THREE.Vector3();
  private readonly aim = new THREE.Vector3();

  constructor(readonly id: string, private readonly a: DecorAnchors, style: DecorStyle, private readonly sky: SkyHolder | null = null) {
    this.def = WORLDS[id];
    // What was outside goes: the grass, the roads and their traffic, the river, the trees, the clouds.
    for (const o of a.outside ?? []) {
      o.removeFromParent();
      (o as THREE.Mesh).geometry?.dispose();
    }
    const rng = new Rng(7919);
    const parts = { still: new Shape(), live: new Shape(true), glow: new Shape(true), sky: new Shape(true), beam: new Shape(true, true) };
    const shirt2 = stripeSafeSecond(style.shirt, style.shirt2);
    const crest = crestPixels(style.crest ?? crestFor(style.name ?? '', style.short.slice(0, 3), { shirt: style.shirt, shirt2: style.shirt2 }), style.short, style.name ?? '');
    const site: WorldBuild = {
      parts, site: siteOf(a, rng), club: { shirt: style.shirt, shirt2, crest }, rng, clock: this.clock, anchors: a,
      own: (o) => {
        this.group.add(o);
        return o;
      },
      free: (x) => this.frees.push(x),
      burst: (b) => {
        this.bursts.push(b);
        this.group.add(b.mesh);
        return b;
      },
    };
    this.life = this.def.build(site);
    // (Inside the ground: the tops of the boards, the big screen, the visitors among the fans.)
    const bare = parts.still.tris + parts.live.tris + parts.glow.tris + parts.beam.tris;
    dressInside(id, site);
    this.inside = parts.still.tris + parts.live.tris + parts.glow.tris + parts.beam.tris - bare;
    let tris = 0;
    const put = (s: Shape, m: THREE.Material, order = 0): void => {
      this.mats.push(m);
      if (s.empty) return;
      const g = s.build();
      this.geos.push(g);
      tris += s.tris;
      const mesh = new THREE.Mesh(g, m);
      mesh.matrixAutoUpdate = false;
      // (One mesh all round the ground: always in view, and its moving parts leave its own box.)
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.group.add(mesh);
    };
    for (const s of [parts.still, parts.live, parts.glow]) s.unseen();
    const land = litMaterial(this.clock, false);
    const live = litMaterial(this.clock, true);
    const glow = glowMaterial(this.clock);
    this.lit.push(land, live);
    this.shine.push(glow);
    put(parts.still, land);
    put(parts.live, live);
    put(parts.glow, glow);
    this.heaven = glowMaterial(this.clock, true);
    put(parts.sky, this.heaven);
    put(parts.beam, sheerMaterial(this.clock, true), 5);
    // (Drawn by the lawn's own material: not one draw or triangle more. The shop's model of a ground has none.)
    this.lawn = a.mats && LAWNS[id] ? new WorldLawn(id, LAWNS[id], a.mats.lawn) : null;
    this.pets = a.mats && PET_OF[id] ? new WorldPets(PET_OF[id], style.shirt, shirt2, this.clock) : null;
    if (this.pets) a.group.add(this.pets.mesh);
    this.motes = new Motes(this.def.motes, this.clock);
    this.group.add(this.motes.mesh);
    for (const o of this.group.children) if (!parts.still.empty && (o as THREE.Mesh).isMesh && !this.geos.includes((o as THREE.Mesh).geometry)) tris += ((o as THREE.Mesh).geometry.index?.count ?? 0) / 3;
    this.tris = tris;
    // (Everything where it belongs before it is first drawn.)
    this.life.update?.(0, 0, 0);
    a.group.add(this.group);
  }

  /** Every object of the world's that is drawn. */
  get draws(): number {
    let n = 0;
    this.group.traverse((o) => { if ((o as THREE.Mesh).isMesh) n++; });
    return n;
  }

  /** Its sky, and how bright its land and the ground's own things are now. Call it after the ground's own setTimeOfDay. */
  setTimeOfDay(tod: TimeOfDay): void {
    const m = this.def.moods[tod];
    this.tod = tod;
    this.wear();
    const h = m.heaven ?? [1, 1, 1];
    this.heaven.color.setRGB(h[0], h[1], h[2]);
    const st = this.a.stars?.();
    if (st && this.def.starless) st.visible = false;
    for (const x of this.lit) x.color.setRGB(m.land[0], m.land[1], m.land[2]);
    for (const x of this.shine) x.color.setScalar(m.glow);
    const g = this.a.mats;
    if (g) {
      const on = (x: THREE.MeshLambertMaterial | THREE.MeshBasicMaterial, k: readonly [number, number, number]) => { x.color.r *= k[0]; x.color.g *= k[1]; x.color.b *= k[2]; };
      on(g.lawn, m.lawn);
      if (m.line) on(g.line, m.line);
      if (m.stand) {
        on(g.stand, m.stand);
        for (const c of g.crowd) on(c, m.stand);
        for (const c of g.banners) on(c, m.stand);
      }
    }
    this.life.mood?.(tod, m.glow);
    this.lawn?.setTimeOfDay(tod);
    this.pets?.setTimeOfDay(tod === 'night');
  }

  /** Its sky as it is now: this time of day's, greyer under rain or snow. */
  private wear(): void {
    const m = this.def.moods[this.tod];
    const k = this.grey;
    const g = this.tod === 'night' ? 0x2a3240 : 0xb4bec8;
    this.sky?.wearSky(k > 0 ? { ...m, skyTop: mix(m.skyTop, g, k), skyMid: mix(m.skyMid, g, k), skyBottom: mix(m.skyBottom, g, k), fog: mix(m.fog, g, k), far: m.far * (1 - k * 0.3) } : m);
  }

  /** Snow lies on the land of a world that lets it in, and a wet day is a greyer one. */
  setWeather(kind: WeatherKind): void {
    const seen = this.def.weather(kind);
    this.grey = { clear: 0, overcast: 0.22, drizzle: 0.34, rain: 0.48, snow: 0.4, blizzard: 0.6 }[seen];
    this.wear();
    this.snowing = seen === 'snow' || seen === 'blizzard';
    this.clock.uSnow.value = this.snowing ? 0.72 : 0;
  }

  /** Your goal at x `gx`: whatever this world does about it, `delay` s from now. */
  goal(gx: number, delay = 0): void {
    this.due = delay;
    this.dueX = gx;
  }
  private due = -1;
  private dueX = 0;
  /** Somebody has come over, or one of the locals has had a moment: the match gives it a voice (audio/sfx.ts worldVoice). */
  set onVoice(f: (id: WorldVoice) => void) {
    if (this.lawn) this.lawn.onPass = f;
    if (this.pets) this.pets.onAct = f;
  }
  /** Its answer has begun: the match gives it its sound. */
  onSound: ((id: GroundSound) => void) | null = null;

  /**
   * The match this frame, for whoever lives along the pitch: the ball, whether it is dead and where it will be put down,
   * and whether this is live (a replay changes nothing).
   */
  play(x: number, z: number, dead: boolean, sx: number, sz: number, live: boolean): void {
    this.pets?.play(x, z, dead, sx, sz, live);
  }

  /** One frame. `party`: the ground is celebrating; `x`, `z`: where the lens looks. */
  update(dt: number, party: boolean, x: number, z: number): void {
    const u = this.clock;
    u.uT.value += dt;
    u.uParty.value += ((party ? 1 : 0) - u.uParty.value) * Math.min(1, dt * 3);
    if (this.due >= 0 && (this.due -= dt) < 0) {
      this.life.goal?.(this.dueX);
      this.onSound?.(this.def.sound);
    }
    this.motes.follow(x, z);
    this.lawn?.update(dt, x, z);
    this.pets?.update(dt, x, z, u.uParty.value);
    for (const b of this.bursts) b.update(dt);
    this.life.update?.(dt, u.uT.value, u.uParty.value);
  }

  /** The opening shot `s` s in: out in the world, then coming down onto wherever `cam` (the fly-in's lens) is. */
  arrive(cam: THREE.PerspectiveCamera, s: number): void {
    const f = this.def.arrive;
    // (The narrower the picture, the further back.)
    const wide = Math.max(1, 1.9 / cam.aspect);
    // (Held a moment first: the picture is what was paid for.)
    const k = ease((s - 0.75) / (WORLD_ARRIVE_S - 0.75));
    const e = 1 - (1 - k) * (1 - k);
    cam.getWorldDirection(this.dir);
    this.aim.copy(cam.position).addScaledVector(this.dir, 60);
    // (A slow drift in before it goes.)
    const d = 1 - Math.min(1, s / 1.4) * 0.05;
    const lerp = (a: number, b: number) => a + (b - a) * e;
    const x = lerp(f.px * d * wide, cam.position.x), y = lerp(f.py * wide, cam.position.y), z = lerp(f.pz * d * wide, cam.position.z);
    const tx = lerp(f.tx, this.aim.x), ty = lerp(f.ty, this.aim.y), tz = lerp(f.tz, this.aim.z);
    this.lens(cam, x, y, z, tx, ty, tz, lerp(f.fov, cam.fov));
  }

  /** The cut to the world's answer to a goal, `s` s in. */
  cut(cam: THREE.PerspectiveCamera, gx: number, s: number): void {
    const f = this.shot;
    this.def.goalShot(gx, s, f);
    const back = Math.max(1, 1.7 / cam.aspect);
    this.lens(cam, f.tx + (f.px - f.tx) * back, f.ty + (f.py - f.ty) * back, f.tz + (f.pz - f.tz) * back, f.tx, f.ty, f.tz, f.fov);
  }

  private lens(cam: THREE.PerspectiveCamera, x: number, y: number, z: number, tx: number, ty: number, tz: number, fov: number): void {
    cam.position.set(x, y, z);
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
    cam.lookAt(tx, ty, tz);
    cam.updateMatrixWorld();
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
    for (const b of this.bursts) b.dispose();
    for (const f of this.frees) f.dispose();
    this.motes.dispose();
    this.lawn?.dispose();
    this.pets?.dispose();
  }
}
