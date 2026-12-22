import * as THREE from 'three';
import { GoalNet } from './goalNet';
import { snowyWeather, type WeatherKind } from '../sim/weather';
import { clamp, smoothstep } from '../core/math';
import { Rng } from '../core/rng';
import { LOGO_ROWS, MARK_ROWS, drawRows } from '../core/calynxArt';
import {
  BOX_DEPTH, BOX_W, CENTER_R, GOAL_DEPTH, GOAL_H, GOAL_W, HALF_L, HALF_W, PEN_SPOT, SIX_DEPTH, SIX_W,
} from '../sim/constants';
import {
  CONCRETE, CONCRETE_DARK, GRASS_A, GRASS_B, GRASS_OUT_A, GRASS_OUT_B, HAIR, LEAF_A, LEAF_B, LEAF_C, LINE,
  ROAD, SAND, SKIN, STEEL, TRUNK, WATER, cssHex, mix, shade,
} from './palette';
import { BoxBuilder, voxelMaterial } from './voxel';
import { buildPitchsideCrew } from './pitchsideCrew';
import { drawWithPixelFont, pxFont } from './pixelFont';
import { stripeSafeSecond } from '../core/noStripeClash';
import {
  CROWD_DENSITY, CROWD_MAX, CROWD_NEAR, CROWD_NEAR_R, FAN_HEADS, FAN_POSE, FAN_SEAT_PITCH, cardColor, crowdFill, crowdUniforms, bindTifoZone,
  fanBodyGeometry, fanCardGeometry, fanCardMaterial, fanFarGeometry, fanHeadGeometry, fanMaterial, TIFO_ZONE_GLSL, type CrowdQuality,
} from './crowdFans';
import type { DecorAnchors } from './stadiumStyle';
import type { Footballer, FootballerRig } from './characters';
import { BALL_OFS } from '../game/replay';

/** A fan's flag pole stands this far (m) to his side, by his hand: clear of his head and his neighbours'. */
const FLAG_POLE_X = 0.57;
/**
 * The hand flag's cloth (m): its foot over a jumping neighbour's head (a fan stands 1.75 m at most, and jumps 0.42),
 * so the flag reaching across his place never cuts through him; the pole up to its top from the bearer's hand.
 */
const FLAG_W = 0.95;
const FLAG_H = 0.6;
const FLAG_Y0 = 2.3;
const FLAG_HAND_Y = 1.15;
/**
 * The hand flags' motion (pole and cloth alike, in the vertex shader): up and down with the bearer's jumps, the pole
 * rocked gently forward and back from his hand (more when the crowd is up), a slow ripple running out along the cloth,
 * and lowered out of sight under the tifo. Expects aPhase, aTeam, uTime, uHypeHome/Away, uTifoBox/On, tifoCover().
 */
const FLAG_MOTION = /* glsl */ `
  float hype = aTeam < 0.5 ? uHypeHome : aTeam < 1.5 ? uHypeAway : (uHypeHome + uHypeAway) * 0.5;
  float rate = 5.0 + fract(aPhase * 7.31) * 3.0;
  float hop = max(0.0, sin(uTime * rate + aPhase * 6.2831));
  float joins = step(fract(aPhase * 3.77), 0.25 + hype * 0.75);
  float under = tifoCover();
  float lift = hop * hop * mix(0.02, 0.42, hype) * joins * (1.0 - under) + sin(uTime * (0.7 + fract(aPhase * 17.3) * 0.9) + aPhase * 40.0) * 0.012;
  float cloth = clamp((position.x - ${(FLAG_POLE_X + 0.03).toFixed(3)}) / ${FLAG_W.toFixed(3)}, 0.0, 1.0);
  transformed.z += sin(cloth * 4.5 - uTime * (3.2 + 2.6 * hype) + aPhase * 6.2831) * (0.03 + 0.05 * hype) * cloth;
  transformed.y -= cloth * cloth * 0.03;
  float rock = sin(uTime * (1.5 + 1.3 * hype) + aPhase * 6.2831) * (0.04 + 0.12 * smoothstep(0.2, 0.7, hype));
  vec3 fromHand = transformed - vec3(${FLAG_POLE_X.toFixed(3)}, ${FLAG_HAND_Y.toFixed(3)}, 0.0);
  float rc = cos(rock), rs = sin(rock);
  transformed = vec3(fromHand.x, fromHand.y * rc - fromHand.z * rs, fromHand.y * rs + fromHand.z * rc) + vec3(${FLAG_POLE_X.toFixed(3)}, ${FLAG_HAND_Y.toFixed(3)}, 0.0);
  transformed.y += lift - under * 3.4;
  if (under > 0.999) transformed = vec3(0.0);
`;
/** The card display's half width along the main stand (m). */
const CARD_HALF_W = 15.5;

/**
 * What the fans' banners may say: family-friendly cheers built from the match's own clubs (any name, made by anyone),
 * never anything about dying, fighting or the other side. NAME is the club's name, SHORT its short name.
 */
export const BANNER_TEMPLATES = [
  'COME ON NAME', 'WE LOVE SHORT', 'SHORT SHORT SHORT!', 'ALLEZ SHORT', 'SHARAF STAND', 'SHORT AWAY DAY',
] as const;

/**
 * The four banners over the main stand: two cheers for the home club, the studio's named stand, and the away end's.
 * "COME ON <NAME>" when the name fits, else a cheer on the short name; every one from BANNER_TEMPLATES, and the
 * painter shrinks the type so none overflows.
 */
export function bannerTexts(homeName: string, homeShort: string | undefined, awayName: string, awayShort: string | undefined): [string, string, string, string] {
  const hs = bannerName(homeShort || homeName.split(' ')[0] || 'HOME', undefined, 6);
  const as = bannerName(awayShort || awayName.split(' ')[0] || 'AWAY', undefined, 6);
  const comeOn = bannerName(homeName, hs, 13);
  return [
    comeOn.length > 6 ? `COME ON ${comeOn}` : `WE LOVE ${hs}`,
    comeOn.length > 6 ? `ALLEZ ${hs}` : `${hs} ${hs} ${hs}!`,
    'SHARAF STAND',
    `${as} AWAY DAY`,
  ];
}

/** Upper-case club name for a banner, with a short form when it won't fit. */
function bannerName(name: string, short: string | undefined, max: number): string {
  const full = name.trim().toUpperCase();
  if (full.length <= max) return full;
  const sh = (short || full.split(/\s+/)[0]).toUpperCase();
  return sh.length <= max ? sh : sh.slice(0, max);
}

export interface StadiumOptions {
  home: number;
  away: number;
  homeName: string;
  awayName: string;
  /** 0..1 — the match's attendance times the ground's fill (stadiumFill); crowdFill turns it into seats taken. */
  attendance: number;
  /** Graphics quality: fewer fans on MEDIUM, fewer and simpler on LOW (render/crowdFans.ts). Default high. */
  crowdQuality?: CrowdQuality;
  /** The clubs' short names (banners) and second kit colours (some fans wear them). Default: from the names / white. */
  homeShort?: string;
  awayShort?: string;
  home2?: number;
  away2?: number;
  /** A big match (a cup tie, the top division, PLAY NOW): the home end holds up the club's crest in cards at kick-off. */
  bigMatch?: boolean;
  /** Stadium size 0 (park pitch) .. 5 (full bowl). Default 5. */
  level?: number;
  seed?: number;
  /** Small preview render (upgrade screen): no far-off world (roads, river, traffic, clouds, forest). */
  preview?: boolean;
  /**
   * The ground built part by part (ROAD TO GLORY home matches, meta/ground.ts): which stands, lights, screen and
   * buildings stand. Omitted = the classic look of `level`. See the STRUCTURAL PARTS section.
   */
  parts?: StadiumParts;
  /**
   * The two clubs' crests for the big screen, as pixels (core/crest.ts crestPixels: 26 x 30 hex colours, -1 clear),
   * home then away. Omitted: the screen shows the colours and names only.
   */
  crests?: readonly [Int32Array | null, Int32Array | null];
}

/** Built level per part of a ground (meta/ground.ts PartId): 0 or missing = not built. */
export type StadiumParts = Partial<Record<
  'main' | 'near' | 'lights' | 'north' | 'south' | 'roof' | 'screen' | 'store' | 'fanzone' | 'training' | 'academy',
  number
>>;

/** One stand: rows in the lower / upper tier, half-length along the pitch (m), and whether it has a roof. */
interface StandSpec { t1: number; t2: number; span: number; roof: boolean }
type Side4 = 'far' | 'near' | 'left' | 'right';
type Layout = Partial<Record<Side4, StandSpec>>;

const LONG_SPAN = HALF_L + 5;
const END_SPAN = HALF_W + 4;
const MAIN_SMALL: StandSpec = { t1: 7, t2: 0, span: 26, roof: true };
const MAIN_BIG: StandSpec = { t1: 14, t2: 10, span: LONG_SPAN, roof: true };
const NEAR_SMALL: StandSpec = { t1: 4, t2: 0, span: 34, roof: false };
const NEAR_LOW: StandSpec = { t1: 4, t2: 0, span: LONG_SPAN, roof: false };
const END_OPEN: StandSpec = { t1: 11, t2: 0, span: END_SPAN, roof: false };
const END_BOWL: StandSpec = { t1: 11, t2: 6, span: END_SPAN, roof: true };
/**
 * Ground progression: 0 park pitch (fence, benches, a few fans, trees), 1 a small main stand, 2 + a low near
 * stand, 3 a two-tier main stand under floodlights, 4 + open end stands, 5 the full roofed bowl.
 */
const LAYOUTS: Layout[] = [
  {},
  { far: MAIN_SMALL },
  { far: MAIN_SMALL, near: NEAR_SMALL },
  { far: MAIN_BIG, near: NEAR_LOW },
  { far: MAIN_BIG, near: NEAR_LOW, left: END_OPEN, right: END_OPEN },
  { far: MAIN_BIG, near: NEAR_LOW, left: END_BOWL, right: END_BOWL },
];

/**
 * STRUCTURAL PARTS: the stands a ground built part by part has (meta/ground.ts). The main stand (far side) small or
 * two-tier, the family stand (near) short or full length, the north and south ends (left, right) open, or roofed
 * into the bowl once THE DOME is on.
 */
function partsLayout(p: StadiumParts): Layout {
  const L: Layout = {};
  const main = p.main ?? 0;
  const near = p.near ?? 0;
  const roof = (p.roof ?? 0) > 0;
  if (main >= 2) L.far = MAIN_BIG;
  else if (main >= 1) L.far = MAIN_SMALL;
  if (near >= 2) L.near = NEAR_LOW;
  else if (near >= 1) L.near = NEAR_SMALL;
  if ((p.north ?? 0) > 0) L.left = roof ? END_BOWL : END_OPEN;
  if ((p.south ?? 0) > 0) L.right = roof ? END_BOWL : END_OPEN;
  return L;
}

/** Where the club's buildings stand (centre and half sizes, m), so the trees keep clear: see buildGroundParts. */
interface PartZone { x: number; z: number; hx: number; hz: number }
const PART_SPOTS: Partial<Record<keyof StadiumParts, PartZone>> = {
  store: { x: -72, z: 45, hx: 10.5, hz: 6.5 },
  fanzone: { x: 74, z: 45, hx: 10.5, hz: 6.5 },
  training: { x: -76, z: -54, hx: 14.5, hz: 8.5 },
  academy: { x: 76, z: -54, hx: 8.5, hz: 6.5 },
};

/** Where a building part stands (the upgrade preview turns towards it), or null for the stands. */
export function partSpot(id: keyof StadiumParts): { x: number; z: number } | null {
  const z = PART_SPOTS[id];
  return z ? { x: z.x, z: z.z } : null;
}

function partZones(p: StadiumParts): PartZone[] {
  return (Object.keys(PART_SPOTS) as (keyof StadiumParts)[]).filter((k) => (p[k] ?? 0) > 0).map((k) => PART_SPOTS[k]!);
}

/** Upgrade-screen facts per stadium level (capacity is the number shown to the player). */
export const STADIUM_LEVELS: readonly { name: string; capacity: number }[] = [
  { name: 'Park Pitch', capacity: 300 },
  { name: 'Main Stand', capacity: 2500 },
  { name: 'Two Stands', capacity: 6000 },
  { name: 'Two-Tier Main Stand', capacity: 14000 },
  { name: 'Four Stands', capacity: 26000 },
  { name: 'Blocky Bowl', capacity: 42000 },
];

/** How full a ground of this level gets relative to the match's attendance (small grounds rarely sell out). */
export function stadiumFill(level: number): number {
  return [0.55, 0.72, 0.8, 0.88, 0.94, 1][clampLevel(level)];
}

function clampLevel(level: number | undefined): number {
  return Math.max(0, Math.min(5, Math.round(level ?? 5)));
}

/** Night multipliers (material colour) for the stands, the crowd, the world outside and the lawn. */
const NIGHT = {
  stand: [0.08, 0.085, 0.12],
  crowd: [0.26, 0.27, 0.33],
  outer: [0.12, 0.14, 0.22],
  grass: [1.16, 1.18, 1.12],
  grassSat: 1.1,
};

/** Muddy Field (level 0): one unmown park green (no stripes), worn mud, and hand-painted lines. */
const PARK_GRASS = 0x97cb52;
const PARK_GRASS_OUT = 0x86bb47;
const MUD = 0x7a5a36;
const PARK_LINE = [0xf2efe2, 0xe6e2d0, 0xdad5bf];

/**
 * Mega Dome (level 5) exterior: ribbed concrete facades with bands of glazing, corner towers closing the
 * bowl, and a stepped canopy ring rising towards the pitch over the three roofed stands and the corners.
 */
const DOME_STEPS = 4;
const DOME_RISE = 0.9;
const FACADE = 0xcfcbc1;
const FACADE_RIB = 0xe6e3da;
const FACADE_PLINTH = 0x8e8a80;
const CANOPY_TOP = 0xf4f2eb;
/** The Mega Dome's arch over the near side: crown height (m) and colour. */
const DOME_ARCH = 50;
const ARCH = 0xeeeef2;
/** Every other canopy terrace is glazed: from above the ring reads as panels of a dome, not one white slab. */
const CANOPY_GLASS = 0xcfe2ee;
const CANOPY_EDGE = 0xbcd2e0;
const CANOPY_RIB = 0x98a2b2;
/** Window glass tint (a white-vertex mesh, so this is the pane colour): dark blue sky reflection by day, lit at night. */
const GLASS = { day: 0x3f5676, sunset: 0x6c5f7a, night: 0xffd489 };

/**
 * Golden-hour lawn tint (material colour): see Stadium.setTimeOfDay. Tuned at the broadcast camera so the
 * two mowing stripes average a lit lawn pixel of ~(120, 150, 60) sRGB (R/G ~0.8; ~(132, 160, 68) and
 * ~(111, 144, 52)): fresh evening grass rather than khaki.
 */
const SUNSET_GRASS = [0.74, 1.23, 2.3];
/**
 * ...and paint tint, so the lines stay a warm cream in the orange light instead of going salmon: ~(236, 222,
 * 192) sRGB at the broadcast camera.
 */
const SUNSET_LINE = [0.99, 1.8, 2.45];

const LINE_W = 0.18;
const BOARD_Z = HALF_W + 3.2;
const BOARD_X = HALF_L + 4.6;
const STAND_Z = HALF_W + 5.6;
const STAND_X = HALF_L + 6.2;
const STEP_D = 0.86;
const STEP_H = 0.56;
/** How far the stands' front wall stands out in front of the first row (m): its face, where the rail banner hangs. */
export const FRONT_WALL_D = 0.4;
const BANNER_X = [-30, -4, 22, 42];
/** Ad boards: pixels per word on the texture, metres per word on the board. */
/** One sponsor panel's length on the boards (m): the canvas panel is drawn to the face's own shape. */
const BOARD_WORD_M = 6;
/** Each sponsor's pixel mark (a: the panel's ink, w: white, s: shadow), drawn left of its name. */
const BOARD_MARKS: { readonly [w: string]: readonly string[] } = {
  'BLOCKY LEAGUE': ['..aaaa..', '.awwaww.', 'awwaawwa', 'aaaaaaaa', 'aaaaaaaa', 'awwaawwa', '.awwaww.', '..aaaa..'],
  'CUBE COLA': ['.aaaa.', 'awwwwa', 'aaaaaa', 'aaaaaa', 'awwwwa', 'aaaaaa', 'aaaaaa', '.aaaa.'],
  'HOP HOP': ['...a...', '..aaa..', '.aa.aa.', 'aa...aa', '...a...', '..aaa..', '.aa.aa.', 'aa...aa'],
  'VOXEL BANK': ['...aa...', '.aaaaaa.', 'aaaaaaaa', 'saaaaaas', 'ssaaaass', 'sssaasss', '.ssaass.', '...ss...'],
  'CHUNKY BOOTS': ['aaa.....', 'aaa.....', 'aaa.....', 'aaaa....', 'aaaaaaa.', 'aaaaaaaa', 'wwwwwwww', '.a.a..a.'],
  'PIXEL AIR': ['....a...', '....aa..', 'a...aaa.', 'aaaaaaaa', 'a...aaa.', '....aa..', '....a...', '........'],
};
/** Calynx (the studio): its blue, and its lynx head (the wordmark's x: tufted ears, the muzzle to the right). */
export const CALYNX_BLUE = 0x2230d6;
/** The playing surface is a raised lawn; players, ball and goals sit on top of it. */
export const PITCH_Y = 0.12;

/** Floodlight masts at the four corners: ground position and lamp-head height (also used for night shadows). */
export const FLOODLIGHT_TOWERS: readonly { x: number; z: number; h: number }[] = [-1, 1].flatMap((sx) =>
  [-1, 1].map((sz) => ({ x: sx * (HALF_L + 13), z: sz * (HALF_W + 16), h: 27.6 })),
);

/** Smaller grounds (levels 0-2) light night games with portable lamp towers along the touchlines. */
export const PORTABLE_LIGHTS: readonly { x: number; z: number; h: number }[] = [-1, 1].flatMap((sz) =>
  [-38, 0, 38].map((x) => ({ x, z: sz * (HALF_W + 7.2), h: 10.5 })),
);

/**
 * Vertex-coloured Lambert (like voxelMaterial) with a snow blend: `uSnow` 0..1 mixes every face toward
 * `snowCol`. The material colour multiplies the lot, which doubles as the night dimmer.
 */
function snowMaterial(snow: { value: number }, snowCol: number, key: string, sat?: { value: number }): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true });
  const col = { value: new THREE.Color(snowCol) };
  const satU = sat ?? { value: 1 };
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSnow = snow;
    sh.uniforms.uSnowCol = col;
    // uSat: saturation of the albedo (night pushes the floodlit lawn's green up against the cool light).
    sh.uniforms.uSat = satU;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow;\nuniform vec3 uSnowCol;\nuniform float uSat;')
      .replace(
        '#include <color_fragment>',
        '#include <color_fragment>\ndiffuseColor.rgb = max(mix(vec3(dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114))), diffuseColor.rgb, uSat), 0.0);\ndiffuseColor.rgb = mix(diffuseColor.rgb, uSnowCol * diffuse, uSnow);',
      );
  };
  m.customProgramCacheKey = () => `snow-${key}`;
  return m;
}

/**
 * The studio's lynx-x mark (the real logo's pixel art, src/core/calynxArt.ts), filling the old 12-cell glyph's
 * footprint: about 12 × `px` canvas pixels tall, its top-left at (x, y).
 */
function drawLynx(g: CanvasRenderingContext2D, x: number, y: number, px: number, color: string): void {
  const cell = Math.max(1, Math.round((12 * px) / MARK_ROWS.length));
  drawRows(g, MARK_ROWS, x, y + Math.round((12 * px - MARK_ROWS.length * cell) / 2), cell, color);
}

export class Stadium {
  readonly group = new THREE.Group();
  /** The Mega Dome's arch (level 5 only), a mesh of its own so a camera can leave it out. */
  private arch: THREE.Mesh | null = null;
  /** Pitch-level objects (lawn, lines, goals, flags), lifted by PITCH_Y. */
  readonly pitch = new THREE.Group();
  readonly crowdUniforms = crowdUniforms();
  /** The fans' meshes (bodies first, then one per head variant), and the card display's. */
  private crowdMeshes: THREE.InstancedMesh[] = [];
  /** The crowd's level of detail (crowdLod): the far crowd, the near meshes (body, then a head per variant), each fan's data. */
  private lod: {
    far: THREE.InstancedMesh; near: THREE.InstancedMesh[]; headOf: Int32Array; team: Float32Array; fan: Float32Array;
    cols: Float32Array; seat: Float32Array; shirt: Float32Array; cap: number; at: THREE.Vector3; dir: THREE.Vector3; fov: number;
    /** (Scratch, made once: the candidates' sort keys, the fans picked last time, a count per near mesh.) */
    key: Float64Array; picked: Int32Array; nPicked: number; fill: Int32Array;
  } | null = null;
  private lodP = new THREE.Vector3();
  /** The pre-match tifo in this ground (render/tifoDesigns.ts TifoDisplay), whose stretch of the crowd keeps clear. */
  private tifoRef: { readonly zone: { x0: number; x1: number; z0: number; z1: number }; readonly cover: number } | null = null;
  private lodD = new THREE.Vector3();
  private cardsUp = 0;
  private nets: GoalNet[] = [];
  /** What the nets meet in this picture (meetNets), and the footage's clock when it was a replay's. */
  private netView: NetView | null = null;
  private netDt = -1;
  private netClock = -1;
  private netAt = new THREE.Vector3(Number.NaN, 0, 0);
  private netCarry = false;
  private readonly netRigs: ({ of: object; rig: FootballerRig } | null)[] = new Array(22).fill(null);
  private flags: THREE.Object3D[] = [];
  private boardTex: THREE.CanvasTexture[] = [];
  private cars: { mesh: THREE.Object3D; speed: number; lane: number }[] = [];
  private logs: { mesh: THREE.Object3D; speed: number }[] = [];
  private clouds: THREE.Object3D[] = [];
  /** Everything beyond the ground's own walls (grass, roads, trees, traffic, clouds): a WORLD takes its place (render/worlds.ts). */
  private outside: THREE.Object3D[] = [];
  private scoreCanvas: HTMLCanvasElement;
  private scoreTex: THREE.CanvasTexture;
  private rng: Rng;
  private flashes!: THREE.InstancedMesh;
  private flashSpots: THREE.Vector3[] = [];
  private flashLife: Float32Array = new Float32Array(0);
  private seatSpots: THREE.Vector3[] = [];
  private hypeLevel = 0;
  private m4 = new THREE.Matrix4();
  private glows: THREE.Sprite[] = [];
  private stars: THREE.Points | null = null;
  private lampHeads: THREE.Vector3[] = [];
  /** Per lamp: halo sprite size (m) and how strongly its glare bleeds into the frame from above. */
  private lampGlow: { size: number; flare: number }[] = [];
  /**
   * Snow cover on the lawn (0..0.45), the painted lines (0..0.15: kept white and legible) and the ground
   * outside (0..0.75), grown while it snows.
   */
  private readonly snowPitch = { value: 0 };
  private readonly snowLine = { value: 0 };
  private readonly snowOuter = { value: 0 };
  /** Lawn albedo saturation (1 by day; night pushes it up so the floodlit green stays vivid). */
  private readonly grassSat = { value: 1 };
  private snowing = false;
  private snowT = 0;
  // Own materials (not the shared voxelMaterial) so night can dim the stands but keep the lawn floodlit,
  // and snow can settle on the grass without whitening the players.
  private readonly grassMat = snowMaterial(this.snowPitch, 0xeef4f8, 'grass', this.grassSat);
  private readonly lineMat = snowMaterial(this.snowLine, 0xffffff, 'line');
  private readonly groundMat = snowMaterial(this.snowOuter, 0xf2f6fa, 'ground');
  private readonly standMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  /** Facade glazing (Mega Dome): unlit, tinted per time of day (see GLASS). */
  private readonly glassMat = new THREE.MeshBasicMaterial({ vertexColors: true, color: GLASS.day });
  private readonly outerMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private crowdMats: THREE.MeshLambertMaterial[] = [];
  private bannerMats: THREE.MeshLambertMaterial[] = [];
  private flares: THREE.Sprite[] = [];
  private flareV = new THREE.Vector3();
  private flareW = new THREE.Vector3();
  private night = false;
  /** 0 park pitch .. 5 full bowl (see LAYOUTS). */
  readonly level: number;
  private readonly layout: Layout;
  /** Where the night lights stand (masts from level 3, portable towers below): night shadows fall from these. */
  readonly lightTowers: readonly { x: number; z: number; h: number }[];
  /** Portable night lights (levels 0-2), built the first time the match is played at night. */
  private portable: THREE.Object3D[] = [];
  /** Far-stand fan banners actually hung (x of each; the rows under them stay empty). */
  private bannerX: number[] = [];
  /** Standing fans (no stand on that side): ground spots along the fence / on the grass banks. */
  private standSpots: { x: number; z: number; rot: number }[] = [];
  /** Full-screen night vignette (a clip-space quad drawn last). */
  private vignette: THREE.Mesh | null = null;
  /** The big screen's face, where one stands (decorAnchors: the stadium style's GOAL graphic goes over it). */
  private screenAt: { x: number; y: number; z: number; w: number; h: number } | null = null;

  /** Floodlight masts at the corners (level 3 up, or the FLOODLIGHTS part); otherwise portable lamps at night. */
  private readonly masts: boolean;
  /** Ground the club's buildings stand on (STRUCTURAL PARTS): no tree grows there. */
  private readonly zones: readonly PartZone[];

  constructor(readonly opt: StadiumOptions) {
    this.rng = new Rng(opt.seed ?? 42);
    this.level = clampLevel(opt.level);
    this.layout = opt.parts ? partsLayout(opt.parts) : LAYOUTS[this.level];
    this.masts = opt.parts ? (opt.parts.lights ?? 0) > 0 : this.level >= 3;
    this.zones = opt.parts ? partZones(opt.parts) : [];
    this.lightTowers = this.masts ? FLOODLIGHT_TOWERS : PORTABLE_LIGHTS;
    this.bannerX = this.layout.far ? BANNER_X.filter((x) => Math.abs(x) < this.layout.far!.span - 5) : [];
    // A big match's card display fills the middle of the main stand's lower tier: no banner hangs there.
    if (opt.bigMatch) this.bannerX = this.bannerX.filter((x) => Math.abs(x) > CARD_HALF_W + 5.5);
    this.pitch.position.y = PITCH_Y;
    this.group.add(this.pitch);
    this.buildPitch();
    this.buildGoals();
    if (this.level >= 1) this.buildBoards();
    else this.buildFence();
    this.buildStands();
    this.buildStandingSpots();
    this.buildCrowd();
    if (this.masts) this.buildFloodlights();
    this.buildSurroundings();
    this.buildFlags();
    if (this.level >= 1) this.buildDugouts();
    else this.buildBenches();
    if (this.level >= 3) this.buildPhotographers();
    this.buildBanners();
    this.buildRailBanner();
    this.buildFlashes();
    this.scoreCanvas = document.createElement('canvas');
    this.scoreCanvas.width = 512;
    this.scoreCanvas.height = 160;
    this.scoreTex = new THREE.CanvasTexture(this.scoreCanvas);
    this.scoreTex.colorSpace = THREE.SRGBColorSpace;
    // (Built part by part, the screen is a part of its own: on the south end, or on legs where there is none.)
    if (this.layout.right && (!opt.parts || (opt.parts.screen ?? 0) > 0)) this.buildScoreboard();
    if (opt.parts) this.buildGroundParts(opt.parts);
    this.setScore(0, 0, "0'");
  }

  // ------------------------------------------------------------------ pitch

  private buildPitch(): void {
    const park = this.level === 0;
    // Its own seed: the park's mud and paint never shift the crowd / trees drawn from this.rng.
    const prng = new Rng(((this.opt.seed ?? 42) ^ 0x5eed5) >>> 0);
    // Run-off lawn: a darker, lower band out to the boards.
    const r = new BoxBuilder();
    const ext = { x: HALF_L + 7.5, z: HALF_W + 6.5 };
    const band = 3;
    for (let x = -ext.x; x < ext.x - 1e-3; x += band) {
      const i = Math.round((x + ext.x) / band);
      const w = Math.min(band, ext.x - x);
      const col = park ? PARK_GRASS_OUT : i % 2 ? GRASS_OUT_A : GRASS_OUT_B;
      r.box(x + w / 2, -0.1, 0, w, 0.2, ext.z * 2, col, { skipBottom: true });
    }
    const runoff = new THREE.Mesh(r.build(), this.grassMat);
    runoff.receiveShadow = true;
    this.group.add(runoff);

    // The playing surface: a raised lawn slab with mowing stripes and a darker skirt (the park pitch: one
    // unmown green, worn through to the mud where the game is played hardest).
    const b = new BoxBuilder();
    const slab = { x: HALF_L + 2, z: HALF_W + 2 };
    const stripe = (HALF_L * 2) / 16;
    const depth = 0.3;
    if (park) b.box(0, -depth / 2, 0, slab.x * 2, depth, slab.z * 2, shade(PARK_GRASS, 0.62), { top: PARK_GRASS, skipBottom: true });
    else {
      for (let x = -slab.x; x < slab.x - 1e-3; ) {
        const i = Math.floor((x + HALF_L) / stripe + 1e-3);
        const next = Math.min(slab.x, -HALF_L + (i + 1) * stripe);
        const w = next - x;
        const col = ((i % 2) + 2) % 2 === 0 ? GRASS_A : GRASS_B;
        b.box(x + w / 2, -depth / 2, 0, w, depth, slab.z * 2, shade(col, 0.62), { top: col, skipBottom: true });
        x = next;
      }
    }
    if (park) this.buildMud(b, prng);
    const grass = new THREE.Mesh(b.build(), this.grassMat);
    grass.receiveShadow = true;
    this.pitch.add(grass);

    // Painted lines as very flat boxes. The park's are hand-marked: dabs of uneven width and whiteness,
    // wandering a little off the line, with the odd gap where the paint ran out.
    const L = new BoxBuilder();
    const y = 0.006;
    const h = 0.012;
    const seg = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const a = Math.atan2(-(z2 - z1), x2 - x1);
      if (!park) {
        L.box((x1 + x2) / 2, y, (z1 + z2) / 2, len + LINE_W, h, LINE_W, LINE, { rotY: a, skipBottom: true });
        return;
      }
      const n = Math.max(1, Math.round(len / 0.85));
      const ux = (x2 - x1) / len;
      const uz = (z2 - z1) / len;
      for (let k = 0; k < n; k++) {
        if (n > 2 && prng.chance(0.07)) continue;
        const t = (k + 0.5) / n;
        const off = (prng.next() - 0.5) * 0.07;
        const cx = x1 + (x2 - x1) * t - uz * off;
        const cz = z1 + (z2 - z1) * t + ux * off;
        const w = LINE_W * (0.75 + prng.next() * 0.5);
        const l = (len / n) * (0.8 + prng.next() * 0.35);
        L.box(cx, y, cz, l, h, w, prng.pick(PARK_LINE), { rotY: a + (prng.next() - 0.5) * 0.05, skipBottom: true });
      }
    };
    const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n = 48) => {
      for (let i = 0; i < n; i++) {
        const t0 = a0 + ((a1 - a0) * i) / n;
        const t1 = a0 + ((a1 - a0) * (i + 1)) / n;
        seg(cx + Math.cos(t0) * r, cz + Math.sin(t0) * r, cx + Math.cos(t1) * r, cz + Math.sin(t1) * r);
      }
    };
    seg(-HALF_L, -HALF_W, HALF_L, -HALF_W);
    seg(-HALF_L, HALF_W, HALF_L, HALF_W);
    seg(-HALF_L, -HALF_W, -HALF_L, HALF_W);
    seg(HALF_L, -HALF_W, HALF_L, HALF_W);
    seg(0, -HALF_W, 0, HALF_W);
    arc(0, 0, CENTER_R, 0, Math.PI * 2, 64);
    L.box(0, y, 0, 0.4, h, 0.4, LINE, { skipBottom: true });
    for (const s of [-1, 1]) {
      const gx = s * HALF_L;
      const bx = gx - s * BOX_DEPTH;
      seg(gx, -BOX_W / 2, bx, -BOX_W / 2);
      seg(gx, BOX_W / 2, bx, BOX_W / 2);
      seg(bx, -BOX_W / 2, bx, BOX_W / 2);
      const sx = gx - s * SIX_DEPTH;
      seg(gx, -SIX_W / 2, sx, -SIX_W / 2);
      seg(gx, SIX_W / 2, sx, SIX_W / 2);
      seg(sx, -SIX_W / 2, sx, SIX_W / 2);
      const px = gx - s * PEN_SPOT;
      L.box(px, y, 0, 0.32, h, 0.32, LINE, { skipBottom: true });
      // D: the part of the penalty arc outside the box
      const r = 8.4;
      const cut = Math.acos((BOX_DEPTH - PEN_SPOT) / r);
      if (s > 0) arc(px, 0, r, Math.PI - cut, Math.PI + cut, 24);
      else arc(px, 0, r, -cut, cut, 24);
      // Corner arcs
      for (const zs of [-1, 1]) {
        const a0 = s > 0 ? (zs > 0 ? Math.PI : Math.PI / 2) : zs > 0 ? -Math.PI / 2 : 0;
        arc(gx, zs * HALF_W, 1, a0, a0 + Math.PI / 2, 8);
      }
    }
    const lines = new THREE.Mesh(L.build(), this.lineMat);
    lines.receiveShadow = true;
    lines.position.y = 0.004;
    // The paint pieces overlap one another flat on flat (the park's dabs in different whites, the centre spot on the
    // halfway line, the corner joins): with depth writes they z-fight. Drawn after the lawn with no depth writes,
    // each piece simply covers the one before it, the same way every frame; players, ball and goals still hide them.
    this.lineMat.depthWrite = false;
    lines.renderOrder = 1;
    this.pitch.add(lines);
  }

  /**
   * Muddy Field: worn patches of bare mud (MUD, cell by cell a little lighter / darker, a ragged fringe of
   * trodden grass round each) in both goalmouths, on both penalty spots, round the centre spot and in a
   * couple of midfield scrums: 8 in all, laid on the lawn slab just under the paint.
   */
  private buildMud(b: BoxBuilder, rng: Rng): void {
    const CELL = 0.5;
    const patch = (cx: number, cz: number, rx: number, rz: number) => {
      const worn = mix(MUD, PARK_GRASS, 0.5);
      const phase = rng.next() * 6.28;
      for (let x = cx - rx - CELL; x <= cx + rx + CELL; x += CELL) {
        for (let z = cz - rz - CELL; z <= cz + rz + CELL; z += CELL) {
          const dx = (x - cx) / rx;
          const dz = (z - cz) / rz;
          // A lumpy blob: the radius wobbles with the angle, plus per-cell noise.
          const wob = 1 + Math.sin(Math.atan2(dz, dx) * 3 + phase) * 0.14 + (rng.next() - 0.5) * 0.22;
          const d = Math.hypot(dx, dz) / wob;
          if (d > 1.12) continue;
          const col = d > 0.9 ? (rng.chance(0.55) ? worn : null) : shade(MUD, 0.9 + rng.next() * 0.18);
          if (col === null) continue;
          b.box(x, 0.003, z, CELL, 0.006, CELL, col, { skipBottom: true });
        }
      }
    };
    for (const s of [-1, 1]) {
      const gx = s * HALF_L;
      patch(gx - s * 2.6, (rng.next() - 0.5) * 0.8, 2.6, 3.6); // goalmouth
      patch(gx - s * PEN_SPOT, (rng.next() - 0.5) * 0.4, 1.3, 1.1); // penalty spot
    }
    patch(0, 0, 2.4, 2.1); // centre spot
    patch(-14 + rng.next() * 4, -6 + rng.next() * 4, 2.2, 1.5); // midfield scrums
    patch(12 + rng.next() * 4, 4 + rng.next() * 5, 1.9, 1.4);
    patch((rng.next() - 0.5) * 6, HALF_W - 3 - rng.next() * 2, 1.8, 1.1); // the linesman's run
  }

  // ------------------------------------------------------------------ goals

  private buildGoals(): void {
    // Posts and crossbar: pure white and unlit (lit, their shaded faces read grey against the lawn).
    const postMat = new THREE.MeshBasicMaterial({ vertexColors: true });
    for (const s of [-1, 1]) {
      const front = new BoxBuilder();
      const b = new BoxBuilder();
      const gx = s * HALF_L;
      const t = 0.2;
      const white = 0xf4f4f0;
      front.box(gx + s * t * 0.5, GOAL_H / 2, -GOAL_W / 2 - t / 2, t, GOAL_H + t, t, white);
      front.box(gx + s * t * 0.5, GOAL_H / 2, GOAL_W / 2 + t / 2, t, GOAL_H + t, t, white);
      front.box(gx + s * t * 0.5, GOAL_H + t / 2, 0, t, t, GOAL_W + t * 2, white);
      const posts = new THREE.Mesh(front.build(), postMat);
      posts.castShadow = true;
      this.pitch.add(posts);
      // Back frame (thin, grey)
      const bx = gx + s * GOAL_DEPTH;
      const f = 0.07;
      const grey = 0xcfd3d8;
      b.box(bx, GOAL_H / 2, -GOAL_W / 2, f, GOAL_H, f, grey);
      b.box(bx, GOAL_H / 2, GOAL_W / 2, f, GOAL_H, f, grey);
      b.box(bx, GOAL_H, 0, f, f, GOAL_W, grey);
      // The side bars start at the back of the posts: flush with the post's front face they z-fought it.
      const sideL = GOAL_DEPTH - t;
      const sideX = gx + s * (t + sideL / 2);
      b.box(sideX, GOAL_H, -GOAL_W / 2, sideL, f, f, grey);
      b.box(sideX, GOAL_H, GOAL_W / 2, sideL, f, f, grey);
      b.box(sideX, 0.03, -GOAL_W / 2, sideL, 0.05, f, grey);
      b.box(sideX, 0.03, GOAL_W / 2, sideL, 0.05, f, grey);
      b.box(bx, 0.03, 0, f, 0.05, GOAL_W, grey);
      const frame = new THREE.Mesh(b.build(), voxelMaterial);
      frame.castShadow = true;
      frame.receiveShadow = true;
      this.pitch.add(frame);
      const net = new GoalNet(s, getNetTexture(), NET_CELL, undefined, this.opt.crowdQuality === 'low');
      net.setWind(NET_WIND.clear);
      this.nets.push(net);
      this.pitch.add(net.mesh);
    }
  }

  /** A shot into the net. (In a match the nets feel the drawn ball itself, meetNets: this is for a ground without one.) */
  punchNet(x: number, y: number, z: number, speed: number): void {
    if (this.netView) return;
    const net = this.nets[x > 0 ? 1 : 0];
    net.punch(x, y, z, Math.min(speed / 20, 1.4));
  }

  /**
   * What is drawn this picture for the nets to feel, called just before `update`: the ball on its path (a hard shot is
   * swept from where it was) and every part of the footballers in or against a goal. `dt` is the footage's own time (0
   * while it is held, less in slow motion); `replayT` the clock of a replay in seconds, below 0 when it is live: a replay
   * begins, ends and jumps back with the nets hanging still, and plays the goal into them again. The ball is drawn on
   * into the net and back out of it (MatchView.carryBall), the sim's own ball is never touched.
   */
  meetNets(view: NetView, dt: number, replayT = -1): void {
    const f = view.frame;
    const x = f[BALL_OFS], y = f[BALL_OFS + 1], z = f[BALL_OFS + 2];
    const live = replayT < 0;
    let step = dt;
    let cut = live !== this.netClock < 0;
    if (!live) {
      step = this.netClock < 0 ? 0 : replayT - this.netClock;
      if (step < -1e-6 || step > 0.5) cut = true;
    }
    this.netClock = replayT;
    if (cut) step = 0;
    // (A ball put somewhere else, for a kick-off or a set piece, did not fly there.)
    const at = this.netAt;
    const jump = !(Math.hypot(x - at.x, y - at.y, z - at.z) < 1.2 + 48 * Math.max(step, 0.016));
    at.set(x, y, z);
    this.netView = view;
    this.netDt = step;
    for (const net of this.nets) {
      if (cut) net.reset();
      if (Math.abs(x - net.sign * HALF_L) > 9) net.untrack();
      else net.track(x, y, z, f[BALL_OFS + 3], f[BALL_OFS + 4], f[BALL_OFS + 5], step, cut || jump);
    }
    if (step <= 0) return;
    for (let i = 0; i < view.players.length && i < 22; i++) {
      const who = view.players[i];
      const g = who.group.position;
      if (Math.abs(Math.abs(g.x) - HALF_L - 1) > 3.2 || Math.abs(g.z) > GOAL_W / 2 + 2 || !who.group.visible) continue;
      const net = this.nets[g.x > 0 ? 1 : 0];
      const inside = net.man(i, g.x, g.z);
      if (inside < 0) continue;
      let r = this.netRigs[i];
      if (!r || r.of !== who) r = this.netRigs[i] = { of: who, rig: who.rig };
      // (His joints as last drawn, moved on by how far he has gone since.)
      const was = who.group.matrixWorld.elements;
      const mx = g.x - was[12], mz = g.z - was[14], my = -this.pitch.position.y;
      if (Math.abs(mx) + Math.abs(mz) > 1) continue;
      const k = Math.hypot(was[0], was[1], was[2]);
      for (let q = 0; q < NET_BODY.length; q++) {
        const e = r.rig[NET_BODY[q].part].matrixWorld.elements, up = NET_BODY[q].up;
        net.sphere(e[12] + e[4] * up + mx, e[13] + e[5] * up + my, e[14] + e[6] * up + mz, NET_BODY[q].r * k, inside);
      }
    }
  }

  // ------------------------------------------------------------------ ad boards

  /**
   * A strip of sponsor panels, `panelM` metres long each on a face `faceH` metres tall: the canvas panel has the same
   * shape (64 px tall), so the words and marks are never stretched, whatever the board's length (the strip repeats:
   * repeat.x = length / (panelM x panels)). Each panel: its colour, LED rows top and bottom, a pixel mark and the name
   * in the pixel face at its own width, padded, centred; a dark seam between panels.
   */
  private makeBoardTexture(words: string[], bgs: number[], fgs?: string[], panelM = BOARD_WORD_M, faceH = 0.82): THREE.CanvasTexture {
    const H = 64;
    const segW = Math.round((H * panelM) / faceH);
    const c = document.createElement('canvas');
    c.width = segW * words.length;
    c.height = H;
    const g = c.getContext('2d')!;
    g.imageSmoothingEnabled = false;
    const tex = new THREE.CanvasTexture(c);
    // (In the HUD's pixel face: drawn again the moment it has loaded, see render/pixelFont.ts.)
    drawWithPixelFont(() => {
    words.forEach((w, i) => {
      const x0 = i * segW;
      const bg = bgs[i % bgs.length];
      g.fillStyle = cssHex(bg);
      g.fillRect(x0, 0, segW, H);
      // LED rows: a darker band top and bottom, and a seam at the panel's end.
      g.fillStyle = 'rgba(0,0,0,0.16)';
      g.fillRect(x0, 0, segW, 5);
      g.fillRect(x0, H - 7, segW, 7);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      g.fillRect(x0 + segW - 3, 0, 3, H);
      if (w === 'CALYNX') {
        // The studio board: the real logo (pixel art from the studio's artwork) in its blue on the white panel.
        const cell = Math.max(1, Math.floor(Math.min((segW * 0.6) / LOGO_ROWS[0].length, 44 / LOGO_ROWS.length)));
        const lw = LOGO_ROWS[0].length * cell;
        const lh = LOGO_ROWS.length * cell;
        drawRows(g, LOGO_ROWS, Math.round(x0 + (segW - lw) / 2), Math.round((H - 2 - lh) / 2), cell, cssHex(CALYNX_BLUE));
        return;
      }
      const light = ((bg >> 16) & 255) * 0.3 + ((bg >> 8) & 255) * 0.59 + (bg & 255) * 0.11 > 170;
      const fg = fgs ? fgs[i % fgs.length] : light ? '#26262e' : '#fbfbf4';
      const icon = BOARD_MARKS[w];
      const px = 4;
      const iw = icon ? icon[0].length * px : 0;
      const gap = icon ? 14 : 0;
      let size = 30;
      g.font = pxFont(size);
      let tw = g.measureText(w).width;
      const room = segW * 0.84 - iw - gap;
      if (tw > room) {
        size = Math.max(14, Math.floor(size * (room / tw)));
        g.font = pxFont(size);
        tw = g.measureText(w).width;
      }
      const left = Math.round(x0 + (segW - (iw + gap + tw)) / 2);
      if (icon) {
        const top = Math.round((H - 2 - icon.length * px) / 2);
        icon.forEach((row, ry) => {
          for (let rx = 0; rx < row.length; rx++) {
            const ch = row[rx];
            if (ch === '.') continue;
            g.fillStyle = ch === 'a' ? fg : ch === 'w' ? '#fbfbf4' : 'rgba(0,0,0,0.3)';
            g.fillRect(left + rx * px, top + ry * px, px, px);
          }
        });
      }
      g.fillStyle = fg;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(w, left + iw + gap, H / 2 - 1);
    });
    tex.needsUpdate = true;
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    // A long strip seen edge-on from the gantry: the GPU's best anisotropic filter keeps the words sharp.
    tex.anisotropy = 16;
    this.boardTex.push(tex);
    return tex;
  }

  private buildBoards(): void {
    const words = ['BLOCKY LEAGUE', 'CALYNX', 'CUBE COLA', 'HOP HOP', 'VOXEL BANK', 'CHUNKY BOOTS', 'PIXEL AIR'];
    const bgs = [0x2f6fe0, 0xfbfbf4, 0xe8443a, 0xffd23a, 0x2fae5a, 0xff8a2b, 0x8a55d8];
    const frame = new BoxBuilder();
    const h = 0.95;
    const add = (cx: number, cz: number, len: number, rot: number) => {
      frame.box(cx, h / 2, cz, len, h, 0.22, 0x2a2a30, { rotY: rot });
      const tex = this.makeBoardTexture(words, bgs, undefined, BOARD_WORD_M, h * 0.86);
      tex.repeat.x = len / (BOARD_WORD_M * words.length);
      const mat = new THREE.MeshBasicMaterial({ map: tex });
      const face = new THREE.Mesh(new THREE.PlaneGeometry(len, h * 0.86), mat);
      face.position.set(cx, h / 2, cz);
      face.rotation.y = rot;
      // Offset slightly towards the pitch.
      const nx = Math.sin(rot);
      const nz = Math.cos(rot);
      face.position.x += nx * 0.12;
      face.position.z += nz * 0.12;
      this.group.add(face);
    };
    add(0, -BOARD_Z, HALF_L * 2 + 6, 0); // far side, faces +z
    add(0, BOARD_Z, HALF_L * 2 + 6, Math.PI);
    add(-BOARD_X, 0, HALF_W * 2 + 2, Math.PI / 2);
    add(BOARD_X, 0, HALF_W * 2 + 2, -Math.PI / 2);
    const m = new THREE.Mesh(frame.build(), voxelMaterial);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
  }

  /** Park pitch (level 0): a knee-high white rail fence where the ad boards would be. */
  private buildFence(): void {
    const b = new BoxBuilder();
    const white = 0xf6f4ec;
    const run = (x1: number, z1: number, x2: number, z2: number) => {
      const len = Math.hypot(x2 - x1, z2 - z1);
      const n = Math.max(1, Math.round(len / 2.4));
      const alongX = Math.abs(x2 - x1) > Math.abs(z2 - z1);
      for (let i = 0; i <= n; i++) {
        const x = x1 + ((x2 - x1) * i) / n;
        const z = z1 + ((z2 - z1) * i) / n;
        b.box(x, 0.45, z, 0.16, 0.9, 0.16, white, { top: 0xffffff });
      }
      for (const y of [0.38, 0.78]) {
        b.box((x1 + x2) / 2, y, (z1 + z2) / 2, alongX ? len : 0.08, 0.1, alongX ? 0.08 : len, white, { top: 0xffffff });
      }
    };
    run(-BOARD_X, -BOARD_Z, BOARD_X, -BOARD_Z);
    run(-BOARD_X, BOARD_Z, BOARD_X, BOARD_Z);
    run(-BOARD_X, -BOARD_Z, -BOARD_X, BOARD_Z);
    run(BOARD_X, -BOARD_Z, BOARD_X, BOARD_Z);
    const m = new THREE.Mesh(b.build(), voxelMaterial);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
  }

  /**
   * Where fans stand when a side has no stand: small groups along the fence (the park), beside a short main
   * stand, and on the grass behind the goals until the end stands go up (level 4).
   */
  private buildStandingSpots(): void {
    const rng = this.rng;
    const L = this.layout;
    const out: { x: number; z: number; rot: number }[] = this.standSpots;
    const line = (along: 'x' | 'z', from: number, to: number, at: number, depth: number, rot: number, rows: number) => {
      let t = from;
      while (t < to) {
        // A group of 2-7, then a gap.
        const n = 2 + rng.int(6);
        for (let k = 0; k < n && t < to; k++, t += FAN_SEAT_PITCH + rng.next() * 0.25) {
          for (let r = 0; r < rows; r++) {
            if (r > 0 && !rng.chance(0.55)) continue;
            const d = at + depth * (1.02 + r * 0.98 + rng.next() * 0.18);
            const staggered = t + (r % 2 ? FAN_SEAT_PITCH * 0.42 : 0);
            out.push(along === 'x' ? { x: staggered, z: d, rot } : { x: d, z: staggered, rot });
          }
        }
        t += 1.5 + rng.next() * 4;
      }
    };
    const farSpan = L.far ? L.far.span + 1 : 0;
    const nearSpan = L.near ? L.near.span + 1 : 0;
    const rowsLong = this.level === 0 ? 1 : 2;
    // Far side (the broadcast camera's top strip), either side of a short main stand.
    if (!L.far || farSpan < HALF_L) {
      if (!L.far) line('x', -42, 42, -BOARD_Z, -1, 0, rowsLong);
      else {
        line('x', -HALF_L - 2, -farSpan, -BOARD_Z, -1, 0, 2);
        line('x', farSpan, HALF_L + 2, -BOARD_Z, -1, 0, 2);
      }
    }
    if (!L.near) line('x', -40, 40, BOARD_Z, 1, Math.PI, 1);
    else if (nearSpan < HALF_L) {
      line('x', -HALF_L, -nearSpan, BOARD_Z, 1, Math.PI, 1);
      line('x', nearSpan, HALF_L, BOARD_Z, 1, Math.PI, 1);
    }
    if (!L.left) line('z', -HALF_W + 4, HALF_W - 4, -BOARD_X, -1, -Math.PI / 2, this.level === 0 ? 1 : 3);
    if (!L.right) line('z', -HALF_W + 4, HALF_W - 4, BOARD_X, 1, Math.PI / 2, this.level === 0 ? 1 : 3);
  }

  // ------------------------------------------------------------------ stands

  /** Row profile of a stand: distance from its front edge and the seat height, one or two tiers. */
  private profile(side: Side4): { d: number; h: number; tier: number }[] {
    const spec = this.layout[side];
    const [t1, t2] = spec ? [spec.t1, spec.t2] : [0, 0];
    const rows: { d: number; h: number; tier: number }[] = [];
    for (let i = 0; i < t1; i++) rows.push({ d: i * STEP_D, h: 0.9 + i * STEP_H, tier: 1 });
    const d0 = t1 * STEP_D + 1.7;
    const h0 = 0.9 + t1 * STEP_H + 2.4;
    for (let j = 0; j < t2; j++) rows.push({ d: d0 + j * STEP_D * 1.05, h: h0 + j * STEP_H * 1.25, tier: 2 });
    return rows;
  }

  private span(side: Side4): number {
    return this.layout[side]?.span ?? (side === 'far' || side === 'near' ? HALF_L + 5 : HALF_W + 4);
  }

  /** Front edge distance from the pitch centre line for a side. */
  private front(side: Side4): number {
    return side === 'far' || side === 'near' ? STAND_Z : STAND_X;
  }

  /** Place a local (along, depth, height) point of a stand in world space. */
  private place(side: Side4, along: number, d: number): { x: number; z: number; rot: number } {
    const f = this.front(side) + d;
    switch (side) {
      case 'far': return { x: along, z: -f, rot: 0 };
      case 'near': return { x: along, z: f, rot: Math.PI };
      case 'left': return { x: -f, z: along, rot: -Math.PI / 2 };
      default: return { x: f, z: along, rot: Math.PI / 2 };
    }
  }

  /** Axis-aligned box in stand-local coordinates. */
  private standBox(b: BoxBuilder, side: Side4, along: number, d: number, y: number, len: number, depth: number, h: number, color: number, top?: number): void {
    const p = this.place(side, along, d);
    const alongX = side === 'far' || side === 'near';
    b.box(p.x, y, p.z, alongX ? len : depth, h, alongX ? depth : len, color, { top, skipBottom: y - h / 2 <= 0.01 });
  }

  /** The sides that have a stand at this level. */
  private sides(): Side4[] {
    return (['far', 'near', 'left', 'right'] as Side4[]).filter((sd) => this.layout[sd]);
  }

  private buildStands(): void {
    const b = new BoxBuilder();
    const glass = new BoxBuilder();
    const { home, away } = this.opt;
    const dome = this.level >= 5;
    for (const side of this.sides()) {
      const spec = this.layout[side]!;
      const rows = this.profile(side);
      const span = this.span(side);
      const seatCol = side === 'right' ? away : home;
      const riser = mix(seatCol, 0xffffff, 0.15);
      rows.forEach((r, i) => {
        const band = i % 5 === 4 ? shade(seatCol, 0.8) : i % 2 ? CONCRETE : CONCRETE_DARK;
        const depth = r.tier === 2 ? STEP_D * 1.05 : STEP_D;
        this.standBox(b, side, 0, r.d + depth / 2, r.h / 2, span * 2, depth, r.h, riser, band);
      });
      const t1 = rows.filter((r) => r.tier === 1);
      const t2 = rows.filter((r) => r.tier === 2);
      // Front wall with a painted band.
      this.standBox(b, side, 0, -FRONT_WALL_D / 2, 0.6, span * 2, FRONT_WALL_D, 1.2, shade(side === 'right' ? away : home, 0.9), 0xfbfbf4);
      const last = rows[rows.length - 1];
      const backD = last.d + STEP_D * 1.05;
      if (t2.length) {
        // Concourse wall between the tiers and the upper-tier fascia.
        const cd = t1[t1.length - 1].d + STEP_D;
        const ch = t2[0].h - 0.5;
        this.standBox(b, side, 0, cd + 0.85, ch / 2, span * 2, 1.7, ch, shade(CONCRETE, 0.78), shade(CONCRETE, 0.9));
        // (Its top 1 cm proud of the concourse's, its back and ends 2 cm in from the wall's: no two faces share a plane.)
        this.standBox(b, side, 0, cd + 1.54, t2[0].h - 0.895, span * 2 - 0.04, 0.28, 0.81, shade(seatCol, 0.7));
      }
      // The near stand is kept low and open so the broadcast camera looks over it; the back it turns to the
      // gantry is a dark LED ad board (the strip along the bottom of the frame), not bare concrete.
      if (side === 'near') {
        this.standBox(b, side, 0, backD + 0.3, last.h / 2 + 0.4, span * 2, 0.6, last.h + 0.8, 0x1d1f27, 0x2a2d38);
        const led = this.makeBoardTexture(
          ['BLOCKY LEAGUE', 'CUBE COLA', 'HOP HOP', 'VOXEL BANK', 'CHUNKY BOOTS', 'PIXEL AIR'],
          [0x14161d, 0x161a26, 0x14161d, 0x1a1620, 0x14161d, 0x14201a],
          ['#ffd23a', '#5cc9f2', '#ff8a2b', '#7ddc5a', '#fbfbf4', '#ff79b0'],
          BOARD_WORD_M, 1.05,
        );
        led.repeat.x = (span * 2) / (BOARD_WORD_M * 6);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(span * 2, 1.05), new THREE.MeshBasicMaterial({ map: led }));
        face.position.set(0, last.h + 0.8 - 0.62, STAND_Z + backD + 0.62);
        this.group.add(face);
        continue;
      }
      // Open end stands (level 4): a plain back wall, no roof.
      if (!spec.roof) {
        this.standBox(b, side, 0, backD + 0.3, (last.h + 1.2) / 2, span * 2, 0.6, last.h + 1.2, shade(CONCRETE, 0.92), shade(seatCol, 0.8));
        continue;
      }
      // Back wall and roof on stilts.
      const roofY = last.h + 4;
      this.standBox(b, side, 0, backD + 0.3, (roofY - 0.2) / 2, span * 2, 0.6, roofY - 0.2, dome ? FACADE : shade(CONCRETE, 0.92));
      const roofDepth = backD + 1.6;
      if (dome) {
        // The Mega Dome: a stepped canopy rising towards the pitch, a deep club-colour fascia under its
        // leading edge, and a ribbed, glazed facade on the back wall.
        const front = this.domeCanopy(b, side, span, roofDepth, roofY);
        this.standBox(b, side, 0, -0.9, (roofY - 1 + front) / 2, span * 2 + 1, 0.5, front - (roofY - 1), shade(seatCol, 0.8));
        const out = this.place(side, 0, backD + 0.6);
        if (side === 'far') this.facade(b, glass, 'z', out.z, -1, -span, span, roofY - 0.2, seatCol);
        else this.facade(b, glass, 'x', out.x, side === 'left' ? -1 : 1, -span, span, roofY - 0.2, seatCol);
      } else {
        this.standBox(b, side, 0, roofDepth / 2 - 0.6, roofY, span * 2 + 1, roofDepth, 0.35, 0xdedad0, 0xf2f0e8);
        // Fascia in the club colour.
        this.standBox(b, side, 0, -0.9, roofY - 0.5, span * 2 + 1, 0.5, 1.0, shade(seatCol, 0.8));
      }
      // Ribs under the roof.
      for (let a = -span; a <= span + 0.01; a += 6) {
        this.standBox(b, side, a, roofDepth / 2 - 0.6, roofY - 0.35, 0.3, roofDepth, 0.35, shade(0xdedad0, 0.8));
      }
      for (let a = -span + 2; a <= span; a += 12) {
        this.standBox(b, side, a, backD + 0.1, roofY / 2, 0.6, 0.6, roofY, STEEL);
      }
    }
    // Corners (the full bowl only): low stepped blocks so there are no holes.
    for (const sx of this.level >= 5 ? [-1, 1] : []) {
      for (const sz of [-1, 1]) {
        for (let i = 0; i < 9; i++) {
          const top = 0.9 + i * STEP_H;
          const x = sx * (HALF_L + 5 + 3.6);
          const z = sz * (STAND_Z + i * STEP_D + STEP_D / 2);
          b.box(x, top / 2, z, 7.2, top, STEP_D, i % 2 ? CONCRETE : CONCRETE_DARK, { skipBottom: true });
        }
      }
    }
    if (dome) this.buildCornerTowers(b, glass);
    if (!b.empty) {
      const m = new THREE.Mesh(b.build(), this.standMat);
      m.receiveShadow = true;
      // Stands don't cast: their shadow would be clipped by the moving shadow frustum into wedges on the pitch.
      m.castShadow = false;
      this.group.add(m);
    }
    if (!glass.empty) this.group.add(new THREE.Mesh(glass.build(), this.glassMat));

    if (!this.layout.far) return;
    // Stadium name on the far roof fascia + an LED ribbon on the upper-tier front.
    const farRows = this.profile('far');
    const farSpan = this.span('far');
    const roofY = farRows[farRows.length - 1].h + 4;
    // The club's name and the league's, at the type's own width (64 px to the sign's 0.95 m), repeated along it.
    const name = this.opt.homeName.toUpperCase();
    const signLen = farSpan * 2 + 1;
    const signMat = new THREE.MeshBasicMaterial();
    // (In the HUD's pixel face. Its width goes by the type's, so once the face has loaded the sign gets a new
    // texture at the new width: see render/pixelFont.ts.)
    drawWithPixelFont(() => {
    const meas = document.createElement('canvas').getContext('2d')!;
    const font = pxFont(38);
    meas.font = font;
    const gap = 72;
    const nameW = Math.ceil(meas.measureText(name).width);
    const leagueW = Math.ceil(meas.measureText('BLOCKY LEAGUE').width);
    const periodPx = Math.min(4096, nameW + leagueW + gap * 2);
    const c = document.createElement('canvas');
    c.width = periodPx;
    c.height = 64;
    const g = c.getContext('2d')!;
    g.fillStyle = cssHex(shade(home, 0.8));
    g.fillRect(0, 0, periodPx, 64);
    g.fillStyle = 'rgba(0,0,0,0.16)';
    g.fillRect(0, 0, periodPx, 5);
    g.fillRect(0, 57, periodPx, 7);
    g.fillStyle = '#fbfbf4';
    g.font = font;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(name, gap / 2, 31);
    g.fillText('BLOCKY LEAGUE', gap / 2 + nameW + gap, 31);
    // A thin bar between the words (Silkscreen has no middle dot).
    g.fillRect(Math.round(gap / 2 + nameW + gap / 2 - 2), 18, 4, 28);
    g.fillRect(periodPx - 2, 18, 2, 28);
    g.fillRect(0, 18, 2, 28);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = signLen / ((periodPx / 64) * 0.95);
    // (A name centred over the halfway line.)
    tex.offset.x = (gap / 2 + nameW / 2) / periodPx - tex.repeat.x / 2;
    signMat.map?.dispose();
    signMat.map = tex;
    });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(signLen, 0.95), signMat);
    // (The Mega Dome's deep fascia carries it higher, clear of the gantry.)
    const domeFront = roofY + 0.175 + (DOME_STEPS - 1) * DOME_RISE;
    sign.position.set(0, dome ? roofY + 1.2 : roofY - 0.5, -(STAND_Z - 0.9) + 0.27);
    this.group.add(sign);
    const t2 = farRows.filter((r) => r.tier === 2)[0];
    // Small main stand: no upper tier, no roof gantry (the floodlights come with the big stand).
    if (!t2) return;
    const words = ['BLOCKY LEAGUE', 'CUBE COLA', 'CALYNX', 'HOP HOP', 'VOXEL BANK', 'CHUNKY BOOTS', 'PIXEL AIR'];
    const ribbon = this.makeBoardTexture(words, [0x26262e, 0x2f6fe0, 0xfbfbf4, 0x26262e, 0xe8443a, 0x26262e, 0x2fae5a], undefined, BOARD_WORD_M * 0.8, 0.7);
    ribbon.repeat.x = (HALF_L * 2 + 10) / (BOARD_WORD_M * 0.8 * words.length);
    const rib = new THREE.Mesh(new THREE.PlaneGeometry(HALF_L * 2 + 10, 0.7), new THREE.MeshBasicMaterial({ map: ribbon }));
    const cd = farRows.filter((r) => r.tier === 1).length * STEP_D;
    rib.position.set(0, t2.h - 0.9, -(STAND_Z + cd + 1.55) + 0.17);
    this.group.add(rib);

    // A floodlight gantry along the far roof edge (the lamps whose glare tops the broadcast frame at night).
    const gantry = new BoxBuilder();
    const faces = new BoxBuilder();
    const fz = -(STAND_Z - 0.9);
    const gy = dome ? domeFront + 0.1 : roofY;
    for (let x = -42; x <= 42.01; x += 12) {
      // (Its back 2 cm inside the Mega Dome's ring beam, not on the beam's own face.)
      gantry.box(x, gy + 0.55, fz - 0.09, 2.2, 0.9, 0.68, 0x3a3f48);
      faces.box(x, gy + 0.5, fz + 0.28, 1.9, 0.6, 0.08, 0xfffbe0);
      this.lampHeads.push(new THREE.Vector3(x, gy + 0.5, fz + 0.5));
      // A faint haze only: a strong one lifts the whole top strip out of the dark.
      this.lampGlow.push({ size: 7, flare: 0.3 });
    }
    this.group.add(new THREE.Mesh(gantry.build(), this.standMat));
    this.group.add(new THREE.Mesh(faces.build(), new THREE.MeshBasicMaterial({ vertexColors: true })));
  }

  /**
   * Mega Dome canopy over one stand: DOME_STEPS terraces of membrane from the back wall (at roofY) up
   * towards the pitch, pale panels on the risers, steel ribs across every terrace and a ring beam along the
   * leading edge. Returns the height of the leading edge.
   */
  private domeCanopy(b: BoxBuilder, side: Side4, span: number, roofDepth: number, roofY: number): number {
    const w = roofDepth / DOME_STEPS;
    const dBack = roofDepth - 0.6;
    let top = roofY;
    for (let i = 0; i < DOME_STEPS; i++) {
      top = roofY + 0.175 + i * DOME_RISE;
      const bottom = roofY - 0.175;
      const dc = dBack - (i + 0.5) * w;
      this.standBox(b, side, 0, dc, (bottom + top) / 2, span * 2 + 1, w + 0.02, top - bottom, CANOPY_EDGE, i % 2 ? CANOPY_GLASS : CANOPY_TOP);
      for (let a = -span; a <= span + 0.01; a += 7) this.standBox(b, side, a, dc, top + 0.15, 0.35, w, 0.3, CANOPY_RIB);
    }
    // (The ring beam reaches 2 cm down into the last terrace: its underside is clear of the ribs' on the same plane.)
    this.standBox(b, side, 0, -0.75, top + 0.29, span * 2 + 1.2, 0.6, 0.62, STEEL);
    return top;
  }

  /**
   * A ribbed, glazed facade on an outside wall: the plane `axis` = `at` (a wall along the other axis from
   * a0 to a1), facing `out` (+1 / -1), from y0 up to h. Concrete fins every ~4.2 m, bands of glass between
   * them (every ~4.6 m up; into `g`), a plinth with gates at street level (y0 = 0) and a club-colour band
   * along the top.
   */
  private facade(b: BoxBuilder, g: BoxBuilder, axis: 'x' | 'z', at: number, out: number, a0: number, a1: number, h: number, col: number, y0 = 0): void {
    // Each kind of piece reaches its own depth into the wall (`sink`, 2 cm apart), so no two backs share a plane, and
    // the fins stop 2 cm under the wall's top: no z-fighting faces on the bowl's outside (the Mega Dome's corners).
    const put = (bb: BoxBuilder, a: number, y: number, len: number, hh: number, prot: number, c: number, sink: number, top?: number) => {
      const n = at + out * (prot - sink) / 2;
      if (axis === 'z') bb.box(a, y, n, len, hh, prot + sink, c, { top, skipBottom: y - hh / 2 <= 0.01 });
      else bb.box(n, y, a, prot + sink, hh, len, c, { top, skipBottom: y - hh / 2 <= 0.01 });
    };
    const L = a1 - a0;
    const n = Math.max(1, Math.round(L / 4.2));
    const step = L / n;
    if (y0 === 0) put(b, (a0 + a1) / 2, 0.65, L, 1.3, 0.3, FACADE_PLINTH, 0.02, shade(FACADE_PLINTH, 1.12));
    put(b, (a0 + a1) / 2, h - 1.3, L, 1.2, 0.4, shade(col, 0.85), 0.04, col);
    for (let k = 0; k <= n; k++) put(b, a0 + k * step, (y0 + h - 0.02) / 2, 0.7, h - y0 - 0.02, 0.55, FACADE_RIB, 0.06, 0xf2f0e8);
    for (let k = 0; k < n; k++) {
      const c = a0 + (k + 0.5) * step;
      const bw = step - 0.9;
      if (y0 === 0 && k % 4 === 1) put(b, c, 1.25, bw - 0.8, 2.5, 0.36, shade(col, 0.5), 0.08, shade(col, 0.7));
      for (let yb = y0 + 3; yb + 1.7 < h - 2.2; yb += 4.6) {
        put(g, c, yb + 0.85, bw, 1.7, 0.14, 0xffffff, 0.12);
        put(b, c, yb - 0.1, bw + 0.2, 0.2, 0.3, 0xf0eee6, 0.10);
      }
    }
  }

  /**
   * Mega Dome corners: towers closing the bowl behind the stepped corner seats, as tall as the end stands,
   * faced like the back walls outside (and glazed hospitality boxes above the seats inside), under a canopy
   * that joins the end roofs to the main stand's.
   */
  private buildCornerTowers(b: BoxBuilder, g: BoxBuilder): void {
    const endRows = this.profile('left');
    const farRows = this.profile('far');
    const endBack = endRows[endRows.length - 1].d + STEP_D * 1.05;
    const farBack = farRows[farRows.length - 1].d + STEP_D * 1.05;
    const endRoof = endRows[endRows.length - 1].h + 4;
    const h = endRoof - 0.2;
    const xIn = HALF_L + 5;
    const xSeat = xIn + 7.2;
    const xOut = STAND_X + endBack + 0.6;
    const zEnd = END_SPAN;
    const zSeat = STAND_Z + 9 * STEP_D;
    const col = this.opt.home;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const far = sz < 0;
        const zOut = far ? STAND_Z + farBack + 0.6 : zSeat;
        const box = (x0: number, x1: number, z0: number, z1: number) =>
          b.box(sx * (x0 + x1) / 2, h / 2, sz * (z0 + z1) / 2, x1 - x0, h, z1 - z0, FACADE, { skipBottom: true });
        box(xSeat, xOut, zEnd, zOut);
        if (far) box(xIn, xSeat, zSeat, zOut);
        const lo = (a: number, c: number) => Math.min(a, c);
        const hi = (a: number, c: number) => Math.max(a, c);
        // Outside: the end wall and the main (or near) side wall carry on round the corner.
        this.facade(b, g, 'x', sx * xOut, sx, lo(sz * zEnd, sz * zOut), hi(sz * zEnd, sz * zOut), h, col);
        this.facade(b, g, 'z', sz * zOut, sz, lo(sx * (far ? xIn : xSeat), sx * xOut), hi(sx * (far ? xIn : xSeat), sx * xOut), h, col);
        // Inside, over the corner seats: hospitality glazing facing the pitch.
        this.facade(b, g, 'x', sx * xSeat, -sx, lo(sz * zEnd, sz * zSeat), hi(sz * zEnd, sz * zSeat), h, col, 6.2);
        if (far) this.facade(b, g, 'z', sz * zSeat, -sz, lo(sx * xIn, sx * xSeat), hi(sx * xIn, sx * xSeat), h, col, 6.2);
        // Corner canopy: joins the end roof to the main stand's, the same stepped membrane.
        const cx0 = xIn - 0.5;
        const cz0 = zEnd - 0.5;
        const cx1 = xOut + 0.5;
        const cz1 = zOut + 0.5;
        for (let i = 0; i < 2; i++) {
          const k = i / 2;
          const x0 = cx0;
          const x1 = cx1 - (cx1 - cx0) * k;
          const z0 = cz0;
          const z1 = cz1 - (cz1 - cz0) * k;
          const top = endRoof + 0.175 + i * DOME_RISE * 1.5;
          const bottom = endRoof - 0.175;
          b.box(sx * (x0 + x1) / 2, (top + bottom) / 2, sz * (z0 + z1) / 2, x1 - x0, top - bottom, z1 - z0, CANOPY_EDGE, { top: i % 2 ? CANOPY_GLASS : CANOPY_TOP });
        }
        // (2 cm short of the canopy's ends: no rib end on the plane of its edge.)
        for (let a = cx0 + 3; a < cx1; a += 7) b.box(sx * a, endRoof + 0.33, sz * (cz0 + cz1) / 2, 0.35, 0.3, cz1 - cz0 - 0.04, CANOPY_RIB);
      }
    }
    // The ring closed over the low near stand: a chunky stepped arch springing from the near corner towers
    // (DOME_ARCH m at its crown). It always stays well above the broadcast lens (which flies at ~21-38 m,
    // highest only where the arch is far off) and so above the top of its frame, which looks down.
    // (Its own mesh: the menu orbit and the pre-match fly-in pass right through where it stands, so those
    // cameras leave it out; see setArchVisible.)
    const az = STAND_Z + 1.5;
    const ax = xSeat + 0.6;
    const ay = (x: number) => h + (DOME_ARCH - h) * (1 - (x / ax) ** 2);
    const seg = 1.6;
    const ab = new BoxBuilder();
    for (let x = -ax; x < ax - 1e-3; x += seg) {
      const x1 = Math.min(ax, x + seg);
      const ya = ay(x);
      const yb = ay(x1);
      const lo = Math.min(ya, yb) - 0.55;
      const hi = Math.max(ya, yb) + 0.55;
      ab.box((x + x1) / 2, (lo + hi) / 2, az, x1 - x + 0.02, hi - lo, 1.3, ARCH, { top: shade(ARCH, 1.06) });
    }
    const arch = new THREE.Mesh(ab.build(), this.standMat);
    arch.receiveShadow = true;
    arch.castShadow = false;
    this.arch = arch;
    this.group.add(arch);
  }

  /**
   * The Mega Dome's arch over the near stand: shown to the match cameras (it is always above the broadcast
   * frame), hidden for the menu orbit and the pre-match fly-in, whose paths cut straight through it.
   */
  setArchVisible(on: boolean): void {
    if (this.arch) this.arch.visible = on;
  }

  private buildCrowd(): void {
    // (Its own random stream: how many fans come never moves the trees, cars or lamps drawn after it.)
    const rng = new Rng(((this.opt.seed ?? 42) ^ 0x5eed) >>> 0);
    // How full the stands look (render/crowdFans.ts crowdFill: a park about 4 in 10, the top flight all but sold
    // out), and fewer fans on lower graphics settings (the crowd is the biggest vertex cost).
    const quality = this.opt.crowdQuality ?? 'high';
    const fill = crowdFill(this.opt.attendance) * CROWD_DENSITY[quality];
    // Fans come in groups: runs of friends along a row share a team and a shirt (3-4 in a busy ground, 1-4 in a
    // quiet one), so the stands read as blocks of colour rather than per-seat noise. A ground that isn't full fills
    // its front rows and the middle of each stand first.
    type Seat = {
      x: number; y: number; z: number; rot: number; team: number; run: number; edge: boolean;
      /** A stand seat (sitters need one), the seat colour, and the card the fan holds in a big match (-1 none). */
      stand: boolean; seatCol: number; card: number;
      /** Side-stand tifos: a row holding scarves up, and the colour block the fan's shirt belongs to (-1 none). */
      scarf?: boolean; block?: number;
    };
    const seats: Seat[] = [];
    let run = 0;
    const busy = fill >= 0.7;
    const meanRun = busy ? 3.5 : 2.5;
    const { home, away } = this.opt;
    // The card display: the middle of the main stand's lower tier, every seat taken, the home club's crest.
    const cardTier = this.opt.bigMatch && this.layout.far ? this.profile('far').filter((r) => r.tier === 1).length : 0;
    const cardCols = Math.floor((2 * CARD_HALF_W) / FAN_SEAT_PITCH) + 1;
    const firstCardX = -(cardCols - 1) * FAN_SEAT_PITCH * 0.5;
    for (const side of this.sides()) {
      const rows = this.profile(side);
      const span = this.span(side) - 0.5;
      // Every fan faces the pitch (place() turns the end stands the other way round).
      const rot0 = this.place(side, 0, 0).rot;
      const face = side === 'left' || side === 'right' ? -rot0 : rot0;
      const seatCol = shade(side === 'right' ? away : home, 0.85);
      rows.forEach((r, i) => {
        const back = rows.length > 1 ? i / (rows.length - 1) : 0;
        const rowFill = clamp(fill + (1 - fill) * 0.6 * (0.5 - back), 0, 1);
        let runLeft = 0;
        let runTeam = 0;
        const cardRow = side === 'far' && i < cardTier;
        // Stagger ordinary rows so heads read separately. The crest needs its cards in a straight grid.
        const rowAnchor = firstCardX + (!cardRow && i % 2 ? FAN_SEAT_PITCH * 0.5 : 0);
        const firstSeatX = rowAnchor - Math.floor((rowAnchor + span) / FAN_SEAT_PITCH) * FAN_SEAT_PITCH;
        for (let seat = 0; firstSeatX + seat * FAN_SEAT_PITCH <= span + 0.001; seat++) {
          const t = firstSeatX + seat * FAN_SEAT_PITCH;
          // Leave the rows under the fan banners empty (and the seats beside them, so no raised arm reaches into one:
          // a banner is 10 m wide, a fan's reach 0.53 m).
          if (side === 'far' && i <= 3 && this.bannerX.some((bx) => Math.abs(t - bx) < 5.6)) {
            runLeft = 0;
            continue;
          }
          const cardCol = Math.round((t - firstCardX) / FAN_SEAT_PITCH);
          const inCards = cardRow && cardCol >= 0 && cardCol < cardCols;
          if (runLeft <= 0) {
            // This seat's chance (busier mid-stand when the ground isn't full), as the chance a group sits down here.
            const f = clamp(rowFill * (1 + (1 - fill) * 0.45 * (1 - (2 * Math.abs(t)) / span)), 0, 1);
            if (!inCards && !rng.chance(f >= 1 ? 1 : f / (meanRun * (1 - f) + f))) continue;
            run++;
            runLeft = busy ? (rng.chance(0.5) ? 3 : 4) : 1 + rng.int(4);
            // Away fans are packed into one end, in blocks; a few neutrals among the home support.
            runTeam = side === 'right' ? (rng.chance(0.88) ? 1 : 0) : rng.chance(0.05) && !inCards ? 2 : 0;
          }
          runLeft--;
          const depth = r.tier === 2 ? STEP_D * 1.05 : STEP_D;
          // Keep card holders aligned so the crest has straight edges.
          const p = this.place(side, t + (inCards ? 0 : (rng.next() - 0.5) * 0.04), r.d + depth * 0.45);
          const card = inCards
            ? cardColor(this.opt.crests?.[0] ?? null, home, cardCol, i, cardCols, cardTier)
            : -1;
          // The side stands' tifos (the home club's): a row of scarves held up every fourth row, and the lower tier
          // in blocks of the club's two colours, 7 m wide.
          const long = side === 'far' || side === 'near';
          seats.push({
            x: p.x, y: r.h, z: p.z, rot: face, team: inCards ? 0 : runTeam, run, edge: Math.abs(t) > span - 1.6,
            stand: true, seatCol, card,
            scarf: long && i % 4 === 2, block: long && r.tier === 1 ? Math.floor((t + 700) / 7) % 2 : -1,
          });
          if (rng.chance(0.08)) this.seatSpots.push(new THREE.Vector3(p.x, r.h + 1.2, p.z));
        }
      });
    }
    // No stand on a side: fans stand along the fence / on the grass bank, facing the pitch.
    for (const sp of this.standSpots) {
      if (!rng.chance(Math.min(1, fill * 1.1))) continue;
      const away = sp.x > HALF_L + 2 ? rng.chance(0.8) : false;
      const rot = Math.abs(Math.abs(sp.rot) - Math.PI / 2) < 0.01 ? -sp.rot : sp.rot;
      seats.push({
        x: sp.x, y: 0, z: sp.z, rot, team: away ? 1 : rng.chance(0.06) ? 2 : 0, run: ++run, edge: false,
        stand: false, seatCol: 0, card: -1,
      });
    }
    if (seats.length === 0) return;

    // A cap per graphics setting (the crowd is the biggest vertex cost): thin evenly, never a card holder.
    const cap = CROWD_MAX[quality];
    if (seats.length > cap) {
      const keep = cap / seats.length;
      for (let i = seats.length - 1; i >= 0; i--) if (seats[i].card < 0 && !rng.chance(keep)) seats.splice(i, 1);
    }

    // Every fan one of the game's footballers (render/crowdFans.ts). Far from the camera: one merged mesh, a painted
    // head (fanFarGeometry). Close to it (crowdLod): the full body and a modelled head per variant.
    const full = quality !== 'low';
    const n = seats.length;
    const mats = this.matrixFor(seats, rng);
    const phase = new Float32Array(n);
    const team = new Float32Array(n);
    // (Packed: a fan's colours as 0xRRGGBB numbers, his ways in one vec4. See crowdFans.ts FAN_ATTRS.)
    const fan = new Float32Array(n * 4);
    const cols = new Float32Array(n * 4);
    const seatC = new Float32Array(n);
    const shirtC = new Float32Array(n * 3);
    const headOf = new Int32Array(n);
    const col = new THREE.Color();
    const put = (arr: Float32Array, i: number, hex: number) => {
      col.setHex(hex);
      arr[i * 3] = col.r; arr[i * 3 + 1] = col.g; arr[i * 3 + 2] = col.b;
    };
    // Every colour is the match's clubs' own (their kit's first and second colours), so any club, made by anyone, fills
    // its ground in its colours. (No pure blue among the neutrals: keep well clear of a blue and red stripe.)
    const kit2 = [this.opt.home2 ?? 0xf6f4ec, this.opt.away2 ?? 0xf6f4ec];
    const neutral = [0xe8443a, 0xffd23a, 0x2fae5a, 0xf6f4ec, 0x2a2a30, 0xff79b0, 0x8a55d8];
    const jackets = [0x2b3245, 0x24252b, 0x6b6f78, 0x4f5a3a, 0x5a3a2a];
    // (The blocks' second colour never makes a blue and red stripe with the first: core/noStripeClash.ts.)
    const homeBlock2 = stripeSafeSecond(home, kit2[0]);
    const headW = FAN_HEADS.map((h) => h.weight);
    const headSum = headW.reduce((a, b) => a + b, 0);
    let lastRun = -1;
    let kitCol = home;
    let shirt = home;
    seats.forEach((s, i) => {
      if (s.run !== lastRun) {
        // One shirt per run of friends: mostly the club's first colour, some its second, a few white or neutral.
        lastRun = s.run;
        const k = s.team === 1 ? 1 : 0;
        kitCol = s.team === 0 ? home : s.team === 1 ? away : rng.chance(0.5) ? home : rng.pick(neutral);
        const r = rng.next();
        shirt = s.team === 2 ? kitCol : r < 0.72 ? kitCol : r < 0.88 ? kit2[k] : r < 0.95 ? 0xf6f4ec : rng.pick(neutral);
      }
      const blockShirt = s.team === 0 && s.block !== undefined && s.block >= 0 && s.card < 0 ? (s.block ? homeBlock2 : home) : -1;
      put(shirtC, i, shade(blockShirt >= 0 ? blockShirt : shirt, 0.94 + rng.next() * 0.08));
      cols.set([rng.pick(SKIN), rng.pick(HAIR), kitCol === 0xf6f4ec ? kit2[s.team === 1 ? 1 : 0] : kitCol, rng.pick(jackets)], i * 4);
      seatC[i] = s.seatCol;
      let h = rng.next() * headSum;
      let v = 0;
      while (v < FAN_HEADS.length - 1 && h >= headW[v]) h -= headW[v++];
      headOf[i] = v;
      // How he supports: arms up at the big moments, clapping, pointing, or a scarf held out; some sit till it matters.
      const pr = rng.next();
      const pose = s.card >= 0 ? FAN_POSE.cheer : s.scarf && full && s.team === 0 ? FAN_POSE.scarf : pr < 0.42 ? FAN_POSE.cheer : pr < 0.68 ? FAN_POSE.clap : pr < 0.8 ? FAN_POSE.point : full ? FAN_POSE.scarf : FAN_POSE.clap;
      const sits = full && s.stand && s.card < 0 && !s.scarf && rng.chance(busy ? 0.2 : 0.35);
      const cloth = (rng.chance(0.22) ? 1 : 0) + (full && rng.chance(0.25) ? 2 : 0);
      fan.set([rng.next(), pose + 4 * cloth, (sits ? 1 : 0) + (s.card >= 0 ? 2 : 0), v], i * 4);
      phase[i] = fan[i * 4];
      team[i] = s.team;
    });
    const inst = (a: Float32Array, w: number) => new THREE.InstancedBufferAttribute(a, w);
    const mk = (geo: THREE.BufferGeometry, head: boolean | 'far', count: number, src: { team: Float32Array; fan: Float32Array; cols: Float32Array; seat: Float32Array; shirt: Float32Array }) => {
      geo.setAttribute('aTeam', inst(src.team, 1));
      geo.setAttribute('aFan', inst(src.fan, 4));
      geo.setAttribute('aCols', inst(src.cols, 4));
      geo.setAttribute('aSeat', inst(src.seat, 1));
      const mat = fanMaterial(this.crowdUniforms, head);
      this.crowdMats.push(mat);
      const im = new THREE.InstancedMesh(geo, mat, count);
      im.instanceColor = inst(src.shirt, 3);
      im.frustumCulled = false;
      im.receiveShadow = true;
      this.group.add(im);
      this.crowdMeshes.push(im);
      return im;
    };
    const farMesh = mk(fanFarGeometry(), 'far', n, { team, fan, cols, seat: seatC, shirt: shirtC });
    const nearFlag = new THREE.InstancedBufferAttribute(new Float32Array(n), 1);
    nearFlag.setUsage(THREE.DynamicDrawUsage);
    farMesh.geometry.setAttribute('aNear', nearFlag);
    for (let i = 0; i < n; i++) farMesh.setMatrixAt(i, mats[i]);
    farMesh.instanceMatrix.needsUpdate = true;
    const nearCap = Math.min(n, CROWD_NEAR[quality]);
    if (nearCap > 0) {
      const room = () => ({
        team: new Float32Array(nearCap), fan: new Float32Array(nearCap * 4), cols: new Float32Array(nearCap * 4),
        seat: new Float32Array(nearCap), shirt: new Float32Array(nearCap * 3),
      });
      const parts = [mk(fanBodyGeometry(true), false, nearCap, room()), ...FAN_HEADS.map((_, v) => mk(fanHeadGeometry(v), true, nearCap, room()))];
      for (const im of parts) {
        im.count = 0;
        im.visible = false;
        im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      }
      this.lod = {
        far: farMesh, near: parts, headOf, team, fan, cols, seat: seatC, shirt: shirtC, cap: nearCap, at: new THREE.Vector3(1e9, 0, 0), dir: new THREE.Vector3(), fov: 0,
        key: new Float64Array(n), picked: new Int32Array(nearCap), nPicked: 0, fill: new Int32Array(parts.length),
      };
    }

    // The card display: each card holder's card in its crest colour, up at a big match's kick-off.
    const holders = seats.map((s, i) => ({ s, i })).filter(({ s }) => s.card >= 0);
    if (holders.length) {
      const cm = fanCardMaterial(this.crowdUniforms);
      this.crowdMats.push(cm);
      const cards = new THREE.InstancedMesh(fanCardGeometry(), cm, holders.length);
      holders.forEach(({ s, i }, k) => {
        cards.setMatrixAt(k, mats[i]);
        cards.setColorAt(k, col.setHex(s.card));
      });
      cards.frustumCulled = false;
      this.group.add(cards);
    }

    // Some fans wave the club's flag (its crest on its colours; the away end the visitors'), held beside them (clear of
    // their own head and their neighbours' hands), never at the very end of a row where it would poke past the stand.
    // (And along the side stands, a flag every 7 m in the rows a couple up from the front.)
    const interval = (s: { x: number; z: number; y: number; stand: boolean }) =>
      s.stand && Math.abs(s.z) > HALF_W + 3 && s.y > 1.4 && s.y < 2.7 && Math.abs((((s.x + 3.5) % 7) + 7) % 7 - 3.5) < 0.59;
    const flagSeats = seats.map((s, i) => ({ s, i })).filter(({ s, i }) => !s.edge && s.card < 0 && fan[i * 4 + 2] < 0.5 && (interval(s) || rng.chance(0.03)));
    // (A cloth in 6 strips, for the ripple; both faces drawn. The pole from under his hand to the cloth's top.)
    const fg = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 6, 1);
    fg.translate(FLAG_POLE_X + 0.03 + FLAG_W / 2, FLAG_Y0 + FLAG_H / 2, 0);
    const poleTop = FLAG_Y0 + FLAG_H + 0.04;
    const pole = new THREE.BoxGeometry(0.05, poleTop - 0.67, 0.05);
    pole.translate(FLAG_POLE_X, (poleTop + 0.67) / 2, 0);
    const flags = new THREE.InstancedMesh(fg, this.flagMaterial(), flagSeats.length);
    const poles = new THREE.InstancedMesh(pole, this.crowdMaterial(), flagSeats.length);
    const fPhase = new Float32Array(flagSeats.length);
    const fTeam = new Float32Array(flagSeats.length);
    const fWhich = new Float32Array(flagSeats.length);
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const m4 = new THREE.Matrix4();
    flagSeats.forEach(({ s, i }, k) => {
      q.setFromAxisAngle(up, s.rot);
      m4.compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(1, 1, 1));
      flags.setMatrixAt(k, m4);
      poles.setMatrixAt(k, m4);
      poles.setColorAt(k, col.setHex(0x8a5a36));
      fPhase[k] = phase[i];
      fTeam[k] = team[i];
      fWhich[k] = s.team === 1 ? 1 : 0;
    });
    flags.geometry.setAttribute('aFlag', new THREE.InstancedBufferAttribute(fWhich, 1));
    for (const im of [flags, poles]) {
      im.geometry.setAttribute('aPhase', new THREE.InstancedBufferAttribute(fPhase, 1));
      im.geometry.setAttribute('aTeam', new THREE.InstancedBufferAttribute(fTeam, 1));
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      im.frustumCulled = false;
      this.group.add(im);
    }
  }

  /** Each fan's place, turn (a little off square, but a card holder dead square) and size. */
  private matrixFor(seats: readonly { x: number; y: number; z: number; rot: number; card: number }[], rng: Rng): THREE.Matrix4[] {
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    return seats.map((s) => {
      q.setFromAxisAngle(up, s.rot + (s.card >= 0 ? 0 : (rng.next() - 0.5) * 0.3));
      const sc = s.card >= 0 ? 1 : 0.95 + rng.next() * 0.10;
      return new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), q, new THREE.Vector3(sc, sc, sc));
    });
  }

  /**
   * The fans' flags: the home club's crest on its colours, the away club's in the away end (both from the match's own
   * clubs: core/crest.ts, whoever made them), on one texture; the cloth waves like the plain crowd flags.
   */
  private flagMaterial(): THREE.Material {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 80;
    const g = c.getContext('2d')!;
    const sides: [number, Int32Array | null, string][] = [
      [this.opt.home, this.opt.crests?.[0] ?? null, (this.opt.homeShort || this.opt.homeName.split(' ')[0]).toUpperCase()],
      [this.opt.away, this.opt.crests?.[1] ?? null, (this.opt.awayShort || this.opt.awayName.split(' ')[0]).toUpperCase()],
    ];
    const tex = new THREE.CanvasTexture(c);
    // (A club with no crest gets its short name, in the HUD's pixel face once it has loaded: render/pixelFont.ts.)
    drawWithPixelFont(() => {
    sides.forEach(([bg, crest, short], k) => {
      const x0 = k * 128;
      g.fillStyle = '#fbfbf4';
      g.fillRect(x0, 0, 128, 80);
      g.fillStyle = cssHex(bg);
      g.fillRect(x0 + 4, 4, 120, 72);
      if (crest) {
        // The crest, two canvas pixels per crest pixel, centred.
        for (let y = 0; y < 30; y++) {
          for (let x = 0; x < 26; x++) {
            const v = crest[y * 26 + x];
            if (v < 0) continue;
            g.fillStyle = cssHex(v);
            g.fillRect(x0 + 38 + x * 2, 10 + y * 2, 2, 2);
          }
        }
      } else {
        g.fillStyle = '#fbfbf4';
        g.font = pxFont(30);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(short.slice(0, 4), x0 + 64, 42, 110);
      }
    });
    tex.needsUpdate = true;
    });
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    // (Both faces: the crest shows through from behind, as on a real flag.)
    const mat = new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide });
    this.crowdMats.push(mat);
    mat.onBeforeCompile = (sh) => {
      this.flagUniforms(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${this.flagDecl()}\nattribute float aFlag;`)
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv.x = vMapUv.x * 0.5 + aFlag * 0.5;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FLAG_MOTION}`);
    };
    mat.customProgramCacheKey = () => 'crowd-crest-flag-2';
    return mat;
  }

  /** The fans' flags and poles: they hop with their bearer, and the cloth (past the pole) waves to and fro. */
  private crowdMaterial(): THREE.Material {
    const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
    this.crowdMats.push(mat);
    mat.onBeforeCompile = (sh) => {
      this.flagUniforms(sh);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>\n${this.flagDecl()}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>\n${FLAG_MOTION}`);
    };
    mat.customProgramCacheKey = () => 'crowd-sway-2';
    return mat;
  }

  /** The hand flags' shared uniforms (FLAG_MOTION). */
  private flagUniforms(sh: { uniforms: Record<string, THREE.IUniform> }): void {
    const u = this.crowdUniforms;
    sh.uniforms.uTime = u.uTime;
    sh.uniforms.uHypeHome = u.uHypeHome;
    sh.uniforms.uHypeAway = u.uHypeAway;
    bindTifoZone(sh.uniforms, u);
  }

  private flagDecl(): string {
    return `attribute float aPhase;\nattribute float aTeam;\nuniform float uTime;\nuniform float uHypeHome;\nuniform float uHypeAway;\n${TIFO_ZONE_GLSL}`;
  }

  // ------------------------------------------------------------------ floodlights

  private buildFloodlights(): void {
    const b = new BoxBuilder();
    const lamps = new BoxBuilder();
    for (const t of FLOODLIGHT_TOWERS) {
      {
        // (one mast per corner)
        const x = t.x;
        const z = t.z;
        const h = t.h - 1.6;
        b.box(x, h / 2, z, 0.9, h, 0.9, STEEL);
        b.box(x, h / 2, z, 1.4, 0.4, 1.4, shade(STEEL, 1.2));
        const rot = Math.atan2(-x, -z) + Math.PI;
        b.box(x, h + 1.6, z, 6, 3.4, 0.6, 0x3a3f48, { rotY: rot });
        this.lampHeads.push(new THREE.Vector3(x - Math.sign(x) * 0.8, h + 1.6, z - Math.sign(z) * 0.8));
        this.lampGlow.push({ size: 18, flare: 0.8 });
        for (let i = 0; i < 4; i++) {
          for (let j = 0; j < 2; j++) {
            const ox = (i - 1.5) * 1.35;
            const oy = h + 0.9 + j * 1.4;
            const cx = x + ox * Math.cos(rot) + 0.35 * Math.sin(rot);
            const cz = z - ox * Math.sin(rot) + 0.35 * Math.cos(rot);
            lamps.box(cx, oy, cz, 1.1, 1.1, 0.25, 0xfffbe0, { rotY: rot });
          }
        }
      }
    }
    const m = new THREE.Mesh(b.build(), this.standMat);
    m.castShadow = false;
    this.group.add(m);
    const l = new THREE.Mesh(lamps.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.group.add(l);
  }

  /**
   * Portable lamp towers (levels 0-2 at night): a yellow trailer, a telescopic mast and a four-lamp head
   * aimed across the pitch.
   */
  private buildPortableLights(): void {
    const b = new BoxBuilder();
    const lamps = new BoxBuilder();
    for (const t of PORTABLE_LIGHTS) {
      const sz = Math.sign(t.z);
      // Trailer, wheels, outriggers.
      b.box(t.x, 0.75, t.z, 2.6, 0.9, 1.4, 0xffc21a, { top: 0xffd84a });
      for (const wx of [-0.8, 0.8]) b.box(t.x + wx, 0.3, t.z, 0.6, 0.6, 1.6, 0x2a2a30);
      b.box(t.x, 0.2, t.z, 3.6, 0.14, 0.2, 0x3a3f48);
      // Mast and head.
      const h = t.h;
      b.box(t.x, (h - 0.6) / 2 + 1, t.z, 0.26, h - 1.6, 0.26, STEEL);
      b.box(t.x, h, t.z + sz * 0.1, 2.6, 1.3, 0.34, 0x3a3f48);
      for (let i = 0; i < 2; i++) {
        for (let j = 0; j < 2; j++) {
          lamps.box(t.x + (i - 0.5) * 1.15, h - 0.3 + j * 0.62, t.z - sz * 0.1, 1.0, 0.5, 0.12, 0xfffbe0);
        }
      }
      this.lampHeads.push(new THREE.Vector3(t.x, h, t.z - sz * 0.4));
      this.lampGlow.push({ size: 8, flare: 0.9 });
    }
    const m = new THREE.Mesh(b.build(), voxelMaterial);
    m.castShadow = true;
    const l = new THREE.Mesh(lamps.build(), new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.group.add(m, l);
    this.portable.push(m, l);
  }

  /** Subtle night vignette: a clip-space quad (no camera maths), drawn after everything else. */
  private buildVignette(): void {
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthTest: false, depthWrite: false, fog: false,
      uniforms: { uStrength: { value: 0.62 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform float uStrength; varying vec2 vUv;
        void main() {
          vec2 q = vUv - 0.5;
          float r = length(q * vec2(1.0, 0.82)) * 1.42;
          float a = smoothstep(0.42, 1.1, r) * uStrength;
          gl_FragColor = vec4(0.012, 0.02, 0.06, a);
        }`,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false;
    quad.renderOrder = 50;
    this.vignette = quad;
    this.group.add(quad);
  }

  /** Night: glowing floodlight halos and a starry sky. */
  setTimeOfDay(t: 'day' | 'sunset' | 'night'): void {
    const night = t === 'night';
    if (night && !this.masts && this.portable.length === 0) this.buildPortableLights();
    for (const o of this.portable) o.visible = night;
    if (night && !this.vignette && !this.opt.preview) this.buildVignette();
    if (this.vignette) this.vignette.visible = night;
    if (night && this.glows.length === 0) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const g = c.getContext('2d')!;
      const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,240,1)');
      grad.addColorStop(0.25, 'rgba(255,250,220,0.55)');
      grad.addColorStop(1, 'rgba(255,250,220,0)');
      g.fillStyle = grad;
      g.fillRect(0, 0, 64, 64);
      const tex = new THREE.CanvasTexture(c);
      const mat = new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
      for (let i = 0; i < this.lampHeads.length; i++) {
        const sp = new THREE.Sprite(mat);
        sp.position.copy(this.lampHeads[i]);
        const size = this.lampGlow[i].size;
        sp.scale.set(size, size, 1);
        this.group.add(sp);
        this.glows.push(sp);
      }
      const n = 600;
      const pos = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const e = 0.12 + Math.random() * 1.2;
        const r = 600;
        pos[i * 3] = Math.cos(a) * Math.cos(e) * r;
        pos[i * 3 + 1] = Math.sin(e) * r;
        pos[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.stars = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false }));
      this.group.add(this.stars);
    }
    for (const g of this.glows) g.visible = night;
    if (this.stars) this.stars.visible = night;
    // Floodlit night: the lawn keeps its light (and its colour: a saturation push against the cool key), while
    // everything the lamps aren't aimed at falls away: near-black concrete, the crowd in half light, the world
    // outside in the dark.
    const stand = night ? NIGHT.stand : [1, 1, 1];
    const crowd = night ? NIGHT.crowd : [1, 1, 1];
    const outer = night ? NIGHT.outer : [1, 1, 1];
    this.standMat.color.setRGB(stand[0], stand[1], stand[2]);
    for (const m of this.crowdMats) m.color.setRGB(crowd[0], crowd[1], crowd[2]);
    for (const m of this.bannerMats) m.color.setRGB(crowd[0] * 0.85, crowd[1] * 0.82, crowd[2] * 0.8);
    this.outerMat.color.setRGB(outer[0], outer[1], outer[2]);
    this.glassMat.color.setHex(night ? GLASS.night : t === 'sunset' ? GLASS.sunset : GLASS.day);
    this.groundMat.color.setRGB(outer[0], outer[1], outer[2]);
    this.grassSat.value = night ? NIGHT.grassSat : 1;
    // Golden hour: the low orange sun and peach sky warm the lawn (R/G ~0.8 at the broadcast camera, from
    // ~0.7 by day); this tint keeps it bright, living grass rather than khaki.
    if (t === 'sunset') this.grassMat.color.setRGB(SUNSET_GRASS[0], SUNSET_GRASS[1], SUNSET_GRASS[2]);
    else if (night) this.grassMat.color.setRGB(NIGHT.grass[0], NIGHT.grass[1], NIGHT.grass[2]);
    else this.grassMat.color.setRGB(1, 1, 1);
    if (t === 'sunset') this.lineMat.color.setRGB(SUNSET_LINE[0], SUNSET_LINE[1], SUNSET_LINE[2]);
    else this.lineMat.color.setRGB(1, 1, 1);
    this.night = night;
    for (const f of this.flares) f.visible = false;
    for (const c of this.clouds) {
      const m = (c as THREE.Mesh).material as THREE.MeshBasicMaterial;
      m.color.setHex(night ? 0x3a4a78 : t === 'sunset' ? 0xffd2b0 : 0xffffff);
    }
  }

  // ------------------------------------------------------------------ outside world (a wink at hop-across-the-road games)

  private buildSurroundings(): void {
    const rng = this.rng;
    const g = new BoxBuilder();
    const preview = !!this.opt.preview;
    // Ground tiles in alternating lanes.
    const R = preview ? 100 : 230;
    for (let z = -R; z < R; z += 6) {
      const lane = Math.floor(z / 6);
      g.box(0, -0.35, z + 3, R * 2, 0.5, 6, lane % 2 ? GRASS_OUT_A : shade(GRASS_OUT_B, 0.98));
    }
    // Roads encircling the ground.
    const roadZ = preview ? [] : [-(STAND_Z + 33), STAND_Z + 19];
    for (const rz of roadZ) {
      g.box(0, -0.08, rz, R * 2, 0.06, 7, ROAD);
      for (let x = -R; x < R; x += 4) g.box(x, -0.04, rz, 1.8, 0.02, 0.22, 0xf6f4ec);
      g.box(0, -0.06, rz - 3.9, R * 2, 0.1, 0.8, shade(CONCRETE, 1.05));
      g.box(0, -0.06, rz + 3.9, R * 2, 0.1, 0.8, shade(CONCRETE, 1.05));
    }
    // A river beyond the far road with sandy banks.
    const riverZ = -(STAND_Z + 52);
    if (!preview) {
      // (2 cm above the ground tiles' top it runs through: level with it, water and grass z-fought.)
      g.box(0, -0.18, riverZ, R * 2, 0.2, 10, WATER);
      g.box(0, -0.12, riverZ - 5.6, R * 2, 0.12, 1.4, SAND);
      g.box(0, -0.12, riverZ + 5.6, R * 2, 0.12, 1.4, SAND);
    }
    // Car park strip behind the end stands.
    for (const sx of preview ? [] : [-1, 1]) {
      const px = sx * (STAND_X + 24);
      g.box(px, -0.07, 0, 12, 0.06, 70, shade(ROAD, 1.15));
      for (let z = -32; z <= 32; z += 3.2) g.box(px, -0.03, z, 11, 0.02, 0.14, 0xf6f4ec);
    }
    const ground = new THREE.Mesh(g.build(), this.groundMat);
    ground.receiveShadow = true;
    this.group.add(ground);
    this.outside.push(ground);

    // Trees: trunk + stacked cubes.
    const t = new BoxBuilder();
    const tree = (x: number, z: number) => {
      if (this.zones.some((q) => Math.abs(x - q.x) < q.hx + 2 && Math.abs(z - q.z) < q.hz + 2)) return;
      const h = 0.9 + rng.next() * 1.2;
      const w = 1.8 + rng.next() * 1.4;
      t.box(x, h / 2, z, 0.55, h, 0.55, TRUNK);
      const leaf = rng.pick([LEAF_A, LEAF_B, LEAF_C]);
      const tiers = 1 + rng.int(3);
      let y = h;
      for (let i = 0; i < tiers; i++) {
        const s = w * (1 - i * 0.22);
        const th = 1.1 + rng.next() * 0.9;
        t.box(x, y + th / 2, z, s, th, s, shade(leaf, 1 - i * 0.04), { top: shade(leaf, 1.08) });
        y += th;
      }
    };
    const avoid = (x: number, z: number) =>
      (Math.abs(x) < STAND_X + 34 && Math.abs(z) < STAND_Z + 26) ||
      roadZ.some((rz) => Math.abs(z - rz) < 5) ||
      Math.abs(z - riverZ) < 7.5 ||
      (Math.abs(Math.abs(x) - (STAND_X + 24)) < 8 && Math.abs(z) < 38);
    for (let i = 0; i < (preview ? 0 : 520); i++) {
      const x = (rng.next() - 0.5) * R * 2;
      const z = (rng.next() - 0.5) * R * 2;
      if (avoid(x, z)) continue;
      tree(Math.round(x / 2) * 2, Math.round(z / 2) * 2);
    }
    // Dense tree line hugging the stadium so the stands sit in a park.
    for (let x = -STAND_X - 26; x <= STAND_X + 26; x += 3.2 + rng.next() * 2) {
      if (rng.chance(0.8)) tree(x, -(STAND_Z + 26 + rng.next() * 1.5));
      if (!preview && rng.chance(0.8)) tree(x, STAND_Z + 13.5 + rng.next() * 1.5);
    }
    // Smaller grounds sit among the trees: a staggered belt of them wherever a side has no stand (and beside
    // a short one), a few metres behind the fans at the fence.
    if (this.level < 5) {
      const lamps = !this.masts ? PORTABLE_LIGHTS : [];
      const clearOfLamps = (x: number, z: number) => lamps.every((l) => Math.hypot(x - l.x, z - l.z) > 3.2);
      const belt = (along: 'x' | 'z', from: number, to: number, at: number, dir: number) => {
        for (let row = 0; row < 3; row++) {
          for (let a = from + rng.next() * 2; a < to; a += 3 + rng.next() * 1.8) {
            if (!rng.chance(0.82)) continue;
            const d = dir * (at + row * 3.4 + rng.next() * 1.4);
            const x = along === 'x' ? a : d;
            const z = along === 'x' ? d : a;
            if (clearOfLamps(x, z)) tree(x, z);
          }
        }
      };
      const L = this.layout;
      const farEnd = L.far ? L.far.span + 2 : -1;
      const longAt = BOARD_Z + 6.5;
      if (!L.far) belt('x', -BOARD_X - 8, BOARD_X + 8, longAt, -1);
      else if (farEnd < HALF_L) {
        belt('x', -BOARD_X - 8, -farEnd, longAt, -1);
        belt('x', farEnd, BOARD_X + 8, longAt, -1);
      }
      const nearEnd = L.near ? L.near.span + 2 : -1;
      if (!L.near) belt('x', -BOARD_X - 8, BOARD_X + 8, longAt, 1);
      else if (nearEnd < HALF_L) {
        belt('x', -BOARD_X - 8, -nearEnd, longAt, 1);
        belt('x', nearEnd, BOARD_X + 8, longAt, 1);
      }
      if (!L.left) belt('z', -BOARD_Z - 4, BOARD_Z + 4, BOARD_X + 6, -1);
      if (!L.right) belt('z', -BOARD_Z - 4, BOARD_Z + 4, BOARD_X + 6, 1);
    }
    const trees = new THREE.Mesh(t.build(), this.outerMat);
    trees.castShadow = true;
    trees.receiveShadow = true;
    this.group.add(trees);
    this.outside.push(trees);

    // Traffic.
    const carCols = [0xe8443a, 0x2f6fe0, 0xffd23a, 0xf6f4ec, 0x2fae5a, 0xff8a2b, 0x8a55d8];
    const laneSpeed = new Map<number, number>();
    roadZ.forEach((rz, ri) => {
      for (let i = 0; i < 7; i++) {
        const cb = new BoxBuilder();
        const c = rng.pick(carCols);
        const truck = rng.chance(0.25);
        const len = truck ? 5.2 : 3.2;
        cb.box(0, 0.55, 0, len, 0.8, 1.7, c, { top: shade(c, 1.1) });
        cb.box(truck ? len / 2 - 0.9 : -0.2, 1.25, 0, truck ? 1.6 : 1.8, 0.7, 1.55, truck ? c : 0xcfeaf7, { top: truck ? shade(c, 1.1) : 0xf6f4ec });
        for (const wx of [-len / 2 + 0.7, len / 2 - 0.7]) for (const wz of [-0.85, 0.85]) cb.box(wx, 0.28, wz, 0.6, 0.56, 0.24, 0x2a2a30);
        const car = new THREE.Mesh(cb.build(), this.outerMat);
        car.castShadow = true;
        const dir = ri === 0 ? (i % 2 ? 1 : -1) : i % 2 ? -1 : 1;
        // Spread along the road and one speed per lane: cars never drive through each other (overlapping bodies
        // z-fought). (The same draws from the ground's random stream as before.)
        car.position.set(((i + rng.next() * 0.5) / 7 - 0.5) * R * 1.6, 0, rz + dir * 1.6);
        car.rotation.y = dir > 0 ? 0 : Math.PI;
        this.group.add(car);
        const v = 7 + rng.next() * 6;
        const laneKey = rz + dir;
        if (!laneSpeed.has(laneKey)) laneSpeed.set(laneKey, v);
        this.outside.push(car);
        this.cars.push({ mesh: car, speed: dir * (laneSpeed.get(laneKey) ?? v), lane: rz });
      }
    });
    // Logs drifting on the river.
    for (let i = 0; i < (preview ? 0 : 8); i++) {
      const lb = new BoxBuilder();
      const len = 3 + rng.next() * 3;
      lb.box(0, 0, 0, len, 0.5, 1.1, TRUNK, { top: shade(TRUNK, 1.15) });
      const log = new THREE.Mesh(lb.build(), this.outerMat);
      log.position.set((rng.next() - 0.5) * R * 1.6, -0.05, riverZ + (i % 2 ? 2.2 : -2.2));
      this.group.add(log);
      this.outside.push(log);
      this.logs.push({ mesh: log, speed: (i % 2 ? 1 : -1) * (1.4 + rng.next()) });
    }
    // Chunky clouds.
    for (let i = 0; i < (preview ? 0 : 14); i++) {
      const cb = new BoxBuilder();
      const n = 2 + rng.int(3);
      for (let k = 0; k < n; k++) {
        cb.box(k * 3.5 - n * 1.5, rng.next() * 1.2, (rng.next() - 0.5) * 3, 5 + rng.next() * 3, 1.8 + rng.next(), 4 + rng.next() * 2, 0xffffff);
      }
      const cloud = new THREE.Mesh(cb.build(), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.92 }));
      cloud.position.set((rng.next() - 0.5) * 400, 38 + rng.next() * 22, -120 - rng.next() * 140);
      this.group.add(cloud);
      this.clouds.push(cloud);
      this.outside.push(cloud);
    }
  }

  private buildFlags(): void {
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const pole = new BoxBuilder();
        pole.box(0, 0.8, 0, 0.07, 1.6, 0.07, 0xffd23a);
        const pm = new THREE.Mesh(pole.build(), voxelMaterial);
        pm.position.set(sx * HALF_L, 0, sz * HALF_W);
        pm.castShadow = true;
        const fb = new BoxBuilder();
        fb.box(0.25, 0, 0, 0.5, 0.36, 0.03, 0xe8443a);
        const flag = new THREE.Mesh(fb.build(), voxelMaterial);
        // (Its top 2 cm under the pole's cap: level with it, the two z-fought.)
        flag.position.set(0, 1.4, 0);
        pm.add(flag);
        this.flags.push(flag);
        this.pitch.add(pm);
      }
    }
  }

  /** Park pitch: the dugouts are plain wooden benches in the open. */
  private buildBenches(): void {
    this.buildDugouts(false);
  }

  private buildDugouts(shelter = true): void {
    const b = new BoxBuilder();
    const rng = this.rng;
    const z0 = HALF_W + 1.9;
    for (const [sx, col] of [[-1, this.opt.home], [1, this.opt.away]] as const) {
      const cx = sx * 9;
      if (shelter) {
        // Shelter: back wall, side walls, perspex roof, bench.
        b.box(cx, 0.9, z0 + 1.15, 7.2, 1.8, 0.2, shade(col, 0.75));
        b.box(cx - 3.5, 0.9, z0 + 0.6, 0.2, 1.8, 1.3, shade(col, 0.75));
        b.box(cx + 3.5, 0.9, z0 + 0.6, 0.2, 1.8, 1.3, shade(col, 0.75));
        b.box(cx, 1.85, z0 + 0.55, 7.4, 0.1, 1.5, 0xbfe6f5, { top: 0xd6f0fa });
        b.box(cx, 0.25, z0 + 0.8, 6.6, 0.5, 0.5, 0xf6f4ec);
        // The studio's pennant on the roof corner nearest the halfway line: a swallow-tailed flag in its blue,
        // the lynx in white at the hoist; it flutters with the corner flags.
        const px = cx - sx * 3.4;
        const pz = z0 + 0.12;
        b.box(px, 2.5, pz, 0.07, 1.3, 0.07, 0xf6f4ec);
        b.box(px, 3.2, pz, 0.13, 0.13, 0.13, 0xffd23a);
        const pb = new BoxBuilder();
        for (let k = 0; k < 6; k++) pb.box(0.17 + k * 0.14, -0.03 * k, 0, 0.14, 0.46 - k * 0.06, 0.03, CALYNX_BLUE);
        // (The lynx pokes through both faces: seen from the pitch and from the stand.)
        pb.box(0.24, -0.02, 0, 0.2, 0.18, 0.05, 0xfbfbf4);
        pb.box(0.17, 0.1, 0, 0.05, 0.08, 0.05, 0xfbfbf4);
        pb.box(0.29, 0.1, 0, 0.05, 0.08, 0.05, 0xfbfbf4);
        pb.box(0.36, -0.05, 0, 0.06, 0.07, 0.05, 0xfbfbf4);
        const pm = new THREE.Mesh(pb.build(), voxelMaterial);
        pm.position.set(px, 3.0, pz);
        pm.castShadow = true;
        this.group.add(pm);
        this.flags.push(pm);
      } else {
        // A slatted wooden bench on two trestles, a kit bag and a water crate beside it.
        b.box(cx, 0.46, z0 + 0.8, 6.6, 0.1, 0.5, 0xb07a48, { top: 0xc48c56 });
        for (const lx of [-2.9, 0, 2.9]) b.box(cx + lx, 0.21, z0 + 0.8, 0.14, 0.42, 0.44, TRUNK);
        b.box(cx + 3.9, 0.22, z0 + 0.7, 0.9, 0.44, 0.5, shade(col, 0.8));
        b.box(cx - 3.8, 0.2, z0 + 0.8, 0.5, 0.4, 0.4, 0x3a8ad8, { top: 0x5cc9f2 });
      }
      // Substitutes on the bench (seen from behind).
      for (let i = 0; i < 6; i++) {
        const x = cx - 2.8 + i * 1.1;
        b.box(x, 0.78, z0 + 0.85, 0.5, 0.56, 0.34, i % 3 === 0 ? 0x2a2a30 : col);
        b.box(x, 1.25, z0 + 0.85, 0.36, 0.36, 0.36, rng.pick(SKIN), { top: rng.pick(HAIR) });
      }
      // Manager standing in the technical area.
      const mx = cx + sx * -1.2;
      const mz = z0 - 0.9;
      b.box(mx - 0.13, 0.35, mz, 0.18, 0.7, 0.2, 0x2a2a30);
      b.box(mx + 0.13, 0.35, mz, 0.18, 0.7, 0.2, 0x2a2a30);
      b.box(mx, 0.98, mz, 0.56, 0.6, 0.34, sx < 0 ? 0x3a3f58 : 0x5a3a2a);
      b.box(mx, 1.5, mz, 0.42, 0.42, 0.42, rng.pick(SKIN), { top: rng.pick(HAIR) });
      b.box(mx, 0.76 + 0.3, mz - 0.18, 0.12, 0.3, 0.05, col);
    }
    // Fourth official's board.
    if (shelter) b.box(0, 0.5, HALF_W + 2.2, 0.8, 1, 0.8, 0x2a2a30, { top: 0xffd23a });
    const m = new THREE.Mesh(b.build(), voxelMaterial);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
  }

  private buildPhotographers(): void {
    const crew = buildPitchsideCrew(this.opt.seed ?? 42);
    this.flashSpots.push(...crew.flashSpots);
    crew.mesh.name = 'photographers';
    this.group.add(crew.mesh);
  }

  private buildBanners(): void {
    const { home, homeName, away, awayName } = this.opt;
    const [t0, t1, t2, t3] = bannerTexts(homeName, this.opt.homeShort, awayName, this.opt.awayShort);
    const texts: [string, number, number][] = [
      [t0, home, 0xfbfbf4],
      [t1, 0xfbfbf4, home],
      // The named stand (the studio's founder), in the studio's blue with its lynx.
      [t2, CALYNX_BLUE, 0xfbfbf4],
      [t3, away, 0xfbfbf4],
    ];
    const places: [number, number][] = BANNER_X.map((x, i) => [x, i] as [number, number]).filter(([x]) => this.bannerX.includes(x));
    for (const [x, ti] of places) {
      const [text, bg, fg] = texts[ti];
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 96;
      const g = c.getContext('2d')!;
      const tex = new THREE.CanvasTexture(c);
      // (In the HUD's pixel face, drawn again once it has loaded: render/pixelFont.ts.)
      drawWithPixelFont(() => {
      g.fillStyle = cssHex(bg);
      g.fillRect(0, 0, 512, 96);
      g.fillStyle = cssHex(fg);
      g.fillRect(0, 0, 512, 8);
      g.fillRect(0, 88, 512, 8);
      const lynx = bg === CALYNX_BLUE ? 60 + 14 : 0;
      let size = 52;
      g.font = pxFont(size);
      let w = g.measureText(text).width;
      if (w > 470 - lynx) {
        size = Math.floor(size * ((470 - lynx) / w));
        g.font = pxFont(size);
        w = g.measureText(text).width;
      }
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(text, 256 + lynx / 2, 50);
      if (lynx) drawLynx(g, 256 + lynx / 2 - w / 2 - lynx, 18, 5, cssHex(fg));
      tex.needsUpdate = true;
      });
      tex.colorSpace = THREE.SRGBColorSpace;
      // (Draped over the stand, seen at a slant: see the boards.)
      tex.anisotropy = 16;
      const bm = new THREE.MeshLambertMaterial({ map: tex });
      this.bannerMats.push(bm);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), bm);
      // Draped over the front of the far stand, a couple of rows up.
      mesh.position.set(x, 0.9 + 2 * STEP_H + 0.5, -(STAND_Z + 1.9 * STEP_D) + 0.02);
      mesh.rotation.x = -0.52;
      this.group.add(mesh);
    }
  }

  /**
   * The side stand's rail banner: the home club's colours along the front of the main stand's lower tier, its crest
   * and a cheer from the approved list (bannerTexts) in turn, at the type's own width, repeated. Hung on the rail, in
   * front of the front row's legs and above the ad boards. Any club: its kit, short name and crest (core/crest.ts).
   */
  private buildRailBanner(): void {
    if (!this.layout.far) return;
    const { home, homeName, awayName } = this.opt;
    const [t0, t1] = bannerTexts(homeName, this.opt.homeShort, awayName, this.opt.awayShort);
    const c2 = stripeSafeSecond(home, this.opt.home2 ?? 0xf6f4ec);
    const light = ((home >> 16) & 255) * 0.3 + ((home >> 8) & 255) * 0.59 + (home & 255) * 0.11 > 170;
    const ink = c2 === home || Math.abs(c2 - home) < 0x101010 ? (light ? 0x26262e : 0xfbfbf4) : c2;
    const H = 96;
    const r0 = this.profile('far')[0];
    const len = (this.span('far') - 1) * 2;
    // (The stand's front wall, between the boards' top and the front row's feet.)
    const tall = Math.max(0.5, r0.h - 0.2);
    const mat = new THREE.MeshLambertMaterial();
    // (In the HUD's pixel face. Its period goes by the type's width, so once the face has loaded the banner gets a
    // new texture at the new width: see render/pixelFont.ts.)
    drawWithPixelFont(() => {
    const font = pxFont(42);
    const meas = document.createElement('canvas').getContext('2d')!;
    meas.font = font;
    const crestW = 26 * 2 + 16;
    const gap = 40;
    const w0 = Math.ceil(meas.measureText(t0).width);
    const w1 = Math.ceil(meas.measureText(t1).width);
    const period = Math.min(4096, crestW * 2 + w0 + w1 + gap * 4);
    const c = document.createElement('canvas');
    c.width = period;
    c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = cssHex(home);
    g.fillRect(0, 0, period, H);
    g.fillStyle = cssHex(ink);
    g.fillRect(0, 0, period, 8);
    g.fillRect(0, H - 8, period, 8);
    const crest = this.opt.crests?.[0] ?? null;
    let x = gap / 2;
    const drawCrestAt = (x0: number) => {
      g.fillStyle = '#fbfbf4';
      g.fillRect(x0, 10, crestW, H - 20);
      if (crest) {
        for (let y = 0; y < 30; y++) for (let cx = 0; cx < 26; cx++) {
          const v = crest[y * 26 + cx];
          if (v < 0) continue;
          g.fillStyle = cssHex(v);
          g.fillRect(x0 + 8 + cx * 2, 18 + y * 2, 2, 2);
        }
      }
    };
    g.font = font;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    for (const [text, w] of [[t0, w0], [t1, w1]] as const) {
      drawCrestAt(x);
      x += crestW + gap;
      g.fillStyle = cssHex(ink);
      g.fillText(text, x, H / 2 + 1);
      x += w + gap;
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 16;
    tex.wrapS = THREE.RepeatWrapping;
    tex.repeat.x = len / ((period / H) * tall);
    mat.map?.dispose();
    mat.map = tex;
    });
    this.bannerMats.push(mat);
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(len, tall), mat);
    // (On the front wall, 6 cm proud of its face, which stands FRONT_WALL_D in front of the stand's edge: no shared
    // plane, and in front of the wall rather than inside it.)
    mesh.position.set(0, r0.h - 0.05 - tall / 2, -STAND_Z + FRONT_WALL_D + 0.06);
    this.group.add(mesh);
  }

  private buildFlashes(): void {
    for (const p of this.seatSpots) this.flashSpots.push(p);
    const n = this.flashSpots.length;
    const geo = new THREE.BoxGeometry(0.26, 0.26, 0.26);
    this.flashes = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    this.flashes.frustumCulled = false;
    this.flashLife = new Float32Array(n);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) this.flashes.setMatrixAt(i, zero);
    this.group.add(this.flashes);
  }

  /** A goal: `n` camera flashes pop round the ground at once (on top of the hype-driven ones). */
  flashBurst(n: number): void {
    const total = this.flashSpots.length;
    if (!total) return;
    for (let k = 0; k < n; k++) this.flashLife[Math.floor(Math.random() * total)] = 0.05 + Math.random() * 0.06;
  }

  /** Camera flashes pop around the ground when the crowd is up. */
  private updateFlashes(dt: number): void {
    const n = this.flashSpots.length;
    if (!n) return;
    const rate = this.hypeLevel > 0.7 ? 60 : this.hypeLevel > 0.4 ? 4 : 0.6;
    let dirty = false;
    let spawn = rate * dt;
    while (spawn > 0) {
      if (Math.random() < spawn) {
        const i = Math.floor(Math.random() * n);
        this.flashLife[i] = 0.07;
      }
      spawn -= 1;
    }
    for (let i = 0; i < n; i++) {
      const l = this.flashLife[i];
      if (l <= 0 && l > -1) {
        continue;
      }
      dirty = true;
      this.flashLife[i] = l - dt;
      if (this.flashLife[i] <= 0) {
        this.flashLife[i] = 0;
        this.flashes.setMatrixAt(i, this.m4.makeScale(0, 0, 0));
      } else {
        const p = this.flashSpots[i];
        const s = 0.6 + (this.flashLife[i] / 0.07) * 0.8;
        this.m4.makeScale(s, s, s).setPosition(p);
        this.flashes.setMatrixAt(i, this.m4);
      }
    }
    if (dirty) this.flashes.instanceMatrix.needsUpdate = true;
  }

  private buildScoreboard(): void {
    const b = new BoxBuilder();
    const right = this.profile('right');
    const x = STAND_X + 8;
    const y = right[right.length - 1].h + 4 + 3.6;
    b.box(x, y, 0, 1.2, 6.4, 16.6, 0x2a2a30);
    b.box(x, y / 2 - 1, -6, 0.8, y, 0.8, STEEL);
    b.box(x, y / 2 - 1, 6, 0.8, y, 0.8, STEEL);
    const m = new THREE.Mesh(b.build(), this.standMat);
    m.castShadow = true;
    this.group.add(m);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(15.6, 5.4), new THREE.MeshBasicMaterial({ map: this.scoreTex }));
    screen.position.set(x - 0.62, y, 0);
    screen.rotation.y = -Math.PI / 2;
    this.group.add(screen);
    this.screenAt = { x: x - 0.62, y, z: 0, w: 15.6, h: 5.4 };
  }

  // ------------------------------------------------------------------ STRUCTURAL PARTS (meta/ground.ts)
  // The buildings a club adds to its ground, outside the bowl at the four corners so they never cover the play:
  // the MEGASTORE (near left), the FAN ZONE (near right), the TRAINING GROUND (far left), the YOUTH ACADEMY (far
  // right), and the BIG SCREEN on legs behind the right goal while there is no south end to carry it.
  // (Decorative stadium cosmetics live in their own section; nothing here reads them.)

  private buildGroundParts(p: StadiumParts): void {
    const b = new BoxBuilder();
    const home = this.opt.home;
    const trim = mix(home, 0xffffff, 0.55);
    const on = (id: keyof StadiumParts) => (p[id] ?? 0) > 0;
    // Each building is drawn around its anchor (x0, z0) a size up (K): small next to a pitch, they still read
    // from the gantry and in the upgrade preview.
    const K = 1.5;
    let x0 = 0;
    let z0 = 0;
    const at = (x: number, z: number) => {
      x0 = x;
      z0 = z;
    };
    const box = (dx: number, y: number, dz: number, w: number, h: number, d: number, c: number, top?: number) =>
      b.box(x0 + dx * K, y * K, z0 + dz * K, w * K, h * K, d * K, c, top === undefined ? undefined : { top });
    if (on('store')) {
      // A shop in the club's colours with a glass front facing the pitch and a giant shirt on the roof.
      at(PART_SPOTS.store!.x, PART_SPOTS.store!.z);
      box(0, 2.6, 0, 13, 5.2, 8, mix(home, 0xffffff, 0.75), 0xdcd8cc);
      box(0, 4.6, 4.05, 13.2, 1.2, 0.2, home);
      box(0, 1.7, 4.05, 10, 2.6, 0.12, 0x6f9fd0);
      box(-4.2, 1.3, 4.1, 2, 2.6, 0.2, 0x3a3f48);
      box(0, 7.4, 0, 3.4, 3.6, 0.8, home, shade(home, 1.1));
      box(-2.3, 8.5, 0, 1.4, 1.4, 0.8, home);
      box(2.3, 8.5, 0, 1.4, 1.4, 0.8, home);
      box(0, 9.25, 0, 1.2, 0.3, 0.84, trim);
    }
    if (on('fanzone')) {
      // Striped tents, a little stage and flag poles.
      at(PART_SPOTS.fanzone!.x, PART_SPOTS.fanzone!.z);
      for (const [dx, dz] of [[-4.5, 1], [0, -1], [4.5, 1]] as const) {
        box(dx, 1.1, dz, 3.6, 2.2, 3.6, 0xfbfbf4);
        box(dx, 2.5, dz, 4, 0.6, 4, home);
        box(dx, 3.1, dz, 2.6, 0.6, 2.6, trim);
        box(dx, 3.6, dz, 1.2, 0.4, 1.2, home);
      }
      for (const dx of [-6.5, -2.2, 2.2, 6.5]) {
        box(dx, 3, -3.6, 0.2, 6, 0.2, STEEL);
        box(dx + 0.8, 5.4, -3.6, 1.4, 0.9, 0.08, Math.round(dx) % 2 ? home : trim);
      }
    }
    if (on('training')) {
      // A small practice pitch with mini goals and cones (flat: kept at its true size, just bigger).
      at(PART_SPOTS.training!.x, PART_SPOTS.training!.z);
      box(0, 0.04, 0, 18, 0.08, 11, GRASS_A, GRASS_A);
      for (let i = -8; i <= 8; i += 4) box(i, 0.085, 0, 2, 0.02, 11, GRASS_B);
      for (const [dz, w, d] of [[-5.4, 18, 0.18], [5.4, 18, 0.18]] as const) box(0, 0.095, dz, w, 0.02, d, LINE);
      for (const dx of [-8.9, 0, 8.9]) box(dx, 0.095, 0, 0.18, 0.02, 11, LINE);
      for (const sx of [-1, 1]) {
        box(sx * 8.6, 0.8, 0, 0.2, 1.6, 3, 0xfbfbf4);
        box(sx * 9.2, 1.5, 0, 1.2, 0.2, 3, 0xfbfbf4);
      }
      for (let i = 0; i < 6; i++) box(-5 + i * 2, 0.3, 2.5 - (i % 2) * 5, 0.4, 0.5, 0.4, 0xff8a2b);
    }
    if (on('academy')) {
      // A two storey school with the academy's star over the door.
      at(PART_SPOTS.academy!.x, PART_SPOTS.academy!.z);
      box(0, 3, 0, 11, 6, 8, 0xe9e4d6, 0xcfc9b8);
      box(0, 6.2, 0, 11.4, 0.5, 8.4, home);
      for (const dx of [-3.5, 0, 3.5]) for (const y of [1.9, 4.3]) box(dx, y, 4.05, 1.8, 1.2, 0.1, 0x6f9fd0);
      box(0, 1.2, 4.08, 1.6, 2.4, 0.12, 0x3a3f48);
      const star = ['..X..', 'XXXXX', '.XXX.', '.X.X.'];
      star.forEach((row, ry) => [...row].forEach((c, rx) => {
        if (c === 'X') box(-1.2 + rx * 0.6, 8.6 - ry * 0.6, 4.1, 0.6, 0.6, 0.3, 0xffd23a);
      }));
      box(0, 7.4, 4.05, 0.3, 1.6, 0.2, STEEL);
    }
    if (on('screen') && !this.layout.right) {
      // No south end yet: the screen stands on two legs behind the right goal.
      const x = BOARD_X + 7;
      const y = 7.4;
      b.box(x, y, 0, 1, 5.6, 14.6, 0x2a2a30);
      for (const z of [-5, 5]) b.box(x, (y - 2.8) / 2, z, 0.7, y - 2.8, 0.7, STEEL);
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(13.6, 4.7), new THREE.MeshBasicMaterial({ map: this.scoreTex }));
      screen.position.set(x - 0.52, y, 0);
      screen.rotation.y = -Math.PI / 2;
      this.group.add(screen);
      this.screenAt = { x: x - 0.52, y, z: 0, w: 13.6, h: 4.7 };
    }
    if (b.empty) return;
    const m = new THREE.Mesh(b.build(), this.outerMat);
    m.castShadow = true;
    m.receiveShadow = true;
    this.group.add(m);
  }

  setScore(h: number, a: number, clock: string): void {
    const c = this.scoreCanvas;
    const g = c.getContext('2d')!;
    g.fillStyle = '#15151b';
    g.fillRect(0, 0, c.width, c.height);
    const cell = (x: number, w: number, color: number) => {
      g.fillStyle = cssHex(color);
      g.fillRect(x, 20, w, 80);
    };
    cell(16, 150, this.opt.home);
    cell(c.width - 166, 150, this.opt.away);
    // The clubs' crests (26 x 30 pixels, two canvas pixels each) on a cream plate at the outer end of each cell,
    // the name beside it; without them, the name alone.
    const crests = this.opt.crests;
    const crest = (px: Int32Array, x: number) => {
      g.fillStyle = '#fbfbf4';
      g.fillRect(x - 4, 24, 60, 72);
      for (let i = 0; i < px.length; i++) {
        if (px[i] < 0) continue;
        g.fillStyle = cssHex(px[i]);
        g.fillRect(x + (i % 26) * 2, 30 + Math.floor(i / 26) * 2, 2, 2);
      }
    };
    if (crests?.[0]) crest(crests[0], 24);
    if (crests?.[1]) crest(crests[1], c.width - 76);
    g.fillStyle = '#fbfbf4';
    g.font = `900 ${crests ? 38 : 56}px "Lilita One", "Arial Black", sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(this.opt.homeName.slice(0, 3).toUpperCase(), crests?.[0] ? 123 : 91, 62);
    g.fillText(this.opt.awayName.slice(0, 3).toUpperCase(), c.width - (crests?.[1] ? 123 : 91), 62);
    g.font = '900 84px "Lilita One", "Arial Black", sans-serif';
    g.fillText(`${h}:${a}`, c.width / 2, 66);
    g.font = '700 30px "Lilita One", "Arial Black", sans-serif';
    g.fillStyle = '#ffd23a';
    g.fillText(clock, c.width / 2, 134);
    this.scoreTex.needsUpdate = true;
  }

  /** Snow is settled at kick-off, then builds gently; heavy snow starts with deeper cover. */
  setWeather(kind: WeatherKind): void {
    for (const n of this.nets) n.setWind(NET_WIND[kind]);
    this.snowing = snowyWeather(kind);
    if (this.snowing) {
      this.snowT = Math.max(this.snowT, kind === 'blizzard' ? 24 : 12);
      const k = smoothstep(0, 30, this.snowT);
      this.snowPitch.value = 0.45 * k;
      this.snowLine.value = 0.15 * k;
      this.snowOuter.value = 0.75 * k;
    }
    if (!this.snowing) {
      this.snowT = 0;
      this.snowPitch.value = 0;
      this.snowLine.value = 0;
      this.snowOuter.value = 0;
    }
  }

  /**
   * Night: the lamps sit above the broadcast frame, so their glare bleeds down from the top edge (a soft
   * glow hanging under each lamp), fading as the lens swings away. Lamps actually in shot use their halo.
   */
  updateGlare(cam: THREE.PerspectiveCamera): void {
    this.crowdLod(cam);
    if (!this.night) return;
    if (this.flares.length === 0) this.buildFlares();
    cam.updateMatrixWorld();
    const v = this.flareV;
    const halfH = Math.tan(((cam.fov / 2) * Math.PI) / 180);
    const halfW = halfH * cam.aspect;
    const D = 12;
    for (let i = 0; i < this.lampHeads.length; i++) {
      const sp = this.flares[i];
      v.copy(this.lampHeads[i]).project(cam);
      const w = this.flareW.copy(this.lampHeads[i]).applyMatrix4(cam.matrixWorldInverse).z;
      // The big lamps (corner masts, portable towers) throw their glare in from well outside the frame too:
      // the far pair always hang a glow in the top corners of the broadcast shot.
      const big = this.lampGlow[i].size >= 8;
      const xr = big ? 2.6 : 1.5;
      const k = w > 0 || v.y < 0.95 ? 0 : (1 - smoothstep(xr - 0.55, xr, Math.abs(v.x))) * (1 - smoothstep(1.1, big ? 6 : 4.5, v.y));
      if (k <= 0.01) {
        sp.visible = false;
        continue;
      }
      sp.visible = true;
      if (big) {
        // A mast (or lamp tower) just over the top of the frame: its round glow sits in the top strip, pulled
        // in from the corner, 12% of the width across.
        v.set(clamp(v.x, -0.86, 0.86), 0.9, 0.5).unproject(cam);
        sp.position.copy(cam.position).addScaledVector(v.sub(cam.position).normalize(), D);
        const r = D * halfW * 2 * 0.12;
        sp.scale.set(r, r, 1);
        (sp.material as THREE.SpriteMaterial).map = this.haloTex;
        (sp.material as THREE.SpriteMaterial).opacity = Math.min(1, this.lampGlow[i].flare * k * 1.15);
        continue;
      }
      // Hang it from the top edge, 12 m in front of the lens: 18% of the width, 20% of the height.
      v.set(clamp(v.x, -1, 1), 0.8, 0.5).unproject(cam);
      sp.position.copy(cam.position).addScaledVector(v.sub(cam.position).normalize(), D);
      sp.scale.set(D * halfW * 2 * 0.18, D * halfH * 2 * 0.2, 1);
      (sp.material as THREE.SpriteMaterial).opacity = this.lampGlow[i].flare * k;
    }
  }

  /** Round lamp glow (a hot core in a soft halo) for the big lamps' glare in the top strip. */
  private haloTex: THREE.CanvasTexture | null = null;

  private buildFlares(): void {
    {
      const hc = document.createElement('canvas');
      hc.width = hc.height = 64;
      const hg = hc.getContext('2d')!;
      const grad = hg.createRadialGradient(32, 32, 0, 32, 32, 32);
      grad.addColorStop(0, 'rgba(255,255,248,1)');
      grad.addColorStop(0.12, 'rgba(255,252,232,0.95)');
      grad.addColorStop(0.3, 'rgba(255,246,210,0.4)');
      grad.addColorStop(0.62, 'rgba(255,240,200,0.1)');
      grad.addColorStop(1, 'rgba(255,240,200,0)');
      hg.fillStyle = grad;
      hg.fillRect(0, 0, 64, 64);
      this.haloTex = new THREE.CanvasTexture(hc);
      this.haloTex.colorSpace = THREE.SRGBColorSpace;
    }
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 64;
    const g = c.getContext('2d')!;
    const grad = g.createRadialGradient(64, 0, 0, 64, 0, 64);
    grad.addColorStop(0, 'rgba(255,252,235,1)');
    grad.addColorStop(0.22, 'rgba(255,248,215,0.55)');
    grad.addColorStop(0.55, 'rgba(255,244,205,0.14)');
    grad.addColorStop(1, 'rgba(255,244,205,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    for (let i = 0; i < this.lampHeads.length; i++) {
      const mat = new THREE.SpriteMaterial({
        map: tex, blending: THREE.AdditiveBlending, depthTest: false, depthWrite: false, transparent: true, fog: false,
      });
      const sp = new THREE.Sprite(mat);
      sp.renderOrder = 5;
      sp.visible = false;
      this.group.add(sp);
      this.flares.push(sp);
    }
  }

  /**
   * The tifo going up in this ground (render/tifoDesigns.ts TifoDisplay): while it is up the fans under it keep still
   * and lower their flags and cards (crowdFans.ts tifoCover), so none of them pokes through the cards or the cloth.
   */
  watchTifo(t: { readonly zone: { x0: number; x1: number; z0: number; z1: number }; readonly cover: number } | null): void {
    this.tifoRef = t;
    if (t) this.crowdUniforms.uTifoBox.value.set(t.zone.x0, t.zone.x1, t.zone.z0, t.zone.z1);
    else this.crowdUniforms.uTifoOn.value = 0;
  }

  update(dt: number, time: number): void {
    this.crowdUniforms.uTime.value = time;
    if (this.tifoRef) this.crowdUniforms.uTifoOn.value = this.tifoRef.cover;
    if (this.snowing && this.snowT < 40) {
      this.snowT += dt;
      const k = smoothstep(0, 30, this.snowT);
      // The lawn whitens but stays green-grey under the lines, which the groundsmen keep clear and white.
      this.snowPitch.value = 0.45 * k;
      this.snowLine.value = 0.15 * k;
      this.snowOuter.value = 0.75 * k;
    }
    this.updateFlashes(dt);
    const view = this.netView;
    let gx = 0, gy = 0, gz = 0;
    for (const n of this.nets) {
      n.update(view && this.netDt >= 0 ? this.netDt : dt);
      gx += n.give.x; gy += n.give.y; gz += n.give.z;
    }
    this.netDt = -1;
    // (The ball drawn where the net has let it get to: once more when that is over, to put it back.)
    const carry = gx !== 0 || gy !== 0 || gz !== 0;
    if (view && (carry || this.netCarry)) view.carryBall(gx, gy, gz);
    this.netCarry = carry;
    for (const f of this.flags) f.rotation.y = Math.sin(time * 3 + f.id) * 0.35;
    for (const t of this.boardTex) t.offset.x = (t.offset.x + dt * 0.04) % 1;
    for (const c of this.cars) {
      c.mesh.position.x += c.speed * dt;
      if (c.mesh.position.x > 230) c.mesh.position.x = -230;
      if (c.mesh.position.x < -230) c.mesh.position.x = 230;
    }
    for (const l of this.logs) {
      l.mesh.position.x += l.speed * dt;
      if (l.mesh.position.x > 230) l.mesh.position.x = -230;
      if (l.mesh.position.x < -230) l.mesh.position.x = 230;
      l.mesh.position.y = -0.05 + Math.sin(time * 1.5 + l.mesh.id) * 0.04;
    }
    for (const c of this.clouds) {
      c.position.x += dt * 1.2;
      if (c.position.x > 260) c.position.x = -260;
    }
  }

  /** Free the GPU side of everything this stadium owns (not the shared voxel material or net texture). */
  dispose(): void {
    const seen = new Set<THREE.Material | THREE.Texture>();
    this.group.traverse((o) => {
      (o as THREE.Mesh).geometry?.dispose();
      const mats = (o as THREE.Mesh).material;
      if (!mats) return;
      for (const m of Array.isArray(mats) ? mats : [mats]) {
        if (m === voxelMaterial || seen.has(m)) continue;
        seen.add(m);
        const map = (m as THREE.MeshBasicMaterial).map;
        if (map && map !== netTexture && !seen.has(map)) {
          seen.add(map);
          map.dispose();
        }
        m.dispose();
      }
    });
  }

  /**
   * The crowd's level of detail: the fans nearest the camera and in its view (up to the quality's cap, within
   * CROWD_NEAR_R) get the full body and modelled head; the far crowd folds those away (aNear). Picked again only when
   * the camera moves 2.5 m or turns about 7 degrees: no loop over the fans on an ordinary frame.
   */
  private crowdLod(cam: THREE.PerspectiveCamera): void {
    const L = this.lod;
    if (!L) return;
    const P = this.group.worldToLocal(cam.getWorldPosition(this.lodP));
    const D = cam.getWorldDirection(this.lodD);
    // (A lens easing its zoom changes the fov a hair every frame: within a degree is the same view.)
    if (L.at.distanceToSquared(P) < 6.25 && L.dir.dot(D) > 0.9925 && Math.abs(L.fov - cam.fov) < 1) return;
    L.at.copy(P);
    L.dir.copy(D);
    L.fov = cam.fov;
    // (No allocation: candidates go into a preallocated key array, distance and index packed in one number, sorted
    // in place; the near meshes are filled straight from the fans' data and only their used part is uploaded.)
    const half = Math.min(1.5, Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * Math.hypot(1, cam.aspect)) + 0.2);
    const cosH = Math.cos(half);
    const R2 = CROWD_NEAR_R * CROWD_NEAR_R;
    const m = L.far.instanceMatrix.array as Float32Array;
    const n = L.far.count;
    const key = L.key;
    let c = 0;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      // (An emptied seat, scale 0: the seats mosaic's.)
      if (m[o + 5] === 0) continue;
      const dx = m[o + 12] - P.x;
      const dy = m[o + 13] + 1 - P.y;
      const dz = m[o + 14] - P.z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > R2 || dx * D.x + dy * D.y + dz * D.z < cosH * Math.sqrt(d2)) continue;
      key[c++] = Math.floor(d2 * 1024) * 65536 + i;
    }
    sortRange(key, 0, c - 1);
    const count = Math.min(c, L.cap);
    const flag = L.far.geometry.getAttribute('aNear') as THREE.InstancedBufferAttribute;
    const near = flag.array as Float32Array;
    for (let k = 0; k < L.nPicked; k++) near[L.picked[k]] = 0;
    for (let k = 0; k < count; k++) {
      const j = key[k] % 65536;
      L.picked[k] = j;
      near[j] = 1;
    }
    L.nPicked = count;
    flag.needsUpdate = true;
    // The body for every one picked, the head on its variant's mesh.
    const fill = L.fill;
    fill.fill(0);
    for (let k = 0; k < count; k++) {
      const j = L.picked[k];
      this.lodPut(L.near[0], fill[0]++, j, m);
      const v = 1 + L.headOf[j];
      this.lodPut(L.near[v], fill[v]++, j, m);
    }
    for (let v = 0; v < L.near.length; v++) {
      const im = L.near[v];
      const k = fill[v];
      im.count = k;
      im.visible = k > 0;
      if (k === 0) continue;
      const g = im.geometry;
      uploadFirst(im.instanceMatrix, k);
      uploadFirst(g.getAttribute('aTeam') as THREE.BufferAttribute, k);
      uploadFirst(g.getAttribute('aFan') as THREE.BufferAttribute, k);
      uploadFirst(g.getAttribute('aCols') as THREE.BufferAttribute, k);
      uploadFirst(g.getAttribute('aSeat') as THREE.BufferAttribute, k);
      if (im.instanceColor) uploadFirst(im.instanceColor, k);
    }
  }

  /** Copy far fan `j`'s place and looks into slot `k` of a near mesh. */
  private lodPut(im: THREE.InstancedMesh, k: number, j: number, m: Float32Array): void {
    const L = this.lod!;
    const g = im.geometry;
    const im16 = im.instanceMatrix.array as Float32Array;
    for (let e = 0; e < 16; e++) im16[k * 16 + e] = m[j * 16 + e];
    (g.getAttribute('aTeam').array as Float32Array)[k] = L.team[j];
    (g.getAttribute('aSeat').array as Float32Array)[k] = L.seat[j];
    const fan = g.getAttribute('aFan').array as Float32Array;
    const cols = g.getAttribute('aCols').array as Float32Array;
    for (let e = 0; e < 4; e++) {
      fan[k * 4 + e] = L.fan[j * 4 + e];
      cols[k * 4 + e] = L.cols[j * 4 + e];
    }
    if (im.instanceColor) {
      const sh = im.instanceColor.array as Float32Array;
      for (let e = 0; e < 3; e++) sh[k * 3 + e] = L.shirt[j * 3 + e];
    }
  }

  /**
   * The crowd's moments: a big match's card display up (kick-off) or down; the ball for the fans' heads to follow; and a
   * chance that went begging for `side` (its fans' hands go to their heads, then drop). Looks only.
   */
  setCards(on: boolean, dt: number): void {
    this.cardsUp += ((on ? 1 : 0) - this.cardsUp) * Math.min(1, dt * 3);
    this.crowdUniforms.uCards.value = this.cardsUp < 0.01 ? 0 : this.cardsUp;
  }

  setBall(x: number, y: number, z: number): void {
    this.crowdUniforms.uBall.value.set(x, y, z);
  }

  crowdMiss(side: 0 | 1): void {
    (side === 0 ? this.crowdUniforms.uMissHome : this.crowdUniforms.uMissAway).value = 1;
  }

  /** The home end, for the tifo (render/tifoDesigns.ts): the north end where it stands, else the main stand. */
  tifoStand(): { side: 'far' | 'left'; front: number; span: number; rows: { d: number; h: number; tier: number }[] } | null {
    const side = this.layout.left ? 'left' : this.layout.far ? 'far' : null;
    return side ? { side, front: this.front(side), span: this.span(side), rows: this.profile(side) } : null;
  }

  setHype(home: number, away: number, dt: number): void {
    const um = this.crowdUniforms;
    um.uMissHome.value = Math.max(0, um.uMissHome.value - dt / 2.6);
    um.uMissAway.value = Math.max(0, um.uMissAway.value - dt / 2.6);
    const u = this.crowdUniforms;
    u.uHypeHome.value += (home - u.uHypeHome.value) * Math.min(1, dt * 2.5);
    u.uHypeAway.value += (away - u.uHypeAway.value) * Math.min(1, dt * 2.5);
    this.hypeLevel = Math.max(u.uHypeHome.value, u.uHypeAway.value);
  }

  // ------------------------------------------------------------------ SHOP STADIUM STYLE (decorative layers only)
  // render/stadiumStyle.ts dresses a home ground (mowing, nets, corner flags, the seats, tifo, lights, a mascot) on top
  // of whatever this ground has built. It only adds to these groups or restyles the nets and corner flags: it never
  // changes the structure. Keep this section an accessor.

  /** What the shop's stadium style may dress (render/stadiumStyle.ts StadiumDecor). */
  decorAnchors(): DecorAnchors {
    const far = this.layout.far;
    const left = this.layout.left;
    const right = this.layout.right;
    const near = this.layout.near;
    return {
      group: this.group,
      pitch: this.pitch,
      level: this.level,
      far: far ? { t1: far.t1, t2: far.t2, span: far.span } : null,
      left: left ? { t1: left.t1, t2: left.t2, span: left.span } : null,
      right: right ? { t1: right.t1, t2: right.t2, span: right.span } : null,
      near: near ? { t1: near.t1, t2: near.t2, span: near.span } : null,
      screen: this.screenAt,
      standZ: STAND_Z,
      standX: STAND_X,
      stepD: STEP_D,
      stepH: STEP_H,
      boardZ: BOARD_Z,
      lawn: this.grassMat,
      // (Only the four corner poles: the list also flutters the dugout pennant, whose parent is this whole group.)
      cornerFlags: this.flags.map((f) => f.parent).filter((p): p is THREE.Object3D =>
        !!p && p !== this.group && p.parent === this.pitch && Math.abs(Math.abs(p.position.x) - HALF_L) < 0.5 && Math.abs(Math.abs(p.position.z) - HALF_W) < 0.5),
      nets: this.nets.map((n) => n.mesh),
      lamps: this.lampHeads.map((v) => ({ x: v.x, z: v.z, h: v.y })),
      crowd: this.crowdMeshes,
      bannerX: this.bannerX,
      tifoZone: this.crowdUniforms,
      outside: this.outside,
      zones: this.zones,
      arch: this.arch,
      stars: () => this.stars,
      board: this.scoreTex,
      mats: {
        lawn: this.grassMat, line: this.lineMat, stand: this.standMat, glass: this.glassMat, outer: this.outerMat,
        crowd: this.crowdMats, banners: this.bannerMats,
      },
    };
  }
}

/**
 * A stadium of `level` (0 park pitch .. 5 full bowl) for a small preview render, e.g. the upgrade screen:
 * the ground, stands, crowd and a belt of trees, without the far-off world (roads, river, traffic, clouds).
 * Add `stadium.group` to a scene lit by `stadiumPreviewLights()`, frame it with STADIUM_PREVIEW_VIEW, call
 * `stadium.update(dt, time)` each frame (crowd, flags, scrolling boards) and `stadium.dispose()` when done.
 */
export function buildStadiumPreview(
  level: number,
  opts: Partial<Pick<StadiumOptions, 'home' | 'away' | 'homeName' | 'awayName' | 'attendance' | 'seed' | 'parts'>> = {},
): Stadium {
  const st = new Stadium({
    home: opts.home ?? 0x2f6fe0,
    away: opts.away ?? 0xe8443a,
    homeName: opts.homeName ?? 'Blocky FC',
    awayName: opts.awayName ?? 'Visitors',
    attendance: (opts.attendance ?? 0.85) * stadiumFill(level),
    level,
    seed: opts.seed ?? 7,
    preview: true,
    parts: opts.parts,
  });
  st.setTimeOfDay('day');
  st.setScore(0, 0, "0'");
  return st;
}

/** Camera for a stadium preview: a high three-quarter view from the main-camera side. */
export const STADIUM_PREVIEW_VIEW = { position: [72, 84, 124] as const, target: [0, 0, -6] as const, fov: 34 };

/** Day lights for a stadium preview scene (hemisphere + a sun from the camera side, no shadows). */
export function stadiumPreviewLights(): THREE.Object3D[] {
  const hemi = new THREE.HemisphereLight(0xd6e8ff, 0x7a9a5c, 1.3);
  const sun = new THREE.DirectionalLight(0xfff6e6, 2.8);
  sun.position.set(-44, 48, 30);
  return [hemi, sun, sun.target];
}

/** Upload only the first `k` items of an instance attribute (the near crowd's used part). */
function uploadFirst(a: THREE.BufferAttribute, k: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, k * a.itemSize);
  a.needsUpdate = true;
}

/** Sort a[lo..hi] ascending in place (quicksort, insertion sort for short runs): no allocation. */
function sortRange(a: Float64Array, lo: number, hi: number): void {
  while (hi - lo > 16) {
    const p = a[(lo + hi) >> 1];
    let i = lo;
    let j = hi;
    while (i <= j) {
      while (a[i] < p) i++;
      while (a[j] > p) j--;
      if (i <= j) {
        const t = a[i];
        a[i] = a[j];
        a[j] = t;
        i++;
        j--;
      }
    }
    // (Recurse into the smaller side, loop on the larger: shallow stack.)
    if (j - lo < hi - i) {
      sortRange(a, lo, j);
      lo = i;
    } else {
      sortRange(a, i, hi);
      hi = j;
    }
  }
  for (let i = lo + 1; i <= hi; i++) {
    const v = a[i];
    let j = i - 1;
    while (j >= lo && a[j] > v) {
      a[j + 1] = a[j];
      j--;
    }
    a[j + 1] = v;
  }
}

let netTexture: THREE.CanvasTexture | null = null;

/** The nets' breeze (m of sway, about) in each weather. */
const NET_WIND: { [k in WeatherKind]: number } = { clear: 0.018, overcast: 0.022, drizzle: 0.028, rain: 0.042, snow: 0.032, blizzard: 0.07 };

/** What `Stadium.meetNets` reads of the match's picture (render/matchView.ts MatchView). */
export interface NetView {
  readonly frame: Float32Array;
  readonly players: readonly Footballer[];
  carryBall(x: number, y: number, z: number): void;
}

/** A footballer as the nets feel him: the part, how far up it the ball of it sits, its radius (m, before his scale). */
const NET_BODY: readonly { part: keyof FootballerRig; up: number; r: number }[] = [
  { part: 'head', up: 0.34, r: 0.33 }, { part: 'torso', up: 0.42, r: 0.29 }, { part: 'torso', up: 0.14, r: 0.27 },
  { part: 'armL', up: -0.3, r: 0.12 }, { part: 'armR', up: -0.3, r: 0.12 }, { part: 'legL', up: -0.26, r: 0.15 }, { part: 'legR', up: -0.26, r: 0.15 },
];

/** Net mesh: metres between strands (a cell) and the texture tile, which holds 4 x 4 cells. */
const NET_CELL = 0.135;

/**
 * Fine net strands (~1.7 cm on a 13.5 cm mesh) as a tiling alpha map (white = string). The mip chain is drawn
 * by hand, each level keeping thin strong lines rather than averaging them away, so from the broadcast
 * gantry the net is a light white mesh, not a vanishing grey film.
 */
function getNetTexture(): THREE.CanvasTexture {
  if (netTexture) return netTexture;
  const level = (n: number): HTMLCanvasElement => {
    const c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000000';
    g.fillRect(0, 0, n, n);
    const step = n / 4;
    if (step < 1) {
      g.fillStyle = 'rgba(255,255,255,0.42)';
      g.fillRect(0, 0, n, n);
      return c;
    }
    // 2 px strands on the full-size tile; one pixel, a little brighter the smaller the level.
    const w = Math.max(1, Math.round(n / 32));
    const a = n >= 64 ? 1 : n >= 32 ? 0.95 : n >= 16 ? 0.8 : n >= 8 ? 0.62 : 0.5;
    g.fillStyle = `rgba(255,255,255,${a})`;
    for (let i = 0; i < n; i += step) {
      g.fillRect(i, 0, w, n);
      g.fillRect(0, i, n, w);
    }
    return c;
  };
  const top = level(64);
  netTexture = new THREE.CanvasTexture(top);
  netTexture.mipmaps = [64, 32, 16, 8, 4, 2, 1].map(level);
  netTexture.generateMipmaps = false;
  netTexture.wrapS = netTexture.wrapT = THREE.RepeatWrapping;
  netTexture.magFilter = THREE.LinearFilter;
  netTexture.minFilter = THREE.LinearMipmapLinearFilter;
  netTexture.anisotropy = 8;
  return netTexture;
}
