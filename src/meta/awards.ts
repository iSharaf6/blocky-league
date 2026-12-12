/**
 * SEASON AWARDS and the LEAGUE LEADERS of ROAD TO GLORY. A player asked, verbatim: "Add individual player awards for
 * like top scorers, top assister, best gk, balon d'or, golden boot, and more realistic teams and realism." The owner:
 * "implement some feedback for the game without ruining the game ... game is doing very well so be very careful when
 * adding stuff just not to affect player base."
 *
 * So it only reads what the season already keeps, and changes nothing that plays:
 * - your players' numbers are their season lines (meta/stats.ts: every match of yours, in every competition);
 * - a rival's players get theirs from the results the league already has (its league fixtures, yours against it too,
 *   and its BLOCKY CUP ties): each result's goals go to its generated eleven by job and shooting, most with an
 *   assist by job and passing, the keeper his saves and clean sheets, everyone a rating from the result. Seeded per
 *   fixture from the season's seed, so the same save always tells the same story, and worked out again whenever it is
 *   asked for (nothing new in the save for it). A player a rival has sold is no longer on its board.
 * - the awards (GOLDEN BOOT, TOP ASSISTS, GOLDEN GLOVE, PLAYER OF THE SEASON, YOUNG PLAYER) are decided once, as the
 *   season closes (settleAwards, once the last match is in): kept on the summary, on your winners (a trophy line) and on
 *   the season's line in the club's history. A season closed before this has none, and none is made up for it.
 *
 * No coins, gems or legacy points: the reward is the trophy line and the moment.
 *
 * Runtime import cycle with career.ts (it calls awardSeason): bindings from it are only used inside functions.
 */
import { Rng, hashString } from '../core/rng';
import type { PlayerDef, Role } from '../sim/types';
import { YOU, rivalTeam, type CareerState, type HistoryEntry, type LeagueClub, type SeasonState, type SeasonSummary } from './career';
import { playerAge } from './market';
import { emptyLine, seasonLine, type StatLine } from './stats';
import { storyNews } from './story';

export type AwardKind = 'boot' | 'assists' | 'glove' | 'pots' | 'young';
export const AWARD_KINDS: readonly AwardKind[] = ['boot', 'assists', 'glove', 'pots', 'young'];

/** The award's name on the awards card. */
export const AWARD_NAMES: Record<AwardKind, string> = {
  boot: 'GOLDEN BOOT',
  assists: 'TOP ASSISTS',
  glove: 'GOLDEN GLOVE',
  pots: 'PLAYER OF THE SEASON',
  young: 'YOUNG PLAYER',
};

/** The same, short, for a trophy line on a player ("GOLDEN BOOT S2"). */
export const AWARD_SHORT: Record<AwardKind, string> = {
  boot: 'GOLDEN BOOT',
  assists: 'TOP ASSISTS',
  glove: 'GOLDEN GLOVE',
  pots: 'BEST PLAYER',
  young: 'BEST YOUNG',
};

/** Rated matches a player needs for PLAYER OF THE SEASON and YOUNG PLAYER: half a league season. */
export const AWARD_MIN_RATED = 7;
/** YOUNG PLAYER: this age or under when the season ends. */
export const YOUNG_AGE_MAX = 21;
/** The leaders board: this many a list. */
export const LEADERS_TOP = 5;
/** Trophy lines a player keeps (oldest go first). */
export const PLAYER_AWARDS_MAX = 40;

/** Anyone who can win one: yours (from their season line) or a rival's (from the league's results). */
export interface Contender {
  id: string;
  name: string;
  role: Role;
  age: number;
  /** League id of his club (YOU for yours). */
  club: string;
  /** His club's short name. */
  short: string;
  mine: boolean;
  line: StatLine;
}

/** One award of a season: who won it and by how much. */
export interface SeasonAward {
  kind: AwardKind;
  id: string;
  name: string;
  role: Role;
  club: string;
  short: string;
  mine: boolean;
  /** Goals, assists, clean sheets, or the average rating in tenths (7.4 is 74). */
  n: number;
  apps: number;
}

/** An award one of yours won, on the season's line in the club's history. */
export interface HonourLine {
  k: AwardKind;
  name: string;
  n: number;
}

/** A squad player with his trophy lines (`kind:season`, "boot:2"): absent until he wins one. */
export type AwardPlayer = PlayerDef & { aw?: string[] };

// ------------------------------------------------------------------ a rival's players, from the league's results

/** Who scores a rival's goals: the job first, then the shooting (cubed: a sharp striker takes the lion's share). */
const GOAL_W: Record<Role, number> = { GK: 0, DF: 0.45, MF: 2, FW: 6 };
/** Who lays them on: the job and the passing (as meta/stats.ts simStats does for yours). */
const ASSIST_W: Record<Role, number> = { GK: 0, DF: 1.5, MF: 4, FW: 3 };
const ASSIST_CHANCE = 0.72;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function pickWeighted(rng: Rng, pool: readonly PlayerDef[], weight: (p: PlayerDef) => number): PlayerDef | null {
  const total = pool.reduce((s, p) => s + Math.max(0, weight(p)), 0);
  if (total <= 0) return null;
  let roll = rng.next() * total;
  for (const p of pool) {
    roll -= Math.max(0, weight(p));
    if (roll <= 0) return p;
  }
  return pool[pool.length - 1] ?? null;
}

/** One match of a rival's eleven: `gf` goals for, `ga` against. Adds to `lines` (by player id). */
function playSide(lines: Map<string, StatLine>, xi: readonly PlayerDef[], gf: number, ga: number, rng: Rng): void {
  const goals = new Map<string, number>();
  const assists = new Map<string, number>();
  for (let g = 0; g < gf; g++) {
    const scorer = pickWeighted(rng, xi, (p) => GOAL_W[p.role] * (p.stats.shooting / 50) ** 3);
    if (!scorer) break;
    goals.set(scorer.id, (goals.get(scorer.id) ?? 0) + 1);
    if (!rng.chance(ASSIST_CHANCE)) continue;
    const maker = pickWeighted(rng, xi.filter((p) => p.id !== scorer.id), (p) => ASSIST_W[p.role] * p.stats.passing);
    if (maker) assists.set(maker.id, (assists.get(maker.id) ?? 0) + 1);
  }
  const keeper = xi.find((p) => p.role === 'GK');
  const saves = 1 + rng.int(5) + (ga > 1 ? 1 : 0);
  const result = gf > ga ? 0.45 : gf < ga ? -0.35 : 0.05;
  for (const p of xi) {
    const l = lines.get(p.id) ?? emptyLine();
    lines.set(p.id, l);
    const g = goals.get(p.id) ?? 0;
    const a = assists.get(p.id) ?? 0;
    let r = 6.3 + result + g * 0.95 + a * 0.5 + (rng.next() - 0.5) * 1.1;
    if (p === keeper) {
      r += (ga === 0 ? 0.7 : 0) - ga * 0.2 + saves * 0.12;
      l.saves += saves;
      l.conceded += ga;
      if (ga === 0) l.clean++;
    } else if (p.role === 'DF') r += (ga === 0 ? 0.3 : 0) - ga * 0.08;
    l.apps++;
    l.starts++;
    l.mins += 90;
    l.goals += g;
    l.assists += a;
    l.rate += Math.round(clamp(r, 4.5, 9.9) * 10);
    l.rated++;
  }
}

/** A rival's generated eleven (before any transfer: the same players all season, whoever comes and goes). */
function rivalEleven(r: LeagueClub): PlayerDef[] {
  return rivalTeam({ ...r, out: undefined, in: undefined }).players;
}

/**
 * The season lines of every rival's eleven, from the league's results so far (theirs against each other, yours
 * against them, and their BLOCKY CUP ties). A walk-off's 3:0 is nobody's goals.
 */
export function rivalLines(season: SeasonState): Map<string, StatLine> {
  const lines = new Map<string, StatLine>();
  const elevens = new Map(season.rivals.map((r) => [r.id, rivalEleven(r)]));
  const play = (id: string | undefined, gf: number, ga: number, seed: string) => {
    const xi = id ? elevens.get(id) : undefined;
    if (xi?.length) playSide(lines, xi, gf, ga, new Rng(hashString(`${season.seed}|awards|${seed}`)));
  };
  season.fixtures.forEach((f, i) => {
    if (f.hg === null || f.ag === null || f.forfeit) return;
    play(f.home, f.hg, f.ag, `${i}|0`);
    play(f.away, f.ag, f.hg, `${i}|1`);
  });
  const cup = season.cup;
  cup?.ties.forEach((t, i) => {
    if (t.hg === null || t.ag === null || t.home < 0 || t.away < 0) return;
    play(cup.slots[t.home], t.hg, t.ag, `cup|${i}|0`);
    play(cup.slots[t.away], t.ag, t.hg, `cup|${i}|1`);
  });
  return lines;
}

/** Everyone in the running this season: your squad, then each rival's eleven (minus anyone it has sold). */
export function contenders(state: CareerState): Contender[] {
  const season = state.season;
  if (!season) return [];
  const out: Contender[] = [];
  const club = state.club;
  if (club) {
    for (const p of club.squad) {
      out.push({ id: p.id, name: p.name, role: p.role, age: playerAge(p), club: YOU, short: club.short, mine: true, line: seasonLine(p, season.number) });
    }
  }
  const lines = rivalLines(season);
  for (const r of season.rivals) {
    const gone = new Set(r.out ?? []);
    for (const p of rivalEleven(r)) {
      if (gone.has(p.id)) continue;
      out.push({ id: p.id, name: p.name, role: p.role, age: playerAge(p), club: r.id, short: r.short, mine: false, line: lines.get(p.id) ?? emptyLine() });
    }
  }
  return out;
}

// ------------------------------------------------------------------ the awards

type Cmp = (a: Contender, b: Contender) => number;

/** Better average rating first (exact, not rounded). Both must have been rated. */
const byAvg: Cmp = (a, b) => b.line.rate * a.line.rated - a.line.rate * b.line.rated;
/** The last word on a dead heat: your player, then the id (so it never depends on list order). */
const lastWord: Cmp = (a, b) => (a.mine !== b.mine ? (a.mine ? -1 : 1) : a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const avgTenths = (l: StatLine) => (l.rated > 0 ? Math.round(l.rate / l.rated) : 0);

interface Rule {
  ok: (c: Contender) => boolean;
  cmp: Cmp;
  n: (c: Contender) => number;
}

const RULES: Record<AwardKind, Rule> = {
  // Goals; then fewer games (the better ratio), more assists, the better average.
  boot: {
    ok: (c) => c.line.goals > 0,
    cmp: (a, b) => b.line.goals - a.line.goals || a.line.apps - b.line.apps || b.line.assists - a.line.assists || (a.line.rated && b.line.rated ? byAvg(a, b) : 0),
    n: (c) => c.line.goals,
  },
  assists: {
    ok: (c) => c.line.assists > 0,
    cmp: (a, b) => b.line.assists - a.line.assists || a.line.apps - b.line.apps || b.line.goals - a.line.goals || (a.line.rated && b.line.rated ? byAvg(a, b) : 0),
    n: (c) => c.line.assists,
  },
  // Keepers: clean sheets, then saves, then fewer goals against, then fewer games.
  glove: {
    ok: (c) => c.role === 'GK' && c.line.apps > 0 && (c.line.clean > 0 || c.line.saves > 0),
    cmp: (a, b) => b.line.clean - a.line.clean || b.line.saves - a.line.saves || a.line.conceded - b.line.conceded || a.line.apps - b.line.apps,
    n: (c) => c.line.clean,
  },
  // The best average over AWARD_MIN_RATED rated matches or more; then goals and assists, then more games.
  pots: {
    ok: (c) => c.line.rated >= AWARD_MIN_RATED,
    cmp: (a, b) => byAvg(a, b) || b.line.goals + b.line.assists - (a.line.goals + a.line.assists) || b.line.apps - a.line.apps,
    n: (c) => avgTenths(c.line),
  },
  young: {
    ok: (c) => c.age <= YOUNG_AGE_MAX && c.line.rated >= AWARD_MIN_RATED,
    cmp: (a, b) => byAvg(a, b) || b.line.goals + b.line.assists - (a.line.goals + a.line.assists) || b.line.apps - a.line.apps,
    n: (c) => avgTenths(c.line),
  },
};

/** The winner of one award among `cands`, or null when nobody qualifies. */
export function awardWinner(cands: readonly Contender[], kind: AwardKind): SeasonAward | null {
  const rule = RULES[kind];
  let top: Contender | null = null;
  for (const c of cands) {
    if (!rule.ok(c)) continue;
    if (!top || (rule.cmp(c, top) || lastWord(c, top)) < 0) top = c;
  }
  if (!top) return null;
  return { kind, id: top.id, name: top.name, role: top.role, club: top.club, short: top.short, mine: top.mine, n: rule.n(top), apps: top.line.apps };
}

/** Every award `cands` can give (an award nobody qualifies for is left out), in AWARD_KINDS order. */
export function computeAwards(cands: readonly Contender[]): SeasonAward[] {
  return AWARD_KINDS.map((k) => awardWinner(cands, k)).filter((a): a is SeasonAward => !!a);
}

/** This season's awards as they stand (the summary keeps the final ones: SeasonSummary.awards). */
export function seasonAwards(state: CareerState): SeasonAward[] {
  return computeAwards(contenders(state));
}

/** "14 GOALS", "9 CLEAN SHEETS", "AVG 7.4": what an award was won with. */
export function awardStat(a: Pick<SeasonAward, 'kind' | 'n'>): string {
  if (a.kind === 'boot') return `${a.n} ${a.n === 1 ? 'GOAL' : 'GOALS'}`;
  if (a.kind === 'assists') return `${a.n} ${a.n === 1 ? 'ASSIST' : 'ASSISTS'}`;
  if (a.kind === 'glove') return `${a.n} CLEAN ${a.n === 1 ? 'SHEET' : 'SHEETS'}`;
  return `AVG ${(a.n / 10).toFixed(1)}`;
}

// ------------------------------------------------------------------ the leaders board (during the season)

export type LeaderStat = 'goals' | 'assists' | 'clean';
export const LEADER_STATS: readonly LeaderStat[] = ['goals', 'assists', 'clean'];

export interface LeaderRow {
  /** Shared on a tie (1, 2, 2, 4). */
  rank: number;
  id: string;
  name: string;
  role: Role;
  short: string;
  mine: boolean;
  n: number;
  apps: number;
}

const statOf = (c: Contender, s: LeaderStat) => (s === 'goals' ? c.line.goals : s === 'assists' ? c.line.assists : c.line.clean);

/**
 * The top `top` in one stat (nobody on nought; clean sheets are the keepers'), tied ranks shared, fewer games first
 * within a tie. `mine`: your best placed player when none of yours made the top (null when none of yours is on it).
 */
export function leaderRows(cands: readonly Contender[], stat: LeaderStat, top = LEADERS_TOP): { rows: LeaderRow[]; mine: LeaderRow | null } {
  const on = cands
    .filter((c) => statOf(c, stat) > 0 && (stat !== 'clean' || c.role === 'GK'))
    .sort((a, b) => statOf(b, stat) - statOf(a, stat) || a.line.apps - b.line.apps || lastWord(a, b));
  const all: LeaderRow[] = [];
  on.forEach((c, i) => {
    const n = statOf(c, stat);
    const rank = i > 0 && all[i - 1].n === n ? all[i - 1].rank : i + 1;
    all.push({ rank, id: c.id, name: c.name, role: c.role, short: c.short, mine: c.mine, n, apps: c.line.apps });
  });
  const rows = all.slice(0, Math.max(0, top));
  const mine = rows.some((r) => r.mine) ? null : all.find((r) => r.mine) ?? null;
  return { rows, mine };
}

/** The three boards of this season: goals, assists and clean sheets. */
export function seasonLeaders(state: CareerState, top = LEADERS_TOP): Record<LeaderStat, { rows: LeaderRow[]; mine: LeaderRow | null }> {
  const cands = contenders(state);
  return { goals: leaderRows(cands, 'goals', top), assists: leaderRows(cands, 'assists', top), clean: leaderRows(cands, 'clean', top) };
}

// ------------------------------------------------------------------ when the season closes

/**
 * Decide the season's awards (settleAwards calls it once, before anything is reset): on the summary, your winners'
 * trophy lines, the season's line in the history and a NEWS line each. Nothing else changes.
 */
export function awardSeason(state: CareerState, summary: SeasonSummary, entry: HistoryEntry): void {
  const season = state.season;
  const club = state.club;
  if (!season || !club) return;
  const awards = seasonAwards(state);
  if (!awards.length) return;
  summary.awards = awards;
  const mine = awards.filter((a) => a.mine);
  if (!mine.length) return;
  entry.awards = mine.map((a) => ({ k: a.kind, name: a.name, n: a.n }));
  for (const a of mine) {
    const p = club.squad.find((x) => x.id === a.id) as AwardPlayer | undefined;
    if (!p) continue;
    p.aw = [...(p.aw ?? []).filter((x) => x !== `${a.kind}:${season.number}`), `${a.kind}:${season.number}`].slice(-PLAYER_AWARDS_MAX);
    storyNews(state, awardNews(a), 'good');
  }
}

/** The NEWS line for an award one of yours won: "D. Kamara wins the Golden Boot with 14 goals". */
export function awardNews(a: Pick<SeasonAward, 'kind' | 'name' | 'n'>): string {
  const avg = (a.n / 10).toFixed(1);
  if (a.kind === 'boot') return `${a.name} wins the Golden Boot with ${a.n} ${a.n === 1 ? 'goal' : 'goals'}`;
  if (a.kind === 'assists') return `${a.name} tops the league for assists with ${a.n}`;
  if (a.kind === 'glove') return `${a.name} wins the Golden Glove with ${a.n} clean ${a.n === 1 ? 'sheet' : 'sheets'}`;
  if (a.kind === 'pots') return `${a.name} is the Player of the Season, averaging ${avg}`;
  return `${a.name} is the Young Player of the Season, averaging ${avg}`;
}

/**
 * Decide the awards of the season just closed, once (finishSeason marks them due; afterMatch settles them when the
 * last match's numbers are in, the summary screen or the next season's start if that never comes). True when it did.
 * A summary from before the awards is never marked, so nothing is made up for it.
 */
export function settleAwards(state: CareerState): boolean {
  const sum = state.summary;
  if (!sum?.awardsDue) return false;
  delete sum.awardsDue;
  const entry = [...state.history].reverse().find((h) => h.season === sum.season);
  if (state.season?.number !== sum.season || !entry) return true;
  try {
    awardSeason(state, sum, entry);
  } catch {
    // (An award never stands between a season and the next.)
  }
  return true;
}

/** His trophy lines, newest first: "GOLDEN BOOT S2". */
export function playerAwardLines(p: PlayerDef): string[] {
  const aw = (p as AwardPlayer).aw ?? [];
  return aw
    .map((x) => {
      const [k, s] = x.split(':');
      return AWARD_KINDS.includes(k as AwardKind) ? { k: k as AwardKind, s: Number(s) } : null;
    })
    .filter((x): x is { k: AwardKind; s: number } => !!x && Number.isFinite(x.s))
    .sort((a, b) => b.s - a.s || AWARD_KINDS.indexOf(a.k) - AWARD_KINDS.indexOf(b.k))
    .map((x) => `${AWARD_SHORT[x.k]} S${x.s}`);
}

/** Every award your players have won at this club, newest season first (from the history). */
export function clubHonours(state: CareerState): { season: number; k: AwardKind; name: string; n: number }[] {
  return [...state.history]
    .reverse()
    .flatMap((h) => (h.awards ?? []).map((a) => ({ season: h.season, ...a })));
}

// ------------------------------------------------------------------ save

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const int = (v: unknown, lo: number, hi: number): number => (typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v), lo, hi) : lo);
const ROLE_LIST: Role[] = ['GK', 'DF', 'MF', 'FW'];
const isKind = (v: unknown): v is AwardKind => AWARD_KINDS.includes(v as AwardKind);

/** A summary's awards from a save (undefined when it has none: a season closed before them). */
export function readAwards(v: unknown): SeasonAward[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: SeasonAward[] = [];
  for (const a of v.slice(0, AWARD_KINDS.length)) {
    if (!isObj(a) || !isKind(a.kind) || typeof a.id !== 'string' || typeof a.name !== 'string' || !ROLE_LIST.includes(a.role as Role)) continue;
    if (out.some((x) => x.kind === a.kind)) continue;
    out.push({
      kind: a.kind, id: a.id.slice(0, 24), name: a.name.slice(0, 40), role: a.role as Role,
      club: typeof a.club === 'string' ? a.club.slice(0, 8) : '', short: typeof a.short === 'string' ? a.short.slice(0, 4) : '',
      mine: a.mine === true, n: int(a.n, 0, 999), apps: int(a.apps, 0, 999),
    });
  }
  return out.length ? out : undefined;
}

/** A history line's honours from a save (undefined when it has none). */
export function readHonours(v: unknown): HonourLine[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = v
    .filter((a): a is Obj => isObj(a) && isKind(a.k) && typeof a.name === 'string')
    .slice(0, AWARD_KINDS.length)
    .map((a) => ({ k: a.k as AwardKind, name: (a.name as string).slice(0, 40), n: int(a.n, 0, 999) }));
  return out.length ? out : undefined;
}

/** A player's trophy lines from a save (undefined when he has none). */
export function readPlayerAwards(v: unknown): string[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out = [...new Set(v.filter((x): x is string => typeof x === 'string' && /^(?:boot|assists|glove|pots|young):\d{1,6}$/.test(x)))].slice(-PLAYER_AWARDS_MAX);
  return out.length ? out : undefined;
}
