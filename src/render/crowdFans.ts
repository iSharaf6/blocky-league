import * as THREE from 'three';
import { clamp } from '../core/math';
import { CHAR_SCALE, VU } from './characters';

/**
 * THE CROWD'S PEOPLE: every fan in the stands is one of the game's blocky footballers (render/characters.ts) at about
 * half size: the same proportions (legs 5, torso 7, a 9-voxel cube head), the same face (two dark 2x2 eyes, a nose nub),
 * hair or a beanie, a shirt in the club's colours, trousers, and arms that go up when the ground does.
 *
 * One InstancedMesh draws them all (render/stadium.ts buildCrowd), so the geometry is kept lean: only the faces a camera
 * can see, every face its own quad (flat voxel shading), and no two faces ever share a plane where both show (the hair
 * stands a third of a voxel proud of the head; the eyes are quads of the face itself, never laid over it).
 */

/** A fan's size against a player (CHAR_SCALE): 0.52 of him, about a metre tall. */
export const FAN_SCALE = 0.52;
/** One fan voxel, metres. */
export const FAN_U = VU * CHAR_SCALE * FAN_SCALE;

/** Per-fan hair (the aStyle attribute): bald, short, long, or a beanie in his club's colours. */
export const FAN_HAIR = { bald: 0, short: 1, long: 2, beanie: 3 } as const;

/**
 * How full the stands look (share of seats taken) for a match's attendance times its ground's fill (stadiumFill):
 * a Sunday-league park about 4 in 10, the bottom divisions half to two thirds, the top flight and the big matches
 * (cup finals, PLAY NOW) all but sold out.
 */
export function crowdFill(attendance: number): number {
  const a = clamp(attendance, 0, 1);
  return clamp(1 - 0.75 * Math.pow(1 - a, 1.25), 0, 1);
}

/** Fans drawn per graphics quality (LOW also draws the simpler fan: no hands, nose or long hair). */
export const CROWD_DENSITY = { high: 1, medium: 0.8, low: 0.45 } as const;
export type CrowdQuality = keyof typeof CROWD_DENSITY;

// Part codes (the aPart attribute): part + 10 * arm + 100 * hair mask.
const SHIRT = 0;
const SKIN = 1;
const HAIR = 2;
const LEGS = 3;
const EYES = 4;
const ARM_L = 10;
const ARM_R = 20;
/** Hair mask bits: 1 short, 2 long, 4 beanie (bit = 2 ^ (style - 1)). */
const H_SHORT = 100;
const H_LONG = 200;
const H_BEANIE = 400;
/** Shoulder pivot (voxels): the arms hang a little clear of the torso so they never cut the head going up. */
const PIVOT_X = 5.6;
const PIVOT_Y = 11.5;

type V3 = readonly [number, number, number];

class FanBuilder {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private part: number[] = [];
  private idx: number[] = [];

  /** One face: corner p, edges a then b (counter-clockwise seen from outside), normal n, in voxels. */
  quad(p: V3, a: V3, b: V3, n: V3, code: number, k = 1): void {
    const base = this.pos.length / 3;
    // Baked voxel shading (the player's look): tops brightest, the face to the pitch next, sides, back, undersides.
    const s = (n[1] > 0.5 ? 1 : n[1] < -0.5 ? 0.62 : n[2] > 0.5 ? 0.95 : n[2] < -0.5 ? 0.78 : 0.85) * k;
    for (const [u, v] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
      this.pos.push((p[0] + a[0] * u + b[0] * v) * FAN_U, (p[1] + a[1] * u + b[1] * v) * FAN_U, (p[2] + a[2] * u + b[2] * v) * FAN_U);
      this.nor.push(n[0], n[1], n[2]);
      this.col.push(s, s, s);
      this.part.push(code);
    }
    this.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  /** A box (voxels) with only the faces named: F front (+z, to the pitch), B back, L, R, T top, D underside. */
  box(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, faces: string, code: number, k = 1): void {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    if (faces.includes('F')) this.quad([x0, y0, z1], [dx, 0, 0], [0, dy, 0], [0, 0, 1], code, k);
    if (faces.includes('B')) this.quad([x1, y0, z0], [-dx, 0, 0], [0, dy, 0], [0, 0, -1], code, k);
    if (faces.includes('R')) this.quad([x1, y0, z1], [0, 0, -dz], [0, dy, 0], [1, 0, 0], code, k);
    if (faces.includes('L')) this.quad([x0, y0, z0], [0, 0, dz], [0, dy, 0], [-1, 0, 0], code, k);
    if (faces.includes('T')) this.quad([x0, y1, z1], [dx, 0, 0], [0, 0, -dz], [0, 1, 0], code, k);
    if (faces.includes('D')) this.quad([x0, y0, z0], [dx, 0, 0], [0, 0, dz], [0, -1, 0], code, k);
  }

  /** A front-facing rectangle at depth z (a piece of the face). */
  front(x0: number, x1: number, y0: number, y1: number, z: number, code: number): void {
    this.quad([x0, y0, z], [x1 - x0, 0, 0], [0, y1 - y0, 0], [0, 0, 1], code);
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1));
    g.setIndex(this.idx);
    return g;
  }
}

/**
 * One fan, feet at the origin, facing +z. `full`: hands, a nose and three hair styles (short, long, beanie, or bald);
 * LOW quality: sleeves to the wrist, short hair or a beanie, no nose (about two thirds of the vertices).
 */
export function fanGeometry(full: boolean): THREE.BufferGeometry {
  const b = new FanBuilder();
  // Trousers and shirt (the head covers the torso's top; nothing below the waist is seen from underneath).
  b.box(-3.5, 0, -1, 3.5, 5, 1, 'FBLR', LEGS);
  b.box(-4.25, 5, -2.5, 4.25, 12, 2.5, 'FBLR', SHIRT);
  for (const [s, arm] of [[-1, ARM_L], [1, ARM_R]] as const) {
    const x0 = Math.min(s * (PIVOT_X - 1), s * (PIVOT_X + 1));
    const x1 = Math.max(s * (PIVOT_X - 1), s * (PIVOT_X + 1));
    if (full) {
      b.box(x0, 8.5, -1.5, x1, PIVOT_Y, 1.5, 'FBLRT', SHIRT + arm);
      b.box(x0, 6.5, -1.5, x1, 8.5, 1.5, 'FBLRD', SKIN + arm);
    } else b.box(x0, 6.5, -1.5, x1, PIVOT_Y, 1.5, 'FBLRTD', SHIRT + arm);
  }
  // The head: a 9-voxel skin cube. Its front is cut into pieces round the eyes (rows 4-5, columns 2-3 and 5-6, as
  // the player's), so the eyes are the face itself and can never flicker against it.
  const w = 4.5;
  const y0 = 12;
  const y1 = 21;
  b.box(-w, y0, -w, w, y1, w, 'BLRT', SKIN);
  b.front(-w, w, y0, 16, w, SKIN);
  b.front(-w, w, 18, y1, w, SKIN);
  b.front(-w, -2.5, 16, 18, w, SKIN);
  b.front(-2.5, -0.5, 16, 18, w, EYES);
  b.front(-0.5, 0.5, 16, 18, w, SKIN);
  b.front(0.5, 2.5, 16, 18, w, EYES);
  b.front(2.5, w, 16, 18, w, SKIN);
  // The nose nub (row 3, one voxel out).
  if (full) b.box(-0.5, 15, w, 0.5, 16, w + 1, 'FLRT', SKIN, 0.9);
  // Hair stands a third of a voxel proud of the head all round (no face shares the head's planes). Every style is in
  // the mesh; the shader folds away the ones a fan doesn't wear.
  const h = w + 0.35;
  b.box(-h, 20, -h, h, 22, h, 'FBLRT', HAIR + H_SHORT + H_LONG); // cap and fringe
  if (full) {
    b.box(-h, 17, -h, h, 20, 0, 'FBLR', HAIR + H_SHORT); // short: the back and the sides
    b.box(-4.7, 13, -w - 1, 4.7, 20, -0.5, 'FBLRTD', HAIR + H_LONG); // long: down to the collar
  }
  b.box(-h, 18.5, -h, h, 22.5, h, 'FBLRT', HAIR + H_BEANIE); // beanie, down to the brows
  return b.build();
}

/** sRGB hex to a linear GLSL vec3 (instance colours and the fan attributes are linear). */
function glslColor(hex: number): string {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
}

export interface CrowdUniforms {
  uTime: { value: number };
  uHypeHome: { value: number };
  uHypeAway: { value: number };
}

/**
 * The fans' material: shirt (instance colour), skin, hair and trousers per part; they hop with their side's hype (the
 * old crowd's bounce) and, past each fan's own pitch of excitement, throw both arms up and pump them. The arms swing
 * out a little, then forward and up, so a fan's hands never reach his neighbours (0.86 m apart) or his own head.
 */
export function fanMaterial(u: CrowdUniforms): THREE.MeshLambertMaterial {
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = u.uTime;
    sh.uniforms.uHypeHome = u.uHypeHome;
    sh.uniforms.uHypeAway = u.uHypeAway;
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float aPart;
        attribute float aPhase;
        attribute float aTeam;
        attribute float aStyle;
        attribute vec3 aSkin;
        attribute vec3 aHairC;
        uniform float uTime;
        uniform float uHypeHome;
        uniform float uHypeAway;
        vec3 fanArm(vec3 v, float side, float phi, float psi) {
          float a = side * phi;
          float c = cos(a), s = sin(a);
          v.xy = vec2(v.x * c - v.y * s, v.x * s + v.y * c);
          float c2 = cos(psi), s2 = sin(psi);
          v.yz = vec2(v.y * c2 + v.z * s2, -v.y * s2 + v.z * c2);
          return v;
        }`,
      )
      .replace(
        '#include <color_vertex>',
        `float fHair = floor(aPart / 100.0);
        float fRest = aPart - fHair * 100.0;
        float fArm = floor(fRest / 10.0);
        float fPart = fRest - fArm * 10.0;
        float fSide = fArm < 0.5 ? 0.0 : fArm < 1.5 ? -1.0 : 1.0;
        float tk = fract(aPhase * 13.7);
        vec3 legC = tk < 0.4 ? ${glslColor(0x34466b)} : tk < 0.7 ? ${glslColor(0x26272d)} : tk < 0.88 ? ${glslColor(0x5b5e66)} : ${glslColor(0x7d6e52)};
        #ifdef USE_INSTANCING_COLOR
          vec3 shirtC = instanceColor.rgb;
        #else
          vec3 shirtC = vec3(1.0);
        #endif
        vColor = vec4(color, 1.0);
        vColor.rgb *= fPart < 0.5 ? shirtC : fPart < 1.5 ? aSkin : fPart < 2.5 ? aHairC : fPart < 3.5 ? legC : ${glslColor(0x16161c)};`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float hype = aTeam < 0.5 ? uHypeHome : aTeam < 1.5 ? uHypeAway : (uHypeHome + uHypeAway) * 0.5;
        float rate = 5.0 + fract(aPhase * 7.31) * 3.0;
        float hop = max(0.0, sin(uTime * rate + aPhase * 6.2831));
        float joins = step(fract(aPhase * 3.77), 0.25 + hype * 0.75);
        float th = 0.3 + 0.45 * fract(aPhase * 5.13);
        float raise = joins * smoothstep(th, th + 0.12, hype);
        float armPhi = 0.06 + 0.34 * raise;
        float armPsi = raise * (2.4 + 0.35 * hop) + 0.05 * sin(uTime * 1.7 + aPhase * 31.0);
        if (fSide != 0.0) objectNormal = fanArm(objectNormal, fSide, armPhi, armPsi);`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        if (fSide != 0.0) {
          vec3 piv = vec3(fSide * ${(PIVOT_X * FAN_U).toFixed(5)}, ${(PIVOT_Y * FAN_U).toFixed(5)}, 0.0);
          transformed = fanArm(transformed - piv, fSide, armPhi, armPsi) + piv;
        }
        transformed.y += hop * hop * mix(0.02, 0.42, hype) * joins + sin(uTime * 1.3 + aPhase * 20.0) * 0.015;
        if (fHair > 0.5) {
          float worn = aStyle < 0.5 ? 0.0 : mod(floor(fHair / exp2(aStyle - 1.0) + 0.001), 2.0);
          if (worn < 0.5) transformed = vec3(0.0);
        }`,
      );
  };
  mat.customProgramCacheKey = () => 'crowd-fans';
  return mat;
}
