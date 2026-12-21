import type * as THREE from 'three';
import { clamp, smoothstep, wrapAngle } from '../core/math';
import { HALF_L, HALF_W, STRIDE } from '../sim/constants';
import { DASH, DUST, HIP, SMOKE, TURF, pop, rnd, type CelebrationRig, type Dancer } from './celebration';
import { ACT } from './celebPoses';
import { PARTY } from './celebBoxes';
import { CAR, GIG, GIG_BEAMS, GUN, WAVE, lampZ } from './celebProps2';

/**
 * THE SECOND FIVE SHOWPIECES, a function each, called by the rig (render/celebration.ts) every frame like the first
 * four: BEAM ME UP, VICTORY LAP, HUMAN CANNONBALL, ROCK CONCERT and SURF'S UP. Times are seconds from the start (the cut
 * to him at about 0.7), distances for a man of SHOW_SIZE (times rig.k); what a man touches is in his own metres (times
 * rig.size). Along is the way he is heading (rig.ux, uz), towards is to the lens (rig.lx, lz).
 */

const TAU = Math.PI * 2;
const GOO = [0x8dff5a, 0xd6ffb8, 0x5be03a, 0xffffff] as const;
const FIZZ = [0xffffff, 0xffd9a8, 0xffa53c, 0xffffff, 0xffc06a] as const;
const HAY = [0xf0c244, 0xe0a92c, 0xf6d468, 0xffe08a] as const;
const FLASH = [0xffffff, 0xfff0a0, 0xffc21e, 0xff8a1e] as const;
const WATER = [0xffffff, 0x7fd2fb, 0x4db4f4, 0xdff4ff] as const;
const SMOG = [0x3c3e48, 0x6a6e7c] as const;

/** A prop shown at (x, y, z), its front `yaw`, `s` its size. */
function put(o: THREE.Object3D, x: number, y: number, z: number, yaw: number, s: number): void {
  o.visible = true;
  o.position.set(x, y, z);
  o.rotation.y = -yaw;
  o.scale.setScalar(s);
}

/** Him, with his hips at (x, y, z), going nowhere by himself. */
function hips(r: CelebrationRig, d: Dancer, x: number, y: number, z: number): void {
  d.x = x;
  d.z = z;
  d.y = Math.max(0, y - HIP * r.size);
  d.vx = d.vz = d.speed = 0;
}

/** Turned to `yaw`, quickly. */
function face(d: Dancer, yaw: number, dt: number, rate = 14): void {
  d.facing = wrapAngle(d.facing + wrapAngle(yaw - d.facing) * Math.min(1, dt * rate));
}

/** A mate with a job is at it by the cut to them (or soon after, if there was none): true from then on. */
function posted(r: CelebrationRig, d: Dancer): boolean {
  if (!d.arrived && (r.cutNow || r.t > 0.95)) d.arrived = true;
  // (Out of the shoving: he stands where his job is.)
  if (d.arrived) d.jumpT = Math.max(0, d.jumpT);
  return d.arrived;
}

/** The lens on a spot: `along` and `towards` from (x, z). `towards` more than nothing stands it further back. */
function look(r: CelebrationRig, x: number, z: number, along: number, towards: number): void {
  r.aimX = x + r.ux * along + r.lx * towards;
  r.aimZ = z + r.uz * along + r.lz * towards;
}

/** Everyone from the `from`th on stood round (x, z) at `spots` (pairs: along, away from the lens). True where he has got there. */
function stand(r: CelebrationRig, d: Dancer, i: number, spots: readonly number[], x: number, z: number, dt: number, at: Dancer): boolean {
  const o = (2 * i) % spots.length;
  r.at(x, z, spots[o] * r.k, spots[o + 1] * r.k);
  r.comeIn(d, r.ax, r.az);
  return r.run(d, r.ax, r.az, DASH, dt, 0.3, Math.atan2(at.z - d.z, at.x - d.x));
}

/** One lump of it (celebProps.ts Lumps), tumbling: `kind` falls like water or earth, drifts like smoke. */
function bit(r: CelebrationRig, x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number, life: number, color: number, pull: number, grow = 0, drag = 0.4): void {
  const B = r.props.bits!;
  B.set(B.add(x, y, z, vx, vy, vz, size, life, color), rnd(0, 3), rnd(0, 3), 0, pull ? rnd(-8, 8) : rnd(-1.5, 1.5), grow, pull, drag);
}

// ------------------------------------------------------------------ BEAM ME UP

/**
 * It drops in over him and stops dead; he looks up; the light comes on and he runs for it, legs going, already off the
 * ground. Up he goes, spinning; one mate gets hold of his legs and goes up too, another gets hold of that one; he is in to
 * the waist, kicking, and the saucer strains and swings with the lot of them on it. It swells, spits them out in a heap,
 * him on the top, and is off with a wink of light. He sits there with his head going round, and two antennae on it.
 */
const UF = { drop: 0.54, hover: 0.96, beam: 1.02, lift: 1.34, grab1: 1.62, grab2: 1.86, gulp: 2.2, swell: 2.84, spit: 3, land: 3.32, zip: 3.42, gone: 3.76, look: 3.84 } as const;
/** How high its hatch hovers, how far below it his boots are when he is in to the waist, and what each man adds to the string of them (model m). */
const UF_Y = 4.05;
const UF_IN = 0.84;
const UF_LINK = 1.02;
const UF_MATES = [-1.7, 0.5, 1.9, 0.9, -3.9, 1.5, 3.9, 1.2, -2.3, 2.9, 2.2, 3, -5.4, 2.6, 5.4, 2.4, 0.2, 3.9] as const;
const UF_AFTER = [-2.3, 0.7, 2.3, 0.7, -2.5, 1.1, 2.5, 1.2, -1.2, 2.3, 1.3, 2.4, -3.5, 1.9, 3.5, 2, 0, 3.2] as const;

/** A man on the string under the saucer: his boots `down` below the hatch, `off` to one side of the line, swung by `sw`. */
function dangle(r: CelebrationRig, d: Dancer, hatch: number, down: number, off: number, sw: number): void {
  const l = down - HIP * r.size;
  const a = l * Math.sin(sw) + off * Math.cos(sw);
  hips(r, d, r.px + r.ux * a, hatch - l * Math.cos(sw) + off * Math.sin(sw), r.pz + r.uz * a);
}

export function ufolift(r: CelebrationRig, dt: number): void {
  const h = r.dancers[0];
  const { t, k, size: S } = r;
  const U = r.props.ufo;
  const crew = Math.min(2, r.dancers.length - 1);
  // The saucer: down like a stone, past its mark and back up to it; it strains, swells, spits, and goes.
  const come = clamp((t - UF.drop) / (UF.hover - UF.drop), 0, 1);
  const work = smoothstep(UF.gulp, UF.gulp + 0.12, t) * (1 - smoothstep(UF.spit - 0.04, UF.spit + 0.1, t));
  const sw = 0.46 * work * Math.sin((t - UF.gulp) * 9.6) * (crew ? 1 : 0.6) + 0.1 * Math.sin(t * 5) * smoothstep(UF.lift, UF.gulp, t) * (1 - work);
  const kick = t > UF.spit ? Math.exp(-(t - UF.spit) * 7) : 0;
  const off = clamp((t - UF.zip) / (UF.gone - UF.zip), 0, 1);
  const away = Math.max(0, off - 0.24) / 0.76;
  const e = away * away;
  let y = (UF_Y + 9 * (1 - pop(come))) * k + 0.09 * k * Math.sin(t * 5.4) * come;
  y -= 0.34 * k * work * (0.5 + 0.5 * Math.sin((t - UF.gulp) * 19));
  y += 0.75 * k * kick - 0.5 * k * Math.sin(Math.PI * clamp(off / 0.24, 0, 1)) + 6.6 * k * e;
  r.px = r.tx;
  r.pz = r.tz;
  // (Away over the far side of the pitch, as far as there is one.)
  const gone = clamp((r.lz > 0 ? r.pz + HALF_W : HALF_W - r.pz) - 5 * k, 1.5 * k, 15 * k);
  const zx = r.ux * 5 * k * e - r.lx * gone * e;
  const zz = r.uz * 5 * k * e - r.lz * gone * e;
  U.root.visible = t >= UF.drop && off < 1;
  if (U.root.visible) put(U.root, r.px + zx, y, r.pz + zz, r.side, S * (1 - 0.8 * e));
  const gulp = t > UF.gulp ? Math.exp(-(t - UF.gulp) * 8) * Math.cos((t - UF.gulp) * 22) : 0;
  const swell = smoothstep(UF.swell, UF.spit - 0.02, t) * (1 - smoothstep(UF.spit - 0.02, UF.spit + 0.03, t));
  const fat = 1 + 0.12 * gulp + 0.17 * swell - 0.14 * kick;
  U.root.scale.set(U.root.scale.x * fat, U.root.scale.y * (1 - 0.2 * gulp - 0.26 * swell + 0.42 * kick), U.root.scale.z * fat);
  U.root.rotation.x = -sw * 0.55 + 0.05 * Math.sin(t * 4.2) + 0.3 * Math.sin(Math.PI * clamp((t - UF.land) / 0.3, 0, 1)) - 0.5 * away;
  U.root.rotation.z = 0.05 * Math.cos(t * 3.7) - 0.25 * (1 - come);
  U.rim.rotation.y = t * (3 + 9 * work);
  // (The pilot: a look over the side, thrown about by the strain, both antennae back when it spits.)
  U.pilot.position.y = 0.98 + 0.16 * kick + 0.05 * work * Math.sin(t * 31);
  U.pilot.rotation.set(0.24 * work * Math.sin(t * 17), 0.35 * Math.sin(t * 2.3) * (1 - work), -0.18 * smoothstep(UF.beam, UF.lift, t) * (1 - work) - 0.25 * work);
  const lit = t >= UF.beam && t < UF.spit - 0.05;
  U.beam.visible = lit;
  if (lit) {
    const on = pop((t - UF.beam) / 0.16) * (1 + 0.05 * Math.sin(t * 60));
    U.beam.position.set(r.px, y, r.pz);
    U.beam.scale.set(S * on, y - 0.04, S * on);
    // Hoops going up it.
    r.owed += dt * 7.5;
    for (; r.owed >= 1; r.owed--) {
      const R = r.props.rings!;
      const o = R.add(r.px, 0.1, r.pz, 0, 7.4 * k, 0, 3.3 * k, 0.56, 0x9dffe0);
      R.flat(o, 0.999);
      R.set(o, 0, rnd(0, 1), 0, 0, -2.7 * k);
    }
  }

  // Him. His boots start 4 m under the hatch and end up just under it.
  const rise = smoothstep(UF.lift, UF.gulp, t);
  const first = y - 0.42 * k;
  const down = first + (UF_IN * S - first) * rise;
  if (t < UF.beam) {
    r.run(h, r.tx, r.tz, DASH, dt, 0.2, r.side);
    const over = smoothstep(UF.drop + 0.06, UF.hover - 0.1, t);
    r.act(h, over > 0.02 && h.speed < 3 ? ACT.gawp : ACT.none, over);
    h.y = 0;
  } else if (t < UF.lift) {
    // Off! ...and up, and not getting anywhere.
    const u = (t - UF.beam) / (UF.lift - UF.beam);
    face(h, r.dir, dt, 30);
    hips(r, h, r.px + r.ux * 0.5 * k * Math.sin(Math.PI * u), HIP * S + 0.42 * k * u * u, r.pz + r.uz * 0.5 * k * Math.sin(Math.PI * u));
    h.jumpT = UF.beam;
    r.act(h, ACT.scurry, 1, 0, 0.07);
  } else if (t < UF.spit) {
    dangle(r, h, y, down, 0, sw);
    h.jumpT = UF.beam;
    h.facing = wrapAngle(r.dir + TAU * 2 * (1 - (1 - clamp((t - UF.lift) / (UF.gulp - 0.12 - UF.lift), 0, 1)) ** 1.5));
    if (t < UF.gulp - 0.1) r.act(h, ACT.flail, 0.9, 0, 0.1);
    else r.act(h, ACT.dangle, 1, sw, 0.08);
  } else {
    // Out like a pip: over once in the air, and down on the top of them.
    const u = clamp((t - UF.spit) / (UF.land - UF.spit), 0, 1);
    const seat = crew ? 0.62 * k : 0.45 * k;
    const bounce = t > UF.land ? 0.3 * k * Math.exp(-(t - UF.land) * 7) * Math.abs(Math.sin((t - UF.land) * 15)) : 0;
    const from = (UF_Y - UF_IN * 1.3) * k + HIP * S;
    hips(r, h, r.px - r.lx * 0.12 * k * u, from + (seat - from) * u * u + bounce, r.pz - r.lz * 0.12 * k * u);
    face(h, r.side, dt, 20);
    if (u < 1) r.act(h, ACT.leap, u, 1, 0.05);
    else {
      // His head goes round; then he works out he is alive.
      const ok = smoothstep(UF.look + 0.24, UF.look + 0.4, t);
      r.act(h, ACT.dizzy, 1 - 0.75 * ok, crew ? ok : 2 + ok, 0.06);
    }
  }
  const A = U.antennae;
  A.visible = t >= UF.spit;
  if (A.visible) {
    const q = Math.exp(-Math.max(0, t - UF.land) * 1.5);
    A.scale.setScalar(Math.max(0.01, 1.1 * pop((t - UF.spit) / 0.2)));
    A.rotation.set(0.42 * q * Math.sin(t * 21), 0, 0.2 * q * Math.sin(t * 17 + 1));
  }

  // The mates: two on the string of them, the rest looking on.
  for (let j = 1; j < r.dancers.length; j++) {
    const d = r.dancers[j];
    const s = j === 1 ? 1 : -1;
    const grab = j === 1 ? UF.grab1 : UF.grab2;
    if (j <= crew && t >= grab - 0.26) {
      // His place on it: hugging the shins of the man above, first one side of them, then the other.
      const link = down + UF_LINK * S * j;
      const side = j === 1 ? -0.4 * S : 0;
      const hx = d.x;
      const hz = d.z;
      if (t < UF.spit) {
        const u = clamp((t - grab + 0.26) / 0.26, 0, 1);
        if (d.jumpT < 0) {
          d.jumpT = t;
          d.u = 0;
        }
        dangle(r, d, y, link, side, sw * 1.05);
        if (u < 1) {
          // (The leap at it: from where he was, in what is left of the time.)
          const f = Math.min(1, dt / Math.max(dt, grab - t));
          d.x = hx + (d.x - hx) * f;
          d.z = hz + (d.z - hz) * f;
          d.y = Math.max(d.y * u, 0.35 * k * Math.sin(Math.PI * u));
        }
        face(d, j === 1 ? r.dir : r.dir + Math.PI, dt, 26);
        r.act(d, ACT.cling, 1, j === 1 ? sw * 1.2 : -sw * 1.2, 0.08);
      } else {
        // Down first, flat, one each way, and he lands on them.
        const u = clamp((t - UF.spit) / (UF.land - 0.1 - UF.spit), 0, 1);
        const w = 1 - (1 - u) ** 2;
        const jolt = t > UF.land ? Math.exp(-(t - UF.land) * 6) : 0;
        d.x = hx + (r.px + r.ux * s * 0.34 * k + r.lx * (j === 1 ? 0.3 : -0.42) * k - hx) * w;
        d.z = hz + (r.pz + r.uz * s * 0.34 * k + r.lz * (j === 1 ? 0.3 : -0.42) * k - hz) * w;
        d.y = Math.max(0, (UF_Y - (UF_IN + UF_LINK * j) * 1.3) * k * (1 - u * u));
        d.vx = d.vz = d.speed = 0;
        face(d, j === 1 ? r.dir : r.dir + Math.PI, dt, 26);
        const lens = wrapAngle(r.side - d.facing);
        r.act(d, ACT.splat, -Math.sign(lens) * (1.15 + 0.2 * Math.sin(t * 5 + j)), jolt, 0.1);
      }
      continue;
    }
    d.y = 0;
    if (t > UF.land + 0.06 && j > crew) {
      stand(r, d, j - 1, UF_AFTER, h.x, h.z, dt, h);
      r.act(d, ACT.none);
      if (j % 2) d.style = 0;
      continue;
    }
    stand(r, d, j - 1, UF_MATES, r.tx, r.tz, dt, h);
    if (d.speed > 2.4 && t < UF.hover) r.act(d, ACT.none);
    else if (t < UF.beam) r.act(d, ACT.gawp, 0.9);
    else if (t < UF.beam + 0.3) r.act(d, ACT.shield, 1);
    else r.act(d, ACT.point, Math.atan2(h.y + 0.4 * S, Math.hypot(h.x - d.x, h.z - d.z)));
  }

  if (r.once(0, UF.drop + 0.06)) r.emit('whoosh', r.px, r.pz);
  if (r.once(1, UF.hover - 0.1)) {
    r.ring(r.px, 0.07, r.pz, 1 * k, 12 * k, 0.4, 0xffffff);
    r.burst(12, r.px, 0.14, r.pz, 6, 0.5, 0.3, 0.6, DUST, 'puff');
  }
  if (r.once(2, UF.beam)) r.emit('zap', r.px, r.pz);
  if (r.once(3, UF.gulp)) {
    r.emit('pop', r.px, r.pz);
    r.emit('apex', r.px, r.pz);
  }
  for (let i = 0; i < 4; i++) {
    // It is not built for this: smoke out of its sides.
    if (!r.once(16 + i, UF.gulp + 0.12 + i * 0.16)) continue;
    const s = i % 2 ? 1 : -1;
    for (let n = 0; n < 4; n++) bit(r, r.px + r.ux * s * 2.5 * k, y + 0.7 * S, r.pz + r.uz * s * 2.5 * k, r.ux * s * rnd(0.6, 2.4), rnd(0.8, 2.2), r.uz * s * rnd(0.6, 2.4), rnd(0.24, 0.42) * k, 0.8, SMOG[n & 1], 0, 0.5 * k, 1.6);
  }
  if (r.once(4, UF.spit)) {
    r.emit('pop', r.px, r.pz);
    r.emit('whoosh', r.px, r.pz);
    r.burst(22, r.px, y - 0.2 * k, r.pz, 5, -1, 0.22, 0.8, GOO, 'clod');
    r.burst(10, r.px, y - 0.1 * k, r.pz, 4.4, 0.4, 0.4, 0.6, SMOKE, 'puff');
    r.ring(r.px, y - 0.1, r.pz, 1.2 * k, 9 * k, 0.4, 0x9dff7a);
  }
  if (r.once(5, UF.land)) {
    r.emit('land', h.x, h.z);
    r.emit('thud', h.x, h.z);
    r.burst(10, h.x, 0.12, h.z, 5, 3.6, 0.14, 0.7, TURF, 'clod');
    r.burst(12, h.x, 0.16, h.z, 6, 0.7, 0.36, 0.7, DUST, 'puff');
    r.ring(h.x, 0.07, h.z, 1 * k, 11 * k, 0.4, 0xf2ead6);
  }
  if (r.once(6, UF.zip + 0.1)) r.emit('whoosh', r.px, r.pz);
  if (r.once(7, UF.gone)) {
    // A wink of light where it was.
    const x = r.px + r.ux * 5 * k - r.lx * gone;
    const z = r.pz + r.uz * 5 * k - r.lz * gone;
    const w = (UF_Y + 6.6) * k;
    r.ring(x, w, z, 0.4, 7, 0.3, 0xffffff, r.side);
    for (let i = 0; i < 8; i++) bit(r, x, w, z, r.ux * Math.cos(i * 0.785) * 5, Math.sin(i * 0.785) * 5, r.uz * Math.cos(i * 0.785) * 5, 0.3, 0.4, i % 2 ? 0xffffff : 0xfff0a0, 0, 0, 2);
  }
  if (r.once(8, UF.look)) r.emit('roar', h.x, h.z);
  r.camLock = t >= 0.5 ? r.side : undefined;
  r.camClose = t >= UF.look;
  const w = 1 - smoothstep(UF.zip, UF.look, t);
  look(r, r.tx, r.tz, 0, r.camClose ? 1.5 * k : 3.5 * k * w + 1.5 * k * (1 - w));
  r.zone(r.px, r.pz, 3 * k);
}

// ------------------------------------------------------------------ VICTORY LAP

/**
 * In it comes off the pitch behind him, sideways, a mate at the wheel; he is up on the nose of it before it has stopped, and
 * round it goes, twice, the tail swinging round him in a ring of smoke in the club's colours, a mate waving the flag. It
 * stops; a podium comes up out of the grass and he steps off the car on to the top of it, two mates up beside him; the
 * bottle of orange pop, a good shake, and everybody gets it.
 */
const RC = { come: 0.7, yank: 1.02, stop: 1.36, leap: 1.38, on: 1.7, spin: 1.74, end: 3.02, podium: 2.94, hop: 3.02, land: 3.38, pop: 3.82 } as const;
/** How far beyond him from the lens the nose of it stops. */
const RC_OFF = 1.9;
const RC_MATES = [-5.3, -0.7, 5, 0.5, -5.7, 1.6, 6.3, 1.7, -6.9, 0.7, 5.7, 3.3, -6.6, 2.9, 7.4, 0.6, -7.9, 2.1] as const;

export function racecar(r: CelebrationRig, dt: number): void {
  const h = r.dancers[0];
  const { t, k, size: S } = r;
  const C = r.props.car;
  const turn = Math.sign(wrapAngle(r.side - r.dir)) || 1;
  // Its front axle: in from the middle of the pitch, and stopped just behind him; its tail comes round as it does.
  const far = (r.snug ? 5 : 13) * k;
  const w = clamp((t - RC.come) / (RC.stop - RC.come), 0, 1);
  const a = far * (1 - w) ** 1.7;
  r.px = r.tx - r.lx * RC_OFF * k + r.ux * a;
  r.pz = r.tz - r.lz * RC_OFF * k + r.uz * a;
  const slide = clamp((t - RC.yank) / (RC.stop + 0.06 - RC.yank), 0, 1);
  const u = clamp((t - RC.spin) / (RC.end - RC.spin), 0, 1);
  const round = u * u * (3 - 2 * u);
  const spin = 6 * u * (1 - u);
  // (From facing the way it came to facing the lens is a quarter turn, the way it goes on to spin.)
  r.yaw = r.side + turn * (Math.PI / 2) * (1 - pop(slide)) + -turn * TAU * 2 * round;
  const cy = Math.cos(r.yaw);
  const sy = Math.sin(r.yaw);
  const V = S * CAR.size;
  C.root.visible = t >= RC.come - 0.02;
  if (C.root.visible) put(C.root, r.px, 0, r.pz, r.yaw, V);
  // Leaning out of the turn, up on its toes as it stops.
  const jerk = t > RC.stop ? Math.exp(-(t - RC.stop) * 8) * Math.sin((t - RC.stop) * 22) : 0;
  const jerk2 = t > RC.end ? Math.exp(-(t - RC.end) * 8) * Math.sin((t - RC.end) * 22) : 0;
  C.root.rotation.x = turn * (0.09 * Math.min(1, spin) + 0.06 * (jerk + jerk2)) + 0.012 * Math.sin(t * 61);
  C.root.rotation.z = -0.03 * jerk;
  const v = t < RC.stop ? 1 - w : 0;
  r.stride += dt * (v * 26 + 2);
  C.front.rotation.set(0, turn * 0.32 * Math.min(1, spin), -r.stride * (t < RC.stop ? 1 : 0));
  const wheelspin = t > RC.yank && t < RC.end ? 34 : v * 26;
  r.gone += dt * wheelspin;
  C.rear.rotation.z = -r.gone;

  // Smoke off the back wheels, in the club's colours.
  const burn = t > RC.yank && t < RC.end + 0.05 ? (t < RC.spin ? 0.55 : 1) : 0;
  r.owed += dt * 78 * burn;
  for (; r.owed >= 1; r.owed--) {
    const s = Math.random() < 0.5 ? 0.76 : -0.76;
    const x = r.px + (cy * CAR.rear - sy * s) * V;
    const z = r.pz + (sy * CAR.rear + cy * s) * V;
    const q = (r.owed * 7 + (Math.random() * 9) | 0) % 5;
    bit(r, x, 0.2 * k, z, -cy * rnd(0.6, 2.6) + rnd(-0.5, 0.5), rnd(0.35, 1), -sy * rnd(0.6, 2.6) + rnd(-0.5, 0.5), rnd(0.34, 0.54) * k, rnd(0.7, 1.05), q < 2 ? r.props.c1 : q < 4 ? r.props.c2 : 0xffffff, 0, 0.36 * k, 1.7);
  }

  // The podium, up out of the grass in front of the car.
  const podX = r.tx + r.lx * 0.95 * k;
  const podZ = r.tz + r.lz * 0.95 * k;
  const up = pop((t - RC.podium) / 0.3);
  C.podium.visible = t >= RC.podium;
  if (C.podium.visible) put(C.podium, podX, -1 * S * (1 - up), podZ, r.side, S);
  const top = Math.max(0, (CAR.top - 1 * (1 - up)) * S);

  // Him.
  const standX = r.px + cy * CAR.standX * V;
  const standZ = r.pz + sy * CAR.standX * V;
  if (t < RC.leap) {
    r.run(h, r.tx, r.tz, DASH, dt, 0.25, r.dir);
    if (h.speed > 2.4) r.act(h, ACT.none);
    else r.act(h, ACT.beckon, 0);
    h.y = 0;
    r.sx = h.x;
    r.sz = h.z;
  } else if (t < RC.hop) {
    const q = clamp((t - RC.leap) / (RC.on - RC.leap), 0, 1);
    hips(r, h, r.sx + (standX - r.sx) * q, HIP * S + CAR.standY * V * q + 1.25 * k * Math.sin(Math.PI * q) * (1 - 0.35 * q), r.sz + (standZ - r.sz) * q);
    h.jumpT = RC.leap;
    h.facing = q < 1 ? wrapAngle(r.dir + wrapAngle(r.side - r.dir) * q) : wrapAngle(r.yaw);
    if (q < 1) r.act(h, ACT.leap, q, 0, 0.08);
    else r.act(h, ACT.balance, Math.min(1, spin), smoothstep(0.55, 0.72, u), 0.1);
  } else {
    const q = clamp((t - RC.hop) / (RC.land - RC.hop), 0, 1);
    hips(r, h, standX + (podX - standX) * q, HIP * S + CAR.standY * V * (1 - q) + top * q + 1.05 * k * Math.sin(Math.PI * q), standZ + (podZ - standZ) * q);
    h.jumpT = RC.hop;
    face(h, r.side, dt, 20);
    if (q < 1) r.act(h, ACT.leap, q, 0, 0.08);
    else if (t < RC.pop) r.act(h, ACT.shake, smoothstep(RC.land, RC.land + 0.12, t) * (0.6 + 0.6 * (t - RC.land)), 0, 0.08);
    else r.act(h, ACT.spray, clamp(2.2 * Math.sin((t - RC.pop) * 7.4), -1, 1), 0, 0.06);
  }
  // (Which way he is hosing: over to one side, hold it there, and across.)
  const hose = clamp(2.2 * Math.sin((t - RC.pop) * 7.4), -1, 1);
  const B = C.bottle;
  B.visible = t >= RC.land - 0.04;
  if (B.visible) {
    const open = smoothstep(RC.pop - 0.04, RC.pop + 0.04, t);
    const q = Math.sin(t * 42) * (1 - open);
    B.scale.setScalar(Math.max(0.01, 1.02 * pop((t - RC.land + 0.04) / 0.16)));
    // (Down in front of him to shake, out to the side of his face to spray.)
    B.position.set(0.42 - 0.08 * open, 0.06 + 0.12 * q + 0.34 * open, 0.5 * hose * open);
    B.rotation.set(0.62 * hose * open, 0, 0.22 * q - 0.12 * open);
  }

  // The driver, the flag, two for the steps, and the rest well clear of the back of it.
  for (let j = 1; j < r.dancers.length; j++) {
    const d = r.dancers[j];
    if (j === 1) {
      if (posted(r, d) && C.root.visible) {
        hips(r, d, r.px + cy * CAR.seatX * V, HIP * S, r.pz + sy * CAR.seatX * V);
        d.facing = wrapAngle(r.yaw);
        if (t < RC.end + 0.1) r.act(d, ACT.drive, t < RC.yank ? 0.15 * Math.sin(t * 20) : turn * (0.7 + 0.3 * Math.sin(t * 25)), Math.sin(t * 37));
        else r.act(d, ACT.sitCheer, 0);
      } else {
        r.run(d, r.px, r.pz, DASH, dt);
        r.act(d, ACT.none);
      }
      continue;
    }
    const s = j === 3 ? 1 : -1;
    if ((j === 3 || j === 4) && t > RC.podium - 0.06) {
      // Up on second and third as the steps come up. (Which side is which is the lens's left and right.)
      const m = Math.sign(-r.lz * r.ux + r.lx * r.uz) || 1;
      const x = podX + r.ux * s * CAR.step * S;
      const z = podZ + r.uz * s * CAR.step * S;
      const q = clamp((t - RC.podium + 0.06) / 0.5, 0, 1);
      const step = Math.max(0, ((s * m > 0 ? CAR.third : CAR.second) - (1 - up)) * S);
      const f = Math.min(1, dt / Math.max(dt, RC.podium + 0.44 - t));
      if (d.jumpT < 0) d.jumpT = t;
      hips(r, d, d.x + (x - d.x) * f, HIP * S + step * q + 0.85 * k * Math.sin(Math.PI * q), d.z + (z - d.z) * f);
      if (t < RC.pop + 0.06) {
        face(d, r.side - turn * s * 0.2, dt);
        r.act(d, q < 1 ? ACT.leap : ACT.tada, q < 1 ? q : 1, 0, 0.1);
      } else {
        // (Soaked, both of them.)
        face(d, Math.atan2(h.z - d.z, h.x - d.x) + s * 0.7, dt);
        r.act(d, s > 0 ? ACT.shield : ACT.tada, 1, 0, 0.1);
      }
      continue;
    }
    d.y = 0;
    const last = t > RC.land && j > 4;
    if (last) stand(r, d, j - 3, UF_AFTER, podX - r.lx * 1.2 * k, podZ - r.lz * 1.2 * k, dt, h);
    else stand(r, d, j - 2, RC_MATES, r.tx, r.tz, dt, h);
    if (j === 2) {
      if (d.speed < 2) face(d, r.side, dt);
      r.act(d, ACT.wave);
    } else if (t > RC.come && t < RC.stop && d.speed < 3) r.act(d, ACT.point, 0);
    else r.act(d, ACT.none);
  }
  C.flag.visible = r.dancers.length > 2 && t > 0.6;

  if (r.once(0, RC.come)) r.emit('engine', r.px, r.pz);
  if (r.once(1, RC.stop)) r.emit('whoosh', r.px, r.pz);
  if (r.once(2, RC.on)) {
    r.emit('thud', r.px, r.pz);
    r.emit('engine', r.px, r.pz);
  }
  if (r.once(3, RC.podium + 0.02)) {
    r.emit('thud', podX, podZ);
    r.burst(12, podX, 0.12, podZ, 4.4, 3.4, 0.16, 0.7, TURF, 'clod');
  }
  if (r.once(4, RC.land)) r.emit('land', h.x, h.z);
  // (The neck of the bottle: his own right is along the lens's left or right, whichever way they are filmed.)
  const out = (0.5 + 0.5 * 0.58) * hose * S;
  const nx = h.x + r.lx * 0.36 * S - r.lz * out;
  const nz = h.z + r.lz * 0.36 * S + r.lx * out;
  const ny = h.y + 1.24 * S;
  if (r.once(5, RC.pop)) {
    r.emit('pop', h.x, h.z);
    r.emit('roar', h.x, h.z);
    r.emit('apex', h.x, h.z);
    r.ring(nx, ny, nz, 0.4 * k, 9 * k, 0.35, 0xffffff, r.side, 1.5 * k, 0.7);
    r.burst(20, h.x, h.y + 2.4 * S, h.z, 5, 5, 0.18, 1.6, r.paper(), 'paper');
  }
  if (t > RC.pop) {
    // Fizz: a fountain out over both sides of him and a good deal at the lens.
    r.owed = Math.max(0, r.owed) + dt * 105;
    for (; r.owed >= 1; r.owed--) {
      const q = hose * rnd(1.4, 4.4) + rnd(-0.6, 0.6);
      const f = rnd(0.2, 1.8);
      bit(r, nx, ny, nz, (-r.lz * q + r.lx * f) * k, rnd(5, 8.4) * k, (r.lx * q + r.lz * f) * k, rnd(0.1, 0.24) * k, rnd(0.8, 1.15), FIZZ[(Math.random() * 5) | 0], 13);
    }
  }
  r.camLock = t >= 0.5 ? r.side : undefined;
  r.camClose = false;
  const g = smoothstep(RC.podium, RC.land + 0.1, t);
  // (Back a little for the car's swing, then in on the podium.)
  look(r, r.tx - r.lx * RC_OFF * k, r.tz - r.lz * RC_OFF * k, 0, (2.4 + (RC_OFF + 0.95 - 1.9 - 2.4) * g) * k);
  r.zone(r.px, r.pz, 5 * k);
  r.zone(podX, podZ, 3 * k);
}

// ------------------------------------------------------------------ HUMAN CANNONBALL

/**
 * Two mates roll the gun on; up he hops and in, up to his armpits, and gives them a wave as it is wound up. One lights the
 * fuse, they all run and cover their ears, he ducks... phut. A wisp of smoke. The barrel sags. Out comes his head: left,
 * right; a mate tiptoes up to see what is wrong with it... BOOM. He goes over the lot of them, cape out, through the paper
 * hoop, and head first into a haystack. Legs. Then up out of the top of it, arms wide.
 */
const CN = { come: 0.54, stop: 1.0, hop: 0.98, in: 1.34, lit: 1.6, duck: 1.74, phut: 2.14, peek: 2.24, boom: 2.74, hay: 3.52, up: 4.04 } as const;
/** How far on from the gun the haystack is, how high he goes over the middle, and where the gun is aimed (rad). */
const CN_FAR = 7.5;
const CN_ARC = 1.1;
const CN_AIM = 0.84;
const CN_MATES = [4.3, 1.6, 5.4, 2, 2.8, 2.2, 9.7, 0.9, 10.4, -0.3, 3.4, 3.4, 10.8, 1.9] as const;
const CN_AFTER = [-2.6, -0.1, -3.7, 0.5, -3.3, 1.5, 2.5, 0, 3.5, 1.1, 3.8, 0, -4.7, 1.3, 4.7, 0.9, -4.8, 0.1] as const;

export function cannon(r: CelebrationRig, dt: number): void {
  const h = r.dancers[0];
  const { t, k, size: S } = r;
  const G = r.props.gun;
  const L = CN_FAR * k * (r.snug ? 0.6 : 1);
  if (!r.from0) {
    // Rolled in from behind him, as far back as there is grass.
    let b = 3.6 * k;
    while (b > 0.8 * k && !(Math.abs(r.tx - r.ux * (b + 2.6 * k)) < HALF_L && Math.abs(r.tz - r.uz * (b + 2.6 * k)) < HALF_W)) b -= 0.2;
    r.from0 = b;
  }
  const roll = clamp((t - CN.come) / (CN.stop - CN.come), 0, 1);
  const back = r.from0 * (1 - roll) ** 1.5;
  const since = t - CN.boom;
  const recoil = since > 0 ? 0.85 * k * Math.min(1, since * 9) * Math.exp(-since * 1.1) : 0;
  const g = -back - recoil;
  r.px = r.tx + r.ux * g;
  r.pz = r.tz + r.uz * g;
  // The barrel: stood up for him to get into, wound down in three clicks, a sag at the phut, then the kick.
  const wind = clamp((t - CN.in) / (CN.lit - 0.04 - CN.in), 0, 1) * 3;
  const click = (Math.floor(wind) + Math.min(1, (wind % 1) * 3)) / 3;
  let phi = 0.35 + (1.16 - 0.35) * smoothstep(CN.stop - 0.16, CN.hop + 0.1, t);
  phi += (CN_AIM - 1.16) * click;
  phi -= 0.36 * smoothstep(CN.phut, CN.phut + 0.14, t) * (1 - smoothstep(CN.boom - 0.03, CN.boom, t));
  if (since > 0) phi += 0.34 * Math.exp(-since * 5) * Math.cos(since * 14);
  const lit = t > CN.lit && t < CN.phut;
  const shiver = lit ? Math.sin(t * 90) * 0.012 * (1 + 2 * smoothstep(CN.lit, CN.phut, t)) : 0;
  G.root.visible = t >= CN.come - 0.02;
  if (G.root.visible) put(G.root, r.px, since > 0 ? 0.3 * k * Math.exp(-since * 6) * Math.abs(Math.sin(since * 16)) : 0, r.pz, r.dir, S);
  G.wheels.rotation.z = (g + r.from0) / (-GUN.axle * S);
  G.barrel.rotation.z = phi + shiver;
  const thump = since > 0 ? Math.exp(-since * 9) : 0;
  G.barrel.scale.set(1 + 0.24 * thump * Math.cos(since * 30) + (lit ? 0.02 * Math.sin(t * 70) : 0), 1 + 0.12 * thump, 1 + 0.12 * thump);
  const cp = Math.cos(phi);
  const sp = Math.sin(phi);
  const mouth = GUN.muzzle * S;
  const mx = r.px + r.ux * cp * mouth;
  const mz = r.pz + r.uz * cp * mouth;
  const my = GUN.hang * S + sp * mouth;

  // His flight, from the muzzle to the hay by way of the hoop.
  const a0 = Math.cos(CN_AIM) * GUN.muzzle * S;
  const y0 = GUN.hang * S + Math.sin(CN_AIM) * GUN.muzzle * S;
  const y1 = (GUN.hayY + 0.44) * S;
  const top = CN_ARC * k;
  const flight = clamp(since / (CN.hay - CN.boom), 0, 1);
  const hoopA = (a0 + L) / 2;
  const hoopDone = flight >= 0.5;
  // (Both of them up before the cut to him.)
  const there = pop((t - CN.come + 0.04) / 0.14);
  G.hoop.visible = G.hay.visible = there > 0;
  if (G.hoop.visible) put(G.hoop, r.tx + r.ux * hoopA, GUN.hoopY * S * there, r.tz + r.uz * hoopA, r.dir + Math.sign(wrapAngle(r.side - r.dir)) * 0.42, S * there);
  G.hoop.rotation.z = flight >= 0.5 ? 0.12 * Math.exp(-(since - 0.39) * 5) * Math.sin((since - 0.39) * 20) : 0;
  G.paper.visible = !hoopDone;
  const land = t - CN.hay;
  const wob = land > 0 ? Math.exp(-land * 6) * Math.cos(land * 20) : 0;
  const out = t - CN.up;
  const wob2 = out > 0 ? Math.exp(-out * 6) * Math.cos(out * 20) : 0;
  const rustle = land > 0 && out < 0 ? 0.04 * Math.sin(t * 40) : 0;
  const hayX = r.tx + r.ux * L;
  const hayZ = r.tz + r.uz * L;
  if (G.hay.visible) put(G.hay, hayX, 0, hayZ, r.dir + 0.3, S);
  G.hay.scale.set(S * there * (1 + 0.16 * wob - 0.08 * wob2 + rustle), S * there * (1 - 0.28 * wob + 0.16 * wob2), S * there * (1 + 0.16 * wob - 0.08 * wob2 - rustle));

  // Him.
  const lens = -clamp(wrapAngle(r.side - r.dir), -1.1, 1.1);
  if (t < CN.hop) {
    r.at(r.tx, r.tz, 1.5 * k, -0.7 * k);
    r.run(h, r.ax, r.az, DASH, dt, 0.25, r.dir + Math.PI);
    r.act(h, h.speed > 2.4 ? ACT.none : ACT.beckon, 0);
    h.y = 0;
    r.sx = h.x;
    r.sz = h.z;
  } else if (t < CN.in) {
    // Up over the end of it and down inside, boots first.
    const u = (t - CN.hop) / (CN.in - CN.hop);
    const s = (GUN.muzzle - 0.3) * S;
    const x = r.px + r.ux * cp * s;
    const z = r.pz + r.uz * cp * s;
    hips(r, h, r.sx + (x - r.sx) * u, HIP * S + (GUN.hang * S + sp * s - HIP * S) * u + 1.5 * k * Math.sin(Math.PI * u) * (1 - 0.2 * u), r.sz + (z - r.sz) * u);
    h.jumpT = CN.hop;
    face(h, r.dir, dt, 24);
    r.act(h, ACT.leap, u, 0, 0.1);
  } else if (since < 0) {
    h.jumpT = CN.hop;
    // How far down he is: in to the armpits, right down out of sight, and up for a look.
    const settle = smoothstep(CN.in, CN.in + 0.12, t);
    const duck = smoothstep(CN.duck, CN.duck + 0.14, t) * (1 - smoothstep(CN.peek, CN.peek + 0.16, t));
    const s = (GUN.muzzle - 0.3 - 0.16 * settle - 0.86 * duck) * S;
    hips(r, h, r.px + r.ux * cp * s, GUN.hang * S + sp * s, r.pz + r.uz * cp * s);
    h.facing = r.dir;
    if (t < CN.duck - 0.04) r.act(h, ACT.load, phi - Math.PI / 2, lens, 0.1);
    else {
      // Left. Right.
      const q = t - CN.peek;
      const turn = q < 0.18 ? lens : q < 0.34 ? -0.7 : 0.7;
      r.act(h, ACT.load, phi - Math.PI / 2, q > 0 ? turn : 0, 0.1);
      if (duck > 0.1) h.act = ACT.dangle;
      if (duck > 0.1) h.v = phi - Math.PI / 2;
      if (duck > 0.1) h.u = 0;
    }
  } else if (flight < 1) {
    const u = flight;
    h.jumpT = CN.boom;
    const x = a0 + (L - a0) * u;
    hips(r, h, r.tx + r.ux * x, y0 + (y1 - y0) * u + 4 * top * u * (1 - u), r.tz + r.uz * x);
    h.facing = r.dir;
    // Along the way he is going, and right over for the end of it.
    let al = Math.atan2(y1 - y0 + 4 * top * (1 - 2 * u), L - a0);
    al += (-Math.PI / 2 - al) * smoothstep(0.72, 1, u);
    r.act(h, ACT.fly, al - Math.PI / 2, 0, 0.05);
  } else if (out < 0) {
    h.jumpT = CN.boom;
    hips(r, h, hayX, y1 + 0.1 * S * (1 - Math.exp(-land * 8)) + 0.03 * k * Math.sin(t * 24), hayZ);
    h.facing = r.dir;
    r.act(h, ACT.legs, 1, 0, 0.04);
  } else {
    // Ta da: up out of the top of it and stood in it to the waist.
    h.jumpT = CN.up;
    const u = clamp(out / 0.3, 0, 1);
    hips(r, h, hayX, (GUN.hayY - 0.06) * S + 0.9 * k * Math.sin(Math.PI * u), hayZ);
    h.facing = r.side;
    r.act(h, ACT.tada, smoothstep(0, 0.16, out), 0, 0.06);
  }
  G.helmet.visible = t > CN.hop - 0.3;
  const hk = Math.max(0.01, pop((t - CN.hop + 0.3) / 0.18));
  G.helmet.scale.set(hk, hk * ((G.helmet.userData.k as number) || 1), hk);
  // The cape: down his back, tucked away while he is in there, straight out behind him when he goes.
  G.cape.visible = t > CN.hop - 0.3 && (t < CN.in - 0.08 || since > 0) && !(land > 0 && out < 0);
  const fly = since > 0 && flight < 1 ? 1 : 0;
  G.cape.rotation.set(0.1 * Math.sin(t * 21) * fly, 0, -0.14 - 0.16 * Math.abs(Math.sin(t * 17)) * (0.4 + fly) - (fly ? 0.1 : 0));
  G.cape.scale.set(1, 1 + 0.22 * fly, 1);

  // The gun crew, the two by the hoop, and the rest where he is going.
  // (They stand and stare at the legs for a moment: nobody runs across behind them.)
  const landed = out > -0.14;
  for (let j = 1; j < r.dancers.length; j++) {
    const d = r.dancers[j];
    d.y = 0;
    if (landed) {
      if (d.jumpT >= 0) d.jumpT = -1;
      stand(r, d, j - 1, CN_AFTER, hayX, hayZ, dt, h);
      r.act(d, d.speed > 2.4 ? ACT.scatter : ACT.none, 0, 0, 0.16);
      continue;
    }
    if (j <= 2) {
      const s = j === 1 ? -1 : 1;
      if (t < CN.stop + 0.1) {
        // Shoulders to the back of it.
        const at = 1.95 * S;
        const x = r.px - r.ux * at - r.lx * s * 0.34 * S;
        const z = r.pz - r.uz * at - r.lz * s * 0.34 * S;
        if (posted(r, d)) {
          const sp2 = dt > 0 ? Math.hypot(x - d.x, z - d.z) / dt : 0;
          d.x = clamp(x, -HALF_L + 0.4, HALF_L - 0.4);
          d.z = z;
          d.vx = d.vz = 0;
          d.speed = Math.min(5, sp2);
          d.facing = r.dir;
          d.runPhase = (d.runPhase + (d.speed * dt) / (STRIDE * 2)) % 1;
          r.act(d, ACT.push);
        } else {
          r.run(d, x, z, DASH, dt, 0.1, r.dir);
          r.act(d, ACT.none);
        }
        continue;
      }
      d.jumpT = -1;
      if (since > 0) {
        // Blown off their feet.
        const q = Math.min(1, since / 0.3);
        if (since < 0.3) {
          const v = 7 * (1 - q) * dt * k;
          d.x = clamp(d.x - r.ux * v * 0.8 - r.lx * v * 0.5 * s, -HALF_L + 0.6, HALF_L - 0.6);
          d.z -= r.uz * v * 0.8 + r.lz * v * 0.5 * s;
          d.y = 0.7 * k * Math.sin(Math.PI * q);
        }
        d.vx = d.vz = d.speed = 0;
        d.jumpT = CN.boom;
        face(d, r.side + Math.sign(wrapAngle(r.dir - r.side)) * 0.6, dt, 18);
        r.act(d, ACT.bum, 1 - 0.6 * smoothstep(0.2, 0.6, since), 1, 0.07);
      } else if (j === 1 && t < CN.lit + 0.06) {
        // A light to the fuse, at arm's length.
        r.at(r.px, r.pz, -1.75 * k, -0.62 * k);
        r.run(d, r.ax, r.az, DASH, dt, 0.12, r.dir);
        r.act(d, d.speed > 3 ? ACT.none : ACT.point, 0.45);
      } else if (j === 1 && t > CN.peek + 0.06) {
        // Tiptoe, tiptoe: what is the matter with it?
        r.at(r.px, r.pz, 0.35 * k, -1.15 * k);
        r.run(d, r.ax, r.az, 5.4 * k, dt, 0.15, Math.atan2(mz - d.z, mx - d.x));
        r.act(d, ACT.gawp, 0.75, 0, 0.1);
      } else {
        r.at(r.px, r.pz, (j === 1 ? -3.1 : -2.4) * k, (j === 1 ? -1.5 : 1.1) * k);
        r.run(d, r.ax, r.az, DASH, dt, 0.2, r.dir + Math.PI * (j === 1 ? 0.8 : 1));
        r.act(d, t < CN.lit ? ACT.beckon : ACT.ears, t < CN.lit ? 0 : 1, 0, 0.1);
      }
      continue;
    }
    const f = r.snug ? 0.6 : 1;
    const o = (2 * (j - 3)) % CN_MATES.length;
    r.at(r.tx, r.tz, CN_MATES[o] * k * f, CN_MATES[o + 1] * k);
    r.comeIn(d, r.ax, r.az);
    r.run(d, r.ax, r.az, DASH, dt, 0.3, Math.atan2(h.z - d.z, h.x - d.x));
    const under = Math.abs((d.x - h.x) * r.ux + (d.z - h.z) * r.uz) < 1.7 * k;
    if (d.speed > 2.4 && since < 0) r.act(d, ACT.none);
    else if (t < CN.lit) r.act(d, ACT.beckon, 0);
    else if (t < CN.phut + 0.06) r.act(d, ACT.ears, 1);
    else if (since < 0) r.act(d, ACT.gawp, 0.35, 0, 0.2);
    else if (land > 0) r.act(d, ACT.gawp, 0.3, 0, 0.12);
    else if (flight > 0 && under) r.act(d, ACT.duck, 1, 0, 0.07);
    else r.act(d, ACT.point, Math.atan2(h.y + 0.3 * S, Math.hypot(h.x - d.x, h.z - d.z)));
  }

  if (r.once(0, CN.stop - 0.04)) {
    r.emit('thud', r.px, r.pz);
    r.burst(9, r.px, 0.12, r.pz, 4, 0.6, 0.28, 0.5, DUST, 'puff');
  }
  if (r.once(1, CN.hop)) r.emit('whoosh', h.x, h.z);
  if (r.once(2, CN.in)) r.emit('thud', r.px, r.pz);
  if (lit) {
    // The fuse.
    const q = clamp((t - CN.lit) / (CN.phut - CN.lit), 0, 1);
    const fb = (-0.72 + 0.1 * q) * S;
    const fu = (0.84 - 0.24 * q) * S;
    const x = r.px + r.ux * (cp * fb - sp * fu);
    const z = r.pz + r.uz * (cp * fb - sp * fu);
    const y = GUN.hang * S + sp * fb + cp * fu;
    r.owed += dt * 60;
    for (; r.owed >= 1; r.owed--) bit(r, x, y, z, rnd(-2.6, 2.6), rnd(0.6, 4), rnd(-2.6, 2.6), rnd(0.09, 0.17) * k, rnd(0.2, 0.4), FLASH[(Math.random() * 3) | 0], 9);
  }
  if (r.once(3, CN.phut)) {
    // Phut.
    r.emit('pop', r.px, r.pz);
    for (let i = 0; i < 5; i++) bit(r, mx, my, mz, r.ux * cp * rnd(0.3, 1.2), rnd(0.5, 1.2), r.uz * cp * rnd(0.3, 1.2), rnd(0.16, 0.3) * k, 0.8, SMOG[i & 1], 0, 0.3 * k, 1);
  }
  if (r.once(4, CN.boom)) {
    r.emit('boom', r.px, r.pz);
    r.emit('apex', r.px, r.pz);
    for (let i = 0; i < 44; i++) {
      const hot = i < 16;
      const v = (hot ? rnd(4, 13) : rnd(1.5, 9)) * k;
      const q = rnd(-0.55, 0.55);
      const e = phi + rnd(-0.5, 0.5);
      bit(r, mx, my, mz, r.ux * Math.cos(e) * v + r.lx * q * v * 0.7, Math.sin(e) * v, r.uz * Math.cos(e) * v + r.lz * q * v * 0.7, rnd(hot ? 0.3 : 0.5, hot ? 0.55 : 0.85) * k, hot ? rnd(0.18, 0.34) : rnd(0.7, 1.15), hot ? FLASH[i & 3] : SMOKE[i % 3], 0, (hot ? 0 : 0.8) * k, 3.6);
    }
    r.ring(mx, my, mz, 1.1 * k, 11 * k, 0.4, 0xffffff, r.dir, 2.4 * k, CN_AIM);
    r.ring(r.px, 0.07, r.pz, 1.2 * k, 14 * k, 0.45, 0xf2ead6);
    r.burst(8, r.px, 0.14, r.pz, 6, 0.6, 0.36, 0.6, DUST, 'puff');
  }
  if (fly && t < CN.hay - 0.1) {
    r.owed += dt * 34;
    for (; r.owed >= 1; r.owed--) bit(r, h.x - r.ux * 0.5 * k, h.y + HIP * S, h.z - r.uz * 0.5 * k, rnd(-0.3, 0.3), rnd(-0.2, 0.3), rnd(-0.3, 0.3), rnd(0.2, 0.32) * k, 0.7, SMOKE[Math.random() < 0.5 ? 0 : 1], 0, 0.3 * k, 1);
  }
  if (hoopDone && r.once(5, 0)) {
    r.emit('whoosh', h.x, h.z);
    const x = r.tx + r.ux * hoopA;
    const z = r.tz + r.uz * hoopA;
    for (let i = 0; i < 24; i++) {
      const q = rnd(0, TAU);
      const v = rnd(1, 4.4) * k;
      const B = r.props.bits!;
      const o = B.add(x, GUN.hoopY * S + Math.sin(q) * 0.5 * k, z, r.ux * rnd(1, 6) * k + r.lx * Math.cos(q) * v, Math.sin(q) * v + 1, r.uz * rnd(1, 6) * k + r.lz * Math.cos(q) * v, rnd(0.24, 0.42) * k, rnd(0.8, 1.2), i % 3 ? 0xfff3d0 : 0xe23a30);
      B.set(o, rnd(0, 3), q, 0, rnd(-10, 10), 0, 7, 1.4);
      B.flat(o, 0.12, 0.8);
    }
  }
  if (r.once(6, CN.hay)) {
    r.emit('land', hayX, hayZ);
    r.emit('thud', hayX, hayZ);
    r.burst(34, hayX, y1, hayZ, 4.4, 7, 0.2, 1.1, HAY, 'paper');
    r.ring(hayX, 0.07, hayZ, 1.6 * k, 9 * k, 0.4, 0xf2ead6);
  }
  if (r.once(7, CN.up)) {
    r.emit('roar', hayX, hayZ);
    r.emit('whoosh', hayX, hayZ);
    r.burst(40, hayX, y1, hayZ, 4, 8.5, 0.21, 1.3, HAY, 'paper');
  }
  r.camLock = t >= 0.5 ? r.side + Math.sign(wrapAngle(r.dir - r.side)) * 0.3 : undefined;
  r.camClose = false;
  // The lens has the gun, the hoop and the hay; it leans after him as he goes, and in on the hay.
  const w = smoothstep(CN.boom - 0.02, CN.hay + 0.1, t);
  look(r, r.tx, r.tz, L * (0.4 + 0.42 * w), (0.5 - 2.3 * smoothstep(CN.boom + 0.4, CN.up - 0.1, t)) * k);
  r.zone(r.px, r.pz, 3.2 * k);
  r.zone(r.tx + r.ux * hoopA, r.tz + r.uz * hoopA, 3 * k);
  r.zone(hayX, hayZ, 3.2 * k);
}

// ------------------------------------------------------------------ ROCK CONCERT

/**
 * A whole stage comes up out of the turf under him, amps, lights, the club's letters, a drummer and a man on the keys. The
 * windmill; the crouch; THE chord, off the boards with his legs split and the fire going up either side. Then he looks at
 * them down there, and goes: off the front, arms wide, on to his back on their hands, and away along the front still
 * playing, thrown up on every beat. (Nobody there to catch him: flat on his face, and up on one knee.)
 */
const RK = { rise: 0.54, up: 0.98, riff: 1.02, wind: 1.94, jump: 2.16, chord: 2.42, down: 2.72, dive: 2.84, caught: 3.28, toss1: 3.62, toss2: 4.08 } as const;
const RK_BEAT = 0.46;
/** Where the crowd stands before he goes (along, towards the lens from the front of the stage), and round him after. */
const RK_CROWD = [-3.1, 1.5, 3.1, 1.5, -4.3, 0.8, 4.3, 0.8, -5.5, 1.5, 5.5, 1.5, -5.4, 0.1, 5.4, 0.1] as const;
const RK_HANDS = [-0.62, 0.05, 0.55, -0.05, -0.2, -0.75, 0.95, 0.7] as const;
/** Which of them does what: the nearest to him catch him, the next two are the band, then two more hands. */
const RK_DRUMS = 3;
const RK_KEYS = 4;

/** A burst of fire from `at`, `len` s long: up at once, held, and gone. */
const gout = (t: number, at: number, len: number): number => (t < at || t > at + len ? 0 : Math.min(1, (t - at) * 14) * (1 - ((t - at) / len) ** 3));
/** Up and down again in 0.4 s from `at` (0..1). */
const hop = (t: number, at: number): number => 4 * clamp((t - at) / 0.4, 0, 1) * (1 - clamp((t - at) / 0.4, 0, 1));

export function rockstar(r: CelebrationRig, dt: number): void {
  const h = r.dancers[0];
  const { t, k, size: S } = r;
  const K = r.props.gig;
  const F = r.side;
  const mates = r.dancers.length - 1;
  // The middle of the front edge of it; along the front is the lens's own right.
  r.px = r.tx - r.lx * GIG.starX * S;
  r.pz = r.tz - r.lz * GIG.starX * S;
  const wx = -r.lz;
  const wz = r.lx;
  const m = Math.sign(wx * r.ux + wz * r.uz) || 1;
  const up = clamp((t - RK.rise) / (RK.up - RK.rise), 0, 1);
  const e = 1 - (1 - up) ** 2.4;
  const sunk = -3.7 * S * (1 - e);
  const jolt = t > RK.up ? 0.07 * S * Math.exp(-(t - RK.up) * 9) * Math.cos((t - RK.up) * 26) : 0;
  K.root.visible = t >= RK.rise;
  if (K.root.visible) put(K.root, r.px, sunk + jolt, r.pz, F, S);
  const floor = Math.max(0, GIG.floor * S + sunk + jolt);
  // The beat: a windmill to each, the amps jump, the lights change.
  const n = Math.floor((t - RK.riff) / RK_BEAT);
  const ph = t < RK.riff ? 1 : (t - RK.riff) / RK_BEAT - n;
  const big = t >= RK.chord;
  const quiet = t > RK.wind && t < RK.chord ? 0.25 : 1;
  const push = big && t < RK.chord + 0.5 ? 1.7 * Math.exp(-(t - RK.chord) * 4) : t < RK.riff ? 0 : Math.exp(-ph * 4.4) * quiet;
  K.cones.position.x = 0.1 * push;
  K.cones.scale.set(1, 1 + 0.03 * push, 1);
  // Fire: the whole of it on the chord, a lick on each throw after.
  const fire = Math.max(1.9 * gout(t, RK.chord - 0.02, 0.95), 1.4 * gout(t, RK.toss1 - 0.04, 0.42), 1.8 * gout(t, RK.toss2 - 0.04, 0.6));
  K.fire.visible = fire > 0.02;
  K.fire.scale.set(1.25 + 0.12 * Math.sin(t * 47), Math.max(0.02, fire * (1.35 + 0.14 * Math.sin(t * 39))), 1);
  // (Down again while he is over the front of it: they are behind him, and he is the show.)
  lights(r, t, big ? 1 - 0.5 * smoothstep(RK.dive, RK.caught, t) : up >= 1 ? 0.55 * quiet : 0, Math.max(0, n) + (big ? 1 : 0));

  // Him: up with it, the windmill, the chord.
  const catchF = 2.05 * k;
  const carried = Math.max(0, t - RK.caught - 0.08);
  const Qa = 1.15 * k * carried;
  const toss = 0.85 * k * hop(t, RK.toss1) + 1.15 * k * hop(t, RK.toss2);
  const turned = F - m * 0.5;
  if (t < RK.dive) {
    if (t < RK.rise) {
      r.run(h, r.tx, r.tz, DASH, dt, 0.2, F);
      r.act(h, ACT.none);
      r.sx = h.x;
      r.sz = h.z;
      h.y = 0;
    } else {
      const q = smoothstep(RK.rise, RK.up, t);
      hips(r, h, r.sx + (r.tx - r.sx) * q, floor + HIP * S, r.sz + (r.tz - r.sz) * q);
      h.jumpT = RK.rise;
      face(h, t > RK.up - 0.1 ? turned : F, dt, 12);
      if (t < RK.up - 0.06) r.act(h, ACT.none);
      else if (t < RK.wind) {
        const q2 = clamp((t - RK.riff) / RK_BEAT, -0.2, 99);
        r.act(h, ACT.shred, 0.9 - q2 * TAU, Math.exp(-ph * 3.2), 0.08);
      } else {
        const u = clamp((t - RK.jump) / (RK.down - RK.jump), 0, 1);
        h.y = floor + 1.02 * k * 4 * u * (1 - u);
        r.act(h, ACT.chord, u, 0, 0.12);
      }
    }
  } else if (t < RK.caught || !mates) {
    // Off the front of it, arms out, round on to his back (or not).
    const u = clamp((t - RK.dive) / (RK.caught - RK.dive), 0, 1);
    const Q = r.lx * catchF;
    const Qz = r.lz * catchF;
    const end = mates ? 2.42 * k : 0.2 * S;
    const from = floor + HIP * S;
    h.jumpT = RK.dive;
    hips(r, h, r.tx + (r.px + Q - r.tx) * u, from + (end - from) * u + 1.15 * k * 4 * u * (1 - u) * (mates ? 1 : 0.8), r.tz + (r.pz + Qz - r.tz) * u);
    if (mates) {
      h.facing = wrapAngle(turned + wrapAngle(r.dir - turned) * smoothstep(0, 0.8, u));
      r.act(h, ACT.dive, -smoothstep(0.05, 0.85, u), 0, 0.08);
    } else if (u < 1) {
      h.facing = wrapAngle(turned + wrapAngle(r.dir - turned) * u);
      r.act(h, ACT.dive, u, 0, 0.08);
    } else if (t < RK.toss1 + 0.1) r.act(h, ACT.splat, -Math.sign(wrapAngle(F - r.dir)) * 1.1, Math.exp(-(t - RK.caught) * 6), 0.05);
    else {
      face(h, F, dt);
      r.act(h, ACT.hero, smoothstep(RK.toss1 + 0.24, RK.toss2, t), 0, 0.14);
    }
  } else {
    // On their hands, along the front, up on every beat.
    const give = -0.16 * k * Math.exp(-(t - RK.caught) * 7) + 0.05 * k * Math.sin(t * 9);
    hips(r, h, r.px + r.lx * catchF + r.ux * Qa, 2.42 * k + toss + give, r.pz + r.lz * catchF + r.uz * Qa);
    h.jumpT = RK.dive;
    h.facing = r.dir;
    r.act(h, ACT.crowd, 0.5 + 0.5 * Math.sin((t - RK.caught) * 13), 1, 0.1);
  }
  K.guitar.visible = t >= RK.up - 0.12;
  K.guitar.scale.setScalar(Math.max(0.01, 1.22 * pop((t - RK.up + 0.12) / 0.18)));

  // The band and the crowd.
  let c = 0;
  for (let j = 1; j < r.dancers.length; j++) {
    const d = r.dancers[j];
    if (j === RK_DRUMS || j === RK_KEYS) {
      const drums = j === RK_DRUMS;
      const x = (drums ? GIG.drumX : GIG.keysX) * S;
      const z = (drums ? GIG.drumZ : GIG.keysZ) * S;
      const px = r.px + r.lx * x + wx * z;
      const pz = r.pz + r.lz * x + wz * z;
      if (posted(r, d) && t > RK.rise) {
        hips(r, d, px, Math.max(0, (drums ? GIG.drumY : GIG.floor) * S + sunk + jolt) + HIP * S, pz);
        d.facing = wrapAngle(F + (drums ? 0.2 : -0.2));
      } else r.run(d, px, pz, DASH, dt, 0.2, F);
      if (t < RK.riff || !d.arrived) r.act(d, ACT.none);
      else if (drums) r.act(d, t > RK.wind + 0.1 && t < RK.chord ? ACT.tada : ACT.drum, 1);
      else r.act(d, t > RK.wind + 0.1 && t < RK.chord ? ACT.tada : ACT.keys, t > RK.wind + 0.1 && t < RK.chord ? 1 : Math.exp(-ph * 4));
      continue;
    }
    const i = c++;
    d.y = 0;
    if (i < 4 && t > RK.down + 0.02) {
      // In under him, arms up: here he comes.
      const x = r.px + r.lx * (catchF + RK_HANDS[2 * i + 1] * k) + r.ux * (Qa + RK_HANDS[2 * i] * k);
      const z = r.pz + r.lz * (catchF + RK_HANDS[2 * i + 1] * k) + r.uz * (Qa + RK_HANDS[2 * i] * k);
      if (t < RK.caught) {
        const f = Math.min(1, dt / Math.max(dt, RK.caught - 0.06 - t));
        const nx = d.x + (x - d.x) * f;
        const nz = d.z + (z - d.z) * f;
        d.speed = dt > 0 ? Math.min(9, Math.hypot(nx - d.x, nz - d.z) / dt) : d.speed;
        d.x = nx;
        d.z = nz;
        if (d.jumpT < 0) d.jumpT = t;
      } else {
        d.x = x;
        d.z = z;
        d.speed = 1.6;
      }
      d.runPhase = (d.runPhase + (d.speed * dt) / (STRIDE * 2)) % 1;
      face(d, t < RK.caught - 0.05 ? F + Math.PI : r.dir, dt, 12);
      r.act(d, ACT.carry, 0.8 * Math.exp(-Math.max(0, t - RK.caught) * 6) * (t > RK.caught ? 1 : 0) + 0.7 * hop(t, RK.toss1 - 0.24) * (t < RK.toss1 ? 1 : 0) + 0.7 * hop(t, RK.toss2 - 0.24) * (t < RK.toss2 ? 1 : 0));
      continue;
    }
    const o = (2 * i) % RK_CROWD.length;
    const after = t > RK.caught ? 1 : 0;
    r.at(r.px, r.pz, RK_CROWD[o] * k + Qa * 0.6, -(RK_CROWD[o + 1] - 0.2 * after) * k);
    r.comeIn(d, r.ax, r.az);
    const there = r.run(d, r.ax, r.az, DASH, dt, 0.25, Math.atan2(h.z - d.z, h.x - d.x));
    if ((there || d.speed < 1.2) && t > RK.riff) {
      // Jumping to it, every one.
      const u = clamp(ph * 1.25, 0, 1);
      r.act(d, ACT.jump, u, 0, 0.05);
      d.y = 0.42 * k * 4 * u * (1 - u);
    } else r.act(d, ACT.none);
  }

  if (up < 1 && t >= RK.rise) {
    r.owed += dt * 80;
    for (; r.owed >= 1; r.owed--) {
      const z = rnd(-2.8, 2.8) * S;
      const x = (Math.random() < 0.6 ? 0.15 : rnd(-2.4, 0)) * S;
      bit(r, r.px + r.lx * x + wx * z, 0.12, r.pz + r.lz * x + wz * z, rnd(-1.4, 1.4), rnd(1.4, 4), rnd(-1.4, 1.4), rnd(0.14, 0.28) * k, 0.7, r.owed & 1 ? TURF[(Math.random() * 4) | 0] : DUST[(Math.random() * 3) | 0], 12);
    }
  }
  if (r.once(0, RK.rise + 0.05)) r.emit('thud', r.px, r.pz);
  if (r.once(1, RK.up)) {
    r.emit('thud', r.px, r.pz);
    for (const s of [-1, 1]) for (let i = 0; i < 9; i++) bit(r, r.px + wx * s * 3 * S, 0.3 * k, r.pz + wz * s * 3 * S, wx * s * rnd(0.5, 3) + r.lx * rnd(0, 2), rnd(0.2, 1), wz * s * rnd(0.5, 3) + r.lz * rnd(0, 2), rnd(0.4, 0.7) * k, 1, SMOKE[i % 3], 0, 0.6 * k, 1.8);
  }
  if (n >= 0 && n !== r.beatN && t < RK.wind) {
    r.beatN = n;
    r.emit(n ? 'thud' : 'chord', r.px, r.pz);
    for (const s of [-1, 1]) r.ring(r.px + r.lx * -1.6 * S + wx * s * 1.9 * S, 1.4 * S, r.pz + r.lz * -1.6 * S + wz * s * 1.9 * S, 0.7 * k, 5 * k, 0.4, PARTY[(n + (s > 0 ? 3 : 0)) % 6], F, 3.4 * k);
  }
  if (r.once(2, RK.chord)) {
    r.emit('chord', r.px, r.pz);
    r.emit('boom', r.px, r.pz);
    r.emit('apex', h.x, h.z);
    r.emit('roar', h.x, h.z);
    for (const s of [-1, 1]) {
      r.ring(r.px + r.lx * -1.6 * S + wx * s * 1.9 * S, 1.4 * S, r.pz + r.lz * -1.6 * S + wz * s * 1.9 * S, 0.9 * k, 9 * k, 0.5, 0xffffff, F, 5 * k);
      sparks(r, s, wx, wz, 22);
    }
  }
  if (mates && r.once(3, RK.caught)) {
    r.emit('land', h.x, h.z);
    r.burst(16, h.x, 1.7 * k, h.z, 4, 4.6, 0.17, 1.4, r.paper(), 'paper');
  }
  if (!mates && r.once(3, RK.caught)) {
    r.emit('land', h.x, h.z);
    r.burst(12, h.x, 0.12, h.z, 5, 4, 0.14, 0.7, TURF, 'clod');
  }
  if (r.once(4, RK.toss1)) {
    r.emit('thud', h.x, h.z);
    r.burst(18, h.x, 2.4 * k, h.z, 4, 5.4, 0.18, 1.5, r.paper(), 'paper');
  }
  if (r.once(5, RK.toss2)) {
    r.emit('chord', h.x, h.z);
    for (const s of [-1, 1]) sparks(r, s, wx, wz, 14);
    r.burst(24, h.x, 2.6 * k, h.z, 4.6, 6, 0.18, 1.5, r.paper(), 'paper');
  }
  r.camLock = t >= 0.5 ? F : undefined;
  r.camClose = false;
  // Back far enough for the whole rig, and back again for him to come down on them this side of it.
  const w = smoothstep(RK.dive, RK.caught + 0.1, t);
  look(r, r.px, r.pz, Qa * w, (0.7 + 0.1 * w) * k);
  r.zone(r.px - r.lx * 1.2 * k, r.pz - r.lz * 1.2 * k, 4.6 * k);
  r.zone(r.px + r.lx * catchF, r.pz + r.lz * catchF, 3.6 * k);
}

/** Sparks off the top of the pyro on one side. */
function sparks(r: CelebrationRig, s: number, wx: number, wz: number, n: number): void {
  const S = r.size;
  for (let i = 0; i < n; i++) {
    bit(r, r.px + r.lx * GIG.fireX * S + wx * s * GIG.fireZ * S, 1.2 * S, r.pz + r.lz * GIG.fireX * S + wz * s * GIG.fireZ * S,
      rnd(-1.8, 1.8), rnd(4, 9.5), rnd(-1.8, 1.8), rnd(0.09, 0.18) * r.k, rnd(0.6, 1.1), FLASH[(Math.random() * 4) | 0], 9);
  }
}

/** The lamps on the bar, sweeping the crowd: `power` 0 is dark, a new colour round on every `beat`. */
function lights(r: CelebrationRig, t: number, power: number, beat: number): void {
  const b = r.props.gig.beams;
  b.visible = power > 0.01;
  if (!b.visible) return;
  for (let i = 0; i < GIG_BEAMS; i++) {
    const side = 0.42 * Math.sin(t * 2.6 + i * 1.3) + (i - 2) * 0.12;
    r.props.beam(b, i, -2.16, GIG.barY - 0.2, lampZ(i), 0.62 + 0.16 * Math.sin(t * 3.1 + i * 2), -0.72, side, 4.6, power);
  }
  r.props.tint(b, GIG_BEAMS, beat);
}

// ------------------------------------------------------------------ SURF'S UP

/**
 * A board stuck in the grass, a rumble, and the pitch gets up behind him: a wave, right there. On to the board and along the
 * front of it under the curl, up the face and down again; two mates go by in rubber rings; and round and round the second
 * one goes a fin... which turns out to be a third, in a hat. It breaks; he is off the front of it, over once, and into a
 * bow; and a fish comes down on his head.
 */
const SF = { board: 0.56, swell: 0.9, meet: 1.34, leap: 1.26, on: 1.56, rings: 1.2, fin: 1.5, shark: 2.62, crash: 3.24, land: 3.68, bow: 3.72, up: 4.02, slap: 4.24 } as const;
const SF_V = 4.1;
/** Where he rides on it: this far ahead of its peak, and this far out from the middle of it (model m). */
const SF_AHEAD = 0.95;
const SF_OUT = 0.3;
/** How far out from it he lands. */
const SF_LAND = 2.1;
const SF_AFTER = [-2.7, 1.2, 2.9, 1.7, -3.7, 2.2, 4, 2.6, -1.7, 3, 1.9, 3.3, 0, 4.2] as const;
const SF_REST = [-5.6, 0.2, -6.8, 1, -6.4, -0.7, -7.9, 0.1, -8.3, 1.4, -7.6, -1.2, -9, 0.6] as const;

export function surfwave(r: CelebrationRig, dt: number): void {
  const h = r.dancers[0];
  const { t, k, size: S } = r;
  const W = r.props.surf;
  const F = r.side;
  // (The wave's own +z is the way it runs, whichever side the lens is.)
  const m = Math.sign(-r.lz * r.ux + r.lx * r.uz) || 1;
  if (!r.from0) {
    // It gets up as far behind him as there is grass for the back of it.
    let b = 3.6 * k;
    const tail = (WAVE.behind + 0.1) * S;
    while (b > SF_AHEAD * S + 0.2 && !(Math.abs(r.tx - r.ux * (b + tail)) < HALF_L - 0.2 && Math.abs(r.tz - r.uz * (b + tail)) < HALF_W - 0.6)) b -= 0.2;
    r.from0 = b;
    r.gone = -b;
  }
  const lead = SF_AHEAD * S;
  const ahead = r.roomAhead(6.6 * k);
  const want = t < SF.swell ? 0 : t < SF.meet ? (r.from0 - lead) / (SF.meet - SF.swell) : t < SF.crash && ahead ? SF_V * k : t < SF.crash + 0.3 ? 1.2 * k : 0;
  r.pv += (want - r.pv) * Math.min(1, dt * (t < SF.meet ? 40 : want ? 9 : 7));
  r.gone += r.pv * dt;
  r.px = r.tx - r.lx * SF_OUT * S + r.ux * r.gone;
  r.pz = r.tz - r.lz * SF_OUT * S + r.uz * r.gone;
  const swell = smoothstep(SF.swell, SF.meet + 0.06, t);
  const fall = clamp((t - SF.crash) / 0.36, 0, 1);
  const tall = swell * (1 + 0.05 * Math.sin(t * 6)) * (1 - fall * fall);
  const seen = t >= SF.swell && fall < 1;
  W.root.visible = seen;
  if (seen) {
    put(W.root, r.px, -0.02, r.pz, F, S);
    W.root.scale.set(S * (0.7 + 0.3 * swell + 0.9 * fall), S * Math.max(0.02, tall), S * m * (0.8 + 0.2 * swell + 0.16 * fall));
    // (Leaning into the way it is going, over on to its face at the end.)
    W.root.rotation.z = -0.35 * fall;
    W.foam.position.set(0.05 + 0.05 * Math.sin(t * 15), 0.045 + 0.05 * Math.sin(t * 19), 0.07 * Math.sin(t * 11));
    W.foam.scale.set(1.03, 1.02 + 0.03 * Math.sin(t * 23), 1.004);
  }

  // Him: on to the board as it comes under him, up the face and down it.
  const sway = (t - SF.on) * 4.1 - 0.9;
  const climb = 0.5 + 0.5 * Math.sin(sway);
  const riseV = Math.cos(sway);
  const rideY = (0.42 + 0.86 * climb) * S * tall;
  const rideOut = (0.5 - 0.5 * climb) * S * 0.7;
  const rideA = r.gone + lead + 0.4 * k * Math.sin((t - SF.on) * 2.1);
  const bx = r.tx + r.ux * rideA + r.lx * rideOut;
  const bz = r.tz + r.uz * rideA + r.lz * rideOut;
  const B = W.board;
  B.visible = t >= SF.board;
  const stuck = pop((t - SF.board) / 0.2);
  if (t < SF.crash) {
    // Up on its end in the grass by him, then flat under his feet.
    const u = clamp((t - SF.leap) / (SF.on - SF.leap), 0, 1);
    const sx = r.tx + r.ux * 0.75 * k;
    const sz = r.tz + r.uz * 0.75 * k;
    put(B, sx + (bx - sx) * u, (0.62 * stuck - 0.4) * S * (1 - u) + rideY * u + 0.55 * k * Math.sin(Math.PI * u), sz + (bz - sz) * u, r.dir, S);
    B.rotation.z = (Math.PI / 2) * (1 - u) + 0.36 * riseV * u * smoothstep(SF.on - 0.1, SF.on + 0.2, t);
    B.rotation.x = -m * (0.34 - 0.3 * climb) * u + (1 - u) * 0.12 * Math.sin(t * 40) * smoothstep(SF.swell - 0.3, SF.swell, t);
  }
  const landA = r.sx;
  if (t < SF.leap) {
    r.run(h, r.tx, r.tz, DASH, dt, 0.2, F);
    // The rumble: he looks round at it.
    const q = -clamp(wrapAngle(r.dir + Math.PI - h.facing), -1.2, 1.2);
    if (h.speed > 2.4) r.act(h, ACT.none);
    else if (t < SF.swell + 0.04) r.act(h, ACT.tada, 1);
    else r.act(h, ACT.beckon, q);
    h.y = 0;
  } else if (t < SF.crash) {
    const u = clamp((t - SF.leap) / (SF.on - SF.leap), 0, 1);
    const hx = h.x;
    const hz = h.z;
    h.jumpT = SF.leap;
    const f = u < 1 ? Math.min(1, dt / Math.max(dt, SF.on - t)) : 1;
    hips(r, h, hx + (bx - hx) * f, HIP * S + rideY * u + 0.05 * S + 0.8 * k * Math.sin(Math.PI * u), hz + (bz - hz) * f);
    face(h, F, dt, 16);
    // (Leaning up the face as he climbs, out of it as he drops; a fist up for the stand near the end of it.)
    if (u < 1) r.act(h, ACT.leap, u, 0, 0.08);
    else r.act(h, ACT.surf, riseV * m, smoothstep(2.35, 2.5, t) * (1 - smoothstep(3.02, 3.14, t)), 0.12);
    r.sx = rideA + 1.2 * k;
    // (The step off starts from here.)
    r.sz = h.y;
    r.yaw = rideA;
  } else {
    // Off the front of it, over once, and down on the grass.
    const u = clamp((t - SF.crash) / (SF.land - SF.crash), 0, 1);
    const a = r.yaw + (landA - r.yaw) * u;
    // (Out towards the lens: in front of the rings and the shark.)
    const f = SF_LAND * k * u;
    hips(r, h, r.tx + r.ux * a + r.lx * f, HIP * S + r.sz * (1 - u) + 1.75 * k * 4 * u * (1 - u) * 0.8, r.tz + r.uz * a + r.lz * f);
    h.jumpT = u < 1 ? SF.crash : -1;
    if (u < 1) {
      face(h, r.dir, dt, 16);
      r.act(h, ACT.leap, u, 1, 0.06);
    } else {
      face(h, F, dt, 18);
      const down = smoothstep(SF.bow, SF.bow + 0.14, t) * (1 - smoothstep(SF.up, SF.up + 0.14, t));
      if (t < SF.up + 0.1) r.act(h, ACT.bend, down, 0, 0.08);
      else if (t < SF.slap) r.act(h, ACT.tada, 1, 0, 0.1);
      // ...
      else r.act(h, ACT.gawp, 0.5, 0, 0.09);
    }
    // The board comes down after him and stands up in the turf.
    const q = clamp((t - SF.crash) / 0.56, 0, 1);
    const from = r.yaw;
    const to = landA - 1.35 * k;
    const twang = q >= 1 ? 0.3 * Math.exp(-(t - SF.crash - 0.56) * 6) * Math.sin((t - SF.crash - 0.56) * 34) : 0;
    put(B, r.tx + r.ux * (from + (to - from) * q) + r.lx * 1.2 * k * q, r.sz * (1 - q) + 2.6 * k * 4 * q * (1 - q) * 0.7 + 0.24 * S * q, r.tz + r.uz * (from + (to - from) * q) + r.lz * 1.2 * k * q, r.dir, S);
    B.rotation.z = Math.PI / 2 + (1 - q) * -TAU * 1.25 + twang;
    B.rotation.x = 0;
  }

  // The fish.
  const fish = W.fish;
  fish.visible = t > SF.slap - 0.24;
  if (fish.visible) {
    const u = clamp((t - SF.slap + 0.24) / 0.24, 0, 1);
    const q = Math.max(0, t - SF.slap);
    const squash = u < 1 ? 0 : 0.4 * Math.exp(-q * 12);
    fish.position.y = ((fish.userData.y as number) || 0.75) + 2.6 * (1 - u * u);
    fish.scale.set(1.6 * (1 + squash), 1.6 * (1 - squash), 1.6 * (1 + squash));
    fish.rotation.set(u < 1 ? t * 22 : 0.26 * Math.exp(-q * 1.6) * Math.sin(q * 30), 0.35, 0);
  }

  // Two in rubber rings, the shark, and the rest running for it along the front.
  for (let j = 1; j < r.dancers.length; j++) {
    const d = r.dancers[j];
    if (j <= 2) {
      const T = W.tubes[j - 1];
      if (t > SF.rings - 0.02 && posted(r, d)) {
        const a = r.gone + (j === 1 ? -1.3 : 4.2) * k;
        const f = (j === 1 ? 2.75 : 1.9) * k;
        const x = r.tx + r.ux * a + r.lx * f;
        const z = r.tz + r.uz * a + r.lz * f;
        const flat = 1 - smoothstep(SF.crash, SF.crash + 0.5, t);
        const bob = 0.13 * k * (1 + Math.sin(t * 6.2 + j * 2)) * flat * swell;
        const u = clamp((t - SF.rings) / 0.22, 0, 1);
        const c = Math.min(1, dt * 11);
        d.x += (x - d.x) * (u < 1 ? c : 1);
        d.z += (z - d.z) * (u < 1 ? c : 1);
        d.y = bob + 0.5 * k * Math.sin(Math.PI * u);
        d.vx = d.vz = d.speed = 0;
        d.jumpT = SF.rings;
        // (Round they go, and round to the lens when it is over.)
        d.spin += dt * (j === 1 ? 1.5 : -1.9) * flat;
        d.facing = wrapAngle(F + 0.75 * Math.sin(d.spin));
        const scared = j === 2 && r.dancers.length > 3 ? smoothstep(SF.fin + 0.3, SF.fin + 0.6, t) * (1 - smoothstep(SF.shark + 0.5, SF.shark + 0.7, t)) : 0;
        r.act(d, ACT.tube, scared, 0, 0.12);
        put(T, d.x, d.y + 0.2 * S, d.z, d.facing + t * 0.6, S * Math.max(0.01, pop((t - SF.rings) / 0.2)));
      } else {
        T.visible = false;
        d.y = 0;
        r.at(r.tx, r.tz, (j === 1 ? -2.6 : 2.4) * k, (j === 1 ? -0.9 : -0.6) * k);
        r.comeIn(d, r.ax, r.az);
        r.run(d, r.ax, r.az, DASH, dt, 0.3, Math.atan2(h.z - d.z, h.x - d.x));
        r.act(d, t > SF.swell ? ACT.gawp : ACT.none, 0.4);
      }
      continue;
    }
    if (j === 3) {
      // A fin round the second ring, closing in; then up he comes.
      const prey = r.dancers[2];
      if (t > SF.fin && posted(r, d)) {
        const q = clamp((t - SF.fin) / (SF.shark - SF.fin), 0, 1);
        const a = 0.15 - (1 - q) * TAU * 1.4;
        const R = 1.8 * k;
        const away = t > SF.shark;
        const u = clamp((t - SF.shark) / 0.2, 0, 1);
        if (!away) {
          // (It ends up beyond the ring from him: nobody between the lens and the bow.)
          const x = prey.x + Math.cos(a) * R * r.ux + Math.sin(a) * R * r.lx;
          const z = prey.z + Math.cos(a) * R * r.uz + Math.sin(a) * R * r.lz;
          d.facing = Math.atan2(z - d.z, x - d.x);
          d.x = x;
          d.z = z;
          // Its wake.
          r.stride += dt * 40;
          for (; r.stride >= 1; r.stride--) bit(r, d.x, 0.1, d.z, rnd(-0.9, 0.9), rnd(0.8, 2.2), rnd(-0.9, 0.9), rnd(0.1, 0.2) * k, 0.4, WATER[(Math.random() * 4) | 0], 9);
        } else {
          face(d, F, dt, 20);
          if (t < SF.crash) {
            d.x += r.ux * r.pv * dt;
            d.z += r.uz * r.pv * dt;
          }
        }
        d.vx = d.vz = d.speed = 0;
        d.jumpT = SF.fin;
        d.y = away ? 0.95 * k * Math.sin(Math.PI * clamp((t - SF.shark) / 0.42, 0, 1)) : 0;
        r.act(d, ACT.chomp, away ? 1 - u : 1, away ? 0.5 + 0.5 * Math.sin((t - SF.shark) * 19) : 1, 0.03);
      } else {
        d.y = 0;
        stand(r, d, 0, SF_REST, r.tx, r.tz, dt, h);
        r.act(d, ACT.none);
      }
      W.shark.visible = d.arrived && t > SF.fin;
      continue;
    }
    d.y = 0;
    const over = t > SF.crash + 0.1;
    const x = over ? h.x : r.tx + r.ux * (r.gone + 1.2 * k);
    const z = over ? h.z : r.tz + r.uz * (r.gone + 1.2 * k);
    stand(r, d, j - 4, over ? SF_AFTER : SF_REST, x, z, dt, h);
    r.act(d, !over && t > SF.swell ? ACT.scatter : ACT.none, 0, 0, 0.14);
  }

  // Spray: off its lip and out from under the board; and all of it at once when it breaks.
  if (seen && fall <= 0 && t > SF.swell) {
    r.owed += dt * 62;
    for (; r.owed >= 1; r.owed--) {
      const c = Math.random();
      if (c < 0.55 && t > SF.on) bit(r, bx - r.ux * 0.7 * S, rideY + 0.06, bz - r.uz * 0.7 * S, -r.ux * rnd(1, 3.4) + r.lx * rnd(0, 1.6) + r.ux * r.pv, rnd(1.4, 3.8), -r.uz * rnd(1, 3.4) + r.lz * rnd(0, 1.6) + r.uz * r.pv, rnd(0.1, 0.22) * k, 0.55, WATER[(Math.random() * 4) | 0], 11);
      else {
        const s = rnd(-2.2, 1.2) * S;
        bit(r, r.px + r.ux * s + r.lx * 0.9 * S * swell, WAVE.top * S * tall * (c < 0.8 ? 0.92 : 0.1), r.pz + r.uz * s + r.lz * 0.9 * S * swell, r.lx * rnd(0.4, 2.2) + r.ux * r.pv * 0.7, rnd(0.4, 2.6), r.lz * rnd(0.4, 2.2) + r.uz * r.pv * 0.7, rnd(0.14, 0.3) * k, 0.65, WATER[(Math.random() * 4) | 0], 10);
      }
    }
  }
  if (r.once(0, SF.board + 0.04)) r.emit('thud', r.tx, r.tz);
  if (r.once(1, SF.swell)) r.emit('splash', r.px, r.pz);
  if (r.once(2, SF.on)) r.emit('whoosh', h.x, h.z);
  if (r.dancers.length > 3 && r.once(3, SF.shark)) {
    const d = r.dancers[3];
    r.emit('pop', d.x, d.z);
    r.burst(16, d.x, 0.2, d.z, 3.4, 6.4, 0.2, 0.8, WATER, 'clod');
  }
  if (r.once(4, SF.crash)) {
    r.emit('splash', r.px, r.pz);
    r.emit('roar', h.x, h.z);
  }
  if (r.once(5, SF.crash + 0.14)) {
    for (let i = 0; i < 46; i++) {
      const s = rnd(-3, 2.6) * S;
      bit(r, r.px + r.ux * s, rnd(0.2, 1.6) * k, r.pz + r.uz * s, r.ux * rnd(-1, 3) + r.lx * rnd(0.5, 5.4), rnd(2, 7.4), r.uz * rnd(-1, 3) + r.lz * rnd(0.5, 5.4), rnd(0.18, 0.42) * k, rnd(0.7, 1.1), WATER[i & 3], 12);
    }
    r.ring(r.px, 0.07, r.pz, 2.4 * k, 12 * k, 0.45, 0xdff4ff);
  }
  if (r.once(6, SF.land)) {
    r.emit('land', h.x, h.z);
    r.burst(10, h.x, 0.12, h.z, 4.4, 3.4, 0.16, 0.6, WATER, 'clod');
  }
  if (r.once(7, SF.slap)) {
    r.emit('pop', h.x, h.z);
    r.emit('thud', h.x, h.z);
    r.burst(9, h.x, h.y + 1.7 * S, h.z, 3.6, 2.4, 0.14, 0.6, WATER, 'clod');
  }
  r.camLock = t >= 0.5 ? F + Math.sign(wrapAngle(r.dir - F)) * 0.2 : undefined;
  r.camClose = false;
  const w = smoothstep(SF.meet - 0.2, SF.on + 0.3, t);
  const z = smoothstep(SF.crash + 0.05, SF.bow + 0.2, t);
  const at = r.gone + lead + 0.4 * k;
  look(r, r.tx, r.tz, (0.4 * k + (at - 0.4 * k) * w) * (1 - z) + (r.sx || 0) * z * (t > SF.leap ? 1 : 0), (1.3 * w * (1 - z) + (SF_LAND - 1.9) * z) * k);
  r.zone(r.px, r.pz, 4.4 * k);
  r.zone(h.x + r.ux * 3 * k, h.z + r.uz * 3 * k, 3.6 * k);
}
