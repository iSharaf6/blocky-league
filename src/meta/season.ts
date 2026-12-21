/** Twelve permanent Club Journeys. XP advances the selected track; switching never expires progress or a pass.
 * The active fields retain legacy monthly receipt IDs, so old gem claims and paid rewards remain paid once.
 * Inactive tracks live in `journeys`; shared legacy carry balances remain claimable exactly once.
 *
 * The 30-day PASS SEASON (v1.2.0) sits beside them in `cycle`: one player's own clock, started on his first load of
 * this version, rolls it every 30 days by itself (openCycle, rollSeason). Each cycle is a fresh 30-tier track in the
 * shape of a Journey (the same costs and rewards) with two PASS AWARDS on its pass track (meta/passAwards.ts). The
 * Journey fields above are never touched by it, so an older build reading the save still finds every Journey. */
import { cycleAwards, PASS_AWARDS } from './passAwards';
import type { ShopCat } from './shop';

export const SEASON_TIERS = 30;

export interface JourneyProgress {
  /** Stable new `journey-XX` ID, or the original YYYY-MM gem receipt namespace of an imported track. */
  id: string;
  xp: number;
  claimed: number[];
  pass: boolean;
  passClaimed: number[];
}

export interface SeasonState {
  /** The selected Journey's receipt namespace. Legacy monthly IDs are intentionally preserved. */
  id: string;
  xp: number;
  claimed: number[];
  /** Season titles kept from past seasons (the current season's come from its claimed 5th tiers). */
  titles: string[];
  /** Coins from a past season's reached tiers that were never claimed (claimable once), or null. */
  carry: { id: string; coins: number } | null;
  /** Permanent Club Pass for the selected Journey (store product `bl.pass` or earned gems). */
  pass: boolean;
  /** Pass-track tiers already claimed this season. */
  passClaimed: number[];
  /** Club Pass looks a past season's pass reached but never claimed (`cat:id` keys): handed over by meta/pass.ts. */
  carryItems: string[];
  /**
   * Gems a past season's reached tiers never paid (the free track's and the pass's: meta/gems.ts SEASON_GEMS and
   * PASS_GEMS), paid into the wallet by meta/pass.ts syncSeasonGems. Optional: older saves lack it (0).
   */
  carryGems?: number;
  /** Inactive Journeys, keyed by pass01..pass12. The active track remains in the fields above for save compatibility. */
  journeys?: Record<string, JourneyProgress>;
  /** The 30-day PASS SEASON now open. Absent until the first load of v1.2.0 opens it (openCycle). */
  cycle?: PassCycle;
  /** XP goes to the 30-day pass season (else to the Journey in the fields above). */
  onCycle?: boolean;
  /** The player has picked a track himself: a new 30-day season then takes over only if his last one was selected. */
  picked?: boolean;
  /** Club Passes paid for while this season's was already on: each switches on the next season's (never lost). */
  passCredit?: number;
  /** Ended pass seasons' reached tiers, until meta/pass.ts syncSeasonGems has paid their gem receipts (once each). */
  ended?: EndedCycle[];
  /** PASS BOOST: rewarded ads watched on a local day, and a doubled match waiting (boostLeft, armBoost). */
  boost?: PassBoost;
}

/** One player's 30-day pass season: a Journey-shaped track, and where it sits on his clock. */
export interface PassCycle extends JourneyProgress {
  /** `cycle-N`: the gem receipt namespace, unique per player because `n` only ever grows. */
  id: string;
  /** The cycle number from 0 (SEASON n + 1 on screen). It never goes back, whatever the device clock says. */
  n: number;
  /** ms epoch the player's clock started (his first load of v1.2.0): cycle n runs from start + n * CYCLE_MS. */
  start: number;
}

/** An ended pass season, as far as its gems go: the tiers reached, and whether its pass was on. */
export interface EndedCycle {
  id: string;
  tier: number;
  pass: boolean;
}

export interface PassBoost {
  /** The local day (YYYY-MM-DD) `used` counts. */
  day: string;
  used: number;
  /** A watched ad's doubled pass XP is waiting for the next match. */
  armed: boolean;
}

export function seasonId(now: Date = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function defaultSeason(now: Date = new Date()): SeasonState {
  return { id: `journey-${String(now.getMonth() + 1).padStart(2, '0')}`, xp: 0, claimed: [], titles: [], carry: null, pass: false, passClaimed: [], carryItems: [] };
}

const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

const validId = (v: unknown): v is string => typeof v === 'string' && /^(?:\d{4}-(?:0[1-9]|1[0-2])|journey-(?:0[1-9]|1[0-2]))$/.test(v);
const validJourney = (v: string): boolean => /^pass(?:0[1-9]|1[0-2])$/.test(v);
const tiers = (v: unknown): number[] => Array.isArray(v)
  ? [...new Set(v.filter((t): t is number => Number.isInteger(t) && t >= 1 && t <= SEASON_TIERS))].sort((a, b) => a - b) : [];

/** A carried pass look: a Journey's signature piece, or a PASS AWARD (meta/passAwards.ts) of an ended 30-day season. */
function carryItemKey(k: string): boolean {
  return /^(?:(?:goalfx|trail|kit|look):pass\d{2}|decor:(?:net|kick)pass\d{2})$/.test(k) || PASS_AWARDS.some((a) => `${a.cat}:${a.id}` === k);
}

const DAY = /^\d{4}-\d{2}-\d{2}$/;
/** The highest cycle number a save may hold (thousands of years of 30-day seasons). */
const CYCLE_MAX = 99_999;

/** A stored cycle made whole, or undefined (missing or damaged: the next load opens one afresh). */
function normalizeCycle(v: unknown): PassCycle | undefined {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return undefined;
  const c = v as Partial<PassCycle>;
  const n = typeof c.n === 'number' && Number.isInteger(c.n) && c.n >= 0 && c.n <= CYCLE_MAX ? c.n : -1;
  const start = typeof c.start === 'number' && Number.isFinite(c.start) && c.start > 0 ? Math.floor(c.start) : 0;
  if (n < 0 || !start) return undefined;
  return { id: `cycle-${n}`, n, start, xp: num(c.xp), claimed: tiers(c.claimed), pass: c.pass === true, passClaimed: tiers(c.passClaimed) };
}

/** The 30-day season's fields of a stored season, made whole; each present only when it holds something. */
function normalizeCycleFields(r: Partial<SeasonState>): Partial<SeasonState> {
  const out: Partial<SeasonState> = {};
  const cycle = normalizeCycle(r.cycle);
  if (cycle) out.cycle = cycle;
  if (cycle && r.onCycle === true) out.onCycle = true;
  if (r.picked === true) out.picked = true;
  const credit = Math.min(99, num(r.passCredit));
  if (credit > 0) out.passCredit = credit;
  if (Array.isArray(r.ended)) {
    const ended = r.ended.flatMap((e): EndedCycle[] => {
      if (!e || typeof e !== 'object' || typeof e.id !== 'string' || !/^cycle-\d{1,5}$/.test(e.id)) return [];
      return [{ id: e.id, tier: Math.min(SEASON_TIERS, num(e.tier)), pass: e.pass === true }];
    }).slice(-ENDED_MAX);
    if (ended.length) out.ended = ended;
  }
  const b = r.boost;
  if (b && typeof b === 'object' && typeof b.day === 'string' && DAY.test(b.day)) {
    out.boost = { day: b.day, used: Math.min(BOOST_DAILY, num(b.used)), armed: b.armed === true };
  }
  return out;
}

/** A save's Journey, with legacy paid progress and its original gem receipt namespace retained on load. */
export function normalizeSeason(raw: unknown, now: Date = new Date()): SeasonState {
  if (!raw || typeof raw !== 'object') return defaultSeason(now);
  const r = raw as Partial<SeasonState>;
  const claimed = Array.isArray(r.claimed)
    ? [...new Set(r.claimed.filter((x) => Number.isInteger(x) && x >= 1 && x <= SEASON_TIERS))].sort((a, b) => a - b)
    : [];
  const titles = Array.isArray(r.titles)
    ? [...new Set(r.titles.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 48))]
    : [];
  const c = r.carry;
  const carry = c && typeof c === 'object' && typeof c.id === 'string' && num(c.coins) > 0 ? { id: c.id, coins: num(c.coins) } : null;
  const passClaimed = Array.isArray(r.passClaimed)
    ? [...new Set(r.passClaimed.filter((x) => Number.isInteger(x) && x >= 1 && x <= SEASON_TIERS))].sort((a, b) => a - b)
    : [];
  const carryItems = Array.isArray(r.carryItems)
    ? [...new Set(r.carryItems.filter((k): k is string => typeof k === 'string' && carryItemKey(k)))]
    : [];
  // Progress under an id we can't read belongs to no season we know: start this one afresh (titles and carry stay).
  // (Kept only when there is something to carry: a season with none reads as it always did.)
  const owed = Math.min(9999, num(r.carryGems));
  const carryGems = owed > 0 ? { carryGems: owed } : {};
  // The 30-day pass season and its bookkeeping: each field only when there is something in it (an older save has none).
  const cyc = normalizeCycleFields(r);
  if (!validId(r.id)) return { ...defaultSeason(now), titles, carry, carryItems, ...carryGems, ...cyc };
  const s: SeasonState = { id: r.id, xp: num(r.xp), claimed, titles, carry, pass: r.pass === true, passClaimed, carryItems, ...carryGems, ...cyc };
  if (r.journeys && typeof r.journeys === 'object' && !Array.isArray(r.journeys)) {
    const saved: Record<string, JourneyProgress> = {};
    for (const [key, value] of Object.entries(r.journeys)) {
      if (!validJourney(key) || key === passItemId(s.id) || !value || typeof value !== 'object' || !validId(value.id) || passItemId(value.id) !== key) continue;
      saved[key] = { id: value.id, xp: num(value.xp), claimed: tiers(value.claimed), pass: value.pass === true, passClaimed: tiers(value.passClaimed) };
    }
    if (Object.keys(saved).length) s.journeys = saved;
  }
  return s;
}

/** Read or create a permanent track. Used to apply an asynchronous purchase to the originally selected Journey. */
export function journeyOf(s: SeasonState, key: string): JourneyProgress | null {
  if (!validJourney(key)) return null;
  if (key === passItemId(s.id)) return s;
  const saved = s.journeys ?? (s.journeys = {});
  return saved[key] ?? (saved[key] = { id: `journey-${key.slice(4)}`, xp: 0, claimed: [], pass: false, passClaimed: [] });
}

/** Switch only by player choice. XP and claims stay with their track; shared carry and archived titles stay put. */
export function selectJourney(s: SeasonState, key: string): boolean {
  if (!validJourney(key)) return false;
  // (Leaving the 30-day pass season for a Journey is a choice too: a new season then leaves him on it.)
  const fromCycle = !!s.onCycle;
  if (fromCycle || s.cycle) s.picked = true;
  delete s.onCycle;
  if (key === passItemId(s.id)) return fromCycle;
  swapJourney(s, key);
  return true;
}

/** Put Journey `key` in the save's own place and the one there among the others. */
function swapJourney(s: SeasonState, key: string): void {
  const next = journeyOf(s, key)!;
  const old = { id: s.id, xp: s.xp, claimed: [...s.claimed], pass: s.pass, passClaimed: [...s.passClaimed] };
  s.journeys![passItemId(s.id)] = old;
  delete s.journeys![key];
  Object.assign(s, { id: next.id, xp: next.xp, claimed: [...next.claimed], pass: next.pass, passClaimed: [...next.passClaimed] });
}

/** All shipped tracks, including untouched ones, without creating save entries while rendering the menu. */
export function journeyList(s: SeasonState): { key: string; name: string; color: string; tier: number; pass: boolean; active: boolean }[] {
  return SEASON_THEMES.map((th, i) => {
    const key = `pass${String(i + 1).padStart(2, '0')}`;
    const stored = key === passItemId(s.id);
    const active = stored && !s.onCycle;
    const track = stored ? s : s.journeys?.[key];
    return { key, ...th, tier: seasonTier(track?.xp ?? 0), pass: track?.pass === true, active };
  });
}

// ------------------------------------------------------------------ tiers

/** XP to go from tier t-1 to tier t (t = 1..30). */
export function tierCost(t: number): number {
  return 100 + 40 * Math.floor((Math.max(1, t) - 1) / 10);
}

/** Total season XP needed to reach tier t (0 for t = 0). */
export function tierXp(t: number): number {
  let x = 0;
  for (let i = 1; i <= Math.min(SEASON_TIERS, t); i++) x += tierCost(i);
  return x;
}

/** Tiers reached (0..30) with `xp` season XP. */
export function seasonTier(xp: number): number {
  let t = 0;
  let left = Math.max(0, Math.floor(xp));
  while (t < SEASON_TIERS && left >= tierCost(t + 1)) {
    left -= tierCost(t + 1);
    t++;
  }
  return t;
}

/** Where the bar is: tiers reached, XP into the next tier and what it costs (need 0 at the top). */
export function seasonProgress(s: Pick<SeasonState, 'xp'>): { tier: number; into: number; need: number } {
  const tier = seasonTier(s.xp);
  if (tier >= SEASON_TIERS) return { tier, into: 0, need: 0 };
  return { tier, into: Math.max(0, Math.floor(s.xp) - tierXp(tier)), need: tierCost(tier + 1) };
}

// ------------------------------------------------------------------ theme and rewards

/** Twelve shipped themes; indices retain the original monthly item IDs for save compatibility. */
export const SEASON_THEMES: readonly { name: string; color: string }[] = [
  { name: 'Frost Cup', color: '#5cc8f5' },
  { name: 'Mud and Glory', color: '#8a5a36' },
  { name: 'Spring Derby', color: '#3cc15a' },
  { name: 'April Showers', color: '#2f7be8' },
  { name: 'Title Race', color: '#e0b23a' },
  { name: 'Summer Sevens', color: '#ff8a2b' },
  { name: 'Heatwave Cup', color: '#ec4a3e' },
  { name: 'Training Camp', color: '#1fb3a6' },
  { name: 'Harvest Cup', color: '#c7970f' },
  { name: 'Floodlights', color: '#8a55d8' },
  { name: 'Bonfire Derby', color: '#e8443a' },
  { name: 'Winter Classic', color: '#223a78' },
];

function monthOf(id: string): number {
  const m = Number(id.startsWith('journey-') ? id.slice(8) : id.slice(5, 7));
  return Number.isInteger(m) && m >= 1 && m <= 12 ? m - 1 : 0;
}

/** A 30-day pass season's number (from 0) from its id `cycle-N`, or null for a Journey's id. */
export function cycleNumber(id: string): number | null {
  const m = /^cycle-(\d{1,5})$/.exec(id);
  return m ? Number(m[1]) : null;
}

/**
 * The 30-day pass seasons' themes, in turn (SEASON 1 is the first, SEASON 13 the first again). Named here once and
 * never by hand: each season's name, colour and titles ("Neon Nights Legend") come from its number.
 */
export const CYCLE_THEMES: readonly { name: string; color: string }[] = [
  { name: 'Kick Off', color: '#ff8a2b' },
  { name: 'Neon Nights', color: '#b04ce0' },
  { name: 'Golden Boot', color: '#e0b23a' },
  { name: 'Street Five', color: '#2f7be8' },
  { name: 'Derby Day', color: '#e8443a' },
  { name: 'Wonder Goal', color: '#1fb3a6' },
  { name: 'Top Corner', color: '#3cc15a' },
  { name: 'Ice Cold', color: '#5cc8f5' },
  { name: 'Super Sub', color: '#c7970f' },
  { name: 'Full Throttle', color: '#ff5fa2' },
  { name: 'Last Minute', color: '#3a56c8' },
  { name: 'Hall of Fame', color: '#8a5a36' },
];

export function seasonTheme(id: string): { name: string; color: string } {
  const c = cycleNumber(id);
  return c !== null ? CYCLE_THEMES[c % CYCLE_THEMES.length] : SEASON_THEMES[monthOf(id)];
}

/** "SEASON 7" for a 30-day pass season (its number from 1). */
export function cycleLabel(id: string): string {
  const c = cycleNumber(id);
  return c !== null ? `SEASON ${c + 1}` : '';
}

/** "SEASON 7 NEON NIGHTS" for a 30-day pass season, "FROST CUP JOURNEY" for a Journey. */
export function seasonName(id: string): string {
  const th = seasonTheme(id).name.toUpperCase();
  return cycleNumber(id) !== null ? `${cycleLabel(id)} ${th}` : `${th} JOURNEY`;
}

/** Title ranks for tiers 5, 10, 15, 20, 25 and 30. */
export const SEASON_RANKS = ['Rookie', 'Regular', 'Starter', 'Star', 'Hero', 'Legend'] as const;
/** Coins for tiers 5, 10, 15, 20, 25 and 30. */
export const SEASON_BIG_COINS = [150, 250, 350, 450, 550, 1000] as const;

/** What tier t (1..30) of season `id` pays: coins, and on every 5th tier a bigger prize and a title. */
export function seasonReward(t: number, id: string): { coins: number; title?: string } {
  if (t % 5 === 0) {
    const k = Math.min(SEASON_RANKS.length - 1, t / 5 - 1);
    return { coins: SEASON_BIG_COINS[k], title: `${seasonTheme(id).name} ${SEASON_RANKS[k]}` };
  }
  return { coins: Math.round((20 + 3 * t) / 5) * 5 };
}

// ------------------------------------------------------------------ the Club Pass track (meta/pass.ts sells and pays it)

/** Coins on pass tiers 25 and 30 (5, 10, 15 and 20 are the Journey's own looks). */
export const PASS_BIG_COINS: { readonly [t: number]: number } = { 25: 700, 30: 1800 };

/** Six identity pieces: welcome ceremony, player look, trail, kit, goal explosion and tier-25 diamond nets. */
export const PASS_ITEM_TIERS: { readonly [t: number]: 'look' | 'trail' | 'kit' | 'goalfx' | 'decor' } = { 1: 'decor', 5: 'look', 10: 'trail', 15: 'kit', 20: 'goalfx', 25: 'decor' };

/**
 * The 30-day pass's two PASS AWARDS (meta/passAwards.ts cycleAwards): the first halfway, the second at the top. The
 * halfway one is in reach of a casual player's month and pays the pass off early; the second crowns the track.
 */
export const AWARD_TIERS: readonly [number, number] = [15, 30];

/** The Club Pass look id of season `id` (core/save.ts PASS_IDS: 'pass10' in October). */
export function passItemId(id: string): string {
  return `pass${String(monthOf(id) + 1).padStart(2, '0')}`;
}

/**
 * What pass tier t pays: the same 5,560 coins as older builds and six signature pieces. Tier 1's ceremony is also
 * the immediate welcome gift (granting twice is harmless); tiers 1 and 25 retain their old coin reward too.
 * A 30-day pass season (`cycle-N`) pays its two PASS AWARDS at AWARD_TIERS (the top one with its 1,800 coins) and
 * coins on every other tier, the Journey's own coin ladder: 5,890 coins, as the Journeys' looks have no place in it.
 */
export function passReward(t: number, id: string): { coins: number; item?: { cat: ShopCat; id: string }; award?: true } {
  const c = cycleNumber(id);
  if (c !== null) {
    const i = AWARD_TIERS.indexOf(t);
    if (i >= 0) {
      const a = cycleAwards(c)[i];
      return { coins: PASS_BIG_COINS[t] ?? 0, item: { cat: a.cat, id: a.id }, award: true };
    }
    return { coins: PASS_BIG_COINS[t] ?? Math.round((50 + 5 * t) / 10) * 10 };
  }
  const cat = PASS_ITEM_TIERS[t];
  if (cat) return { coins: t === 1 ? 60 : t === 25 ? PASS_BIG_COINS[t] : 0,
    item: { cat, id: cat === 'decor' ? `${t === 1 ? 'kick' : 'net'}${passItemId(id)}` : passItemId(id) } };
  const big = PASS_BIG_COINS[t];
  if (big) return { coins: big };
  return { coins: Math.round((50 + 5 * t) / 10) * 10 };
}

/** Reached pass tiers of a track not yet claimed (none without its pass), lowest first. */
export function unclaimedPassTiers(s: Pick<JourneyProgress, 'pass' | 'xp' | 'passClaimed'>): number[] {
  if (!s.pass) return [];
  const out: number[] = [];
  const reached = seasonTier(s.xp);
  for (let t = 1; t <= reached; t++) if (!s.passClaimed.includes(t)) out.push(t);
  return out;
}

/** Legacy API: zero means the track is permanent and has no expiry (the 30-day season's is passDaysLeft). */
export function seasonDaysLeft(_now: Date = new Date()): number {
  return 0; // Compatibility for callers: permanent Journeys have no countdown.
}

// ------------------------------------------------------------------ the 30-day PASS SEASON's clock

export const CYCLE_DAYS = 30;
const DAY_MS = 86_400_000;
export const CYCLE_MS = CYCLE_DAYS * DAY_MS;
/** Ended seasons kept for their gem receipts (syncSeasonGems clears them; this only bounds a save never synced). */
const ENDED_MAX = 12;

/** The cycle `now` falls in on a clock started at `start` (negative before it: a device clock set back). */
export function cycleIndex(start: number, now: Date = new Date()): number {
  return Math.floor((now.getTime() - start) / CYCLE_MS);
}

function freshCycle(start: number, n: number): PassCycle {
  return { id: `cycle-${n}`, n, start, xp: 0, claimed: [], pass: false, passClaimed: [] };
}

/** A pass paid for while the last one was on switches on a season that has none (never lost). */
function applyCredit(s: SeasonState): void {
  if (!s.cycle || s.cycle.pass || !s.passCredit) return;
  s.cycle.pass = true;
  if (--s.passCredit <= 0) delete s.passCredit;
}

/**
 * Open the 30-day pass season if this save has none yet (its clock starts now, or at `start`: a clock the save
 * recorded before, meta/pass.ts tickPassSeason), else roll it if its 30 days are up. True when anything changed.
 * The first one takes over the XP from a player who never chose a track, unless the Journey he is on has a paid pass
 * still to finish or claim: that purchase was his choice, and he can switch with one tap.
 */
export function openCycle(s: SeasonState, now: Date = new Date(), start?: number): boolean {
  if (s.cycle) return rollSeason(s, now);
  const t0 = typeof start === 'number' && Number.isFinite(start) && start > 0 ? Math.floor(start) : now.getTime();
  s.cycle = freshCycle(t0, Math.max(0, Math.min(CYCLE_MAX, cycleIndex(t0, now))));
  if (!s.picked) {
    const paidLeft = s.pass && (seasonTier(s.xp) < SEASON_TIERS || unclaimedTiers(s).length > 0 || unclaimedPassTiers(s).length > 0);
    if (paidLeft) s.picked = true;
    else s.onCycle = true;
  }
  applyCredit(s);
  return true;
}

/**
 * Days left in the 30-day season (30 on its first day, 1 on its last; 0 without one). A clock set back never shows
 * more than 30.
 */
export function passDaysLeft(s: Pick<SeasonState, 'cycle'>, now: Date = new Date()): number {
  const c = s.cycle;
  if (!c) return 0;
  const left = c.start + (c.n + 1) * CYCLE_MS - now.getTime();
  return left <= 0 ? 0 : Math.min(CYCLE_DAYS, Math.ceil(left / DAY_MS));
}

/**
 * An ended season's reached rewards: its titles are kept (reaching a fifth tier earned it), its unclaimed coins and
 * pass looks carry over to be claimed once (carry, carryItems), and its gems are paid by syncSeasonGems (ended).
 */
function closeCycle(s: SeasonState, c: PassCycle): void {
  const reached = seasonTier(c.xp);
  let coins = 0;
  for (let t = 1; t <= reached; t++) {
    const rw = seasonReward(t, c.id);
    if (rw.title && !s.titles.includes(rw.title)) s.titles.push(rw.title);
    if (!c.claimed.includes(t)) coins += rw.coins;
    if (!c.pass || c.passClaimed.includes(t)) continue;
    const pr = passReward(t, c.id);
    coins += pr.coins;
    const key = pr.item ? `${pr.item.cat}:${pr.item.id}` : '';
    if (key && !s.carryItems.includes(key)) s.carryItems.push(key);
  }
  if (coins > 0) s.carry = { id: c.id, coins: (s.carry?.coins ?? 0) + coins };
  if (reached > 0) s.ended = [...(s.ended ?? []), { id: c.id, tier: reached, pass: c.pass }].slice(-ENDED_MAX);
}

// ------------------------------------------------------------------ the selected track

/** The track XP goes to and the rail shows: the 30-day pass season when it is selected, else the selected Journey. */
export function activeTrack(s: SeasonState): JourneyProgress {
  return s.onCycle && s.cycle ? s.cycle : s;
}

/** The tracks whose reached tiers wait to be claimed: the selected Journey and the 30-day pass season. */
function liveTracks(s: SeasonState): JourneyProgress[] {
  return s.cycle ? [s.cycle, s] : [s];
}

/** Put the XP on the 30-day pass season (the player's tap). True if it wasn't there already. */
export function selectCycle(s: SeasonState): boolean {
  if (!s.cycle) return false;
  s.picked = true;
  if (s.onCycle) return false;
  s.onCycle = true;
  return true;
}

// ------------------------------------------------------------------ progress and claims

/**
 * Roll the 30-day pass season once its 30 days are up (on load, at the hub and at full time, through
 * meta/pass.ts tickPassSeason and seasonAdvance). Only the cycle `now` is in opens, however long the player was away,
 * and the number never goes back: a clock set back changes nothing. The ended one's rewards carry over (closeCycle).
 * A new season takes the XP if the last one had it or the player never chose. Journeys are never touched. True when
 * it rolled; false without a 30-day season (a save before v1.2.0 opens one first: openCycle).
 */
export function rollSeason(s: SeasonState, now: Date = new Date()): boolean {
  const c = s.cycle;
  if (!c) return false;
  const due = Math.min(CYCLE_MAX, cycleIndex(c.start, now));
  if (!(due > c.n)) return false;
  closeCycle(s, c);
  s.cycle = freshCycle(c.start, due);
  if (!s.picked) s.onCycle = true;
  applyCredit(s);
  return true;
}

const finished = (t: Pick<JourneyProgress, 'xp'> | undefined): boolean => seasonTier(t?.xp ?? 0) >= SEASON_TIERS;

/** The Journey that takes the XP the finished 30-day season has no use for: his own, else the next one unfinished. */
export function spillJourney(s: SeasonState): string | null {
  const own = passItemId(s.id);
  if (!finished(s)) return own;
  return journeyList(s).find((j) => j.key !== own && j.tier < SEASON_TIERS)?.key ?? null;
}

function spill(s: SeasonState, xp: number): void {
  const key = spillJourney(s);
  if (!key) return;
  // (His own Journey done and claimed: the next takes its place, so its rewards are among those CLAIM ALL takes.)
  if (key !== passItemId(s.id) && !unclaimedTiers(s).length && !(s.pass && unclaimedPassTiers(s).length)) swapJourney(s, key);
  journeyOf(s, key)!.xp += xp;
}

/** Whether a match's XP still earns anything: the PASS BOOST ad is not offered when it does not. */
export function xpCounts(s: SeasonState): boolean {
  return !finished(activeTrack(s)) || (activeTrack(s) === s.cycle && spillJourney(s) !== null);
}

/** Add XP to the selected track; returns the tiers newly reached. Dates never reset a Journey's progress. */
export function seasonAdvance(state: SeasonState, xp: number, now: Date = new Date()): number[] {
  rollSeason(state, now);
  const track = activeTrack(state);
  const before = seasonTier(track.xp);
  const n = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  // (The 30-day season has 30 tiers and a regular player is through them in nine days: what is over goes to his Journey.)
  const here = track === state.cycle ? Math.min(n, Math.max(0, tierXp(SEASON_TIERS) - track.xp)) : n;
  track.xp += here;
  if (n > here) spill(state, n - here);
  const after = seasonTier(track.xp);
  const out: number[] = [];
  for (let t = before + 1; t <= after; t++) out.push(t);
  return out;
}

/** Reached tiers of a track not yet claimed, lowest first. */
export function unclaimedTiers(s: Pick<JourneyProgress, 'xp' | 'claimed'>): number[] {
  const out: number[] = [];
  const reached = seasonTier(s.xp);
  for (let t = 1; t <= reached; t++) if (!s.claimed.includes(t)) out.push(t);
  return out;
}

function claimTierOf(track: JourneyProgress, t: number): number {
  if (!Number.isInteger(t) || t < 1 || t > seasonTier(track.xp) || track.claimed.includes(t)) return 0;
  track.claimed.push(t);
  track.claimed.sort((a, b) => a - b);
  return seasonReward(t, track.id).coins;
}

/**
 * Claim tier t of the selected track: its coins (0 if it isn't reached or was already claimed). The caller adds them
 * to save.coins.
 */
export function claimSeasonTier(s: SeasonState, t: number): number {
  return claimTierOf(activeTrack(s), t);
}

/** Claim every reached tier (the Journey's and the 30-day season's) and any carried coins at once; returns the coins. */
export function claimAllSeason(s: SeasonState): number {
  let coins = claimCarry(s);
  for (const track of liveTracks(s)) for (const t of unclaimedTiers(track)) coins += claimTierOf(track, t);
  return coins;
}

/** Claim a past season's carried coins (0 if there are none). */
export function claimCarry(s: SeasonState): number {
  const c = s.carry?.coins ?? 0;
  s.carry = null;
  return c;
}

/** Every season title earned: past seasons' and every track's claimed 5th tiers. */
export function seasonTitles(s: SeasonState): string[] {
  const out = [...s.titles];
  for (const track of [s, ...Object.values(s.journeys ?? {}), ...(s.cycle ? [s.cycle] : [])]) {
    for (const t of track.claimed) {
      const title = seasonReward(t, track.id).title;
      if (title && !out.includes(title)) out.push(title);
    }
  }
  return out;
}

/** Things waiting to be claimed (for a dot on the menu button): both live tracks, and anything carried over. */
export function seasonPending(s: SeasonState): number {
  let n = (s.carry ? 1 : 0) + (s.carryItems.length ? 1 : 0);
  for (const track of liveTracks(s)) n += unclaimedTiers(track).length + unclaimedPassTiers(track).length;
  return n;
}

// ------------------------------------------------------------------ the PASS BOOST (a rewarded ad: double pass XP)

/** PASS BOOSTS a local day: each one rewarded ad, each one match of double pass XP. */
export const BOOST_DAILY = 3;

/** Boosts still open on `day` (none on a day before the last one counted: a clock set back). */
export function boostLeft(s: Pick<SeasonState, 'boost'>, day: string): number {
  const b = s.boost;
  if (!DAY.test(day)) return 0;
  if (!b || b.day < day) return BOOST_DAILY;
  if (b.day > day) return 0;
  return Math.max(0, BOOST_DAILY - b.used);
}

/** A boost is waiting for the next match. */
export function boostArmed(s: Pick<SeasonState, 'boost'>): boolean {
  return s.boost?.armed === true;
}

/**
 * A boost's ad was watched through: the next match's pass XP is doubled. One waits at a time, BOOST_DAILY a day.
 * False, and nothing is counted, when one is already waiting or today's are used.
 */
export function armBoost(s: SeasonState, day: string): boolean {
  if (boostArmed(s) || boostLeft(s, day) <= 0) return false;
  const used = s.boost?.day === day ? s.boost.used : 0;
  s.boost = { day, used: used + 1, armed: true };
  return true;
}

/** A finished match's XP into the selected track, doubled once by a waiting boost (used up by a match with XP). */
export function matchAdvance(s: SeasonState, xp: number, now: Date = new Date()): { ups: number[]; boosted: boolean } {
  const n = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  const boosted = boostArmed(s) && n > 0;
  if (boosted) s.boost!.armed = false;
  return { ups: seasonAdvance(s, boosted ? n * 2 : n, now), boosted };
}

/** The save's season, created if missing (a brand-new save from defaultSave() has none until it's reloaded). */
export function seasonOf(save: { season?: SeasonState }, now: Date = new Date()): SeasonState {
  if (!save.season) save.season = defaultSeason(now);
  return save.season;
}

/**
 * XP that counts for both the player's level and the season (the Club Run's bonus XP and milestone XP). Match XP
 * is added by main.ts's full time, which feeds the season itself; use this only for XP granted outside it.
 */
export function addXp(save: { progress: { xp: number }; season?: SeasonState }, xp: number, now: Date = new Date()): number[] {
  const n = Math.max(0, Math.floor(Number.isFinite(xp) ? xp : 0));
  if (!n) return [];
  save.progress.xp += n;
  return seasonAdvance(seasonOf(save, now), n, now);
}
