/**
 * WINTER CUP: a limited December competition inside ROAD TO GLORY. While the event is on, every RTG season gets one
 * four round knockout (LAST 16, QUARTER FINAL, SEMI FINAL, FINAL) played in the snow with your own club, its squad
 * and its ground, between league matchdays, the way the BLOCKY CUP's ties are (meta/cup.ts).
 *
 * The rules (tests/winterCup.test.ts pins them):
 * - LIVE from WINTER_FIRST_DAY to WINTER_LAST_DAY (both included) by the player's local date (core/day.ts localDay).
 *   Before and after it no season is given a Winter Cup and a cup in progress stops being offered; whatever it paid
 *   (coins, the ball, the kit) is kept.
 * - Additive: the ties come between league matchdays (WINTER_AFTER: league matchdays played before each round is
 *   due) and never move a league fixture or change the season's length. A season the event finds part-way gets its
 *   rounds from where it stands, all of them before the last league matchday.
 * - The league's own rules: the AI plays at the division's difficulty (career.ts matchDifficulty), the opponents are
 *   generated clubs (meta/data.ts randomClubSeed) at the division's own squad level, no stronger than a league rival.
 * - A loss knocks you out for that season. One Winter Cup a season.
 * - PRIZES, earned only (never sold for coins or gems, and no paid replay of a lost tie): the WINTER BALL for winning
 *   WINTER_BALL_WINS ties in all, the WINTER KIT for lifting the cup; and a few coins for each round won
 *   (WINTER_ROUND_COINS), a fixed prize on top of the usual match fee that no streak, boost or ad multiplies.
 *
 * The season's cup lives in the career save (SeasonState.winter, optional); the event's totals across seasons in
 * SaveData.winter (optional). Both are additive, so old saves and seasons in progress load as they were, and both
 * travel in the one save the CrazyGames Data Module mirrors. Pure rules: ui/winterCup.ts and ui/career.ts draw them.
 *
 * Runtime import cycle with career.ts: bindings from it are only used inside functions, never at module top level.
 */
import { localDay } from '../core/day';
import { Rng, hashString } from '../core/rng';
import type { ShopState } from '../core/save';
import type { WeatherKind } from '../sim/weather';
import { MATCHDAYS, divisionLevel, rivalRating, type CareerState, type LeagueClub } from './career';
import { randomClubSeed } from './data';

/** This event's id: a later event keyed differently starts its own state afresh. */
export const WINTER_EVENT = 'winter2026';
/** The first and the last day of the event (YYYY-MM-DD, the player's local date, both days included). */
export const WINTER_FIRST_DAY = '2026-12-12';
export const WINTER_LAST_DAY = '2027-01-07';

export const WINTER_ROUNDS = 4;
export const WINTER_ROUND_NAMES = ['LAST 16', 'QUARTER FINAL', 'SEMI FINAL', 'FINAL'] as const;
export const WINTER_ROUND_SHORT = ['LAST 16', 'QF', 'SF', 'FINAL'] as const;
/** Coins for winning each round (small: the prizes are the ball and the kit). A whole cup pays 375. */
export const WINTER_ROUND_COINS = [50, 75, 100, 150] as const;
export const WINTER_PRIZE_TOTAL = WINTER_ROUND_COINS.reduce((n, c) => n + c, 0);
/** Cup ties won in all (any seasons) that earn the WINTER BALL. */
export const WINTER_BALL_WINS = 2;
/** League matchdays played before each round is due, in a season the cup joins at its start. */
export const WINTER_AFTER = [1, 3, 6, 10] as const;
/** Every tie is played in the snow (sim/weather.ts WEATHER_KINDS: the sim already supports it). */
export const WINTER_WEATHER: WeatherKind = 'snow';
/** The prizes as SHOP items (meta/shop.ts lists them as event looks: owned only once earned here). */
export const WINTER_BALL_ID = 'winter';
export const WINTER_KIT_ID = 'winter';
export const WINTER_BALL_KEY = `ball:${WINTER_BALL_ID}`;
export const WINTER_KIT_KEY = `kit:${WINTER_KIT_ID}`;

// ------------------------------------------------------------------ the dates

/** Whole days from local day `a` to local day `b` (YYYY-MM-DD), by the calendar. */
export function dayDiff(a: string, b: string): number {
  const ms = (s: string): number => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((ms(b) - ms(a)) / 86_400_000);
}

const isDay = (x: unknown): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x);

/** Is the event on, on local day `day` (default today)? */
export function winterLive(day: string = localDay()): boolean {
  return isDay(day) && day >= WINTER_FIRST_DAY && day <= WINTER_LAST_DAY;
}

/** Days left including today (1 on the last day), 0 when the event is not on. */
export function winterDaysLeft(day: string = localDay()): number {
  return winterLive(day) ? dayDiff(day, WINTER_LAST_DAY) + 1 : 0;
}

/** The countdown as the cards say it: "27 DAYS LEFT", "2 DAYS LEFT", "LAST DAY", '' when off. */
export function winterCountdown(day: string = localDay()): string {
  const n = winterDaysLeft(day);
  if (n <= 0) return '';
  return n === 1 ? 'LAST DAY' : `${n} DAYS LEFT`;
}

// ------------------------------------------------------------------ the season's cup

export interface WinterResult {
  /** Your goals and theirs at full time (penalties aside). */
  my: number;
  their: number;
  pens: [number, number] | null;
  won: boolean;
  /** Walked off: a 3:0 defeat. */
  forfeit?: boolean;
}

export type WinterStatus = 'active' | 'won' | 'out';

/** One RTG season's Winter Cup (SeasonState.winter). */
export interface SeasonWinter {
  event: string;
  seed: number;
  /** League matchdays played before each round is due (never past the last league matchday). */
  after: number[];
  /** Your opponent in each round: generated clubs at the division's own level (ids 'w1'..'w4'). */
  clubs: LeagueClub[];
  /** Rounds won (0..4); the next tie is round + 1. */
  round: number;
  status: WinterStatus;
  results: (WinterResult | null)[];
  /** The trophy lift has been shown. */
  celebrated: boolean;
}

const nat = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** When each round is due in a season the cup joins with `played` league matchdays already played. */
export function winterSchedule(played: number): number[] {
  const last = MATCHDAYS - 1;
  const start = Math.max(0, Math.floor(played));
  return WINTER_AFTER.map((a) => Math.min(last, start === 0 ? a : start + a - 1));
}

/**
 * A season's Winter Cup: four opponents drawn by the season's seed from the club generator at the division's own
 * squad level, none sharing a name or short name with you or a league rival.
 */
export function drawSeasonWinter(
  seasonSeed: number, division: number, played: number, rivals: readonly Pick<LeagueClub, 'name' | 'short'>[], own: { name: string; short: string } | null,
): SeasonWinter {
  const seed = hashString(`${seasonSeed >>> 0}|${WINTER_EVENT}`) >>> 0;
  const rng = new Rng(seed);
  const level = divisionLevel(division);
  const names = new Set<string>([(own?.name ?? '').toLowerCase(), ...rivals.map((r) => r.name.toLowerCase())]);
  const shorts = new Set<string>([own?.short ?? '', ...rivals.map((r) => r.short)]);
  const clubs: LeagueClub[] = [];
  for (let i = 0; i < WINTER_ROUNDS; i++) {
    let cs = randomClubSeed(rng, level);
    for (let t = 0; t < 80 && (shorts.has(cs.short) || names.has(cs.name.toLowerCase())); t++) cs = randomClubSeed(rng, level);
    names.add(cs.name.toLowerCase());
    shorts.add(cs.short);
    const c: LeagueClub = { id: `w${i + 1}`, name: cs.name, short: cs.short, kit: cs.kit, formation: cs.formation, level, rating: 0 };
    c.rating = rivalRating(c);
    clubs.push(c);
  }
  return { event: WINTER_EVENT, seed, after: winterSchedule(played), clubs, round: 0, status: 'active', results: [null, null, null, null], celebrated: false };
}

/** The round due now (0..3), or -1: none due, the cup is over, or the event is not on (by the local date). */
export function winterRoundDue(w: SeasonWinter | null | undefined, matchday: number, day: string = localDay()): number {
  if (!w || w.status !== 'active' || !winterLive(day)) return -1;
  const r = w.round;
  return r < WINTER_ROUNDS && matchday >= (w.after[r] ?? MATCHDAYS) ? r : -1;
}

/** The career's Winter Cup round due now (see winterRoundDue). */
export function winterDue(state: CareerState, day: string = localDay()): number {
  const s = state.season;
  if (!s || state.summary || !state.club) return -1;
  return winterRoundDue(s.winter, s.matchday, day);
}

/**
 * Give the career's season its Winter Cup while the event is on (once a season: a season that has one, won or lost,
 * keeps it). Nothing else in the season changes. True when it was given just now.
 */
export function joinWinter(state: CareerState, day: string = localDay()): boolean {
  const s = state.season;
  if (!winterLive(day) || !s || !state.club || state.summary || s.winter !== undefined || s.matchday >= MATCHDAYS) return false;
  s.winter = drawSeasonWinter(s.seed, s.division, s.matchday, s.rivals, state.club);
  return true;
}

/** A stored season cup (any build's) made whole, or null when it can't be read. */
export function readSeasonWinter(raw: unknown): SeasonWinter | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Partial<SeasonWinter>;
  if (r.event !== WINTER_EVENT || !Array.isArray(r.clubs) || r.clubs.length !== WINTER_ROUNDS || !Array.isArray(r.after)) return null;
  const clubs: LeagueClub[] = [];
  for (const c of r.clubs as Partial<LeagueClub>[]) {
    if (!c || typeof c.id !== 'string' || typeof c.name !== 'string' || typeof c.short !== 'string' || !c.kit || typeof c.formation !== 'string') return null;
    clubs.push({ id: c.id, name: c.name.slice(0, 40), short: c.short.slice(0, 4), kit: c.kit, formation: c.formation, level: nat(c.level), rating: nat(c.rating) });
  }
  const after = r.after.slice(0, WINTER_ROUNDS).map((a) => Math.min(MATCHDAYS - 1, nat(a)));
  if (after.length !== WINTER_ROUNDS) return null;
  const results = Array.from({ length: WINTER_ROUNDS }, (_, i): WinterResult | null => {
    const x = Array.isArray(r.results) ? (r.results[i] as Partial<WinterResult> | null) : null;
    if (!x || typeof x !== 'object') return null;
    const pens = Array.isArray(x.pens) && x.pens.length === 2 ? [nat(x.pens[0]), nat(x.pens[1])] as [number, number] : null;
    return { my: nat(x.my), their: nat(x.their), pens, won: x.won === true, ...(x.forfeit === true ? { forfeit: true } : {}) };
  });
  const round = Math.min(WINTER_ROUNDS, nat(r.round));
  const status: WinterStatus = r.status === 'won' || r.status === 'out' ? r.status : 'active';
  return {
    event: WINTER_EVENT, seed: nat(r.seed) >>> 0, after, clubs, round, status: status === 'active' && round >= WINTER_ROUNDS ? 'won' : status,
    results, celebrated: r.celebrated === true,
  };
}

// ------------------------------------------------------------------ the event's totals (SaveData.winter)

export interface WinterCupState {
  /** Which event this is (WINTER_EVENT). */
  event: string;
  /** Seasons whose Winter Cup was played, ties won in all, cups lifted, the furthest round won, prize coins paid. */
  runs: number;
  wins: number;
  cups: number;
  best: number;
  coins: number;
}

export function defaultWinter(): WinterCupState {
  return { event: WINTER_EVENT, runs: 0, wins: 0, cups: 0, best: 0, coins: 0 };
}

/** A stored blob (any build's, or none) made whole. Another event's totals start afresh. */
export function normalizeWinter(raw: unknown): WinterCupState {
  const d = defaultWinter();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return d;
  const r = raw as Partial<WinterCupState>;
  if (r.event !== WINTER_EVENT) return d;
  return { event: WINTER_EVENT, runs: nat(r.runs), wins: nat(r.wins), cups: nat(r.cups), best: Math.min(WINTER_ROUNDS, nat(r.best)), coins: nat(r.coins) };
}

/** The save's Winter Cup totals, made whole in place (an older save has none until its first tie). */
export function winterOf(save: { winter?: WinterCupState }): WinterCupState {
  const w = save.winter;
  if (!w || w.event !== WINTER_EVENT || typeof w.wins !== 'number' || typeof w.cups !== 'number') save.winter = normalizeWinter(w);
  return save.winter!;
}

/** The event's prizes a save has earned so far (the ball from wins, the kit from a cup). */
export function prizesEarned(st: Pick<WinterCupState, 'wins' | 'cups'>): { ball: boolean; kit: boolean } {
  return { ball: st.wins >= WINTER_BALL_WINS, kit: st.cups > 0 };
}

/**
 * Hand over any earned prize not yet owned (idempotent: called after every tie and whenever RTG opens, so a save
 * restored from anywhere still gets what it earned). Returns what was handed over just now.
 */
export function syncWinterPrizes(save: { winter?: WinterCupState; shop?: ShopState }): { ball: boolean; kit: boolean } {
  const got = { ball: false, kit: false };
  const shop = save.shop;
  if (!save.winter || !shop || !Array.isArray(shop.owned)) return got;
  const earned = prizesEarned(winterOf(save));
  const give = (key: string): boolean => {
    if (shop.owned.includes(key)) return false;
    shop.owned.push(key);
    if (Array.isArray(shop.seen) && !shop.seen.includes(key)) shop.seen.push(key);
    return true;
  };
  if (earned.ball) got.ball = give(WINTER_BALL_KEY);
  if (earned.kit) got.kit = give(WINTER_KIT_KEY);
  return got;
}

// ------------------------------------------------------------------ playing a tie

export interface WinterStep {
  /** 1-based round. */
  round: number;
  won: boolean;
  /** The final was won: the trophy lift is due. */
  champion: boolean;
  /** The round's prize coins (0 for a loss): the match fee comes on top, paid by the match like any RTG fixture. */
  coins: number;
  /** Prizes this tie earned for the first time. */
  ball: boolean;
  kit: boolean;
}

/**
 * The due tie's result, applied once: the season's cup moves on (or ends), the event's totals count it and any new
 * prize is handed over. `won` is who went through (a level knockout is settled by the shootout). Null when no tie is
 * due (the event is over, the round was already settled, or the season moved on).
 */
export function resolveWinterTie(
  state: CareerState, save: { winter?: WinterCupState; shop?: ShopState }, my: number, their: number, won: boolean,
  pens: [number, number] | null = null, forfeit = false, day: string = localDay(),
): WinterStep | null {
  const w = state.season?.winter;
  const r = winterDue(state, day);
  if (!w || r < 0) return null;
  if (forfeit) {
    my = 0;
    their = 3;
    won = false;
    pens = null;
  }
  w.results[r] = { my: nat(my), their: nat(their), pens: nat(my) === nat(their) ? pens : null, won, ...(forfeit ? { forfeit: true } : {}) };
  const tot = winterOf(save);
  if (r === 0) tot.runs++;
  let coins = 0;
  let champion = false;
  if (won) {
    w.round = r + 1;
    tot.wins++;
    tot.best = Math.max(tot.best, r + 1);
    coins = WINTER_ROUND_COINS[r];
    tot.coins += coins;
    if (w.round >= WINTER_ROUNDS) {
      w.status = 'won';
      tot.cups++;
      champion = true;
    }
  } else w.status = 'out';
  const got = syncWinterPrizes(save);
  return { round: r + 1, won, champion, coins, ball: got.ball, kit: got.kit };
}

/** The share of a season's coins the Winter Cup's prizes can be at most: the economy check reads it (scripts/economy-model.ts). */
export function winterMatchesPerSeason(): number {
  return MATCHDAYS + WINTER_ROUNDS;
}
