import * as THREE from 'three';
import { JOINTS, fuseParts, jointDepthMaterial, jointShader, type BodyBones } from './bodyBones';
import { clamp, lerp, smoothstep, wrapAngle } from '../core/math';
import { stripeSafeKit } from '../core/noStripeClash';
import { SCENE_STYLE } from '../game/scenePoses';
import { grassLike } from '../meta/data';
import type { Kit, Look, PlayerDef } from '../sim/types';
import { designOf, paintArm, paintLeg, paintTorso, type KitDesign, type StyledKit } from './kitDesigns';
import { armbandCell, bootCell, gloveCell, headgearGeometry, isHeadgear, paintHair, shadesGeometry, wristCell } from './looks';
import { cssHex, HAIR, SKIN, shade } from './palette';
import {
  squadArm, squadHead, squadHide, squadKeepsBoots, squadKeepsHeadgear, squadKeepsShades, squadKey, squadLeg, squadSkinOf, squadTorso, squadVariant,
  type SquadKit, type SquadPart, type SquadSkinId, type SquadVariant,
} from './squadSkins';
import { meshVoxels, VoxelGrid } from './voxel';

export const VU = 0.075; // metres per character voxel

// Model space: forward = +x, up = +y, right = +z.
// Crossy Road proportions: a big cube head on a short, chunky body (legs 5 / torso 7 / head 9 voxels,
// so the head is ~43% of the height, ~45% with hair).
const LEG_H = 5;
const TORSO_H = 7;
const TORSO_W = 8;
const TORSO_D = 5;
const HEAD = 9;
const ARM_L = 5;
/** Shorts rows at the bottom of the torso (the top of each leg is shorts too). */
const SHORTS = 2;
const HIP_Y = LEG_H * VU;
/** Characters are drawn a little larger than their physics footprint so they read at broadcast distance. */
export const CHAR_SCALE = 1.15;
/** Standing height (boots to the top of the hair) at CHAR_SCALE, metres. */
export const CHAR_H = (LEG_H + TORSO_H + HEAD + 1) * VU * CHAR_SCALE;
/** Hand position in an arm's local space (the arm hangs down -y from the shoulder). */
export const HAND_Y = -ARM_L * VU;

/**
 * Extra scale for small (phone landscape) screens: the broadcast camera keeps a wide shot there, so the
 * players are drawn bigger instead (1.3 below 450 px tall, 1.22 below 560, desktop unchanged).
 */
export function screenCharK(): number {
  const h = typeof window !== 'undefined' ? window.innerHeight : 720;
  return h < 450 ? 1.3 / CHAR_SCALE : h < 560 ? 1.22 / CHAR_SCALE : 1;
}

// 3x5 pixel digits for shirt numbers, rows top to bottom.
const DIGITS: Record<string, string[]> = {
  '0': ['111', '101', '101', '101', '111'],
  '1': ['010', '110', '010', '010', '111'],
  '2': ['111', '001', '111', '100', '111'],
  '3': ['111', '001', '011', '001', '111'],
  '4': ['101', '101', '111', '001', '001'],
  '5': ['111', '100', '111', '001', '111'],
  '6': ['111', '100', '111', '101', '111'],
  '7': ['111', '001', '010', '010', '010'],
  '8': ['111', '101', '111', '101', '111'],
  '9': ['111', '101', '111', '001', '111'],
};

/**
 * Fill light for the footballers (and the ball) only, linear RGB, already divided by pi like a light's
 * irradiance: a soft "headlight" from the camera (faces turned to the lens get it all, side faces a third),
 * so at night the players read against the floodlit lawn instead of going muddy. Off (black) by day.
 */
const charFill = { value: new THREE.Color(0, 0, 0) };
/**
 * Neutral hemisphere fill for the footballers only (a white sky over a mid-grey ground), same units as
 * charFill: tops of heads and shoulders get it all, sides 75%, undersides 50%. Sunset uses it so shirts and
 * faces keep their true colours under the orange key instead of going orange-brown. Off (black) otherwise.
 */
const charHemi = { value: new THREE.Color(0, 0, 0) };
/**
 * White balance on the light the footballers (and the ball) take from the key and the sky: (1, 1, 1) by day
 * and at night; at sunset it takes most of the orange out of it, so a white kit stays white (never peach
 * beside a gold one) while the lawn and the stands keep the golden light. See setCharacterWhiteBalance.
 */
const charWB = { value: new THREE.Color(1, 1, 1) };

/**
 * The premium kit materials' clock (s) and night glow (0 by day .. 1 under the floodlights): shared by every player's
 * kit material (render/kitDesigns.ts FX), so no per-player material or texture is ever made for a kit.
 */
const kfxTime = { value: 0 };
const kfxGlow = { value: 0 };

/**
 * The per-voxel kit materials (render/voxel.ts `fx`, render/kitDesigns.ts FX), on top of the character shading: 1 gold
 * foil (a bright sweep runs over it and its edges catch the light), 2 glows at night, 3 iridescent (the colour shifts
 * with the angle), 4 always lit (light up boots, a halo), 5 twinkling stars, 6 flickering flames.
 */
const KFX_GLSL = `
  int kfx = int(vKfx + 0.5);
  if (kfx > 0) {
    vec3 kV = normalize(vViewPosition);
    float kNdv = abs(dot(normal, kV));
    if (kfx == 1) {
      float kBand = smoothstep(0.78, 1.0, 0.5 + 0.5 * sin(vKfxW.x * 2.4 + vKfxW.y * 3.6 + vKfxW.z * 2.0 - uKfxTime * 3.4));
      float kRim = pow(1.0 - kNdv, 2.0);
      diffuseColor.rgb *= 0.8;
      totalEmissiveRadiance += diffuseColor.rgb * (0.32 + 1.5 * kBand + 0.7 * kRim) + vec3(1.0, 0.95, 0.82) * kBand * 0.3;
    } else if (kfx == 2) {
      totalEmissiveRadiance += diffuseColor.rgb * uKfxGlow * (1.5 + 0.3 * sin(uKfxTime * 4.0));
    } else if (kfx == 3) {
      float kH = (1.0 - kNdv) * 1.4 + uKfxTime * 0.22 + (vKfxW.y + vKfxW.x * 0.5) * 0.7;
      vec3 kRb = 0.5 + 0.5 * cos(6.2832 * (kH + vec3(0.0, 0.33, 0.67)));
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * (0.5 + kRb * 0.95), 0.8);
      totalEmissiveRadiance += kRb * diffuseColor.rgb * (0.2 + 0.5 * uKfxGlow);
    } else if (kfx == 4) {
      totalEmissiveRadiance += diffuseColor.rgb * (0.75 + 0.45 * sin(uKfxTime * 7.0 + vKfxW.x * 2.0 + vKfxW.z * 2.0)) * (1.0 + uKfxGlow);
    } else if (kfx == 5) {
      float kTw = sin(uKfxTime * 5.0 + dot(vKfxW, vec3(37.1, 17.3, 23.9)));
      totalEmissiveRadiance += diffuseColor.rgb * (max(0.0, kTw) * 1.3 + uKfxGlow * 1.1);
    } else if (kfx == 6) {
      float kFl = 0.5 + 0.5 * sin(uKfxTime * 11.0 + vKfxW.y * 9.0 + vKfxW.x * 5.0 + vKfxW.z * 3.0);
      totalEmissiveRadiance += diffuseColor.rgb * (0.3 + 0.65 * kFl) * (0.6 + uKfxGlow);
    }
  }
`;

/** Vertex-coloured Lambert (like voxelMaterial) plus the camera-side and sky character fills (`kfx`: and the kit materials). */
function makeCharMaterial(kfx = false): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = (sh) => {
    // (Drawn as one piece, render/bodyBones.ts: nothing changes for a part drawn by itself.)
    sh.vertexShader = jointShader(sh.vertexShader);
    sh.uniforms.uCharFill = charFill;
    sh.uniforms.uCharHemi = charHemi;
    sh.uniforms.uCharWB = charWB;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uCharFill;\nuniform vec3 uCharHemi;\nuniform vec3 uCharWB;')
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.directDiffuse *= uCharWB;
        reflectedLight.indirectDiffuse *= uCharWB;
        #include <aomap_fragment>`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * uCharFill * (0.35 + 0.65 * max(normal.z, 0.0));
        vec3 charUpV = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        totalEmissiveRadiance += diffuseColor.rgb * uCharHemi * (0.75 + 0.25 * dot(normal, charUpV));`,
      );
    if (kfx) {
      sh.uniforms.uKfxTime = kfxTime;
      sh.uniforms.uKfxGlow = kfxGlow;
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float aFx;\nvarying float vKfx;\nvarying vec3 vKfxW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvKfx = aFx;\nvKfxW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uKfxTime;\nuniform float uKfxGlow;\nvarying float vKfx;\nvarying vec3 vKfxW;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${KFX_GLSL}`);
    }
  };
  m.customProgramCacheKey = () => (kfx ? 'char-fill-hemi-wb-kfx' : 'char-fill-hemi-wb');
  return m;
}

/** The footballers' (and referee's, and ball's) shared opaque material. */
export const charMaterial = makeCharMaterial();

/**
 * The one material every premium kit, player look and boot shares (geometry with an `aFx` attribute: see
 * render/voxel.ts): one shader, one draw state, however many players wear premium kits.
 */
export const kitFxMaterial = makeCharMaterial(true);

/** The same two for the men drawn as one piece (render/bodyBones.ts), kept apart so neither is looked up again each frame. */
const fusedMaterial = makeCharMaterial();
const fusedFxMaterial = makeCharMaterial(true);

/**
 * The see-through look (Footballer.setOpacity gives each man his own copy): this one is worn by nobody, only drawn once
 * before a match (render/warm.ts), so the first man by a replay's lens does not stop the game while it is built.
 */
export const seeThroughMaterial = makeCharMaterial();
seeThroughMaterial.transparent = true;

/** A material every footballer shares, never to be thrown away with one match. */
export function isSharedCharMaterial(m: THREE.Material): boolean {
  return m === charMaterial || m === kitFxMaterial || m === fusedMaterial || m === fusedFxMaterial || m === seeThroughMaterial;
}

/** The right shared material for a character geometry: the kit material when it carries per-voxel fx. */
export function charMaterialFor(geo: THREE.BufferGeometry): THREE.MeshLambertMaterial {
  return geo.getAttribute('aFx') ? kitFxMaterial : charMaterial;
}

/**
 * The kit material the way a man drawn part by part wears it (a substitution, the corner camera, the coin toss). On the
 * pitch everyone is one piece, which is another shader: so once anybody has worn it, every man made in plain colours
 * after him (the referee, the side camera's own people) carries a speck of it that is never shown. render/warm.ts draws
 * the hidden things too, so the shader is ready before the match, not built the first time a robot comes to the touchline.
 */
let kitFxWorn = false;
let speckGeo: THREE.BufferGeometry | null = null;
function kitFxSpeck(): THREE.Mesh {
  if (!speckGeo) {
    speckGeo = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) speckGeo.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    speckGeo.setIndex([0, 1, 2]);
    speckGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.01);
  }
  const m = new THREE.Mesh(speckGeo, kitFxMaterial);
  m.visible = false;
  m.matrixAutoUpdate = false;
  return m;
}

/** How strongly the glowing kit parts light up (0 by day, about 0.35 at sunset, 1 in a night match). */
export function setKitGlow(k: number): void {
  kfxGlow.value = Math.max(0, Math.min(1.5, k));
}

/**
 * The kit materials' clock: moved on by every footballer that wears one as it is posed (no per-frame hook needed),
 * and by the stadium style's kit-material props (render/stadiumStyle.ts).
 */
export function tickKitFx(): void {
  kfxTime.value = (performance.now() % 3.6e6) / 1000;
}

/**
 * Hit flash (a tackled man, a keeper making a save): the whole figure white for a frame or two, still faintly
 * shaded so it reads as the player lit up, not a cut-out. Shared by everyone who flashes.
 */
let flashMaterial: THREE.MeshLambertMaterial | null = null;
/** The squads whose kit-material shapes have their hidden twins already (Footballer.fuse). */
const fxWarmed = new WeakSet<BodyBones>();
function charFlashMaterial(): THREE.MeshLambertMaterial {
  if (!flashMaterial) {
    flashMaterial = makeCharMaterial();
    flashMaterial.color.setHex(0xffffff);
    flashMaterial.emissive.setRGB(0.82, 0.82, 0.8);
  }
  return flashMaterial;
}

/** Character fill light intensity (light units, e.g. 0.5; 0 = off), slightly cool like the floodlights. */
export function setCharacterFill(intensity: number): void {
  const k = Math.max(0, intensity) / Math.PI;
  charFill.value.setRGB(k * 0.96, k * 0.98, k * 1.06);
}

/**
 * Character white balance for a coloured key + sky (linear colours and intensities, as on the scene's lights):
 * the light a white shirt gets (key at ~60 degrees, the sky dome) keeps only `keep` of its tint, at the same
 * brightness. No arguments: neutral (day, night, menus).
 */
export function setCharacterWhiteBalance(sun?: THREE.Color, sunI = 0, sky?: THREE.Color, skyI = 0, keep = 0.08): void {
  if (!sun || !sky) {
    charWB.value.setRGB(1, 1, 1);
    return;
  }
  const r = sun.r * sunI * 0.5 + sky.r * skyI * 0.75;
  const g = sun.g * sunI * 0.5 + sky.g * skyI * 0.75;
  const b = sun.b * sunI * 0.5 + sky.b * skyI * 0.75;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  const want = (c: number) => (c > 1e-4 ? (lum + (c - lum) * keep) / c : 1);
  charWB.value.setRGB(want(r), want(g), want(b));
}

/** Neutral sky fill on the footballers (light units like a HemisphereLight's intensity; 0 = off). */
export function setCharacterHemiFill(intensity: number): void {
  const k = Math.max(0, intensity) / Math.PI;
  charHemi.value.setRGB(k, k, k);
}

const geoCache = new Map<string, THREE.BufferGeometry>();
/** How many footballers wear each cached part (counted in when one is made, out when it is disposed). */
const geoWorn = new Map<THREE.BufferGeometry, number>();
/**
 * Parts kept cached (a match wears about 100: two squads and the referee). Past this, the oldest parts nobody wears
 * are freed as footballers are disposed, so a long session against many clubs never piles them up on the GPU.
 */
export const GEO_KEEP = 400;

/** Cached part geometries (tests: the cache stays bounded). */
export function cachedPartCount(): number {
  return geoCache.size;
}

/** `to`: how many parts to keep (the apps let go of every spare one on a memory warning: trimSpareParts). */
function trimGeoCache(to = GEO_KEEP * 0.75, over = GEO_KEEP): void {
  if (geoCache.size <= over) return;
  for (const [key, g] of geoCache) {
    if (geoCache.size <= to) break;
    if ((geoWorn.get(g) ?? 0) > 0) continue;
    geoCache.delete(key);
    geoWorn.delete(g);
    g.dispose();
  }
}

/** The system is short of memory: every part nobody is wearing goes (it is built again if somebody needs it). */
export function trimSpareParts(): void {
  trimGeoCache(0, 0);
}

function cached(key: string, build: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geoCache.get(key);
  if (!g) {
    g = build();
    geoCache.set(key, g);
  }
  return g;
}

function contrast(hex: number): number {
  const r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? 0x26262e : 0xfbfbf4;
}

interface Outfit {
  shirt: number;
  shirt2: number;
  pattern: Kit['pattern'];
  shorts: number;
  socks: number;
  gloves: number | null;
  /** A premium kit design (render/kitDesigns.ts) drawn instead of the classic pattern; never on a keeper. */
  design: KitDesign | null;
  /** Player looks worn by everyone on the side: boots, and (keepers) gloves (render/looks.ts). */
  bootLook?: string;
  gloveLook?: string;
}

function hexDist(a: number, b: number): number {
  return Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255));
}

/** Keeper colour that reads on grass: a green keeper kit becomes orange (or pink / yellow if the team plays in it). */
function grassSafeKeeper(kit: Kit): number {
  if (!grassLike(kit.gk)) return kit.gk;
  for (const c of [0xff8a2b, 0xff79b0, 0xffd23a, 0x2a2a30]) {
    if (hexDist(c, kit.shirt) > 90 && hexDist(c, kit.shirt2) > 60) return c;
  }
  return 0xff8a2b;
}

function outfitFor(kit: Kit, keeper: boolean): Outfit {
  const looks = (kit as StyledKit).looks;
  const bootLook = looks?.boots;
  if (keeper) {
    const gk = grassSafeKeeper(kit);
    return { shirt: gk, shirt2: shade(gk, 0.8), pattern: 'plain', shorts: shade(gk, 0.55), socks: gk, gloves: 0xf6f4ec, design: null, bootLook, gloveLook: looks?.gloves };
  }
  // (Never blue and red stripes, whatever made the kit: a sash in the same colours, core/noStripeClash.ts.)
  return { shirt: kit.shirt, shirt2: kit.shirt2, pattern: stripeSafeKit(kit).pattern, shorts: kit.shorts, socks: kit.socks, gloves: null, design: designOf(kit), bootLook };
}

function buildTorso(o: Outfit, number: number): THREE.BufferGeometry {
  return meshVoxels(torsoGrid(o, number), { scale: VU, pivot: [TORSO_D / 2, 0, TORSO_W / 2] });
}

/** A squad skin's part (render/squadSkins.ts) as a mesh, turning about the same joint as the part it stands in for. */
function meshPart(p: SquadPart, x: number, y: number, z: number): THREE.BufferGeometry {
  return meshVoxels(p.g, { scale: VU, pivot: [p.o[0] + x, p.o[1] + y, p.o[2] + z] });
}

/** A man in his side's squad skin, or null when it wears none: which skin, and what makes him unlike the next man. */
interface SquadMan {
  skin: SquadSkinId;
  v: SquadVariant;
  /** Has a headgear look on over it (the captain, and only the few that fit: squadKeepsHeadgear). */
  hatted: boolean;
  /** The side's captain (a skin may give him the biggest hat). */
  captain: boolean;
}

function squadManOf(def: Pick<PlayerDef, 'id' | 'number'>, kit: Kit): SquadMan | null {
  const style = kit as StyledKit;
  const skin = squadSkinOf(style.looks?.squad);
  if (!skin) return null;
  const head = style.captain === def.id ? style.looks?.head : undefined;
  return { skin, v: squadVariant(def), hatted: !!head && isHeadgear(head) && squadKeepsHeadgear(skin, head), captain: style.captain === def.id };
}

/** The six parts of a man in a squad skin, as voxels: his kit's own torso, arms and legs with the skin over them. */
function squadParts(m: SquadMan, o: Outfit, def: Pick<PlayerDef, 'number' | 'look'>, hairLook?: string) {
  const { skin, v } = m;
  const own: SquadKit = { shirt: o.shirt, shirt2: o.shirt2, skin: SKIN[def.look.skin % SKIN.length], hair: HAIR[def.look.hairColor % HAIR.length], captain: m.captain, keeper: o.gloves !== null };
  const hide = squadHide(skin, v, own);
  // (No gloves on a claw, a fin or a robot's grip: a keeper's sleeves run to the cuff and his hands are the skin's.)
  const bare: Outfit = { ...o, gloves: null, gloveLook: undefined, bootLook: squadKeepsBoots(skin) ? o.bootLook : undefined };
  return {
    head: () => squadHead(skin, v, own, () => ({ g: headGrid(def.look, hairLook), o: [2, 0, 2] }), m.hatted),
    torso: () => squadTorso(skin, v, torsoGrid(o, def.number), own),
    arm: (side: -1 | 1, band?: string) => squadArm(skin, v, side, armGrid(bare, hide, band), own),
    leg: (side: -1 | 1) => squadLeg(skin, v, side, legGrid(bare, hide, hide), !!bare.bootLook, own),
  };
}

/** The torso's voxels (shirt, shorts, number, badge), as buildTorso meshes them. */
function torsoGrid(o: Outfit, number: number): VoxelGrid {
  const g = new VoxelGrid(TORSO_D, TORSO_H, TORSO_W);
  if (o.design) {
    // A premium kit: its own painted pattern, collar, shorts and stripe; the number in its own ink.
    paintTorso(g, o.design, SHORTS);
    paintNumber(g, number, o.design.ink);
    return g;
  }
  for (let y = 0; y < TORSO_H; y++) {
    for (let z = 0; z < TORSO_W; z++) {
      for (let x = 0; x < TORSO_D; x++) {
        let c = o.shirt;
        const sy = y - SHORTS;
        if (y < SHORTS) c = o.shorts;
        else if (o.pattern === 'stripes' && z % 2 === 1) c = o.shirt2;
        else if (o.pattern === 'hoops' && sy % 2 === 1) c = o.shirt2;
        else if (o.pattern === 'halves' && z < TORSO_W / 2) c = o.shirt2;
        else if (o.pattern === 'sash' && Math.abs(z - (TORSO_W - 1 - sy * 1.5)) < 1.2) c = o.shirt2;
        // Collar ring on the shoulders.
        if (y === TORSO_H - 1 && z >= 3 && z <= 4 && x >= 1 && x <= 3) c = shade(o.shirt2, 0.9);
        g.set(x, y, z, c);
      }
    }
  }
  // Waistband.
  for (let z = 0; z < TORSO_W; z++) for (let x = 0; x < TORSO_D; x++) g.set(x, SHORTS - 1, z, shade(o.shorts, 0.84));
  // Shirt number on the back (x = 0): two 3x5 digits fill the 5 shirt rows.
  const ink = o.pattern === 'plain' || o.pattern === 'sleeves' || o.pattern === 'halves' ? contrast(o.shirt) : 0xfbfbf4;
  paintNumber(g, number, ink);
  // Front: club badge on the left chest and a sponsor block across the middle.
  const front = TORSO_D - 1;
  g.set(front, TORSO_H - 2, 2, 0xffd23a);
  g.set(front, TORSO_H - 2, 1, shade(o.shirt2, 1));
  if (o.pattern === 'plain' || o.pattern === 'sleeves') {
    for (let z = 2; z <= 5; z++) g.set(front, SHORTS + 1, z, ink);
  }
  // Number on the shorts.
  g.set(front, 0, 6, ink);
  return g;
}

/** The shirt number on the back (x = 0): two 3x5 digits fill the 5 shirt rows. */
function paintNumber(g: VoxelGrid, number: number, ink: number): void {
  const txt = number < 0 ? '' : String(number % 100);
  const startZ = txt.length === 1 ? 2 : 0;
  for (let d = 0; d < txt.length; d++) {
    const rows = DIGITS[txt[d]];
    for (let r = 0; r < 5; r++) {
      for (let cI = 0; cI < 3; cI++) {
        if (rows[r][cI] !== '1') continue;
        g.set(0, TORSO_H - 1 - r, startZ + d * 4 + cI + (txt.length === 2 ? 0.5 : 0) | 0, ink);
      }
    }
  }
}

/** A cell from a look (render/looks.ts): a colour, or a colour and its kit material. */
function setCell(g: VoxelGrid, x: number, y: number, z: number, c: number | readonly [number, number]): void {
  if (typeof c === 'number') g.set(x, y, z, c);
  else g.set(x, y, z, c[0], c[1]);
}

/**
 * An arm: the kit's sleeve and cuff, or a keeper's gloves. `band` (the captain's left arm: an armband look) and
 * `wrist` (his sweatbands) paint over the sleeve and cuff.
 */
function buildArm(o: Outfit, skin: number, band?: string, wrist?: string): THREE.BufferGeometry {
  return meshVoxels(armGrid(o, skin, band, wrist), { scale: VU, pivot: [1.5, ARM_L, 1] });
}

/** An arm's voxels, as buildArm meshes them. */
function armGrid(o: Outfit, skin: number, band?: string, wrist?: string): VoxelGrid {
  // 3 deep x 5 long x 2 wide: two-row sleeve + cuff, two-row hand.
  const g = new VoxelGrid(3, ARM_L, 2);
  const sleeve = o.pattern === 'sleeves' ? o.shirt2 : o.shirt;
  if (o.design && o.gloves === null) paintArm(g, o.design, skin, 2);
  else {
    for (let y = 0; y < ARM_L; y++) {
      let c = y >= 2 ? sleeve : skin;
      if (o.gloves !== null) c = y <= 1 ? o.gloves : o.shirt;
      g.box(0, y, 0, 3, 1, 2, c);
    }
    if (o.gloves === null) g.box(0, 2, 0, 3, 1, 2, shade(sleeve, 0.86)); // cuff
  }
  for (let x = 0; x < 3; x++) {
    for (let z = 0; z < 2; z++) {
      if (o.gloves !== null && o.gloveLook) {
        for (let y = 0; y < 2; y++) {
          const c = gloveCell(o.gloveLook, x, y, z);
          if (c !== null) setCell(g, x, y, z, c);
        }
      }
      const b = armbandCell(band, x, z);
      if (b !== null) setCell(g, x, 3, z, b);
      const w = wristCell(wrist, x, z);
      if (w !== null && o.gloves === null) setCell(g, x, 2, z, w);
    }
  }
  return g;
}

function buildLeg(o: Outfit, skin: number, boots: number): THREE.BufferGeometry {
  return meshVoxels(legGrid(o, skin, boots), { scale: VU, pivot: [1, LEG_H, 1.5] });
}

/** A leg's voxels, as buildLeg meshes them. */
function legGrid(o: Outfit, skin: number, boots: number): VoxelGrid {
  // 2 deep (+1 toe) x 5 tall x 3 wide: boot, sock (+ turn-over), knee, shorts.
  const g = new VoxelGrid(3, LEG_H, 3);
  for (let y = 0; y < LEG_H; y++) {
    let c: number;
    if (y === 0) c = boots;
    else if (y <= 2) c = o.socks;
    else if (y === 3) c = skin;
    else c = o.shorts;
    g.box(0, y, 0, 2, 1, 3, c);
  }
  g.box(2, 0, 0, 1, 1, 3, boots); // toe cap
  g.box(0, 2, 0, 2, 1, 3, shade(o.socks, 0.84)); // sock turn-over
  // A premium kit's shorts, stripe and socks; the side's boots look over his own boots.
  if (o.design) paintLeg(g, o.design, skin);
  if (o.bootLook) {
    for (let x = 0; x < 3; x++) {
      for (let z = 0; z < 3; z++) {
        const c = bootCell(o.bootLook, x, z);
        if (c !== null) setCell(g, x, 0, z, c);
      }
    }
  }
  return g;
}

function buildHead(look: Look, hairLook?: string): THREE.BufferGeometry {
  return meshVoxels(headGrid(look, hairLook), { scale: VU, pivot: [HEAD / 2 + 2, 0, HEAD / 2 + 2] });
}

/** Where a player's limbs hang in model voxels (as the Footballer places them): shoulder height and the arms' and legs' sides. */
const SHOULDER_Y = LEG_H + TORSO_H - 0.5;
const ARM_Z = TORSO_W / 2 + 1;
const LEG_Z = 2;

/** The hair he wears with this kit: the captain wears the side's hair look (meta/style.ts), as the Footballer does. */
function hairLookFor(def: Pick<PlayerDef, 'id'>, kit: Kit): string | undefined {
  const style = kit as StyledKit;
  return style.looks && style.captain === def.id ? style.looks.hair : undefined;
}

/** The top of his hair, in model voxels from his boots (the Footballer stands this tall before CHAR_SCALE). */
export function footballerTopVoxels(def: Pick<PlayerDef, 'id' | 'look' | 'number'>, kit: Kit): number {
  const man = squadManOf(def, kit);
  const { g, o }: SquadPart = man ? squadParts(man, outfitFor(kit, false), def, hairLookFor(def, kit)).head() : { g: headGrid(def.look, hairLookFor(def, kit)), o: [2, 0, 2] };
  for (let y = g.ny - 1; y >= 0; y--) for (let z = 0; z < g.nz; z++) for (let x = 0; x < g.nx; x++) if (g.filled(x, y, z)) return LEG_H + TORSO_H + y - o[1] + 1;
  return LEG_H + TORSO_H + HEAD;
}

/**
 * A footballer painted flat and face on, cell by cell from the very voxels his 3D model is meshed from (the
 * front-most cell of every column): the tifo cloth's giant (render/tifoDesigns.ts) is the real player in his real
 * kit, never a lookalike. `cell` px per voxel, his boots on `foot` at `cx`, both arms raised `lift` radians out from
 * straight up (the Footballer's rig turned the same way gives the same V; raisedGrips says where his hands are).
 */
export function paintFootballerFront(
  g: CanvasRenderingContext2D, def: Pick<PlayerDef, 'id' | 'look' | 'number'>, kit: Kit, cx: number, foot: number, cell: number, lift: number,
): void {
  const o = outfitFor(kit, false);
  const skin = SKIN[def.look.skin % SKIN.length];
  const style = kit as StyledKit;
  const captain = !!style.looks && style.captain === def.id;
  const band = captain ? style.looks!.arm : undefined;
  const wrist = captain ? style.looks!.head : undefined;
  // Model space (z to his right, y up) onto the canvas: seen from the front his right is on the viewer's left.
  g.save();
  g.translate(cx, foot);
  g.scale(-cell, -cell);
  // (Each cell a hair over its size so no seam shows between neighbours.)
  const part = (grid: VoxelGrid, y0: number, z0: number) => {
    for (let y = 0; y < grid.ny; y++) {
      for (let z = 0; z < grid.nz; z++) {
        for (let x = grid.nx - 1; x >= 0; x--) {
          const v = grid.get(x, y, z);
          if (!v) continue;
          g.fillStyle = cssHex(v & 0xffffff);
          g.fillRect(z0 + z - 0.02, y0 + y - 0.02, 1.04, 1.04);
          break;
        }
      }
    }
  };
  // (In a squad skin he is painted in it: the same voxels, each part from its own corner.)
  const man = squadManOf(def, kit);
  const sq = man && squadParts(man, o, def, hairLookFor(def, kit));
  const plain = (grid: VoxelGrid): SquadPart => ({ g: grid, o: [0, 0, 0] });
  const put = (p: SquadPart, y0: number, z0: number) => part(p.g, y0 - p.o[1], z0 - p.o[2]);
  // The arms first (the head and the shoulders are in front of them), each turned up about its shoulder.
  const arms: [SquadPart, number, number][] = [
    [sq ? sq.arm(-1, band) : plain(armGrid(o, skin, band, wrist)), -ARM_Z, Math.PI - lift],
    [sq ? sq.arm(1) : plain(armGrid(o, skin, undefined, wrist)), ARM_Z, -(Math.PI - lift)],
  ];
  for (const [grid, z, rot] of arms) {
    g.save();
    g.translate(z, SHOULDER_Y);
    // (The rig turns the arm about his forward axis by `rot`; on this flipped canvas that is a turn of -rot.)
    g.rotate(-rot);
    put(grid, -ARM_L, -1);
    g.restore();
  }
  const leg = legGrid(o, skin, def.look.boots);
  put(sq ? sq.leg(-1) : plain(leg), 0, -LEG_Z - 1.5);
  put(sq ? sq.leg(1) : plain(leg), 0, LEG_Z - 1.5);
  put(sq ? sq.torso() : plain(torsoGrid(o, def.number)), LEG_H, -TORSO_W / 2);
  put(sq ? sq.head() : { g: headGrid(def.look, hairLookFor(def, kit)), o: [2, 0, 2] }, LEG_H + TORSO_H, -HEAD / 2);
  g.restore();
}

/** Where paintFootballerFront's raised hands grip (px): a voxel in from the end of each hand, turned with the arm. */
export function raisedGrips(cx: number, foot: number, cell: number, lift: number): { l: { x: number; y: number }; r: { x: number; y: number } } {
  const grip = (z: number, rot: number) => {
    const mz = z - (ARM_L - 1) * Math.sin(rot);
    const my = SHOULDER_Y - (ARM_L - 1) * Math.cos(rot);
    return { x: cx - mz * cell, y: foot - my * cell };
  };
  return { l: grip(-ARM_Z, Math.PI - lift), r: grip(ARM_Z, -(Math.PI - lift)) };
}

/** Head grid size: the skin cube is HEAD voxels, at (2, 0, 2) in a (HEAD + 4, HEAD + 5, HEAD + 4) grid, face on +x. */
export const HEAD_VOXELS = HEAD;

/**
 * A footballer's head as a voxel grid (the face, hair and beard every player wears). The crowd's fans are meshed from
 * the same grid (render/crowdFans.ts), with `colors` standing in for the skin and hair palette so each fan recolours.
 */
export function headGrid(look: Look, hairLook?: string, colors?: { skin: number; hair: number }): VoxelGrid {
  // Skin cube occupies [0..HEAD) in head space; the grid is offset so hair can overhang.
  const OX = 2, OZ = 2;
  const g = new VoxelGrid(HEAD + 4, HEAD + 5, HEAD + 4);
  const skin = colors?.skin ?? SKIN[look.skin % SKIN.length];
  const hair = colors?.hair ?? HAIR[look.hairColor % HAIR.length];
  const S = (x: number, y: number, z: number, c: number | null) => g.set(x + OX, y, z + OZ, c);
  const B = (x: number, y: number, z: number, sx: number, sy: number, sz: number, c: number) => {
    for (let a = x; a < x + sx; a++) for (let b = y; b < y + sy; b++) for (let d = z; d < z + sz; d++) S(a, b, d, c);
  };
  const H = HEAD;
  const F = H - 1; // front face x
  const M = (H - 1) / 2; // middle column (z = 4)
  B(0, 0, 0, H, H, H, skin);
  // Face on +x, Crossy style: two wide-set 2x2 eyes with a glint, a nub nose, a small mouth, ears.
  const eye = 0x16161c;
  for (const ez of [M - 2, M + 1]) {
    S(F, 4, ez, eye); S(F, 4, ez + 1, eye); S(F, 5, ez, 0xffffff); S(F, 5, ez + 1, eye);
  }
  S(H, 3, M, shade(skin, 0.88)); // nose
  S(F, 2, M, shade(skin, 0.66)); // mouth
  S(F, 2, M + 1, shade(skin, 0.74));
  for (const ez of [-1, H]) {
    S(4, 3, ez, shade(skin, 0.9)); S(4, 4, ez, shade(skin, 0.9)); // ears
  }

  const cap = () => B(0, H, 0, H, 1, H, hair);
  const fringe = (rows = 1) => B(F, H - rows, 0, 1, rows, H, hair);
  const back = (y0: number) => B(0, y0, 0, 1, H - y0, H, hair);
  const sides = (y0: number, depth: number) => {
    B(0, y0, 0, depth, H - y0, 1, hair);
    B(0, y0, H - 1, depth, H - y0, 1, hair);
  };
  // The captain's premium hair (render/looks.ts) in place of his own style.
  const premium = !!hairLook && paintHair(hairLook, (x, y, z, c, fx) => g.set(x + OX, y, z + OZ, c, fx ?? 0), hair);
  if (!premium) switch (look.hair % 9) {
    case 0: // short
      cap(); fringe(); back(3); sides(6, 5);
      break;
    case 1: // buzz: paint over the skin
      B(0, H - 1, 0, H, 1, H, hair); B(0, 5, 0, 1, 4, H, hair); sides(6, 4);
      break;
    case 2: // mohawk
      B(0, H - 1, 0, H, 1, H, shade(hair, 1.1)); B(-1, H, M - 1, H + 1, 1, 3, hair); B(0, H + 1, M, H - 2, 1, 1, hair);
      break;
    case 3: // afro
      B(-1, 6, -1, H, 4, H + 2, hair); B(0, H + 1, 0, H - 1, 1, H, hair); sides(5, 5); fringe();
      break;
    case 4: // long
      cap(); fringe(); back(0); B(-1, 0, 0, 1, H, H, hair); sides(1, 4);
      break;
    case 5: // bald
      break;
    case 6: // spiky
      cap(); fringe(); back(3); sides(6, 4);
      for (let x = 0; x < H; x += 2) for (let z = x % 4 === 0 ? 0 : 1; z < H; z += 2) S(x, H + 1, z, hair);
      break;
    case 7: // bun
      cap(); back(2); sides(6, 4); B(-2, H - 1, M - 1, 2, 2, 3, hair);
      break;
    case 8: // headband
      cap(); back(3); sides(6, 5);
      for (let x = 0; x < H; x++) { S(x, 7, 0, 0xfbfbf4); S(x, 7, H - 1, 0xfbfbf4); }
      for (let z = 0; z < H; z++) { S(0, 7, z, 0xfbfbf4); S(F, 7, z, 0xe8443a); }
      fringe();
      break;
  }
  if (look.beard === 1) {
    for (let z = 1; z < H - 1; z++) S(F, 0, z, shade(hair, 0.95));
    for (const z of [0, H - 1]) { S(F, 0, z, shade(hair, 0.95)); S(F - 1, 0, z, shade(hair, 0.95)); }
  } else if (look.beard === 2) {
    B(F, 0, 0, 1, 2, H, hair); B(4, 0, 0, 4, 3, 1, hair); B(4, 0, H - 1, 4, 3, 1, hair);
  }
  return g;
}

/** A conceding player slower than this (m/s) is standing with it: bent double, or the keeper on his knees. */
const DEJECTED_STILL = 0.9;

export interface PoseInput {
  state: number; // PSTATE code
  stateT: number;
  speed: number;
  runPhase: number;
  kickT: number;
  /** +1 right / -1 left foot; +-2 = the same foot in a quick tackle poke (see replay.ts writeFrame). */
  kickLeg: number;
  lean: number;
  diveDir: number;
  headerT: number;
  celebrate: number;
  y: number;
  keeper: boolean;
  hasBall: boolean;
  /** Ball bearing relative to the body, radians (+ = to the player's left). */
  look: number;
  /** Smoothed turn rate, rad/s (+ = turning left). */
  turn: number;
  /** Sent off (drawn as `dejected`): he keeps his hands on his head; a side that has just conceded does not. */
  sentOff?: boolean;
  /** Referee signal: right arm raised. */
  signal?: boolean;
  /** Which signal: 0 arm raised (free kick / offside), 1 advantage (both arms forward), 2 card held high, 3 pointing to the spot. */
  signalKind?: number;
  /**
   * Seconds since the last pose (drives the cross-fades; 0 = a cut: the new pose is shown as it is). When
   * absent it is taken from `time`.
   */
  dt?: number;
}

/**
 * Pose codes (replay.ts STATE_CODE). 11 / 12 are reserved for the sim's stumble and plant-before-a-strike
 * states, if and when it has them; until then a strike at a sprint gets its plant step inside 'kick'. 13 / 14 are
 * the SKILL poses (sim/skills.ts): a skill move (diveDir: which, SKILL_MOVE; kickT its 0..1 progress; kickLeg the
 * roulette's side) and a defender winding up his challenge, the tell (kickT its 0..1 progress).
 */
export const PSTATE = {
  move: 0, kick: 1, slide: 2, fallen: 3, stand: 4, dive: 5, hold: 6, throw: 7, celebrate: 8, dejected: 9, stumble: 11, plant: 12,
  skill: 13, load: 14,
} as const;

/** A stumble's variant (frame channel 11, skills.ts MEGGED_CODE): nutmegged, and how far (rad) each leg is planted out. */
const MEGGED = 1;
const MEG_SPLAY = 0.5;
/** The skill moves by their frame code (sim/skills.ts SKILL_CODE). */
const SKILL_MOVE = {
  roulette: 1, rainbow: 2, stepover: 3, dragback: 4, elastico: 5, croqueta: 6, nutmeg: 7, heelchop: 8, ballroll: 9,
  boost: 10, sombrero: 11, fakeshot: 12, flickon: 13,
} as const;

/**
 * Celebration styles (frame channel 13, PoseInput.celebrate). 0-3 are the sim's scorer styles (arms-up hop,
 * cradle, sit-down, spin) and 4-5 the mob's arms-up hop; from `knee` up they are the choreographed iconic
 * moves (render/celebration.ts writes them), which read the move's clock in stateT and its 0..1 progress (the
 * slide, the flip's turn, the drop, the leap) or bank (the aeroplane, right positive) in kickT.
 */
export const CELEB = { armsUp: 4, knee: 5, shush: 6, plane: 7, robot: 8, flip: 9, crouch: 10, flat: 11, dive: 12, clap: 13,
  ...SCENE_STYLE } as const;

/**
 * The robot, a pose a beat (all right angles, read from the front): arm L (x, z), arm R (x, z), body yaw,
 * head tilt (roll), leg L out, leg R out, torso pitch, torso roll. Arms: x +-1.55 straight out to the side; "up" is a
 * diagonal (z 2.6 with the raised arm swung outward), since an arm straight up hides behind the big head.
 */
const ROBOT: readonly (readonly number[])[] = [
  [-0.7, 2.6, -1.55, 0, 0, 0.45, 0, 0, 0, 0.22],
  [1.55, 0, 0.7, 2.6, 0, -0.45, 0, 0, 0, -0.22],
  [1.55, 0, -1.55, 0, 0.55, 0, 0.45, 0, 0, 0],
  [-0.7, 2.6, 0.7, 2.6, 0, 0, 0, 0, -0.35, 0],
  [1.55, 0, -1.55, 0, -0.55, 0, 0, -0.45, 0, 0],
  [-0.7, 2.6, 0, 0.1, 0, 0.45, 0, 0, 0.12, -0.22],
];

/**
 * Standing tackle: the sim's poke enters the 0.34 s 'kick' state at kickT 0.28 (replay.ts LUNGE_KICK_T0), so
 * the lunge runs over the last 0.72 of kickT (~0.25 s): a deep step at the ball, the leading leg out low,
 * torso forward and arms flung out, there on the very frame of the press (BLEND_POKE_S is the only ease-in),
 * held for POKE_HOLD of it, then back into the stride.
 */
const POKE_T0 = 0.28;
const POKE_HOLD = 0.5;
/**
 * Pose cross-fades (s): a change of state (or of move within one: a header, a celebration style) blends
 * the limbs from the last drawn pose instead of snapping, a touch longer getting up off the grass. The
 * actions (a strike, a poke, a header, a slide, a dive) must read as immediate: a short ease-OUT, so the very
 * first frame after the sim starts one already shows ~half the new pose (round 8's 0.08 s smoothstep showed
 * 11% of it, 38% by the second frame: the kick looked like it started late) and it is all there by the third.
 * Only the low-importance changes (getting up, celebrating, standing about) keep the gentle smoothstep.
 */
const BLEND_S = 0.12;
const BLEND_KICK_S = 0.06;
/** A standing tackle must read the frame it is pressed: the lunge pose is all but snapped to (~80% on frame 1). */
const BLEND_POKE_S = 0.03;
const BLEND_FAST_S = 0.06;
const BLEND_GETUP_S = 0.15;
/** Entry speed (m/s) from which a strike gets a plant step (full plant at the top value). */
const PLANT_FROM = 3.2;
const PLANT_FULL = 6.5;
/** Pose channels cross-faded: hip offset x / y, hip, torso and head rotations, torso breath, four limbs. */
const POSE_N = 24;
/** Channels that are positions or scales (the rest are angles, blended the short way round). */
const LINEAR_CH = new Set([0, 1, 8]);

function blendTime(from: number, to: number): number {
  if (to === PSTATE.kick) return BLEND_KICK_S;
  if (to === PSTATE.load) return BLEND_FAST_S;
  if (to === PSTATE.slide || to === PSTATE.dive) return BLEND_FAST_S;
  if (to === PSTATE.stand && (from === PSTATE.slide || from === PSTATE.fallen || from === PSTATE.dive)) return BLEND_GETUP_S;
  return BLEND_S;
}

/** An action (see BLEND_KICK_S): blended in with an ease-out, never the slow-starting smoothstep. */
function isAction(key: number): boolean {
  const state = key >> 5;
  // (A header while running is the move state's sub-pose 1; a skill move reads from its first frame too.)
  return state === PSTATE.kick || state === PSTATE.slide || state === PSTATE.dive || state === PSTATE.skill ||
    ((state === PSTATE.move || state === PSTATE.stand) && (key & 31) === 1);
}

/** A footballer's posable parts (Footballer.rig): the hip pivot, the torso on it, and the head, arms and legs. */
export interface FootballerRig {
  body: THREE.Object3D;
  torso: THREE.Object3D;
  head: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
}

export class Footballer {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group(); // hip pivot
  private readonly torso: THREE.Mesh;
  private readonly head: THREE.Mesh;
  private readonly armL: THREE.Mesh;
  private readonly armR: THREE.Mesh;
  private readonly legL: THREE.Mesh;
  private readonly legR: THREE.Mesh;
  /** The four limbs and all six parts, in POSE order (made once: no array per pose), then any look meshes. */
  private readonly limbs: THREE.Mesh[];
  private readonly parts: THREE.Mesh[];
  /** Each part's own material (the shared character or kit material) for when no flash, fade or tint is on. */
  private readonly baseMats: THREE.MeshLambertMaterial[];
  /** Wears a premium kit material somewhere (its clock is moved on as he is posed). */
  private readonly kitFx: boolean;
  /** Wears the side's captain looks (meta/style.ts names him). */
  readonly isCaptain: boolean;
  /** His own headgear look and his celebration shades (render/looks.ts), if the side wears them. */
  private headgear: THREE.Mesh | null = null;
  private shades: THREE.Mesh | null = null;
  /** The squad skin the whole side wears (render/squadSkins.ts), if any. */
  readonly squadSkin: SquadSkinId | null;
  /** How far a squad skin's head stands over a normal man's (m, at scale 1): a shark's fin, an antenna. */
  readonly topUp: number;
  /** Hit flash: drawn white while set (see setFlash). */
  private flashing = false;
  /** Casts a dynamic shadow (see setCastShadow: the shadow budget on the lower settings). */
  private casting = true;
  /** Him as one piece (fuse): a mesh for his plain parts and, in a premium kit, one for the parts that wear it. */
  private fused: { mesh: THREE.SkinnedMesh; base: THREE.MeshLambertMaterial }[] = [];
  /** Extra draw scale on top of CHAR_SCALE (phones: see screenCharK). */
  scaleK = 1;
  /** The cached part geometries he wears (counted in geoWorn until he is disposed). */
  private worn: THREE.BufferGeometry[] | null;
  /** Own see-through copy of the voxel material, made the first time this player is faded. */
  private fadeMat: THREE.MeshLambertMaterial | null = null;
  private alpha = 1;
  /** Blitz tint (see setTint), its glow, and this player's own tinted copy of the material, made on first use. */
  private tint: number | null = null;
  private tintGlow = 0;
  private tintMat: THREE.MeshLambertMaterial | null = null;
  /** Cross-fade: the pose key last drawn, the pose drawn then, the pose the fade starts from, its clock / length. */
  private poseKey = -1;
  private poseState = -1;
  private readonly lastPose = new Float32Array(POSE_N);
  private readonly fromPose = new Float32Array(POSE_N);
  private readonly curPose = new Float32Array(POSE_N);
  private blendT = 0;
  private blendS = 0;
  /** The fade under way is into an action (ease-out: see BLEND_KICK_S). */
  private blendAction = false;
  private lastTime = NaN;
  /** Speed going into the current strike (a sprint gets the plant step). */
  private kickEntry = 0;
  /** Eased head turn towards the ball (never snaps when he gets the ball, or it passes behind him). */
  private headYaw = 0;
  /** Eased idle -> stride weight (a sprint start takes ~0.1 s to swing the limbs out, never one frame). */
  private moveW = 0;

  constructor(readonly def: PlayerDef, kit: Kit, keeper: boolean) {
    const o = outfitFor(kit, keeper);
    const skin = SKIN[def.look.skin % SKIN.length];
    // The captain wears the side's hair, headgear and armband looks (meta/style.ts names him); everyone wears its
    // boots, the keepers its gloves, and anyone celebrating its shades.
    const style = kit as StyledKit;
    const looks = style.looks;
    this.isCaptain = !!looks && style.captain === def.id;
    const hairLook = this.isCaptain ? looks!.hair : undefined;
    const band = this.isCaptain && !keeper ? looks!.arm : undefined;
    const wrist = this.isCaptain && !keeper ? looks!.head : undefined;
    const kitKey = `${o.shirt}-${o.shirt2}-${o.pattern}-${o.shorts}-${o.socks}-${o.gloves}${o.design ? `-${o.design.id}` : ''}${o.bootLook ? `-b${o.bootLook}` : ''}${o.gloveLook ? `-g${o.gloveLook}` : ''}`;
    const man = squadManOf(def, kit);
    this.squadSkin = man ? man.skin : null;
    this.topUp = man ? Math.max(0, footballerTopVoxels(def, kit) * VU * CHAR_SCALE - CHAR_H) : 0;
    let torsoG: THREE.BufferGeometry, headG: THREE.BufferGeometry, armG: THREE.BufferGeometry, armLG: THREE.BufferGeometry, legG: THREE.BufferGeometry, legLG: THREE.BufferGeometry;
    if (man) {
      // The whole side in a squad skin: the same six parts on the same joints, each with a left and a right of its own.
      const sq = squadParts(man, o, def, hairLook);
      const key = squadKey(man.skin, man.v, def.look);
      const own = man.skin === 'squadgold' ? `-${JSON.stringify(def.look)}-${hairLook ?? ''}` : '';
      torsoG = cached(`t-${key}-${kitKey}-${def.number}${man.captain ? '-cap' : ''}`, () => meshPart(sq.torso(), TORSO_D / 2, 0, TORSO_W / 2));
      headG = cached(`h-${key}-${o.shirt}-${o.shirt2}${own}${man.hatted ? '-hat' : ''}${man.captain ? '-cap' : ''}`, () => meshPart(sq.head(), HEAD / 2, 0, HEAD / 2));
      armLG = cached(`a-${key}-${kitKey}-L${band ?? ''}`, () => meshPart(sq.arm(-1, band), 1.5, ARM_L, 1));
      armG = cached(`a-${key}-${kitKey}-R`, () => meshPart(sq.arm(1), 1.5, ARM_L, 1));
      legLG = cached(`l-${key}-${kitKey}-L`, () => meshPart(sq.leg(-1), 1, LEG_H, 1.5));
      legG = cached(`l-${key}-${kitKey}-R`, () => meshPart(sq.leg(1), 1, LEG_H, 1.5));
    } else {
      torsoG = cached(`t-${kitKey}-${def.number}`, () => buildTorso(o, def.number));
      armG = cached(`a-${kitKey}-${skin}${wrist && wristCell(wrist, 0, 0) ? `-w${wrist}` : ''}`, () => buildArm(o, skin, undefined, wrist));
      armLG = band ? cached(`a-${kitKey}-${skin}-c${band}-w${wrist ?? ''}`, () => buildArm(o, skin, band, wrist)) : armG;
      legLG = legG = cached(`l-${kitKey}-${skin}-${def.look.boots}`, () => buildLeg(o, skin, def.look.boots));
      headG = cached(`h-${JSON.stringify(def.look)}${hairLook ? `-${hairLook}` : ''}`, () => buildHead(def.look, hairLook));
    }
    this.worn = [...new Set([torsoG, armG, armLG, legG, legLG, headG])];
    for (const g of this.worn) geoWorn.set(g, (geoWorn.get(g) ?? 0) + 1);

    const mk = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, charMaterialFor(g));
      m.castShadow = true;
      m.receiveShadow = false;
      return m;
    };
    this.torso = mk(torsoG);
    this.head = mk(headG);
    this.armL = mk(armLG);
    this.armR = mk(armG);
    this.legL = mk(legLG);
    this.legR = mk(legG);
    this.limbs = [this.armL, this.armR, this.legL, this.legR];
    this.parts = [this.torso, this.head, this.armL, this.armR, this.legL, this.legR];
    // The captain's headgear and everyone's celebration shades: small meshes on the head (render/looks.ts). In a squad
    // skin only what fits over it stays on (render/squadSkins.ts says which).
    const hg = this.isCaptain && looks?.head && isHeadgear(looks.head) && (!man || man.hatted) ? headgearGeometry(looks.head, VU) : null;
    if (hg) {
      this.headgear = mk(hg);
      // (A hair look's own cells can sit where the headgear's do, a crown over a premium cut: drawn 2% proud of the head
      // so the two never share a face and flicker.)
      this.headgear.scale.setScalar(1.02);
      this.head.add(this.headgear);
      this.parts.push(this.headgear);
    }
    const sg = looks?.shades && (!man || squadKeepsShades(man.skin)) ? shadesGeometry(looks.shades, VU) : null;
    if (sg) {
      this.shades = mk(sg);
      this.shades.castShadow = false;
      this.shades.visible = false;
      this.head.add(this.shades);
      this.parts.push(this.shades);
    }
    this.baseMats = this.parts.map((m) => m.material as THREE.MeshLambertMaterial);
    this.kitFx = this.baseMats.includes(kitFxMaterial);
    if (this.kitFx) kitFxWorn = true;
    else if (kitFxWorn) this.group.add(kitFxSpeck());

    this.group.add(this.body);
    this.group.scale.setScalar(CHAR_SCALE);
    this.body.position.y = HIP_Y;
    this.body.add(this.torso, this.legL, this.legR);
    this.torso.add(this.head, this.armL, this.armR);
    this.head.position.set(0, TORSO_H * VU, 0);
    this.armL.position.set(0, (TORSO_H - 0.5) * VU, -(TORSO_W / 2 + 1) * VU);
    this.armR.position.set(0, (TORSO_H - 0.5) * VU, (TORSO_W / 2 + 1) * VU);
    this.legL.position.set(0, 0, -2 * VU);
    this.legR.position.set(0, 0, 2 * VU);
  }

  /**
   * Draw him as one piece, not part by part: man `slot` of `bones` (render/bodyBones.ts). The picture is the same. His
   * celebration shades stay a mesh of their own (they come and go), and while he is see-through he is drawn part by part
   * again, so the parts still sort against each other as they always have.
   */
  fuse(bones: BodyBones, slot: number): void {
    const joints = this.parts.filter((m) => m !== this.shades);
    if (this.fused.length || joints.length > JOINTS) return;
    bones.seat(slot, joints);
    for (const fx of [false, true]) {
      const mine = joints.map((m, k) => ({ geo: m.geometry, joint: slot * JOINTS + k })).filter((p) => !!p.geo.getAttribute('aFx') === fx);
      if (!mine.length) continue;
      const base = fx ? fusedFxMaterial : fusedMaterial;
      const mesh = new THREE.SkinnedMesh(fuseParts(mine), base);
      mesh.name = 'footballer';
      mesh.bind(bones.skeleton, new THREE.Matrix4());
      // (Set by hand: a dive, a slide and a somersault all stay inside it, and three.js would measure every vertex.)
      mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, HIP_Y, 0), 3);
      mesh.customDepthMaterial = jointDepthMaterial();
      mesh.castShadow = this.casting;
      mesh.receiveShadow = false;
      this.group.add(mesh);
      this.fused.push({ mesh, base });
      if (fx && !fxWarmed.has(bones)) {
        // (Kit-material shapes in the hit flash and by a replay's lens: two hidden twins of the first such man, so
        // render/warm.ts has drawn both looks before the match. They wear his own shapes, and go with him.)
        fxWarmed.add(bones);
        const flash = new THREE.SkinnedMesh(mesh.geometry, charFlashMaterial());
        flash.bind(bones.skeleton, new THREE.Matrix4());
        flash.boundingSphere = mesh.boundingSphere;
        for (const twin of [flash, new THREE.Mesh(mine[0].geo, seeThroughMaterial)]) {
          twin.visible = false;
          this.group.add(twin);
        }
      }
    }
    this.applyMaterial();
  }

  get opacity(): number {
    return this.alpha;
  }

  /**
   * See-through (low cameras fade whoever stands by the lens): below 1 the body parts swap to this player's
   * own transparent copy of the character material; back at 1 they share the opaque one again. Fully faded
   * (0) he is not drawn at all, so no shadow is left standing on the grass without him.
   */
  setOpacity(a: number): void {
    a = clamp(a, 0, 1);
    if (Math.abs(a - this.alpha) < 0.004 && (a < 1 || this.alpha === 1) && (a > 0 || this.alpha === 0)) return;
    this.alpha = a >= 0.995 ? 1 : a <= 0.01 ? 0 : a;
    this.group.visible = this.alpha > 0;
    const faded = this.alpha < 1;
    if (faded && !this.fadeMat) {
      this.fadeMat = makeCharMaterial();
      this.fadeMat.transparent = true;
    }
    if (this.fadeMat) this.fadeMat.opacity = this.alpha;
    this.applyMaterial();
  }

  /**
   * Colour cast over the whole figure (blitz: an ice-blue tint on a frozen side), null for none. Below 1
   * opacity the tint is dropped (the fade material takes over); back to solid the tint comes back.
   */
  setTint(color: number | null, glow = 0): void {
    if (color === this.tint && glow === this.tintGlow) return;
    this.tint = color;
    this.tintGlow = glow;
    this.applyMaterial();
  }

  /** Hit flash: the figure drawn white (on) or back to its own look (off). Never while faded out of a lens. */
  setFlash(on: boolean): void {
    if (on === this.flashing) return;
    this.flashing = on;
    this.applyMaterial();
  }

  /** Whether this player casts a dynamic shadow (the lower settings cast only the few nearest the ball). */
  setCastShadow(on: boolean): void {
    if (on === this.casting) return;
    this.casting = on;
    for (const m of this.parts) m.castShadow = on && m !== this.shades;
    for (const f of this.fused) f.mesh.castShadow = on;
  }

  get castsShadow(): boolean {
    return this.casting;
  }

  private applyMaterial(): void {
    const faded = this.alpha < 1;
    let mat: THREE.MeshLambertMaterial | null = null;
    if (faded) mat = this.fadeMat!;
    else if (this.flashing) mat = charFlashMaterial();
    else if (this.tint !== null) {
      if (!this.tintMat) this.tintMat = makeCharMaterial();
      this.tintMat.color.setHex(this.tint);
      // (A cold glow with the ice tint: a frozen man reads blue whatever his kit, even in his own shadow.)
      this.tintMat.emissive.setHex(this.tintGlow);
      mat = this.tintMat;
    }
    // (Nothing over him: each part goes back to its own shared material, the kit material where it has one.)
    const parts = this.parts;
    for (let i = 0; i < parts.length; i++) parts[i].material = mat ?? this.baseMats[i];
    if (!this.fused.length) return;
    for (const f of this.fused) {
      f.mesh.visible = !faded;
      f.mesh.material = mat ?? f.base;
    }
    // (Off every layer, not invisible: what hangs on a part, a card or a hat, is still drawn.)
    for (const m of parts) if (m !== this.shades) m.layers.mask = faded ? 1 : 0;
  }

  /** Hang a prop (the referee's card) in a hand: `obj` is placed in that arm's space at the hand. */
  holdInHand(obj: THREE.Object3D, right = true): void {
    obj.position.y += HAND_Y;
    (right ? this.armR : this.armL).add(obj);
  }

  /** The cross-faded channels, in POSE_N order. */
  private readPose(out: Float32Array): void {
    const b = this.body, t = this.torso, h = this.head;
    out[0] = b.position.x; out[1] = b.position.y;
    out[2] = b.rotation.x; out[3] = b.rotation.y; out[4] = b.rotation.z;
    out[5] = t.rotation.x; out[6] = t.rotation.y; out[7] = t.rotation.z; out[8] = t.scale.y;
    out[9] = h.rotation.x; out[10] = h.rotation.y; out[11] = h.rotation.z;
    let k = 12;
    for (const m of this.limbs) {
      out[k++] = m.rotation.x;
      out[k++] = m.rotation.y;
      out[k++] = m.rotation.z;
    }
  }

  private writePose(v: Float32Array): void {
    const b = this.body, t = this.torso, h = this.head;
    b.position.x = v[0]; b.position.y = v[1];
    b.rotation.set(v[2], v[3], v[4]);
    t.rotation.set(v[5], v[6], v[7]);
    t.scale.y = v[8];
    h.rotation.set(v[9], v[10], v[11]);
    let k = 12;
    for (const m of this.limbs) {
      m.rotation.set(v[k], v[k + 1], v[k + 2]);
      k += 3;
    }
  }

  /**
   * Which pose "move" is being drawn: the state, plus the variant within it that changes the limbs
   * outright (a header, a poke, a celebration style, a referee signal). A change of key starts a cross-fade.
   */
  private static keyOf(p: PoseInput): number {
    let sub = 0;
    if (p.state === PSTATE.move || p.state === PSTATE.stand) sub = p.headerT > 0 ? 1 : 0;
    else if (p.state === PSTATE.skill) sub = clamp(Math.round(p.diveDir), 0, 15);
    else if (p.state === PSTATE.kick) sub = Math.abs(p.kickLeg) > 1.5 && p.headerT <= 0 ? 1 : p.headerT > 0 ? 2 : 0;
    else if (p.state === PSTATE.celebrate) {
      const st = Math.round(p.celebrate);
      // The iconic styles (CELEB.knee and up) own their locomotion: one key whatever the speed.
      sub = st >= CELEB.knee ? Math.min(31, 1 + st) : p.speed < 1.2 ? 1 + Math.max(0, st) : 0;
    } else if (p.state === PSTATE.dejected) sub = p.sentOff ? 3 : p.speed < DEJECTED_STILL ? (p.keeper ? 2 : 1) : 0;
    if (p.signal) sub = 8 + (p.signalKind ?? 0);
    return p.state * 32 + sub;
  }

  /**
   * Procedural pose from the recorded sim state, identical live and in replays. A change of state is never a
   * snap: the limbs cross-fade from the last drawn pose over ~0.1 s (BLEND_S), a strike taken at a sprint
   * plants first, and the head turns towards the ball at a human rate.
   */
  pose(p: PoseInput, time: number): void {
    if (this.kitFx) tickKitFx();
    // Shades on while he celebrates (the side's shades look).
    if (this.shades) this.shades.visible = p.state === PSTATE.celebrate;
    const dtIn = p.dt ?? (Number.isFinite(this.lastTime) ? time - this.lastTime : 0);
    const dt = Math.max(0, Math.min(0.1, dtIn));
    this.lastTime = time;
    const key = Footballer.keyOf(p);
    if (key !== this.poseKey) {
      if (this.poseKey >= 0 && dt > 0) {
        this.fromPose.set(this.lastPose);
        this.blendT = 0;
        this.blendAction = isAction(key);
        const poke = p.state === PSTATE.kick && (key & 31) === 1;
        this.blendS = poke ? BLEND_POKE_S : this.blendAction && p.state !== PSTATE.slide && p.state !== PSTATE.dive ? BLEND_KICK_S : blendTime(this.poseState, p.state);
      } else this.blendS = 0;
      if (p.state === PSTATE.kick && this.poseState !== PSTATE.kick) this.kickEntry = p.speed;
      this.poseKey = key;
      this.poseState = p.state;
    }
    if (dt <= 0 && dtIn <= 0 && p.dt !== undefined) this.blendS = 0;
    this.poseRaw(p, time, dt);
    if (this.blendS > 0) {
      this.blendT += dt;
      const u = clamp(this.blendT / this.blendS, 0, 1);
      const w = this.blendAction ? 1 - (1 - u) * (1 - u) : smoothstep(0, this.blendS, this.blendT);
      if (w >= 1) this.blendS = 0;
      else {
        const c = this.curPose;
        const f0 = this.fromPose;
        this.readPose(c);
        for (let i = 0; i < POSE_N; i++) {
          c[i] = LINEAR_CH.has(i) ? f0[i] + (c[i] - f0[i]) * w : f0[i] + wrapAngle(c[i] - f0[i]) * w;
        }
        this.writePose(c);
      }
    }
    this.readPose(this.lastPose);
  }

  private poseRaw(p: PoseInput, time: number, dt: number): void {
    const body = this.body;
    const torso = this.torso;
    const head = this.head;
    const aL = this.armL, aR = this.armR, lL = this.legL, lR = this.legR;
    // Reset.
    this.group.scale.setScalar(CHAR_SCALE * this.scaleK);
    body.position.set(0, HIP_Y, 0);
    body.rotation.set(0, 0, 0);
    torso.rotation.set(0, 0, 0);
    torso.scale.set(1, 1, 1);
    head.rotation.set(0, 0, 0);
    aL.rotation.set(0, 0, 0);
    aR.rotation.set(0, 0, 0);
    lL.rotation.set(0, 0, 0);
    lR.rotation.set(0, 0, 0);
    this.group.position.y = p.y;

    const ph = p.runPhase * Math.PI * 2;
    const run = clamp(p.speed / 7.5, 0, 1);
    const swing = Math.sin(ph);

    switch (p.state) {
      case PSTATE.move:
      case PSTATE.stand: {
        this.locomotion(p, time, dt, ph, run, swing);
        if (p.state === PSTATE.stand) {
          const k = 1 - clamp(p.stateT / 0.38, 0, 1);
          body.rotation.z = k * 0.9;
          body.position.y = HIP_Y - k * (HIP_Y - 0.12);
        }
        if (p.headerT > 0) {
          const h = Math.sin((1 - p.headerT) * Math.PI);
          torso.rotation.z = -0.25 + h * -0.35;
          head.rotation.z = -h * 0.4;
          aL.rotation.x = -0.9;
          aR.rotation.x = 0.9;
        }
        break;
      }
      case PSTATE.kick: {
        const t = p.kickT;
        const right = p.kickLeg > 0;
        const kickLeg = right ? lR : lL;
        const plant = right ? lL : lR;
        if (Math.abs(p.kickLeg) > 1.5 && p.headerT <= 0) {
          // Standing tackle: straight out of the stride into a deep lunge at the ball, the leading leg
          // stretched out low, the standing leg bent back under him, hips dropped, torso pitched forward and
          // both arms flung wide for balance; held, then back into the run (see POKE_HIT / POKE_HOLD).
          this.locomotion(p, time, dt, ph, run, swing);
          const u = clamp((t - POKE_T0) / (1 - POKE_T0), 0, 1);
          const e = u < POKE_HOLD ? 1 : 1 - smoothstep(POKE_HOLD, 1, u);
          kickLeg.rotation.z = lerp(kickLeg.rotation.z, 1.4, e);
          kickLeg.rotation.x = lerp(kickLeg.rotation.x, -Math.sign(p.kickLeg) * 0.2, e);
          plant.rotation.z = lerp(plant.rotation.z, -1.0, e);
          torso.rotation.z = lerp(torso.rotation.z, -0.8, e);
          torso.rotation.y = -Math.sign(p.kickLeg) * 0.3 * e;
          head.rotation.z = 0.5 * e;
          (right ? aL : aR).rotation.z = lerp((right ? aL : aR).rotation.z, 1.2, e);
          (right ? aR : aL).rotation.z = lerp((right ? aR : aL).rotation.z, -1.0, e);
          aL.rotation.x = lerp(aL.rotation.x, -1.3, e);
          aR.rotation.x = lerp(aR.rotation.x, 1.3, e);
          // The step itself: the whole body driven half a metre at the ball, hips dropped to a crouch.
          body.position.x = 0.5 * e;
          body.position.y = lerp(body.position.y, HIP_Y - 0.2, e);
          break;
        }
        // Taken at speed: a bigger back-swing over a planted standing leg, then the strike.
        const fast = smoothstep(PLANT_FROM, PLANT_FULL, this.kickEntry);
        const back = -1.05 * (1 + 0.2 * fast);
        const kick = t < 0.22 ? lerp(0, back, t / 0.22) : t < 0.45 ? lerp(back, 1.45, (t - 0.22) / 0.23) : lerp(1.45, 0, (t - 0.45) / 0.55);
        kickLeg.rotation.z = kick;
        plant.rotation.z = -0.15;
        const open = Math.sin(clamp(t, 0, 1) * Math.PI);
        aL.rotation.x = -0.4 - open * 0.9;
        aR.rotation.x = 0.4 + open * 0.9;
        torso.rotation.z = 0.12 * open;
        torso.rotation.y = -Math.sign(p.kickLeg) * 0.25 * (kick / 1.45);
        body.position.y = HIP_Y - open * 0.03;
        if (p.headerT > 0) {
          const h = Math.sin((1 - p.headerT) * Math.PI);
          head.rotation.z = -h * 0.5;
          torso.rotation.z = -0.3 * h;
          kickLeg.rotation.z = 0.2;
        } else this.plantStep(fast * (1 - smoothstep(0.18, 0.42, t)), plant, null);
        break;
      }
      case PSTATE.plant: {
        // (Sim plant state, when it has one: braking into the strike that follows.)
        this.locomotion(p, time, dt, ph, run, swing);
        const right = p.kickLeg >= 0;
        this.plantStep(smoothstep(0, 0.12, p.stateT), right ? lL : lR, right ? lR : lL);
        break;
      }
      case PSTATE.stumble: {
        if (Math.round(p.diveDir) === MEGGED) {
          // Nutmegged (skills.ts MEGGED_CODE): caught square, feet planted wide, the ball through the gap; he folds at
          // the waist to watch it go, arms out, and only then starts to turn.
          this.locomotion(p, time, dt, ph, 0, 0);
          const k = smoothstep(0, 0.25, p.kickT) * (1 - smoothstep(0.8, 1, p.kickT));
          lL.rotation.set(MEG_SPLAY * k, 0, 0);
          lR.rotation.set(-MEG_SPLAY * k, 0, 0);
          body.position.y = HIP_Y - 0.07 * k;
          torso.rotation.z = -0.42 * k;
          head.rotation.z = -0.5 * k;
          aL.rotation.set(-0.5 * k, 0, 0.9 * k);
          aR.rotation.set(0.5 * k, 0, 0.9 * k);
          break;
        }
        // (Sim stumble state, when it has one: pitched forward, arms thrown out, feet scrambling.)
        this.locomotion(p, time, dt, ph, run, swing);
        const k = Math.sin(clamp(p.stateT / 0.6, 0, 1) * Math.PI);
        torso.rotation.z -= 0.45 * k;
        head.rotation.z += 0.3 * k;
        aL.rotation.set(-0.9 * k, 0, 1.2 * k + Math.sin(time * 17) * 0.25 * k);
        aR.rotation.set(0.9 * k, 0, 1.2 * k + Math.sin(time * 17 + 1.7) * 0.25 * k);
        lL.rotation.z += Math.sin(p.stateT * 16) * 0.35 * k;
        lR.rotation.z -= Math.sin(p.stateT * 16) * 0.35 * k;
        body.position.y -= 0.05 * k;
        break;
      }
      case PSTATE.throw: {
        const t = clamp(p.stateT / 0.34, 0, 1);
        const arm = t < 0.6 ? lerp(2.6, 3.4, t / 0.6) : lerp(3.4, 1.6, (t - 0.6) / 0.4);
        aL.rotation.z = arm;
        aR.rotation.z = arm;
        torso.rotation.z = t < 0.6 ? 0.2 : -0.25;
        lL.rotation.z = 0.2;
        lR.rotation.z = -0.1;
        break;
      }
      case PSTATE.slide: {
        // Down fast (0.14 s), laid right back on one hip, the leading leg straight out along the grass at the
        // ball, the other tucked under, the top arm thrown up and the ground arm braced: a real slide.
        const t = clamp(p.stateT / 0.14, 0, 1);
        body.rotation.z = 1.2 * t;
        body.position.y = HIP_Y - (HIP_Y - 0.15) * t;
        lR.rotation.z = lerp(0.2, 1.05, t);
        lR.rotation.x = 0.12 * t;
        lL.rotation.z = lerp(-0.2, -0.95, t);
        lL.rotation.x = -0.35 * t;
        aL.rotation.x = -1.35 * t;
        aL.rotation.z = 1.9 * t;
        aR.rotation.z = -1.2 * t;
        aR.rotation.x = 0.3 * t;
        torso.rotation.y = -0.2 * t;
        head.rotation.z = 0.35 * t;
        break;
      }
      case PSTATE.fallen: {
        const t = clamp(p.stateT / 0.25, 0, 1);
        body.rotation.z = 1.5 * t;
        body.position.y = HIP_Y - (HIP_Y - 0.1) * t;
        lL.rotation.z = 0.5 + Math.sin(time * 9) * 0.1 * (1 - t);
        lR.rotation.z = 0.2;
        aL.rotation.x = -1.4;
        aR.rotation.x = 1.4;
        break;
      }
      case PSTATE.dive: {
        const t = clamp(p.stateT / 0.22, 0, 1);
        // Land, then roll back up to a crouch before the stand-up state takes over.
        const up = clamp((p.stateT - 0.85) / 0.35, 0, 1);
        const lay = t * (1 - up * up * (3 - 2 * up));
        // Full stretch: laid right over into the dive, both arms reaching past the head, the legs scissored
        // (the trailing leg kicked up behind), the body stretched a touch longer: a keeper at full length.
        body.rotation.x = p.diveDir * 1.5 * lay;
        body.position.y = HIP_Y - 0.05 * t - lay * 0.1 - up * 0.09;
        aL.rotation.z = 3.05 * lay + up * 0.9;
        aR.rotation.z = 3.05 * lay + up * 0.9;
        aL.rotation.x = -0.12 - 0.2 * lay;
        aR.rotation.x = 0.12 + 0.2 * lay;
        lL.rotation.x = -0.45 * p.diveDir * lay;
        lR.rotation.x = 0.45 * p.diveDir * lay;
        lL.rotation.z = up * 0.9 - 0.35 * lay;
        lR.rotation.z = -up * 0.3 + 0.55 * lay;
        torso.scale.y = 1 + 0.06 * lay;
        head.rotation.z = -0.2 * lay;
        break;
      }
      case PSTATE.hold: {
        this.locomotion(p, time, dt, ph, run, swing);
        aL.rotation.set(-0.25, 0, 1.25);
        aR.rotation.set(0.25, 0, 1.25);
        break;
      }
      case PSTATE.celebrate: {
        const st = Math.round(p.celebrate);
        if (st >= CELEB.knee) {
          this.iconic(st, p, time, dt, ph, run, swing);
          break;
        }
        this.locomotion(p, time, dt, ph, run, swing);
        const style = p.celebrate;
        const hop = Math.abs(Math.sin(time * 7 + p.runPhase * 3));
        if (p.speed < 1.2) {
          if (style === 0 || style >= 4) {
            this.group.position.y = p.y + hop * 0.45;
            aL.rotation.set(-0.3, 0, 2.9);
            aR.rotation.set(0.3, 0, 2.9);
            lL.rotation.z = 0.3 * hop;
            lR.rotation.z = -0.3 * hop;
          } else if (style === 1) {
            aL.rotation.x = -1.55;
            aR.rotation.x = 1.55;
            body.rotation.x = Math.sin(time * 3) * 0.3;
          } else if (style === 2) {
            body.position.y = HIP_Y - 0.15;
            lL.rotation.z = -1.5;
            lR.rotation.z = -1.5;
            torso.rotation.z = 0.35;
            aL.rotation.set(-0.4, 0, 2.7);
            aR.rotation.set(0.4, 0, 2.7);
          } else {
            body.rotation.y = time * 9;
            aL.rotation.x = -1.4;
            aR.rotation.x = 1.4;
          }
        } else if (style === 1) {
          aL.rotation.set(-1.55, 0, 0);
          aR.rotation.set(1.55, 0, 0);
          body.rotation.x = Math.sin(time * 4) * 0.25;
        } else {
          aL.rotation.z = 2.8;
          aR.rotation.z = 2.8;
        }
        break;
      }
      case PSTATE.skill:
        this.skillMove(p, time, dt, ph, run, swing);
        break;
      case PSTATE.load: {
        // A defender winding up his challenge (the tell): sunk into a crouch, weight forward over the ball, arms
        // out low and wide, a quiver through him as he coils, then he goes.
        this.locomotion(p, time, dt, ph, run, swing);
        const k = smoothstep(0, 0.3, p.kickT);
        body.position.y -= 0.13 * k;
        body.position.x = Math.sin(time * 46) * 0.025 * k;
        torso.rotation.z -= 0.42 * k;
        head.rotation.z += 0.3 * k;
        lL.rotation.x = 0.22 * k;
        lR.rotation.x = -0.22 * k;
        lL.rotation.z = lerp(lL.rotation.z, 0.25, k);
        lR.rotation.z = lerp(lR.rotation.z, -0.3, k);
        aL.rotation.set(lerp(aL.rotation.x, 0.85, k), 0, lerp(aL.rotation.z, 0.55, k));
        aR.rotation.set(lerp(aR.rotation.x, -0.85, k), 0, lerp(aR.rotation.z, 0.55, k));
        break;
      }
      case PSTATE.dejected: {
        this.locomotion(p, time, dt, ph, run, swing);
        // Beaten, and it shows from the stands: the head drops and the arms stay DOWN (hands on the head put both
        // arms in the air, which at this size read as cheering the goal he had just conceded).
        if (p.sentOff) {
          // Sent off: hands on his head, as he always was (nobody mistakes the man walking off for a celebration).
          head.rotation.z = -0.25;
          torso.rotation.z = -0.08;
          aL.rotation.set(-0.95, 0, 2.55);
          aR.rotation.set(0.95, 0, 2.55);
          break;
        }
        const still = p.speed < DEJECTED_STILL;
        head.rotation.z = -0.5;
        if (p.keeper && still) {
          // On his knees, slapping the turf.
          const slap = Math.max(0, Math.sin(time * 6.5));
          body.position.y = HIP_Y * 0.5;
          lL.rotation.set(0.1, 0, -1.4);
          lR.rotation.set(-0.1, 0, -1.4);
          torso.rotation.z = -0.55 - slap * 0.12;
          aL.rotation.set(-0.3, 0, 0.75);
          aR.rotation.set(0.3, 0, 0.75 + slap * 0.75);
          break;
        }
        const kind = this.group.id % 3;
        if (still && kind === 0) {
          // Bent double, hands on his knees.
          torso.rotation.z = -0.8;
          aL.rotation.set(-0.12, 0, 0.62);
          aR.rotation.set(0.12, 0, 0.62);
        } else if (kind === 1) {
          // Hands on hips, elbows out, staring at the grass.
          torso.rotation.z = -0.2;
          aL.rotation.set(-0.62, 0, -0.3);
          aR.rotation.set(0.62, 0, -0.3);
        } else {
          // Shoulders slumped, arms hanging.
          torso.rotation.z = -0.3;
          aL.rotation.set(-0.06, 0, 0.16);
          aR.rotation.set(0.06, 0, 0.16);
        }
        break;
      }
      default:
        // A state this build doesn't know yet (a newer sim): at least keep him running, never frozen stiff.
        this.locomotion(p, time, dt, ph, run, swing);
        break;
    }
    if (p.signal) {
      const kind = p.signalKind ?? 0;
      if (kind === 1) {
        // Advantage: both arms swept forward, palms up.
        aL.rotation.set(-0.3, 0, 1.45);
        aR.rotation.set(0.3, 0, 1.45);
        head.rotation.z = 0.05;
      } else if (kind === 2) {
        // Card: held up and out to his side (clear of the big head: the card is life-size-ish, so it no
        // longer pokes up above it), the other arm pointing at him.
        aR.rotation.set(0.62, 0, 3.0);
        aL.rotation.set(-0.15, 0, 1.2);
        torso.rotation.z = 0.06;
        head.rotation.z = 0.12;
      } else if (kind === 3) {
        // Penalty: one arm straight out at the spot (he has turned to face it), the other at his side.
        aR.rotation.set(0.05, 0, 1.5);
        aL.rotation.set(-0.1, 0, 0);
        torso.rotation.z = -0.06;
        head.rotation.z = 0;
      } else {
        aR.rotation.set(0.2, 0, 3.0);
        head.rotation.z = 0.1;
      }
    }
    // Heads follow the ball (eased: no snap when he gets the ball or it passes behind him); bodies bank
    // into turns (faded in with speed, never switched on).
    const upright = p.state === PSTATE.move || p.state === PSTATE.hold || p.state === PSTATE.stand;
    const want = upright ? clamp(p.look, -1.2, 1.2) * (p.hasBall ? 0.35 : 0.85) : 0;
    this.headYaw = dt > 0 ? this.headYaw + (want - this.headYaw) * Math.min(1, dt * 12) : want;
    head.rotation.y = this.headYaw;
    if (upright) {
      torso.rotation.y += clamp(p.look, -1, 1) * 0.12;
      body.rotation.x = clamp(-p.turn * 0.045 * run, -0.3, 0.3) * smoothstep(1, 2, p.speed);
    }
  }

  /**
   * The iconic celebrations (CELEB.knee and up; see render/celebration.ts for who does what when). Model
   * axes: +x forward, +y up, the left arm at -z. Euler order is Z (lift forward / up), then Y, then X (swing
   * sideways): a hanging arm swings outward with +x on the left and -x on the right; a raised one the other way.
   */
  /**
   * Idle and running blend continuously with speed (no snap from the stand to the stride at a threshold),
   * eased over time too: the sim gets a man from a standstill to a run in a few frames. (A method, not a
   * closure made per pose: nothing allocated per player per frame.)
   */
  private locomotion(p: PoseInput, time: number, dt: number, ph: number, run: number, swing: number): void {
    const body = this.body, torso = this.torso, head = this.head;
    const aL = this.armL, aR = this.armR, lL = this.legL, lR = this.legR;
    const mvWant = smoothstep(0.08, 0.7, p.speed);
    this.moveW = dt > 0 ? this.moveW + (mvWant - this.moveW) * Math.min(1, dt * 14) : mvWant;
    const mv = this.moveW;
    const iw = 1 - mv;
    const amp = (0.25 + run * 0.75) * mv;
    lL.rotation.z = swing * amp;
    lR.rotation.z = -swing * amp;
    aL.rotation.z = -swing * amp * 0.85;
    aR.rotation.z = swing * amp * 0.85;
    // Toy hop on every step.
    body.position.y = HIP_Y + Math.abs(Math.cos(ph)) * 0.06 * (0.4 + run) * mv;
    torso.rotation.z = (-p.lean - run * 0.1) * mv;
    head.rotation.z = run * 0.08;
    const br = Math.sin(time * 2.4 + p.runPhase * 9);
    torso.scale.y = 1 + br * 0.012 * iw;
    aL.rotation.x = lerp(-0.12, -0.08 - br * 0.02, iw);
    aR.rotation.x = lerp(0.12, 0.08 + br * 0.02, iw);
    if (p.keeper && iw > 0) {
      // Set position: knees bent, gloves ready.
      body.position.y -= 0.045 * iw;
      torso.rotation.z += -0.18 * iw;
      aL.rotation.x = lerp(aL.rotation.x, -0.5, iw);
      aL.rotation.z = lerp(aL.rotation.z, 0.9, iw);
      aR.rotation.x = lerp(aR.rotation.x, 0.5, iw);
      aR.rotation.z = lerp(aR.rotation.z, 0.9, iw);
      lL.rotation.x = 0.14 * iw;
      lL.rotation.z = lerp(lL.rotation.z, 0.12, iw);
      lR.rotation.x = -0.14 * iw;
      lR.rotation.z = lerp(lR.rotation.z, 0.12, iw);
    }
  }

  /**
   * A braking plant step (0..1): the standing leg reaching ahead, hips sinking, torso back, arms out;
   * `kickLeg` (the sim's own plant state only) also trails the kicking leg, ready to swing.
   */
  /**
   * The SKILL moves (sim/skills.ts), over their 0..1 progress (kickT): the ROULETTE's full turn with a sole on the
   * ball each half, the RAINBOW FLICK's heel kicked up behind, the STEPOVER's two legs circling the ball with the
   * hips swaying after them, the DRAG BACK's sole rolling it back under him, the ELASTICO's boot out and snapped back
   * in, LA CROQUETA's quick foot to foot hop, the NUTMEG's toe poke low through the legs, the HEEL CHOP's boot whipped
   * behind the standing leg as he turns away, the BALL ROLL's sole dragging it across him, the BURST's dropped shoulder
   * and low drive away, the SOMBRERO's toe scooping it up in front of him with a hop, the FAKE SHOT's leg drawn right
   * back and then hooked across him instead, the FLICK ON's first touch off the instep as he spins after it. The side
   * (the stick's, kickLeg) mirrors the side moves.
   */
  private skillMove(p: PoseInput, time: number, dt: number, ph: number, run: number, swing: number): void {
    const body = this.body, torso = this.torso, head = this.head;
    const aL = this.armL, aR = this.armR, lL = this.legL, lR = this.legR;
    const u = clamp(p.kickT, 0, 1);
    const kind = Math.round(p.diveDir);
    this.locomotion(p, time, dt, ph, run * 0.3, swing * 0.3);
    if (kind === SKILL_MOVE.roulette) {
      // A whole turn (the way he slips: kickLeg), low over the ball, arms out for balance.
      const e = smoothstep(0.04, 0.96, u);
      body.rotation.y = -(p.kickLeg >= 0 ? 1 : -1) * Math.PI * 2 * e;
      const a = Math.sin(clamp(u / 0.5, 0, 1) * Math.PI);
      const b = Math.sin(clamp((u - 0.5) / 0.5, 0, 1) * Math.PI);
      lR.rotation.z = 0.6 * a - 0.25 * b;
      lL.rotation.z = 0.6 * b - 0.25 * a;
      body.position.y = HIP_Y - 0.07 * Math.sin(u * Math.PI);
      torso.rotation.z = -0.18;
      aL.rotation.set(1.05, 0, 0.35);
      aR.rotation.set(-1.05, 0, 0.35);
      head.rotation.z = 0.2;
    } else if (kind === SKILL_MOVE.rainbow) {
      // Rolled up the back of the standing leg, then the heel kicks it up and over: a hop as it goes. (The heel is at the top
      // of its kick as the ball leaves it: sim/skills.ts FLICK_AT, ~0.3 of the move.)
      const roll = smoothstep(0, 0.2, u);
      const kick = Math.sin(clamp((u - 0.08) / 0.45, 0, 1) * Math.PI);
      lR.rotation.z = lerp(0.35 * roll, -2.1, kick);
      lL.rotation.z = -0.15 + 0.2 * kick;
      torso.rotation.z = -0.25 - 0.3 * kick;
      head.rotation.z = -0.35 * kick;
      body.position.y = HIP_Y + 0.12 * kick;
      aL.rotation.set(0.7 + 0.4 * kick, 0, 0.8 + 0.9 * kick);
      aR.rotation.set(-0.7 - 0.4 * kick, 0, 0.8 + 0.9 * kick);
    } else if (kind === SKILL_MOVE.stepover) {
      // Two stepovers, right then left: the leg lifts and circles out round the ball, the hips sway after it.
      const first = u < 0.5;
      const k = first ? u / 0.5 : (u - 0.5) / 0.5;
      const s = first ? 1 : -1;
      const leg = first ? lR : lL;
      const lift = Math.sin(k * Math.PI);
      leg.rotation.z = 0.75 * lift;
      leg.rotation.x = -s * 0.75 * Math.sin(k * Math.PI * 2) - s * 0.2 * lift;
      body.rotation.x = s * 0.28 * lift;
      torso.rotation.y = s * 0.35 * lift;
      body.position.y = HIP_Y - 0.06;
      aL.rotation.set(0.5 + 0.4 * lift * (first ? 0 : 1), 0, 0.25);
      aR.rotation.set(-0.5 - 0.4 * lift * (first ? 1 : 0), 0, 0.25);
    } else if (kind === SKILL_MOVE.elastico) {
      // Out with the outside of the boot, then snapped back in across the body: the hips follow it, arms flung wide.
      const s = p.kickLeg >= 0 ? 1 : -1;
      const leg = s > 0 ? lL : lR;
      const out = Math.sin(clamp(u / 0.4, 0, 1) * Math.PI * 0.5);
      const snap = smoothstep(0.35, 0.8, u);
      const sweep = lerp(-0.55 * out, 0.6, snap) * s;
      leg.rotation.z = 0.45 + 0.2 * Math.sin(u * Math.PI);
      leg.rotation.x = sweep;
      body.rotation.x = -0.6 * sweep * 0.45;
      torso.rotation.y = 0.35 * sweep;
      body.position.y = HIP_Y - 0.05;
      aL.rotation.set(0.9, 0, 0.6);
      aR.rotation.set(-0.9, 0, 0.6);
      head.rotation.z = 0.12;
    } else if (kind === SKILL_MOVE.croqueta) {
      // Foot to foot: a quick hop across, the ball tapped from one boot to the other.
      const s = p.kickLeg >= 0 ? 1 : -1;
      const a = Math.sin(clamp(u / 0.5, 0, 1) * Math.PI);
      const b = Math.sin(clamp((u - 0.45) / 0.55, 0, 1) * Math.PI);
      lR.rotation.x = s * (0.45 * a - 0.15 * b);
      lL.rotation.x = s * (0.45 * b - 0.15 * a);
      lR.rotation.z = 0.25 * a;
      lL.rotation.z = 0.25 * b;
      body.rotation.x = -s * 0.22 * Math.sin(u * Math.PI);
      body.position.y = HIP_Y + 0.06 * Math.sin(u * Math.PI);
      torso.rotation.z = -0.12;
      aL.rotation.set(1.1, 0, 0.4);
      aR.rotation.set(-1.1, 0, 0.4);
    } else if (kind === SKILL_MOVE.nutmeg) {
      // A low toe poke straight through: the boot out along the grass, the body bent over it, then off round him.
      const poke = Math.sin(clamp(u / 0.75, 0, 1) * Math.PI);
      lR.rotation.z = 1.05 * poke - 0.1;
      lL.rotation.z = -0.2 * poke;
      torso.rotation.z = -0.3 * poke;
      head.rotation.z = -0.25 * poke;
      body.position.y = HIP_Y - 0.08 * poke;
      aL.rotation.set(0.4 + 0.5 * poke, 0, -0.5 * poke);
      aR.rotation.set(-0.4 - 0.5 * poke, 0, -0.5 * poke);
    } else if (kind === SKILL_MOVE.heelchop) {
      // Planted, the boot whipped behind the standing leg, and the body swung round the other way after it.
      const s = p.kickLeg >= 0 ? 1 : -1;
      const leg = s > 0 ? lR : lL;
      const chop = Math.sin(clamp(u / 0.6, 0, 1) * Math.PI);
      leg.rotation.z = -0.85 * chop;
      leg.rotation.x = -s * 0.55 * chop;
      body.rotation.y = s * 0.9 * smoothstep(0.2, 0.95, u);
      body.position.y = HIP_Y - 0.06 * chop;
      torso.rotation.z = 0.15 * chop;
      aL.rotation.set(0.8, 0, 0.5 + 0.3 * chop);
      aR.rotation.set(-0.8, 0, 0.5 + 0.3 * chop);
    } else if (kind === SKILL_MOVE.ballroll) {
      // The sole on top of it, rolled across in front of him as he side-steps after it.
      const s = p.kickLeg >= 0 ? 1 : -1;
      const leg = s > 0 ? lL : lR;
      const roll = smoothstep(0.05, 0.85, u);
      leg.rotation.z = 0.55 * Math.sin(Math.min(1, u * 1.2) * Math.PI);
      leg.rotation.x = s * lerp(-0.25, 0.5, roll);
      body.rotation.x = -s * 0.18 * Math.sin(u * Math.PI);
      body.position.y = HIP_Y - 0.04;
      aL.rotation.set(0.7, 0, 0.45);
      aR.rotation.set(-0.7, 0, 0.45);
    } else if (kind === SKILL_MOVE.boost) {
      // A dropped shoulder and one quick step round the ball, then a low drive away: torso right over, arms pumping.
      const step = Math.sin(clamp(u / 0.4, 0, 1) * Math.PI);
      const go = smoothstep(0.3, 0.75, u);
      lR.rotation.z += 0.6 * step;
      lR.rotation.x = -0.5 * Math.sin(clamp(u / 0.4, 0, 1) * Math.PI * 2);
      body.rotation.x = 0.26 * step;
      torso.rotation.y = 0.3 * step;
      torso.rotation.z = -0.2 * step - 0.5 * go;
      head.rotation.z = 0.3 * go;
      body.position.y = HIP_Y - 0.07 * step - 0.05 * go;
      const pump = Math.sin(time * 26);
      aL.rotation.set(0.25, 0, 1.2 * go * pump + 0.3 * step);
      aR.rotation.set(-0.25, 0, -1.2 * go * pump + 0.3 * step);
    } else if (kind === SKILL_MOVE.sombrero) {
      // The toe under it and up: the boot scoops forward and high, a hop as it goes over, arms thrown up after it.
      const scoop = Math.sin(clamp(u / 0.55, 0, 1) * Math.PI);
      const hop = Math.sin(clamp((u - 0.15) / 0.7, 0, 1) * Math.PI);
      lR.rotation.z = 1.25 * scoop - 0.1;
      lL.rotation.z = -0.25 * scoop;
      torso.rotation.z = 0.22 * scoop;
      head.rotation.z = 0.3 * scoop;
      body.position.y = HIP_Y + 0.1 * hop;
      aL.rotation.set(0.6 + 0.5 * hop, 0, 0.5 + 1.1 * hop);
      aR.rotation.set(-0.6 - 0.5 * hop, 0, 0.5 + 1.1 * hop);
    } else if (kind === SKILL_MOVE.fakeshot) {
      // The whole strike but the strike: planted, the leg drawn right back, arm out; then the boot comes down on
      // top of it and hooks it across him (the side: kickLeg) and the hips go after it.
      const s = p.kickLeg >= 0 ? 1 : -1;
      const wind = Math.sin(clamp(u / 0.5, 0, 1) * Math.PI * 0.5);
      const hook = smoothstep(0.42, 0.85, u);
      lR.rotation.z = lerp(-1.25 * wind, 0.5, hook);
      lR.rotation.x = s * 0.7 * hook * (1 - smoothstep(0.85, 1, u));
      lL.rotation.z = 0.28 * wind * (1 - hook);
      torso.rotation.z = lerp(0.2 * wind, -0.15, hook);
      torso.rotation.y = lerp(-0.45 * wind, s * 0.4, hook);
      body.rotation.x = -s * 0.22 * hook;
      body.position.y = HIP_Y - 0.06 * wind;
      aL.rotation.set(lerp(1.3 * wind, 0.8, hook), 0, 0.5);
      aR.rotation.set(lerp(-0.4 * wind, -0.8, hook), 0, lerp(-0.6 * wind, 0.5, hook));
    } else if (kind === SKILL_MOVE.flickon) {
      // One touch off the instep, the body already spinning the way it went, arms out wide.
      const tap = Math.sin(clamp(u / 0.6, 0, 1) * Math.PI);
      lR.rotation.z = 0.8 * tap;
      lR.rotation.x = -0.35 * tap;
      lL.rotation.z = -0.3 * tap;
      torso.rotation.y = 0.5 * tap;
      torso.rotation.z = -0.25 * tap;
      body.position.y = HIP_Y + 0.05 * tap;
      aL.rotation.set(1.2, 0, 0.5 * tap);
      aR.rotation.set(-1.2, 0, 0.5 * tap);
    } else {
      // DRAG BACK: the sole on top of it, drawn back under him as he leans back off it.
      const pull = smoothstep(0.08, 0.72, u);
      lR.rotation.z = lerp(0.7, -0.4, pull);
      lL.rotation.z = -0.12;
      body.rotation.z = 0.16 * Math.sin(u * Math.PI);
      torso.rotation.z = 0.1;
      aL.rotation.set(0.6, 0, 0.5);
      aR.rotation.set(-0.6, 0, 0.5);
    }
  }

  private plantStep(w: number, plant: THREE.Mesh, kickLeg: THREE.Mesh | null): void {
    if (w <= 0) return;
    plant.rotation.z = lerp(plant.rotation.z, 0.42, w);
    if (kickLeg) kickLeg.rotation.z = lerp(kickLeg.rotation.z, -0.45, w * 0.7);
    this.body.position.y -= 0.04 * w;
    this.torso.rotation.z += 0.16 * w;
    this.head.rotation.z -= 0.1 * w;
    this.armL.rotation.x -= 0.35 * w;
    this.armR.rotation.x += 0.35 * w;
  }

  private iconic(st: number, p: PoseInput, time: number, dt: number, ph: number, run: number, swing: number): void {
    const body = this.body, torso = this.torso, head = this.head;
    const aL = this.armL, aR = this.armR, lL = this.legL, lR = this.legR;
    const t = p.stateT;
    const x = p.kickT;
    switch (st) {
      case CELEB.knee: {
        // Onto one knee over the first third of the slide, pitched back, the leading leg out along the grass,
        // arms flung wide; as the slide dies (progress past 1) the arms sweep up.
        const s = clamp(x * 3.5, 0, 1);
        const up = clamp((x - 1) * 2.5, 0, 1);
        body.position.y = HIP_Y - 0.2 * s;
        body.rotation.z = 0.5 * s;
        lR.rotation.z = 1.2 * s;
        lL.rotation.z = -1.35 * s;
        lL.rotation.x = 0.3 * s;
        aL.rotation.set(lerp(1.5, -0.4, up) * s, 0, lerp(0.6, 2.75, up) * s);
        aR.rotation.set(lerp(-1.5, 0.4, up) * s, 0, lerp(0.6, 2.75, up) * s);
        head.rotation.z = 0.3 * s;
        torso.rotation.z = 0.12 * s;
        break;
      }
      case CELEB.shush: {
        // The shush, big enough to read from the gantry: planted, the finger to the lips, the other arm thrown
        // straight up at the crowd (a diagonal: straight up hides behind the head) with a slow wave, the whole
        // body leaning into the lens (kickT 0..1 is the lean), the head cocked.
        this.locomotion(p, time, dt, ph, run, swing);
        const l = clamp(x, 0, 1);
        aR.rotation.set(-0.95, 0, lerp(0.6, 2.35, l));
        aL.rotation.set(lerp(1.3, -0.75 + 0.18 * Math.sin(t * 3.2), l), 0, lerp(0.5, 2.7, l));
        body.rotation.z = -0.14 * l;
        torso.rotation.z = -0.3 * l;
        head.rotation.z = -0.16 * l;
        head.rotation.x = 0.22 * l;
        break;
      }
      case CELEB.plane: {
        // Aeroplane: running with the arms out, banked into the turn (kickT -1..1, right positive).
        this.locomotion(p, time, dt, ph, run, swing);
        aL.rotation.set(1.5, 0, 0.35);
        aR.rotation.set(-1.5, 0, 0.35);
        torso.rotation.x = x * 0.6;
        torso.rotation.z = -0.25;
        head.rotation.x = -x * 0.3;
        break;
      }
      case CELEB.robot: {
        // Stiff poses snapped every 0.25 s: no cross-fade within the key, which is the point.
        const beat = Math.floor(t / 0.25);
        const R = ROBOT[((beat % ROBOT.length) + ROBOT.length) % ROBOT.length];
        aL.rotation.set(R[0], 0, R[1]);
        aR.rotation.set(R[2], 0, R[3]);
        body.rotation.y = R[4];
        head.rotation.x = R[5];
        lL.rotation.x = R[6];
        lR.rotation.x = R[7];
        torso.rotation.z = R[8];
        torso.rotation.x = R[9];
        break;
      }
      case CELEB.flip: {
        // Backflip: a full turn backwards about the hips over the jump (kickT 0..1), eased so the tuck at the
        // top is the fast part; the arms swing up on take-off and hug the knees in the tuck.
        const u = clamp(x, 0, 1);
        const tuck = Math.sin(Math.PI * u);
        body.rotation.z = Math.PI * 2 * (0.5 - 0.5 * Math.cos(Math.PI * u));
        lL.rotation.z = lR.rotation.z = 1.6 * tuck;
        torso.rotation.z = -0.55 * tuck;
        head.rotation.z = -0.3 * tuck;
        const armZ = lerp(2.7, 1.3, tuck);
        aL.rotation.set(-0.2 * (1 - tuck), 0, armZ);
        aR.rotation.set(0.2 * (1 - tuck), 0, armZ);
        break;
      }
      case CELEB.crouch: {
        // A deep crouch (kickT 0 deep .. 1 standing): the wind-up before the flip and the stuck landing.
        const c = 1 - clamp(x, 0, 1);
        body.position.y = HIP_Y - 0.2 * c;
        lL.rotation.set(0.3 * c, 0, 0.4 * c);
        lR.rotation.set(-0.3 * c, 0, -0.3 * c);
        torso.rotation.z = -0.5 * c;
        head.rotation.z = 0.35 * c;
        aL.rotation.set(0.9 * c, 0, -0.9 * c);
        aR.rotation.set(-0.9 * c, 0, -0.9 * c);
        break;
      }
      case CELEB.flat: {
        // Flat on his back (kickT 0..1 is the drop), arms spread past his head, waiting for the pile.
        const d = clamp(x, 0, 1);
        body.rotation.z = 1.55 * d;
        body.position.y = HIP_Y - (HIP_Y - 0.16) * d;
        aL.rotation.set(-0.7 * d, 0, 2.5 * d);
        aR.rotation.set(0.7 * d, 0, 2.5 * d);
        lL.rotation.set(0.25 * d, 0, 0.15 * d);
        lR.rotation.set(-0.25 * d, 0, 0);
        head.rotation.z = -0.2 * d;
        break;
      }
      case CELEB.dive: {
        // Superman onto the pile: laid out face down (kickT 0..1 is the leap), arms reaching, head up.
        const d = clamp(x, 0, 1);
        body.rotation.z = lerp(-0.6, -1.5, d);
        body.position.y = lerp(HIP_Y - 0.05, 0.2, d);
        aL.rotation.set(-0.15, 0, lerp(2.6, 1.7, d));
        aR.rotation.set(0.15, 0, lerp(2.6, 1.7, d));
        lL.rotation.z = -0.25 * d + Math.sin(time * 6) * 0.1 * d;
        lR.rotation.z = -0.1 * d;
        head.rotation.z = 0.4 * d;
        torso.rotation.z = 0.1 * d;
        break;
      }
      case CELEB.walkTalk: {
        // Still walking: lively conversation, a wave to the stand, or the captain's palms-down calming gesture.
        this.locomotion(p, time, dt, ph, run, swing);
        const beat = Math.sin(t * 4.2 + p.runPhase * 4);
        const calm = x < 0;
        aL.rotation.set(calm ? -0.3 : -0.6, calm ? -0.2 : -0.35, calm ? 0.85 : 1.0 + beat * 0.23);
        aR.rotation.set(calm ? 0.3 : 0.25, calm ? 0.2 : 0.15, calm ? 0.85 : 0.55 + Math.max(0, beat) * (0.5 + x * 0.5));
        torso.rotation.y = Math.sin(t * 2.1) * 0.13;
        head.rotation.x = Math.sin(t * 2.8) * 0.11;
        head.rotation.z = -0.08 + beat * 0.06;
        break;
      }
      case CELEB.argue: {
        // Open hands, alternating points at the pitch and a disbelieving head shake. No contact or fighting.
        this.locomotion(p, time, dt, ph, run, swing);
        const beat = Math.sin(t * 5.3 + p.runPhase * 2);
        const anger = clamp(x, 0, 1);
        aL.rotation.set(-0.7 * anger, -0.35, 0.75 + Math.max(0, beat) * 0.7 * anger);
        aR.rotation.set(0.65 * anger, 0.35, 0.7 + Math.max(0, -beat) * 0.85 * anger);
        torso.rotation.z = -0.12 * anger;
        torso.rotation.y = beat * 0.13 * anger;
        head.rotation.x = Math.sin(t * 6.4) * 0.13 * anger;
        head.rotation.z = -0.15 * anger;
        break;
      }
      case CELEB.award:
      case CELEB.modestAward: {
        this.locomotion(p, time, dt, ph, run, swing);
        const modest = st === CELEB.modestAward;
        const receive = smoothstep(0.15, 0.4, x);
        const lift = smoothstep(0.45, 0.72, x) * (modest ? 0.25 : 1);
        aL.rotation.set(-0.12, -0.26, 0.7 + receive * 0.7 + lift * 0.95);
        aR.rotation.set(0.12, 0.26, 0.7 + receive * 0.7 + lift * 0.95);
        torso.rotation.z = -lift * 0.06;
        head.rotation.z = modest ? -0.14 : 0.08 * lift;
        body.position.y += Math.sin(t * 3.5) * 0.012;
        break;
      }
      case CELEB.ouch: {
        // A theatrical shin clutch and roll, followed by a quick recovery once the referee has shown yellow.
        const roll = 1 - smoothstep(0.58, 0.92, x);
        const wobble = Math.sin(t * 9) * 0.12 * roll;
        body.position.y = HIP_Y - (HIP_Y - 0.21) * roll;
        body.rotation.z = 1.05 * roll;
        body.rotation.x = wobble;
        torso.rotation.z = -0.35 * roll;
        lL.rotation.set(0.16 * roll, 0, 1.05 * roll);
        lR.rotation.set(-0.1 * roll, 0, 0.55 * roll);
        aL.rotation.set(-0.25, -0.2, 1.0 + roll * 0.5);
        aR.rotation.set(0.25, 0.2, 0.9 + roll * 0.55);
        head.rotation.z = -0.23 * roll;
        head.rotation.x = wobble * 0.5;
        break;
      }
      case CELEB.clap:
      default: {
        // Applause from the ones hanging back: hands meeting in front (a yaw brings them together), a bob.
        this.locomotion(p, time, dt, ph, run, swing);
        const c = 0.5 + 0.5 * Math.sin(t * 16 + p.runPhase * 5);
        aL.rotation.set(0, -0.25 - 0.5 * c, 1.4);
        aR.rotation.set(0, 0.25 + 0.5 * c, 1.4);
        body.position.y -= 0.02 * c;
        head.rotation.z = 0.06;
        break;
      }
    }
  }

  /**
   * Where headgear sits (his head: add a mesh made by render/looks.ts headgearGeometry to it). render/matchView.ts
   * moves the side's roaming headgear on to whoever is controlled.
   */
  get headAnchor(): THREE.Object3D {
    return this.head;
  }

  /**
   * His posable parts, for a staged side show that poses him itself and never calls pose() (render/sideStage.ts: the
   * commentators at their desk, a fan in his seat). Ask once and keep it: a new object each time.
   */
  get rig(): FootballerRig {
    return { body: this.body, torso: this.torso, head: this.head, armL: this.armL, armR: this.armR, legL: this.legL, legR: this.legR };
  }

  /**
   * He wears his own headgear look (the captain), or a squad skin with a head of its own: a roaming copy would only
   * double the one and sink into the other.
   */
  get hasHeadgear(): boolean {
    return this.headgear !== null || this.squadSkin !== null;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.fadeMat?.dispose();
    this.tintMat?.dispose();
    for (const f of this.fused) f.mesh.geometry.dispose();
    this.fused = [];
    // (Once only: his parts are no longer worn by him, and the cache may free the oldest nobody wears.)
    if (this.worn) {
      for (const g of this.worn) geoWorn.set(g, Math.max(0, (geoWorn.get(g) ?? 1) - 1));
      this.worn = null;
      trimGeoCache();
    }
  }
}

/**
 * Ball skins (progression unlocks and SHOP looks; SessionOptions.ballSkin). Each is painted cell by cell on a
 * voxel sphere, so a look can be a pattern (the classic pentagons, beach ball gores, an eight ball's number) or
 * a shape (ice spikes, a cut gem, a planet's ring, a melon's stalk). 'classic' is the white ball with dark
 * pentagons. Ids are saved and owned: add new ones at the end, never rename or remove one (core/save.ts
 * BALL_SKIN_IDS lists the same ids).
 */
export const BALL_SKINS = [
  'classic', 'retro', 'blaze', 'ice', 'neon', 'gold', 'diamond', 'beach', 'melon', 'hoops', 'eight', 'moon', 'disco', 'planet', 'winter',
  // Club Pass awards (meta/passAwards.ts; core/save.ts AWARD_BALL_IDS).
  'puffer', 'ladybird', 'yarn', 'peppermint', 'robo', 'monster',
  // The shop's own (core/save.ts SHOP_BALL_IDS).
  'dinoegg', 'pearl', 'donut',
] as const;
export type BallSkin = (typeof BALL_SKINS)[number];

/** The 12 pentagon centres of a football (icosahedron vertices, unit length). */
const ICO: readonly (readonly [number, number, number])[] = (() => {
  const phi = (1 + Math.sqrt(5)) / 2;
  return [
    [-1, phi, 0], [1, phi, 0], [-1, -phi, 0], [1, -phi, 0],
    [0, -1, phi], [0, 1, phi], [0, -1, -phi], [0, 1, -phi],
    [phi, 0, -1], [phi, 0, 1], [-phi, 0, -1], [-phi, 0, 1],
  ].map(([x, y, z]) => {
    const l = Math.hypot(x, y, z);
    return [x / l, y / l, z / l] as const;
  });
})();

/** The closest and second-closest pentagon centres' dot products with unit direction (ux, uy, uz). */
function icoDots(ux: number, uy: number, uz: number): [number, number] {
  let a = -2, b = -2;
  for (const v of ICO) {
    const d = ux * v[0] + uy * v[1] + uz * v[2];
    if (d > a) {
      b = a;
      a = d;
    } else if (d > b) b = d;
  }
  return [a, b];
}

/** A cheap, fixed hash of a cell (0..1): speckle, tiles, sparkle. */
const cellHash = (x: number, y: number, z: number): number => {
  const h = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return h - Math.floor(h);
};

interface BallLook {
  /** Cells across the ball itself (8: the chunky classic). */
  n: number;
  /** Extra cells of grid all round (for spikes, a stalk, a ring). */
  pad: number;
  /**
   * The colour of cell (x, y, z) (integers from the grid centre), at unit direction (ux, uy, uz) and `d` cells
   * out, on a ball `r` cells in radius: null leaves it empty. Cells past the ball's surface are asked too.
   */
  paint: (ux: number, uy: number, uz: number, d: number, r: number, x: number, y: number, z: number) => number | null;
}

/** Only the ball itself (nothing outside its surface). */
const sphere = (fn: BallLook['paint']): BallLook['paint'] => (ux, uy, uz, d, r, x, y, z) => (d > r - 0.05 ? null : fn(ux, uy, uz, d, r, x, y, z));

/** The football: `base` with pentagon patches of `patch` (dot threshold `size`: lower = bigger patches). */
const panels = (base: number, patch: number, size: number): BallLook['paint'] =>
  sphere((ux, uy, uz) => (icoDots(ux, uy, uz)[0] > size ? patch : base));

/** Unit directions (a few dozen, spread round the ball) for the pass award balls' spines, spots and windings. */
const unitDirs = (list: readonly (readonly [number, number, number])[]): readonly (readonly [number, number, number])[] =>
  list.map(([a, b, c]) => {
    const l = Math.hypot(a, b, c);
    return [a / l, b / l, c / l] as const;
  });
const PUFF_SPINES = unitDirs([
  [0, 1, 0], [0, -1, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [-1, 1, 1], [-1, 1, -1], [-1, -1, 1], [-1, -1, -1], [0.3, 1, 1], [0.3, 1, -1],
  [0.3, -1, 1], [0.3, -1, -1], [-1, 0.2, 0.9], [-1, 0.2, -0.9], [-0.5, 1, 0], [-0.5, -1, 0], [0.4, 0.2, 1], [0.4, 0.2, -1], [-0.3, 0.6, 1.2],
]);
const LADY_SPOTS = unitDirs([[0.1, 0.8, 0.55], [0.1, 0.8, -0.55], [-0.55, 0.55, 0.5], [-0.55, 0.55, -0.5], [-0.9, 0.3, 0.25], [-0.9, 0.3, -0.25], [0.3, 0.1, 0.95], [0.3, 0.1, -0.95]]);
const YARN_PATCH = unitDirs([[1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 1], [-1, 1, 1], [1, -1, 1]]);
const YARN_WIND = unitDirs([[0, 1, 0.3], [0.3, 0, 1], [1, 0.3, 0], [1, -1, 0], [1, 0, 1], [0, 1, 1]]);
const EGG_SPOTS = unitDirs([
  [0.5, 0.8, 0.5], [0.3, 0.85, -0.6], [-0.4, 0.95, 0.1], [-0.7, 0.45, 0.65], [-0.8, 0.4, -0.55], [0.15, 0.4, 0.95], [0, 0.35, -1], [-1, 0.1, 0.05],
  [0.6, -0.65, 0.6], [0.55, -0.75, -0.5], [-0.2, -0.6, 0.85], [-0.3, -0.55, -0.85], [-0.75, -0.65, 0.1], [0.1, -1, 0.05],
]);
/** The yarn's loose end (cell centres in the 14-cell grid: half steps from its middle). */
const YARN_END: ReadonlySet<string> = new Set(['4.5,-2.5,0.5', '5.5,-2.5,0.5', '5.5,-3.5,0.5', '6.5,-3.5,0.5', '6.5,-4.5,0.5', '6.5,-5.5,0.5', '5.5,-6.5,0.5']);

export const BALL_LOOK: { readonly [k in BallSkin]: BallLook } = {
  classic: { n: 8, pad: 0, paint: panels(0xfbfbf6, 0x26262e, 0.9) },
  // Retro: an old brown leather ball, panels stitched in threes, and its laces.
  retro: {
    n: 10, pad: 0, paint: sphere((ux, uy, uz, _d, _r, x, y, z) => {
      const ax = Math.abs(ux), ay = Math.abs(uy), az = Math.abs(uz);
      const m = Math.max(ax, ay, az);
      // The face this cell is on, and the two coordinates across it (turned face to face, like the real thing).
      const p = m === ax ? uy : m === ay ? uz : ux;
      const q = m === ax ? uz : m === ay ? ux : uy;
      if (m === ay && uy > 0 && Math.abs(ux) < 0.12 && Math.abs(uz) < 0.42) return (Math.round(z) & 1) === 0 ? 0xf4e1c6 : 0x4a2a16;
      const edge = m - Math.max(Math.abs(p), Math.abs(q)) < 0.1;
      const seam = Math.abs(Math.abs(p) / m - 0.36) < 0.1;
      if (edge || seam) return 0x4a2a16;
      return cellHash(x, y, z) < 0.25 ? 0x9a6234 : 0xb87a44;
    }),
  },
  // Magma: dark cooled rock, lava glowing through the cracks between the plates.
  blaze: {
    n: 10, pad: 0, paint: sphere((ux, uy, uz, _d, _r, x, y, z) => {
      const [a, b] = icoDots(ux, uy, uz);
      const gap = a - b;
      if (gap < 0.035) return 0xffd23a;
      if (gap < 0.09) return 0xff7a1a;
      return cellHash(x, y, z) < 0.3 ? 0x4a3430 : 0x2e2220;
    }),
  },
  // Frozen: frosted ice with icicle spikes standing out of it.
  ice: {
    n: 8, pad: 1, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d <= r - 0.05) {
        const frost = Math.sin(uy * 7 + ux * 3) > 0.55;
        return frost ? 0xa8e4ff : cellHash(x, y, z) < 0.25 ? 0xffffff : 0xdff4ff;
      }
      if (d > r + 1.3) return null;
      return icoDots(ux, uy, uz)[0] > 0.965 ? 0xeaf8ff : null;
    },
  },
  // Neon: a black ball with glowing green grid lines, like a light cycle.
  neon: {
    n: 10, pad: 0, paint: sphere((ux, uy, uz) => {
      const lon = Math.atan2(uz, ux);
      const seg = (lon / (Math.PI / 3)) % 1;
      const onLon = Math.abs(seg) < 0.12 || Math.abs(seg) > 0.88;
      const onLat = Math.abs(uy) < 0.11 || Math.abs(Math.abs(uy) - 0.62) < 0.1;
      return onLon || onLat ? 0x4bff6a : 0x15181e;
    }),
  },
  // Gold: polished, a bright highlight and engraved panels.
  gold: {
    n: 8, pad: 0, paint: sphere((ux, uy, uz) => {
      const lit = (-ux + uy + uz) / Math.sqrt(3);
      if (lit > 0.8) return 0xfff0b0;
      if (icoDots(ux, uy, uz)[0] > 0.92) return 0xd99a1e;
      return lit < -0.45 ? 0xe0a82a : 0xffc23a;
    }),
  },
  // Diamond: a cut gem, facets in white and ice blue (the ball's corners cut flat).
  diamond: {
    n: 8, pad: 0, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d > r - 0.05) return null;
      const cut = (Math.abs(x) + Math.abs(y) + Math.abs(z)) / r;
      if (cut > 1.32) return null;
      if (cellHash(x, y, z) < 0.12) return 0xffffff;
      return [0xeafcff, 0xb8ecff, 0x7fdcff][((ux > 0 ? 1 : 0) + (uy > 0 ? 1 : 0) + (uz > 0 ? 1 : 0)) % 3];
    },
  },
  // Beach ball: six gores pole to pole, white caps.
  beach: {
    n: 10, pad: 0, paint: sphere((ux, uy, uz) => {
      if (Math.abs(uy) > 0.86) return Math.abs(uy) > 0.97 ? 0xec4a3e : 0xfbfbf4;
      const seg = Math.floor(((Math.atan2(uz, ux) + Math.PI) / (Math.PI * 2)) * 6) % 6;
      return [0xec4a3e, 0xfbfbf4, 0x2f7be8, 0xfbfbf4, 0xffd23a, 0xfbfbf4][seg];
    }),
  },
  // Watermelon: wavy dark stripes on pale green, and a stalk.
  melon: {
    n: 10, pad: 1, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d > r - 0.05) return d <= r + 1.2 && uy > 0.9 && Math.abs(x) < 1 && Math.abs(z) < 1 ? 0x6a4a2e : null;
      const lon = Math.atan2(uz, ux);
      if (Math.sin(lon * 8 + Math.sin(uy * 6) * 0.9) > 0.3) return 0x1f6b2a;
      return cellHash(x, y, z) < 0.2 ? 0x8fdb6a : 0x6fcf4a;
    },
  },
  // Hoops: a basketball, pebbled orange with black seams.
  hoops: {
    n: 10, pad: 0, paint: sphere((ux, uy, uz, _d, _r, x, y, z) => {
      if (Math.abs(uy) < 0.09 || Math.abs(uz) < 0.09 || Math.abs(Math.abs(ux) - 0.72) < 0.07) return 0x26262e;
      return cellHash(x, y, z) < 0.3 ? 0xd8641a : 0xe8742a;
    }),
  },
  // Eight ball: black and glossy, a white spot with the 8 on it.
  eight: {
    n: 12, pad: 0, paint: sphere((ux, uy, uz) => {
      if (ux > 0.7) {
        const gx = Math.round(uz / 0.14) + 1;
        const gy = 2 - Math.round(uy / 0.12);
        const glyph = ['###', '#.#', '###', '#.#', '###'];
        if (gx >= 0 && gx <= 2 && gy >= 0 && gy <= 4 && glyph[gy][gx] === '#') return 0x15151a;
        return 0xfbfbf4;
      }
      return (-ux + uy + uz) / Math.sqrt(3) > 0.82 ? 0x5a5a66 : 0x15151a;
    }),
  },
  // Moon: grey with dark seas and craters dented into it.
  moon: {
    n: 10, pad: 0, paint: (ux, uy, uz, d, r) => {
      if (d > r - 0.05) return null;
      const craters: readonly (readonly [number, number, number])[] = [[0.6, 0.6, 0.53], [-0.7, 0.2, 0.68], [0.1, -0.8, 0.59], [-0.2, 0.5, -0.84], [0.8, -0.3, -0.5]];
      for (const [cx, cy, cz] of craters) {
        const dot = ux * cx + uy * cy + uz * cz;
        if (dot > 0.95 && d > r - 1.1) return null;
        if (dot > 0.95) return 0x8a8e96;
        if (dot > 0.9) return 0xdfe3e8;
      }
      return Math.sin(ux * 5) * Math.sin(uz * 4 + uy * 2) > 0.35 ? 0x9a9ea6 : 0xc2c6cc;
    },
  },
  // Disco: mirror tiles catching the floodlights, the odd pink or cyan glint.
  disco: {
    n: 10, pad: 0, paint: sphere((_ux, _uy, _uz, _d, _r, x, y, z) => {
      const h = cellHash(x, y, z);
      if (h < 0.05) return 0xff7ad9;
      if (h < 0.1) return 0x5cc8f5;
      return [0xffffff, 0xd8dee8, 0xaab3c2, 0x8a93a3][Math.floor(h * 40) % 4];
    }),
  },
  // Planet: oceans, continents and ice caps, with a tilted ring round it.
  planet: {
    n: 8, pad: 3, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d <= r - 0.05) {
        if (Math.abs(uy) > 0.8) return 0xfbfbf4;
        const land = Math.sin(ux * 4.2 + uy * 2) + Math.sin(uz * 3.6 - ux * 1.7) > 0.6;
        return land ? (cellHash(x, y, z) < 0.3 ? 0x7ae05a : 0x3cc15a) : 0x2f7be8;
      }
      // The ring: a band of cells round a tilted plane, clear of the ball.
      const nx = 0.32, ny = 0.93, nz = 0.18;
      const off = x * nx + y * ny + z * nz;
      if (d < r + 0.9 || d > r + 2.8 || Math.abs(off) > 0.5) return null;
      return d < r + 1.8 ? 0xe8c890 : 0xc9a46a;
    },
  },
  // Winter (the WINTER CUP prize, meta/winterCup.ts; never on the ladder or sold): snow white with icy blue patches, and
  // a deep ice snowflake front and back, six arms and a heart, read off the tangent plane of each face.
  winter: {
    n: 12, pad: 0, paint: sphere((ux, uy, uz, _d, _r, x, y, z) => {
      const f = Math.abs(uz);
      if (f > 0.7) {
        const p = ux / f, q = uy / f;
        const rr = Math.hypot(p, q);
        if (rr < 0.14) return 0x2f8fd6;
        if (rr < 0.98) {
          const a = Math.atan2(q, p);
          const da = a - Math.round(a / (Math.PI / 3)) * (Math.PI / 3);
          const off = Math.abs(Math.sin(da)) * rr;
          if (off < 0.09) return 0x2f8fd6;
          // A twig either side of each arm, two thirds of the way out.
          if (rr > 0.5 && rr < 0.78 && off < 0.25 && Math.abs(off - (rr - 0.5)) < 0.09) return 0x2f8fd6;
        }
        return 0xfbfbf6;
      }
      if (icoDots(ux, uy, uz)[0] > 0.9) return 0x8fd8f7;
      return cellHash(x, y, z) < 0.1 ? 0xe6f6ff : 0xfbfbf6;
    }),
  },
  // ---- Club Pass awards (meta/passAwards.ts): earned only on the 30-day pass.
  // Puffer fish: a round yellow puffer, spines all over, big eyes and a little pout, fins at its sides.
  puffer: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r, x, y, z) => {
      const eye = Math.max(ux * 0.72 + uy * 0.4 + uz * 0.56, ux * 0.72 + uy * 0.4 - uz * 0.56);
      if (d <= r - 0.05) {
        if (eye > 0.975) return 0x15151a;
        if (eye > 0.92) return 0xfbfbf4;
        if (ux * 0.95 - uy * 0.31 > 0.97) return 0xff7a4a;
        if (uy < -0.45) return 0xfff4d6;
        return cellHash(x, y, z) < 0.14 ? 0xe09a1a : 0xffd23a;
      }
      // Fins (flat, either side) and the spines (short, pale, off the face and the eyes).
      if (Math.abs(uz) > 0.9 && Math.abs(y) < 1 && d <= r + 1.6 && x < 1) return 0xff9a3a;
      if (d > r + 1.25 || eye > 0.8 || ux > 0.85) return null;
      return PUFF_SPINES.some(([a, b, c]) => ux * a + uy * b + uz * c > 0.985) ? (d > r + 0.6 ? 0xfffaf0 : 0xf0c860) : null;
    },
  },
  // Ladybird: a glossy red shell with black spots and the split down its back, a black head with white eyes and two
  // feelers sticking up.
  ladybird: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d <= r - 0.05) {
        if (ux > 0.6) {
          const eye = Math.max(ux * 0.8 + uy * 0.35 + uz * 0.48, ux * 0.8 + uy * 0.35 - uz * 0.48);
          return eye > 0.975 ? 0xfbfbf4 : 0x1c1c22;
        }
        if (Math.abs(uz) < 0.1 && uy > -0.2) return 0x1c1c22;
        if (LADY_SPOTS.some(([a, b, c]) => ux * a + uy * b + uz * c > 0.94)) return 0x1c1c22;
        if (uy < -0.55) return 0x26262e;
        return (-ux + uy + uz) / Math.sqrt(3) > 0.82 ? 0xff7a6a : cellHash(x, y, z) < 0.12 ? 0xc81a14 : 0xe8241a;
      }
      // The feelers: two thin black stalks up and forward off the head, a blob at each tip.
      if (d > r + 2) return null;
      return Math.max(ux * 0.62 + uy * 0.74 + uz * 0.26, ux * 0.62 + uy * 0.74 - uz * 0.26) > 0.992 ? 0x1c1c22 : null;
    },
  },
  // Ball of yarn: patches of strands wound every which way in bright pink wool, a loose end trailing off it.
  yarn: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d <= r - 0.05) {
        // The strand direction is whichever winding is on top here; the grooves between strands run along it.
        let k = 0;
        let best = -2;
        for (let i = 0; i < YARN_PATCH.length; i++) {
          const [a, b, c] = YARN_PATCH[i];
          const t = Math.abs(ux * a + uy * b + uz * c);
          if (t > best) {
            best = t;
            k = i;
          }
        }
        const [a, b, c] = YARN_WIND[k];
        const groove = Math.abs(Math.sin((ux * a + uy * b + uz * c) * 11)) < 0.34;
        return groove ? 0xc83c86 : cellHash(x, y, z) < 0.15 ? 0xff8ac4 : 0xff5ca8;
      }
      // The loose end: a strand off the side, curling down.
      return YARN_END.has(`${x},${y},${z}`) ? 0xff5ca8 : null;
    },
  },
  // Peppermint: a red and white swirl winding round from pole to pole, wrapped in clear twists at both ends.
  peppermint: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d <= r - 0.05) {
        if (Math.abs(uy) > 0.9) return 0xfbfbf4;
        const sw = Math.sin(Math.atan2(uz, ux) * 3 + uy * 5.5);
        return sw > 0.25 ? 0xe8241a : sw > 0 ? 0xffb8b8 : 0xfbfbf4;
      }
      // The wrapper's twists: a short neck then a frilly fan, top and bottom.
      const ay = Math.abs(y);
      const rr = Math.hypot(x, z);
      if (ay < r - 0.2 || ay > r + 2.1) return null;
      if (ay < r + 0.9) return rr < 0.8 ? 0xe6f2ff : null;
      return rr < 1.9 && (Math.round(x * 2 + z * 3) & 1) === 0 ? 0xd6ecff : rr < 1.9 ? 0xf6fbff : null;
    },
  },
  // Robo ball: steel panels with dark seams and rivets, one big glowing eye, and an antenna with a red tip.
  robo: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r, x, y, z) => {
      if (d <= r - 0.05) {
        if (ux > 0.88) return ux > 0.95 ? 0x3cf7ff : 0x15181e;
        const ax = Math.abs(ux), ay = Math.abs(uy), az = Math.abs(uz);
        const m = Math.max(ax, ay, az);
        const p = m === ax ? ay : ax, q = m === az ? ay : az;
        if (m - Math.max(p, q) < 0.08) return 0x5a6270;
        if (Math.abs(p - 0.5) < 0.07 && Math.abs(q - 0.5) < 0.07) return 0x3a414c;
        return m === ay ? 0xd6dde6 : (-ux + uy + uz) / Math.sqrt(3) > 0.7 ? 0xe6ecf2 : 0xb8c0cc;
      }
      // The antenna, straight up, a red tip on top.
      if (Math.abs(x) > 0.6 || Math.abs(z) > 0.6 || y < 0) return null;
      return y > r + 1.2 ? 0xff3c2a : y > r - 0.4 ? 0x8a93a3 : null;
    },
  },
  // Fuzzy monster: shaggy purple fur, two big googly eyes, a wide grin with two teeth and little horns.
  monster: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r, x, y, z) => {
      const eye = Math.max(ux * 0.78 + uy * 0.45 + uz * 0.43, ux * 0.78 + uy * 0.45 - uz * 0.43);
      if (d <= r - 0.05) {
        if (eye > 0.975) return 0x15151a;
        if (eye > 0.91) return 0xfbfbf4;
        // The grin: a band under the eyes across the front, two teeth hanging from its top.
        if (ux > 0.7 && uy < -0.08 && uy > -0.42 && Math.abs(uz) < 0.5) return uy > -0.2 && Math.abs(Math.abs(uz) - 0.16) < 0.09 ? 0xfbfbf4 : 0x3a1030;
        return cellHash(x, y, z) < 0.25 ? 0x6a3cd6 : 0x8a5cf6;
      }
      // Horns, then tufts of fur sticking out all over (never over the face).
      if (Math.max(uy * 0.9 + uz * 0.44, uy * 0.9 - uz * 0.44) > 0.985 && d <= r + 1.9) return d > r + 1.1 ? 0xfff0b0 : 0xffd23a;
      if (d > r + 0.95 || ux > 0.55) return null;
      return cellHash(x, y, z) > 0.52 ? (cellHash(z, x, y) < 0.4 ? 0x6a3cd6 : 0xa47cff) : null;
    },
  },
  // ---- The shop's own (core/save.ts SHOP_BALL_IDS), one in each of the big sets.
  // Dino egg: a cream egg with brown spots, taller at the top than a ball. A jagged crack runs right round it and gapes
  // open at the front, and a baby dinosaur is peeking out: two big eyes, and its snout over the edge of the shell.
  dinoegg: {
    n: 12, pad: 2, paint: (ux, uy, uz, _d, r, x, y, z) => {
      const slim = 1 + Math.max(0, y) * 0.02;
      const e = Math.hypot(x * slim, y > 0 ? y / 1.25 : y, z * slim);
      const lon = Math.atan2(z, x);
      const az = Math.abs(z);
      // The snout, right out over the shell, a nostril either side.
      if (x > 3 && az < 2 && y > -2 && y < 0 && e < r + 1.1) return y > -1 && az > 1 && e > r - 0.3 ? 0x1f5a2c : 0x8be070;
      // The crack: both its edges are the same zigzag, a cell apart round the back and five at the front.
      const gape = Math.max(0, Math.cos(lon)) ** 2.4;
      const zig = [-1, 0, 1, 0][((Math.round(lon * 6.4) % 4) + 4) % 4];
      const lo = -1.4 + zig * (gape > 0.4 ? 0.6 : 1);
      const hi = Math.max(-0.4 + zig + 4.4 * gape, x > 0 && az < 3 ? 2.6 : -9);
      if (y > lo && y < hi) {
        if (gape < 0.12) return e > r - 0.05 ? null : 0x4a2a16;
        if (e > r - 0.75) return null;
        // His face: green in the dark of the shell, black eyes with a glint.
        if (az > 4 || y > 2 || x < 2) return 0x3a2012;
        if (az > 1 && az < 3 && y > 0) return y > 1 && (z < -2 || (z > 0 && z < 2)) ? 0xffffff : 0x15151a;
        return 0x5cc452;
      }
      if (e > r - 0.05) return null;
      return EGG_SPOTS.some(([a, b, c]) => ux * a + uy * b + uz * c > 0.972) ? 0xb98550 : 0xfff2d8;
    },
  },
  // Pearl: a big pearl, pink sliding into lilac into aqua with a bright shine on it, sat in a coral scallop shell that
  // stands up behind it: ribs fanning out from the hinge underneath to a pale, wavy lip.
  pearl: {
    n: 10, pad: 2, paint: (ux, uy, uz, d, r) => {
      if (d <= r - 0.05) {
        // Rings of colour round the shine, the way a pearl shows them.
        const t = ux * 0.5 + uy * 0.7 + uz * 0.51;
        return t > 0.92 ? 0xffffff : t > 0.5 ? 0xf6f0fc : t > 0.05 ? 0xfadbea : t > -0.4 ? 0xded6fa : 0xc2ecec;
      }
      const rib = Math.cos(Math.atan2(uz, ux) * 8);
      const lip = -0.02 - 0.64 * ux + 0.1 * rib;
      if (uy > lip || d > r + (rib > -0.2 ? 1.5 : 0.95)) return null;
      return uy > lip - 0.19 ? 0xffe8dc : rib > -0.2 ? 0xff9080 : 0xd9545a;
    },
  },
  // Donut: a fat ring, the hole right through it from side to side (so it rolls like a wheel, the hole to the camera),
  // golden dough round the outside and pink icing dripping over both faces, covered in sprinkles.
  donut: {
    n: 12, pad: 0, paint: (_ux, _uy, _uz, _d, _r, x, y, z) => {
      const rho = Math.hypot(x, y);
      const iced = Math.abs(z) > 1.35 + 0.8 * Math.sin(Math.atan2(y, x) * 7 + (z > 0 ? 0 : 1.6));
      if (((rho - 4.1) / (iced ? 1.98 : 1.9)) ** 2 + (z / (iced ? 3.4 : 2.9)) ** 2 > 1) return null;
      const h = cellHash(x, y, z);
      if (!iced) return h < 0.2 ? 0xc47a30 : 0xe6a04a;
      return h < 0.17 ? [0xffe14a, 0xffffff, 0x6ff0d4, 0xa070ff][Math.floor(h * 200) % 4] : 0xff6eb4;
    },
  },
};

/** A known skin id (anything else, undefined included, is the classic ball). */
export function ballSkinOf(id: string | undefined): BallSkin {
  return (BALL_SKINS as readonly string[]).includes(id ?? '') ? (id as BallSkin) : 'classic';
}
const ballGeoCache = new Map<string, THREE.BufferGeometry>();

/** Voxel ball (`radius` m: the ball itself, whatever sticks out of it) in a skin's look; cached per radius and skin. */
export function buildBallGeometry(radius: number, skin: BallSkin = 'classic'): THREE.BufferGeometry {
  const key = `${radius}:${skin}`;
  const cached = ballGeoCache.get(key);
  if (cached) return cached;
  const look = BALL_LOOK[skin] ?? BALL_LOOK.classic;
  const n = look.n;
  const N = n + look.pad * 2;
  const g = new VoxelGrid(N, N, N);
  const c = (N - 1) / 2;
  const r = n / 2;
  for (let x = 0; x < N; x++)
    for (let y = 0; y < N; y++)
      for (let z = 0; z < N; z++) {
        const dx = x - c, dy = y - c, dz = z - c;
        const d = Math.hypot(dx, dy, dz);
        const l = d || 1;
        const col = look.paint(dx / l, dy / l, dz / l, d, r, dx, dy, dz);
        if (col !== null) g.set(x, y, z, col);
      }
  const s = (radius * 2) / n;
  const geo = meshVoxels(g, { scale: s, pivot: [N / 2, N / 2, N / 2], faceTint: true });
  ballGeoCache.set(key, geo);
  return geo;
}
