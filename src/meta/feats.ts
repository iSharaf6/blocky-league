/**
 * FEATS: what a finished match was, beyond its score, kept as small counts in the save (`SaveData.feats`): a hat trick,
 * a comeback, a winner in the last minute, a win in the snow. The achievements (meta/achievements.ts) read them.
 *
 * A count never goes down and nothing is paid here. Quick matches, Blitz, Road to Glory and Club Run count; the drills,
 * Football Moments and online friendlies never reach it (main.ts). Pure, no imports: core/save.ts loads it.
 */

export const FEATS = [
  /** One player of yours scored three; a headed goal; one from outside the box; a goal straight after a skill move. */
  'hatTrick', 'header', 'longGoal', 'skillGoal',
  /** Won after being behind; after being two down; with a winner in the final minute; by five or more; on penalties. */
  'comeback', 'comeback2', 'lastGasp', 'bigWin', 'shootout',
  /** Nothing let in; won in Blitz; won on LEGEND; won on LEGEND with nothing let in. */
  'cleanSheet', 'blitz', 'legend', 'legendClean',
  /** Won in the dry, in the rain, in the snow; won at night. */
  'dry', 'rain', 'snow', 'night',
] as const;
export type Feat = (typeof FEATS)[number];
export type Feats = { [k in Feat]?: number };

/** Goals between the sides that make a big win. */
export const BIG_WIN = 5;
/** Index of LEGEND in core/save.ts DIFFICULTIES. */
const LEGEND = 3;
const COUNT_MAX = 999_999;

export interface FeatMatch {
  won: boolean;
  /** Yours and theirs at full time (a shootout's kicks are not in it). */
  my: number;
  their: number;
  /** The most goals one player of yours scored. */
  best: number;
  headers: number;
  longGoals: number;
  skillGoals: number;
  /** The most goals you were behind by at any time. */
  behind: number;
  /** Your last goal put you one up in the final minute. */
  lastGasp: boolean;
  shootout: boolean;
  blitz: boolean;
  difficulty: number;
  weather?: string;
  timeOfDay?: string;
}

/** The feats of one finished match (each once, however often it happened in it). */
export function matchFeats(m: FeatMatch): Feat[] {
  const out: Feat[] = [];
  const add = (k: Feat, on: boolean): void => {
    if (on) out.push(k);
  };
  add('hatTrick', m.best >= 3);
  add('header', m.headers > 0);
  add('longGoal', m.longGoals > 0);
  add('skillGoal', m.skillGoals > 0);
  add('cleanSheet', m.their === 0);
  if (!m.won) return out;
  add('comeback', m.behind >= 1);
  add('comeback2', m.behind >= 2);
  add('lastGasp', m.lastGasp && m.my > m.their);
  add('bigWin', m.my - m.their >= BIG_WIN);
  add('shootout', m.shootout && m.my === m.their);
  add('blitz', m.blitz);
  add('legend', m.difficulty >= LEGEND);
  add('legendClean', m.difficulty >= LEGEND && m.their === 0);
  add('dry', m.weather === 'clear' || m.weather === 'overcast');
  add('rain', m.weather === 'rain' || m.weather === 'drizzle');
  add('snow', m.weather === 'snow' || m.weather === 'blizzard');
  add('night', m.timeOfDay === 'night');
  return out;
}

/** Bank a match's feats in the save. */
export function addFeats(save: { feats?: Feats }, list: readonly Feat[]): void {
  const f = (save.feats = normalizeFeats(save.feats));
  for (const k of list) f[k] = Math.min(COUNT_MAX, (f[k] ?? 0) + 1);
}

export function featCount(save: { feats?: Feats }, k: Feat): number {
  const n = save.feats?.[k];
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** Feats as stored by any build (or none) made whole: known keys with whole positive counts, nothing else. */
export function normalizeFeats(raw: unknown): Feats {
  const out: Feats = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k of FEATS) {
    const n = featCount({ feats: raw as Feats }, k);
    if (n > 0) out[k] = Math.min(COUNT_MAX, n);
  }
  return out;
}
