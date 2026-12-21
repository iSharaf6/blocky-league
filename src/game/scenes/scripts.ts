/**
 * Each scene's clock: when its beats land and what is heard on them. The stages (render/scenes/*.ts) read the same
 * marks, so a boot, a coin sack or a pair of scissors lands on its sound. Pure: tests/scenes.test.ts checks them.
 */
import type { SceneScript } from './core';

/** FORFEIT: the referee waves it off, the fans let you know, an ice cream is lost, the captain cannot look. */
export const FORFEIT = {
  whistle: 0.12, wave: 0.3, fans: 1.25, throwAt: 1.75, kid: 2.95, drop: 3.4, splat: 3.72, walk: 4.35, bonk: 5.3, end: 6,
} as const;

/** SOLD: out of the gate with a suitcase, a turn and a wave, and the money lands. */
export const SOLD = { out: 0.1, turn: 1.55, wave: 1.75, sack: 2.75, land: 3.12, pop: 3.45, end: 4.6, starEnd: 5.4 } as const;

/** GOING UP: the open top bus comes round, the captain lifts it, the keeper has not seen the sign, and back round to the front of the bus. */
export const PARADE = { horn: 0.25, lift: 1.65, hit: 2.0, sign: 3.05, duck: 3.5, bonk: 4.36, front: 4.72, end: 6 } as const;

/** GOING DOWN: a boot in a puddle, a captain on his own in the rain, and a small boy with a ball. */
export const DOWN = { splash: 0.5, sit: 1.2, boy: 2.05, give: 3.05, sun: 3.4, up: 3.7, jump: 4.55, soak: 4.92, end: 5.9 } as const;

/** A NEW STAND (or any part of the ground): the scissors, the lights, the crowd. */
export const STAND = { open: 0.35, snip: 1.15, fall: 1.35, lights: 1.95, fill: 2.6, roar: 3.1, end: 5.2 } as const;

/** THE CUP: up to it, the lift, and the lid lands on his head. A LOST FINAL: he hugs the cup, and a steward has to pull him off it. */
export const CUP = { walk: 0.1, grab: 0.95, lift: 1.7, hit: 2.05, lid: 3.45, end: 5.2 } as const;
export const LOST = { walk: 0.1, hug: 1.45, pull: 2.35, pop: 3.7, end: 5 } as const;

/** THE TEAM TALK's three acts, from the tap that picks one. */
export const TALK = {
  fire: { wind: 0.15, kick: 0.85, wall: 1.08, up: 1.35, toe: 1.6, out: 2.3, end: 4.2 },
  calm: { draw: 0.2, done: 1.7, step: 1.9, nod: 2.35, end: 4.2 },
  laugh: { walk: 0.1, trip: 0.75, floor: 1.15, bucket: 1.6, roll: 1.75, up: 2.7, end: 4.2 },
} as const;

export const SCRIPTS = {
  forfeit: {
    kind: 'forfeit', full: { seconds: FORFEIT.end, from: 0 }, short: { seconds: 1.8, from: FORFEIT.fans - 0.05 }, holds: [FORFEIT.splat, FORFEIT.bonk],
    cues: [
      { at: FORFEIT.whistle, id: 'whistle' }, { at: FORFEIT.wave + 0.5, id: 'groan' }, { at: FORFEIT.fans + 0.05, id: 'boo' }, { at: FORFEIT.throwAt, id: 'whoosh' },
      { at: FORFEIT.drop, id: 'whip' }, { at: FORFEIT.splat, id: 'splash' }, { at: FORFEIT.splat + 0.25, id: 'gasp' }, { at: FORFEIT.bonk, id: 'post' },
    ],
  },
  sold: {
    kind: 'sold', full: { seconds: SOLD.end, from: 0 }, short: { seconds: 1.2, from: SOLD.sack - 0.1 }, holds: [SOLD.land],
    cues: [
      { at: SOLD.out, id: 'clunk' }, { at: SOLD.out + 0.45, id: 'applause' }, { at: SOLD.sack, id: 'whip' }, { at: SOLD.land, id: 'thud' }, { at: SOLD.land + 0.05, id: 'coins' },
      { at: SOLD.pop, id: 'pop' },
    ],
  },
  parade: {
    kind: 'parade', full: { seconds: PARADE.end, from: 0 }, short: { seconds: PARADE.sign - PARADE.lift + 0.1, from: PARADE.lift - 0.1 }, holds: [PARADE.hit, PARADE.bonk],
    cues: [
      { at: PARADE.horn, id: 'horn' }, { at: 0.5, id: 'applause' }, { at: PARADE.hit, id: 'roar' }, { at: PARADE.hit + 0.02, id: 'pop' }, { at: PARADE.duck, id: 'whoosh' },
      { at: PARADE.bonk, id: 'clang' }, { at: PARADE.bonk + 0.1, id: 'gasp' }, { at: PARADE.front, id: 'cheer' }, { at: PARADE.front + 0.1, id: 'laugh' },
    ],
  },
  relegation: {
    kind: 'relegation', full: { seconds: DOWN.end, from: 0 }, short: { seconds: 2.2, from: DOWN.give - 0.35 }, holds: [DOWN.splash, DOWN.soak],
    cues: [
      { at: DOWN.splash, id: 'splash' }, { at: DOWN.sit + 0.1, id: 'groan' }, { at: DOWN.give, id: 'kick' }, { at: DOWN.sun, id: 'hope' }, { at: DOWN.up + 0.2, id: 'applause' }, { at: DOWN.soak, id: 'splash' }, { at: DOWN.soak + 0.2, id: 'laugh' },
    ],
  },
  stand: {
    kind: 'stand', full: { seconds: STAND.end, from: 0 }, short: { seconds: 2.2, from: STAND.lights - 0.1 }, holds: [STAND.snip, STAND.roar],
    cues: [
      { at: STAND.open, id: 'squeak' }, { at: STAND.snip, id: 'snip' }, { at: STAND.fall, id: 'flop' }, { at: STAND.lights, id: 'clunk' }, { at: STAND.lights + 0.22, id: 'clunk' },
      { at: STAND.lights + 0.44, id: 'clunk' }, { at: STAND.roar, id: 'roar' }, { at: STAND.roar + 0.05, id: 'fanfare' },
    ],
  },
  cupwon: {
    kind: 'cupwon', full: { seconds: CUP.end, from: 0 }, short: { seconds: 2, from: CUP.lift - 0.1 }, holds: [CUP.hit, CUP.lid],
    cues: [{ at: 0.1, id: 'applause' }, { at: CUP.grab, id: 'clunk' }, { at: CUP.hit, id: 'roar' }, { at: CUP.hit + 0.04, id: 'trophy' }, { at: CUP.lid, id: 'clang' }, { at: CUP.lid + 0.4, id: 'laugh' }],
  },
  finallost: {
    kind: 'finallost', full: { seconds: LOST.end, from: 0 }, short: { seconds: 2, from: LOST.pull }, holds: [LOST.pop],
    cues: [{ at: 0.2, id: 'groan' }, { at: LOST.hug + 0.1, id: 'squeak' }, { at: LOST.pull + 0.1, id: 'whip' }, { at: LOST.pull + 0.65, id: 'whip' }, { at: LOST.pop, id: 'pop' }, { at: LOST.pop + 0.35, id: 'flop' }, { at: LOST.pop + 0.6, id: 'applause' }],
  },
  /** (Its clock starts at the tap that picks what to say: the choice before it waits as long as you like.) */
  talkFire: {
    kind: 'talk', full: { seconds: TALK.fire.end, from: 0 }, short: { seconds: 1.8, from: TALK.fire.kick - 0.2 }, holds: [TALK.fire.kick, TALK.fire.wall],
    cues: [
      { at: TALK.fire.wind, id: 'whip' }, { at: TALK.fire.kick, id: 'kick' }, { at: TALK.fire.wall, id: 'clang' }, { at: TALK.fire.up, id: 'roar' }, { at: TALK.fire.out, id: 'whoosh' },
    ],
  },
  talkCalm: {
    kind: 'talk', full: { seconds: TALK.calm.end, from: 0 }, short: { seconds: 1.8, from: TALK.calm.done - 0.2 },
    cues: [
      { at: TALK.calm.draw, id: 'squeak' }, { at: TALK.calm.draw + 0.5, id: 'squeak' }, { at: TALK.calm.draw + 1, id: 'squeak' }, { at: TALK.calm.nod, id: 'hope' },
      { at: TALK.calm.nod + 0.6, id: 'applause' },
    ],
  },
  talkLaugh: {
    kind: 'talk', full: { seconds: TALK.laugh.end, from: 0 }, short: { seconds: 1.8, from: TALK.laugh.trip - 0.15 }, holds: [TALK.laugh.floor, TALK.laugh.bucket],
    cues: [
      { at: TALK.laugh.trip, id: 'clang' }, { at: TALK.laugh.floor, id: 'flop' }, { at: TALK.laugh.bucket, id: 'clunk' }, { at: TALK.laugh.roll, id: 'laugh' }, { at: TALK.laugh.up, id: 'laugh' },
    ],
  },
} as const satisfies Record<string, SceneScript>;

export type ScriptId = keyof typeof SCRIPTS;

/** Who comes to see him off: the kit man and a pigeon; a few of the regulars with a clap; or the whole street in tears. */
export type Farewell = 'reserve' | 'regular' | 'star';

/**
 * What he was to the club: by the games he played for you, his goals, the armband, and how good he is next to the others
 * (`others`: their ratings, `most`: the most games anybody has). Nobody weeps for a man they never saw play, however good
 * he is on paper; and nobody who has been there every week goes with only a pigeon to wave to.
 */
export function farewell(him: { rating: number; apps: number; goals: number; captain: boolean }, others: readonly number[], most: number): Farewell {
  const best = [...others].sort((a, b) => b - a);
  const xi = best.slice(0, 11);
  const top = xi.length < 3 || him.rating >= xi[2] || him.rating >= xi.reduce((s, v) => s + v, 0) / xi.length + 4;
  const share = him.apps / Math.max(1, most);
  if (him.apps >= 5 && (him.captain || (top && share >= 0.4) || him.goals >= 10 || him.apps >= 40)) return 'star';
  if (him.apps >= 3 && (share >= 0.3 || him.goals >= 2 || him.apps >= 12)) return 'regular';
  // (Before anybody has played: the captain and the best of them still get a clap or two.)
  return most < 3 && (him.captain || top) ? 'regular' : 'reserve';
}

/** A star's goodbye runs a little longer than the others'. A reserve's has a sandwich in it, and a pigeon who has seen it. */
export function soldScript(who: Farewell): SceneScript {
  if (who === 'star') return { ...SCRIPTS.sold, full: { seconds: SOLD.starEnd, from: 0 } };
  if (who === 'regular') return SCRIPTS.sold;
  return { ...SCRIPTS.sold, cues: [...SCRIPTS.sold.cues.filter((c) => c.id !== 'applause'), { at: SOLD.out + 0.7, id: 'squeak' }, { at: SOLD.land + 0.3, id: 'whoosh' }, { at: SOLD.land + 0.75, id: 'laugh' }] };
}

/**
 * Several sold in a row: only the first of a visit plays in full, the ones after it are the 1.2 second version. A visit
 * is a stay on the market, so a fresh screen, or a while without a sale, starts a new one.
 */
export class SoldVisit {
  static readonly REST_MS = 90_000;
  private last = -Infinity;

  /** Called at each sale: true when this one is a quick one. */
  sale(nowMs: number): boolean {
    const quick = nowMs - this.last < SoldVisit.REST_MS;
    this.last = nowMs;
    return quick;
  }

  /** The market was left: the next sale is a first again. */
  leave(): void {
    this.last = -Infinity;
  }
}
