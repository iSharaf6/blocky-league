import { Rng, hashString } from '../core/rng';
import { stripeSafeKit } from '../core/noStripeClash';
import { FORMATIONS } from '../sim/formations';
import { preferredFoot, weakFootRating } from '../sim/player';
import type { FormationId, Kit, KitPattern, PlayerDef, PlayerStats, Role, TeamDef, TeamStyle } from '../sim/types';

/**
 * Every generated player has a stronger foot (fixed by his name, ~78% right-footed) and a weak-foot rating
 * 1..5; the sim reads them the same way (Player.foot / Player.weakFoot). An explicit `foot` (1 right, -1
 * left) or `weakFoot` on a PlayerDef overrides the name-based pick.
 */
export { preferredFoot, weakFootRating };

/** 'R' or 'L', for squad screens and player cards. */
export function footLabel(def: PlayerDef): 'R' | 'L' {
  return preferredFoot(def) === 1 ? 'R' : 'L';
}

// Bright, toy-like kit colours in the spirit of the art direction.
export const KIT_COLORS = {
  red: 0xe8443a,
  crimson: 0xb3243a,
  orange: 0xff8a2b,
  yellow: 0xffd23a,
  lime: 0x9bd83a,
  green: 0x2fae5a,
  teal: 0x1fb3a6,
  sky: 0x5cc8f5,
  blue: 0x2f6fe0,
  navy: 0x223a78,
  purple: 0x8a55d8,
  pink: 0xff79b0,
  white: 0xf6f4ec,
  black: 0x2a2a30,
  grey: 0x9aa0a8,
  maroon: 0x7e1f33,
  gold: 0xe0b23a,
  brown: 0x8a5a36,
} as const;

const C = KIT_COLORS;

const FIRST = [
  'Alex', 'Ben', 'Carlos', 'Dani', 'Eli', 'Femi', 'Gio', 'Hugo', 'Ivan', 'Jonah', 'Kai', 'Luca', 'Mo', 'Nico', 'Oli',
  'Pablo', 'Quin', 'Rafa', 'Sami', 'Theo', 'Umar', 'Vik', 'Wes', 'Xavi', 'Yuri', 'Zak', 'Ade', 'Bruno', 'Cian', 'Dario',
  'Emre', 'Finn', 'Goran', 'Hiro', 'Idris', 'Jules', 'Kofi', 'Leon', 'Milo', 'Nuno', 'Otto', 'Pedro', 'Rio', 'Seb',
  'Tariq', 'Ugo', 'Vasco', 'Wren', 'Yaya', 'Zeno', 'Arlo', 'Bram', 'Cruz', 'Dex', 'Ezra', 'Felix', 'Gus', 'Hamza',
];

/**
 * A player's traits, looks and form come from his name, and so do matches and online play: never change one here. The few
 * that mean one famous footballer are SHOWN as another (core/displayName.ts).
 */
const LAST = [
  'Pebble', 'Brickley', 'Hopper', 'Stack', 'Cubbins', 'Blockman', 'Voxley', 'Pixton', 'Mossby', 'Tumble', 'Crumb',
  'Nibbs', 'Puddle', 'Chunk', 'Waddle', 'Dash', 'Sprout', 'Bramble', 'Thistle', 'Clover', 'Quarry', 'Fletch',
  'Morrow', 'Ashby', 'Kettle', 'Marble', 'Button', 'Cobble', 'Rook', 'Barrow', 'Finch', 'Wicket', 'Juniper', 'Mallow',
  'Pudding', 'Hazel', 'Oakes', 'Rivers', 'Stone', 'Brook', 'Hill', 'Field', 'Carver', 'Duffy', 'Garnet', 'Hollis',
  'Ibarra', 'Jansen', 'Kowal', 'Lindqvist', 'Mbeki', 'Novak', 'Okafor', 'Petrov', 'Quiroga', 'Rossi', 'Santos',
  'Tanaka', 'Ueda', 'Varga', 'Wójcik', 'Yilmaz', 'Zulu', 'Abara', 'Bento', 'Costa', 'Diallo', 'Eriksen', 'Fofana',
  // (A big pool: the eleven preset clubs share one set of surnames, so no fixture has two of anyone.)
  'Acorn', 'Badger', 'Biscuit', 'Bobbin', 'Boulder', 'Bumble', 'Cabbage', 'Candle', 'Chisel', 'Cinder', 'Copper',
  'Crabtree', 'Crocket', 'Dimple', 'Dribbler', 'Drizzle', 'Ember', 'Fennel', 'Fiddle', 'Flint', 'Frost', 'Gable',
  'Gravel', 'Griddle', 'Hatch', 'Honeycutt', 'Inkwell', 'Jigsaw', 'Kipper', 'Lantern', 'Ledger', 'Lintel', 'Maple',
  'Mortar', 'Muffin', 'Nettle', 'Nutmeg', 'Oatley', 'Paddock', 'Parsley', 'Pinecone', 'Plank', 'Plover', 'Pothole',
  'Quill', 'Radish', 'Rafter', 'Ripple', 'Rubble', 'Saddle', 'Shingle', 'Skipper', 'Slate', 'Sorrel', 'Spindle',
  'Sprocket', 'Tadpole', 'Thimble', 'Timber', 'Toffee', 'Trellis', 'Truffle', 'Tuffet', 'Walnut', 'Whisker',
  'Widget', 'Willow', 'Wobble', 'Yarrow', 'Ziggy', 'Almeida', 'Andersen', 'Araújo', 'Bakker', 'Balogun', 'Barros',
  'Becker', 'Berg', 'Bianchi', 'Bondarenko', 'Boateng', 'Castillo', 'Cheng', 'Conti', 'Cruz', 'Dahl', 'De Jong',
  'Delgado', 'Dembélé', 'Dias', 'Dubois', 'Ekström', 'Esposito', 'Ferreira', 'Fischer', 'Fontaine', 'Gallo',
  'García', 'Gomes', 'Haaland', 'Hansen', 'Horvat', 'Ibáñez', 'Iwu', 'Jovanović', 'Kamara', 'Keane', 'Kim',
  'Koch', 'Kovač', 'Kruger', 'Laine', 'Larsen', 'Lemaire', 'Lopes', 'Lund', 'Maier', 'Mendes', 'Moreau', 'Moretti',
  'Murphy', 'Nakamura', 'Ndiaye', 'Nielsen', 'Nowak', 'Nunes', 'O’Brien', 'Oliveira', 'Olsen', 'Osei', 'Park',
  'Pereira', 'Pinto', 'Popescu', 'Quaresma', 'Ramos', 'Reyes', 'Ricci', 'Rocha', 'Romero', 'Salah', 'Sato',
  'Schmidt', 'Silva', 'Sousa', 'Suzuki', 'Sylla', 'Teixeira', 'Torres', 'Traoré', 'Van Dijk', 'Vidal', 'Vogel',
  'Walsh', 'Weber', 'Yamada', 'Yeboah', 'Zając', 'Zanetti', 'Ziegler', 'Adeyemi', 'Asante', 'Bergström', 'Coulibaly',
  'Eze', 'Haddad', 'Holm', 'Kaya', 'Lukaku', 'Mensah', 'Mertens', 'Obi', 'Rahman', 'Sesay', 'Šimić', 'Toure',
];

const TOWNS = [
  'Mossvale', 'Pinebrook', 'Redcliff', 'Ashford', 'Lakemoor', 'Hopton', 'Crumbleton', 'Bramblewick', 'Kettleby',
  'Stonehaven', 'Riverside', 'Pebbleport', 'Oakridge', 'Foxhollow', 'Duckworth', 'Clovermead', 'Harbourne',
  'Thistledown', 'Brickfield', 'Northwick', 'Sunnyside', 'Cobbleford', 'Marblehead', 'Wrenfield',
];

const SUFFIX = ['FC', 'United', 'Rovers', 'Athletic', 'City', 'Wanderers', 'Town', 'Albion', 'Rangers', 'Sporting'];

export interface ClubSeed {
  name: string;
  short: string;
  kit: Kit;
  formation: FormationId;
  level: number;
  /** How the AI plays the club (TeamDef.style); undefined = 'balanced'. */
  style?: TeamStyle;
}

function kit(shirt: number, shirt2: number, pattern: KitPattern, shorts: number, socks: number, gk: number): Kit {
  return { shirt, shirt2, pattern, shorts, socks, gk };
}

/**
 * Hand-authored rivals for quick matches, from park football to superstars, each with a way of playing (round 13, the
 * owner: "a 'park the bus' defensive team vs. a 'high press' attacking team"): the Mossvale mud-and-graft side and the
 * five-at-the-back Harbourne sit deep; the waspish Duckworth, Redcliff and the Northwick pack hunt the ball high; Lakemoor
 * Sporting and the Brickfield Royale keep it; foxes and a port town's long balls break at pace; Crumbleton and Stonehaven
 * play it straight.
 */
export const PRESET_CLUBS: ClubSeed[] = [
  { name: 'Mossvale Rovers', short: 'MOS', kit: kit(C.green, C.white, 'hoops', C.white, C.green, C.yellow), formation: '4-4-2', level: 42, style: 'park-bus' },
  { name: 'Pebbleport Town', short: 'PEB', kit: kit(C.sky, C.white, 'sleeves', C.navy, C.sky, C.orange), formation: '4-4-2', level: 48, style: 'counter' },
  { name: 'Duckworth Albion', short: 'DUC', kit: kit(C.yellow, C.black, 'plain', C.black, C.yellow, C.purple), formation: '4-3-3', level: 54, style: 'high-press' },
  { name: 'Crumbleton City', short: 'CRU', kit: kit(C.maroon, C.gold, 'sash', C.white, C.maroon, C.lime), formation: '4-2-3-1', level: 60, style: 'balanced' },
  { name: 'Foxhollow Athletic', short: 'FOX', kit: kit(C.orange, C.white, 'halves', C.black, C.orange, C.teal), formation: '3-5-2', level: 65, style: 'counter' },
  // (Navy with a gold sash: no blue and red stripes anywhere, core/noStripeClash.ts.)
  { name: 'Stonehaven United', short: 'STO', kit: kit(C.navy, C.gold, 'sash', C.navy, C.gold, C.lime), formation: '4-4-2', level: 70, style: 'balanced' },
  { name: 'Lakemoor Sporting', short: 'LAK', kit: kit(C.teal, C.white, 'plain', C.white, C.teal, C.pink), formation: '4-3-3', level: 75, style: 'possession' },
  { name: 'Redcliff Rangers', short: 'RED', kit: kit(C.red, C.white, 'stripes', C.white, C.red, C.green), formation: '4-2-3-1', level: 80, style: 'high-press' },
  { name: 'Harbourne FC', short: 'HAR', kit: kit(C.purple, C.gold, 'sleeves', C.purple, C.gold, C.lime), formation: '5-3-2', level: 84, style: 'park-bus' },
  { name: 'Northwick Wanderers', short: 'NOR', kit: kit(C.white, C.black, 'halves', C.black, C.white, C.orange), formation: '4-3-3', level: 88, style: 'high-press' },
  { name: 'Brickfield Royale', short: 'BRK', kit: kit(C.gold, C.navy, 'plain', C.navy, C.gold, C.pink), formation: '4-2-3-1', level: 92, style: 'possession' },
];

/** Every TeamStyle, 'balanced' first. */
export const TEAM_STYLES: readonly TeamStyle[] = ['balanced', 'high-press', 'park-bus', 'possession', 'counter'];

/**
 * A style for a generated club (career, cup), fixed by `seed` (its name, say): the name's hints first (a Sporting or a
 * Royal keeps the ball, Rovers and Wanderers break, Athletic sides press, a Town digs in), else a draw weighted towards
 * 'balanced'. Always the same style for the same seed.
 */
export function styleFor(seed: string): TeamStyle {
  const h = hashString(`${seed}|style`) >>> 0;
  const roll = (h % 1000) / 1000;
  const hints: [RegExp, TeamStyle][] = [
    [/sporting|royal|academ|real\b/i, 'possession'],
    [/rovers|wanderers|harriers|foxes|port\b/i, 'counter'],
    [/athletic|rangers|hornets|wasps/i, 'high-press'],
    [/town|albion|castle|fort|stone|wall/i, 'park-bus'],
  ];
  for (const [re, st] of hints) if (re.test(seed) && roll < 0.55) return st;
  const r = ((h >>> 10) % 1000) / 1000;
  return r < 0.36 ? 'balanced' : r < 0.52 ? 'high-press' : r < 0.68 ? 'park-bus' : r < 0.84 ? 'possession' : 'counter';
}

const STAT_KEYS: (keyof PlayerStats)[] = ['pace', 'shooting', 'passing', 'dribbling', 'defending', 'keeping', 'stamina'];

const ROLE_BIAS: Record<Role, Partial<Record<keyof PlayerStats, number>>> = {
  GK: { keeping: 12, pace: -12, shooting: -30, dribbling: -20, defending: -10, passing: -5 },
  DF: { defending: 10, pace: 0, shooting: -14, dribbling: -8, keeping: -60, passing: -2 },
  MF: { passing: 9, dribbling: 5, stamina: 6, keeping: -60, defending: -4, shooting: -2 },
  FW: { shooting: 11, pace: 6, dribbling: 6, defending: -22, keeping: -60, passing: -3 },
};

export function makeStats(rng: Rng, role: Role, level: number): PlayerStats {
  const out = {} as PlayerStats;
  for (const k of STAT_KEYS) {
    const bias = ROLE_BIAS[role][k] ?? 0;
    out[k] = Math.round(Math.max(8, Math.min(99, level + bias + rng.gauss() * 6)));
  }
  return out;
}

export function makeName(rng: Rng): string {
  return `${rng.pick(FIRST)[0]}. ${rng.pick(LAST)}`;
}

/** The surname part of a generated name ("A. Pebble" -> "Pebble"; a name without an initial is all surname). */
export function surnameOf(name: string): string {
  const m = /^\S+\.\s+(.*)$/.exec(name.trim());
  return (m ? m[1] : name.trim()) || name;
}

/**
 * A generated name whose surname isn't in `used` (a set of surnames; full "A. Pebble" names in it are
 * honoured too), which is then added to it. It draws from `rng` exactly as makeName does (so squads
 * generated with it only differ where a surname would have repeated) and, on a clash, walks on
 * through the surname list to the next free one. Without an `rng` the pick is seeded from `used`, so
 * it's still deterministic. Use one set per squad (XI + bench) to keep surnames unique within it.
 */
export function uniqueName(used: Set<string>, rng?: Rng): string {
  const r = rng ?? new Rng(hashString([...used].sort().join('|')) ^ 0x5bd1e995);
  const first = r.pick(FIRST)[0];
  const i0 = LAST.indexOf(r.pick(LAST));
  const taken = (last: string) => used.has(last) || used.has(`${first}. ${last}`);
  for (let k = 0; k < LAST.length; k++) {
    const last = LAST[(i0 + k) % LAST.length];
    if (!taken(last)) {
      used.add(last);
      return `${first}. ${last}`;
    }
  }
  // Every surname taken (a squad of 70+): number the repeats.
  const base = LAST[i0];
  let n = 2;
  while (taken(`${base} ${n}`)) n++;
  used.add(`${base} ${n}`);
  return `${first}. ${base} ${n}`;
}

/**
 * A generated player. Pass `used` (the squad's surnames so far) to keep surnames unique within the
 * squad; the draw from `rng` is the same either way.
 */
export function makePlayer(rng: Rng, role: Role, level: number, number: number, id: string, used?: Set<string>): PlayerDef {
  return {
    id,
    name: used ? uniqueName(used, rng) : makeName(rng),
    number,
    role,
    stats: makeStats(rng, role, level),
    look: {
      skin: rng.int(6),
      hair: rng.int(9),
      hairColor: rng.int(8),
      beard: rng.chance(0.25) ? 1 + rng.int(2) : 0,
      boots: rng.pick([0x2a2a30, 0xf6f4ec, 0xff4d8a, 0x3aff9e, 0xffd23a, 0x39a0ff, 0xff7a1a]),
    },
  };
}

const NUMBERS: Record<Role, number[]> = {
  GK: [1],
  DF: [2, 3, 4, 5, 6, 12, 15],
  MF: [8, 6, 10, 7, 11, 14, 16, 18],
  FW: [9, 10, 11, 7, 19, 20],
};

/**
 * A generated club's squad. Surnames are unique across the XI and the bench (no two Novaks in a
 * squad); the eleven PRESET_CLUBS draw from one shared pool, so no preset fixture has a surname twice
 * either. Pass `avoid` (surnames) to keep this squad's names clear of another squad's too.
 */
export function makeTeam(seed: ClubSeed, id = seed.short, avoid?: Iterable<string>): TeamDef {
  const pi = presetIndex(seed);
  const names = pi >= 0 && !avoid ? presetNames()[pi] : undefined;
  const t = buildTeam(seed, id, new Set(avoid ?? []));
  if (names) [...t.players, ...(t.bench ?? [])].forEach((p, i) => (p.name = names[i]));
  return t;
}

/** Index of `seed` in PRESET_CLUBS (by identity, or the same name, short name and level), else -1. */
function presetIndex(seed: ClubSeed): number {
  const i = PRESET_CLUBS.indexOf(seed);
  if (i >= 0) return i;
  return PRESET_CLUBS.findIndex((c) => c.name === seed.name && c.short === seed.short && c.level === seed.level);
}

let presetNameCache: string[][] | null = null;

/** Every preset club's names (XI then bench), drawn in PRESET_CLUBS order from one shared surname set. */
function presetNames(): string[][] {
  if (presetNameCache) return presetNameCache;
  const shared = new Set<string>();
  presetNameCache = PRESET_CLUBS.map((c) => {
    const t = buildTeam(c, c.short, shared);
    return [...t.players, ...(t.bench ?? [])].map((p) => p.name);
  });
  return presetNameCache;
}

function buildTeam(seed: ClubSeed, id: string, names: Set<string>): TeamDef {
  const rng = new Rng(hashString(seed.name));
  const slots = FORMATIONS[seed.formation];
  const used = new Set<number>();
  const players = slots.map((slot, i) => {
    let n = NUMBERS[slot.role].find((x) => !used.has(x)) ?? 20 + i;
    used.add(n);
    return makePlayer(rng, slot.role, seed.level, n, `${id}-${i}`, names);
  });
  const benchRoles: Role[] = ['GK', 'DF', 'MF', 'MF', 'FW'];
  const bench = benchRoles.map((role, i) => {
    let n = NUMBERS[role].find((x) => !used.has(x)) ?? 12 + i * 2;
    while (used.has(n)) n++;
    used.add(n);
    return makePlayer(rng, role, seed.level - 3, n, `${id}-b${i}`, names);
  });
  return { id, name: seed.name, short: seed.short, kit: seed.kit, formation: seed.formation, players, bench, ...(seed.style ? { style: seed.style } : {}) };
}

export function randomClubSeed(rng: Rng, level: number): ClubSeed {
  const town = rng.pick(TOWNS);
  const name = `${town} ${rng.pick(SUFFIX)}`;
  const cols = Object.values(KIT_COLORS);
  const shirt = rng.pick(cols);
  let shirt2 = rng.pick(cols);
  if (shirt2 === shirt) shirt2 = shirt === C.white ? C.black : C.white;
  const patterns: KitPattern[] = ['plain', 'plain', 'stripes', 'hoops', 'halves', 'sash', 'sleeves'];
  const formations: FormationId[] = ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '5-3-2'];
  return {
    name,
    short: town.slice(0, 3).toUpperCase(),
    // (Blue and red never in stripes: those wear a sash, with no extra draw, so every other pick stays the same.)
    kit: stripeSafeKit(kit(shirt, shirt2, rng.pick(patterns), rng.chance(0.5) ? C.white : shirt2, shirt, rng.pick([C.lime, C.orange, C.pink, C.yellow, C.teal]))),
    formation: rng.pick(formations),
    level,
  };
}

/**
 * Rename (in place, deterministically) the players of `change` whose surname also appears in `keep`
 * or earlier in `change`, so nobody in a fixture shares a surname (commentary and the HUD go by
 * surname). Returns how many were renamed. Presets never need it (they share one pool); career and
 * cup fixtures between generated squads can.
 */
export function dedupeSurnames(keep: TeamDef, change: TeamDef): number {
  const used = new Set<string>([...keep.players, ...(keep.bench ?? [])].map((p) => surnameOf(p.name)));
  const own = [...change.players, ...(change.bench ?? [])];
  let n = 0;
  for (const p of own) {
    const sn = surnameOf(p.name);
    if (!used.has(sn)) {
      used.add(sn);
      continue;
    }
    // Seeded by the player (and what's taken), so the same fixture always gets the same new name;
    // keeps the initial.
    const pick = uniqueName(used, new Rng(hashString(`${p.id}|${p.name}`)));
    p.name = `${p.name.trim()[0]}. ${surnameOf(pick)}`;
    n++;
  }
  return n;
}

/** When both kits clash, the away side wears a change strip. */
export function resolveKitClash(home: Kit, away: Kit): Kit {
  const d = colorDistance(home.shirt, away.shirt);
  if (d > 110) return away;
  const alt = colorDistance(home.shirt, C.white) > 140 ? C.white : C.black;
  return { ...away, shirt: alt, shirt2: away.shirt, shorts: alt === C.white ? away.shirt : C.white, socks: alt };
}

function colorDistance(a: number, b: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return Math.sqrt((ar - br) ** 2 + (ag - bg) ** 2 + (ab - bb) ** 2);
}

/** Is this colour close to the grass? (hue in the greens, not too grey or too dark). */
export function grassLike(hex: number): boolean {
  const r = ((hex >> 16) & 255) / 255, g = ((hex >> 8) & 255) / 255, b = (hex & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 0.12 || l < 0.18 || l > 0.8) return false;
  let h: number;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return h >= 62 && h <= 165;
}

/** Players vanish into the pitch in mostly-green kits: switch to the change strip for the match. */
export function grassSafeKit(k: Kit): Kit {
  const mostlyShirt = k.pattern === 'plain' || k.pattern === 'sleeves' || k.pattern === 'sash';
  if (!grassLike(k.shirt) || (!mostlyShirt && !grassLike(k.shirt2))) return k;
  const alt = grassLike(k.shirt2) ? C.white : k.shirt2;
  return { ...k, shirt: alt, shirt2: k.shirt, shorts: grassLike(k.shorts) ? C.white : k.shorts, socks: grassLike(k.socks) ? alt : k.socks };
}
