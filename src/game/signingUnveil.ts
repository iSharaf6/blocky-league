/**
 * THE SIGNING UNVEIL (the owner picked it: "New signing unveil"): when you sign a player he is shown off for about
 * four seconds in front of your home stand, holding up your club's shirt with his number on it, press flashes
 * popping and the crowd clapping, then he waves with the shirt in his other hand. A plate says who he is:
 * WELCOME 11 OKAFOR, then his OVR, position and the fee (or the card's rarity), then SIGNED FOR <CLUB>.
 *
 * Presentation only: it never touches the squad, the coins or any rule. It plays once per signing (UnveilGate),
 * a tap or SPACE skips it, and a pack or a scout that brings several players at once shows only the best of them.
 *
 * This file is the timing, the words and the choreography (where his arms are, where the lens is) with no drawing in
 * it, so the tests can check them; render/unveilStage.ts draws it and ui/signingUnveil.ts runs it.
 */
import { plainName } from '../core/displayName';
import { overall, type PlayerDef, type Role } from '../sim/types';

/** Seconds on screen (a tap or SPACE ends it sooner). */
export const UNVEIL_S = 4;
/** He brings the shirt up over this long, from the first frame. */
export const RAISE_S = 0.6;
/** From here one hand lets go of the shirt and waves to the stand (WAVE_IN_S to get the arm up). */
export const WAVE_AT_S = 2.45;
export const WAVE_IN_S = 0.4;
/** The plate comes in at this moment. */
export const PLATE_AT_S = 0.3;

export type UnveilRarity = 'common' | 'rare' | 'epic' | 'legend';

/** What he cost: a fee in coins (0: a free transfer) or the rarity of the card he came on. */
export type UnveilCost = { kind: 'fee'; coins: number } | { kind: 'card'; rarity: UnveilRarity };

export interface UnveilSigning {
  player: PlayerDef;
  cost: UnveilCost;
}

export interface UnveilPlate {
  /** The headline, as one line: "WELCOME 11 OKAFOR" (drawn as WELCOME over "11 OKAFOR"). */
  line: string;
  welcome: string;
  number: string;
  name: string;
  /** OVR, position, fee or rarity: one chip each, in that order. */
  chips: [string, string, string];
  /** "SIGNED FOR BLOCKY UNITED". */
  club: string;
}

export const POSITION_NAME: { readonly [r in Role]: string } = { GK: 'GOALKEEPER', DF: 'DEFENDER', MF: 'MIDFIELDER', FW: 'FORWARD' };
const RARITY_NAME: { readonly [r in UnveilRarity]: string } = { common: 'COMMON CARD', rare: 'RARE CARD', epic: 'EPIC CARD', legend: 'LEGEND CARD' };

/**
 * Plain capitals with nothing that reads as a separator: no hyphens or dashes (a double-barrelled name is two words),
 * no middle dots, nothing outside letters, digits, spaces and the odd apostrophe or full stop.
 */
export function plateText(s: string): string {
  return plainName(s)
    .toUpperCase()
    .replace(/[-‐-―−·•・|/\\_~]+/g, ' ')
    .replace(/[^A-Z0-9 '.&]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** His surname as the plate says it ("Femi Okafor": OKAFOR; one name: that name). */
export function plateSurname(name: string): string {
  const words = plateText(name).split(' ').filter(Boolean);
  return words[words.length - 1] ?? '';
}

const coins = (n: number): string => Math.max(0, Math.round(n)).toLocaleString('en-US');

export function unveilPlate(s: UnveilSigning, clubName: string): UnveilPlate {
  const p = s.player;
  const number = String(Math.max(0, Math.round(p.number)));
  const name = plateSurname(p.name) || 'NEW SIGNING';
  const cost = s.cost.kind === 'card' ? RARITY_NAME[s.cost.rarity] : s.cost.coins > 0 ? `FEE ${coins(s.cost.coins)}` : 'FREE TRANSFER';
  return {
    line: `WELCOME ${number} ${name}`,
    welcome: 'WELCOME',
    number,
    name,
    chips: [`OVR ${overall(p)}`, POSITION_NAME[p.role] ?? plateText(p.role), cost],
    club: `SIGNED FOR ${plateText(clubName) || 'YOUR CLUB'}`,
  };
}

/** Several signed at once (a pack, a scout's list): the one to unveil is the best of them (the first of equals). */
export function pickUnveil<T extends UnveilSigning>(list: readonly T[]): T | null {
  let best: T | null = null;
  for (const s of list) if (!best || overall(s.player) > overall(best.player)) best = s;
  return best;
}

/**
 * Once per signing: a player's id in your squad is new with every signing (`c<n>`, never reused by the club), so the
 * club and that id say which signing it was. A redraw, a second tap on SIGN or the same news read twice never plays it
 * again.
 */
export class UnveilGate {
  private readonly seen = new Set<string>();

  static key(clubName: string, playerId: string): string {
    return `${clubName.trim().toLowerCase()}|${playerId}`;
  }

  has(clubName: string, playerId: string): boolean {
    return this.seen.has(UnveilGate.key(clubName, playerId));
  }

  /** True the first time for this signing (and marks it played), false every time after. */
  take(clubName: string, playerId: string): boolean {
    const k = UnveilGate.key(clubName, playerId);
    if (!playerId || this.seen.has(k)) return false;
    this.seen.add(k);
    return true;
  }
}

/** Why a signing gets no unveil: all of them already had theirs, no renderer yet, its context lost, one already up. */
export type UnveilSkip = 'seen' | 'no-renderer' | 'context-lost' | 'busy';

/**
 * WHEN IT PLAYS: a signing (or several at once) gets the scene if at least one of them hasn't had it yet and the
 * game's renderer can draw it now. Every one of `list` is marked as unveiled whatever happens (once per signing: a
 * scene missed for a lost context is not owed later). `pick`: the one to show (the best of the new ones).
 */
export function unveilDecision<T extends UnveilSigning>(
  gate: UnveilGate,
  clubName: string,
  list: readonly T[],
  now: { renderer: boolean; lost: boolean; busy: boolean },
): { pick: T; skip: null } | { pick: null; skip: UnveilSkip } {
  const fresh = list.filter((s) => gate.take(clubName, s.player.id));
  const pick = pickUnveil(fresh);
  if (!pick) return { pick: null, skip: 'seen' };
  if (!now.renderer) return { pick: null, skip: 'no-renderer' };
  if (now.lost) return { pick: null, skip: 'context-lost' };
  if (now.busy) return { pick: null, skip: 'busy' };
  return { pick, skip: null };
}

// ------------------------------------------------------------------ the choreography

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a: number, b: number, v: number): number => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

/** A standing player's height (m) at the stage's draw scale (render/characters.ts: 22 voxels of 0.075 m at 1.15). */
export const UNVEIL_TALL = 22 * 0.075 * 1.15;

/**
 * His arms at time `t` (s), in the rig's own angles (render/characters.ts: an arm's z swings it forward and up, 1.4
 * level, 2.75 overhead; its x out to the side). Left is the hand that keeps the shirt; right lets go and waves.
 * `raise` 0..1 brings the shirt up, `wave` 0..1 the right hand free, `grip` 0..1 how far the shirt has swung to hang
 * from the left hand alone.
 */
export interface UnveilBeat {
  alx: number; aly: number; alz: number; arx: number; ary: number; arz: number;
  raise: number; wave: number; grip: number;
  /** His head turned a little to the stand on one side, then back to the lens (radians, + to screen right). */
  headYaw: number;
  /** A proud lean back (+) as the shirt goes up. */
  lean: number;
  /** The plate: 0 hidden, 1 in. */
  plate: number;
}

export function unveilBeat(t: number, out: UnveilBeat = newBeat()): UnveilBeat {
  const raise = smooth(0, RAISE_S, t);
  const wave = smooth(WAVE_AT_S, WAVE_AT_S + WAVE_IN_S, t);
  // From low in front of him (0.7) up to holding the shirt by its shoulders under his chin (1.45), the hands turned in
  // towards each other so the shirt is about as wide as his chest.
  const hold = lerp(0.7, 1.45, raise);
  // The keeping hand lifts the shirt a little higher and out to his side once it is the only one holding it.
  out.alz = hold + 0.15 * wave;
  out.alx = 0;
  out.aly = -0.6 * (1 - wave) - 0.05 * wave;
  // The waving hand: up and out beside his head (straight up it would hide behind it), swinging side to side.
  const swing = Math.sin((t - WAVE_AT_S) * 10) * 0.3 * wave;
  out.arz = lerp(hold, 2.45, wave);
  out.arx = (0.85 + swing) * wave;
  out.ary = 0.6 * (1 - wave);
  out.raise = raise;
  out.wave = wave;
  out.grip = smooth(WAVE_AT_S, WAVE_AT_S + WAVE_IN_S * 1.4, t);
  out.headYaw = 0.22 * Math.sin(clamp01((t - 0.9) / 1.5) * Math.PI) * (1 - wave);
  out.lean = 0.06 * raise;
  out.plate = smooth(PLATE_AT_S, PLATE_AT_S + 0.35, t);
  return out;
}

export function newBeat(): UnveilBeat {
  return { alx: 0, aly: 0, alz: 0, arx: 0, ary: 0, arz: 0, raise: 0, wave: 0, grip: 0, headYaw: 0, lean: 0, plate: 0 };
}

export interface UnveilLens {
  px: number; py: number; pz: number;
  tx: number; ty: number; tz: number;
  fov: number;
}

/**
 * The lens at time `t` for a frame `aspect` wide (width / height): low and in front of him, pushing in. It aims to
 * his right so he stands in the right part of the frame (the plate has the left), further to his right the wider
 * the frame; boots to raised hand stay inside it at every aspect from 16:9 to the 745 x 290 phone strip.
 */
export function unveilLens(t: number, aspect: number, out: UnveilLens = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 30 }, tall = UNVEIL_TALL): UnveilLens {
  const e = smooth(0, UNVEIL_S, t);
  const d = lerp(3.3, 2.9, e) * tall;
  // (How far across the frame he stands: a share of the half width at his distance.)
  const halfW = Math.tan((30 * Math.PI) / 360) * d * Math.max(1, aspect);
  const off = halfW * 0.36;
  // (Low and looking a touch up: his stand rises behind him, rows of your fans over his head.)
  out.px = 0.35 - off * 0.35;
  out.py = tall * 0.42;
  out.pz = d;
  out.tx = -off;
  out.ty = tall * 0.7;
  out.tz = 0;
  out.fov = 30;
  return out;
}
