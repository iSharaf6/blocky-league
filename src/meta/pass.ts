/** A permanent paid track for one of the twelve selectable Club Journeys. The existing `bl.pass` product and
 * gem price grant the selected identity's welcome ceremony now, with five more pieces, coins and gems on its
 * 30 tiers. All progress waits indefinitely. Legacy monthly receipt IDs and carry rewards remain intact.
 *
 * From v1.2.0 the same product and gem price buy the 30-day PASS SEASON's pass instead (meta/season.ts cycle), once
 * per season: its two PASS AWARDS, coins and gems. Journeys bought before keep their passes for good. */
import type { SaveData } from '../core/save';
import { GEM_PRICES, PASS_GEMS, SEASON_GEMS, addGems, gems, grantGemsOnce, spendGems, sumGems, type GemBuyResult } from './gems';
import {
  SEASON_TIERS, activeTrack, cycleNumber, journeyOf, openCycle, passReward, rollSeason, seasonOf, seasonTier, unclaimedPassTiers,
  type JourneyProgress, type SeasonState,
} from './season';
import { SHOP_CATS, equipItem, grantItem, itemKey, owns, seasonPassItems, shopItem, shopOf, type ShopCat, type ShopItem } from './shop';
import { SEASON_THEMES, passItemId } from './season';

type ReceiptSave = Partial<Pick<SaveData, 'gems'>>;

/** A durable receipt in the gem ledger (which every build keeps): the pass season's clock, a season's paid pass. */
function hasReceipt(save: ReceiptSave, key: string): boolean {
  return !!save.gems && Array.isArray(save.gems.claimed) && save.gems.claimed.includes(key);
}
function writeReceipt(save: ReceiptSave, key: string): void {
  if (save.gems) grantGemsOnce(save as Pick<SaveData, 'gems'>, key, 0, 'pass');
}
/** The clock a save recorded before (a build that dropped the season kept its gem ledger), earliest first. */
function clockReceipt(save: ReceiptSave): number | undefined {
  let best: number | undefined;
  for (const k of save.gems?.claimed ?? []) {
    const m = /^passclock:(\d{10,15})$/.exec(k);
    const t = m ? Number(m[1]) : NaN;
    if (Number.isFinite(t) && t > 0 && (best === undefined || t < best)) best = t;
  }
  return best;
}

/**
 * The 30-day PASS SEASON, kept current: opened on the first load of v1.2.0 (its clock starts then and is written to
 * the gem ledger, so even a save an older build rewrote finds it again), rolled once its 30 days are up, and a pass
 * paid for this season switched back on from its receipt. Main calls it on load, at the hub and at full time
 * (seasonAdvance rolls too). True when the save changed (persist it).
 */
export function tickPassSeason(save: Pick<SaveData, 'season'> & ReceiptSave, now: Date = new Date()): boolean {
  const s = seasonOf(save, now);
  let changed = s.cycle ? rollSeason(s, now) : openCycle(s, now, clockReceipt(save));
  const c = s.cycle!;
  if (save.gems && !hasReceipt(save, `passclock:${c.start}`) && clockReceipt(save) === undefined) { writeReceipt(save, `passclock:${c.start}`); changed = true; }
  if (!c.pass && hasReceipt(save, `cyclepass:${c.n}`)) { c.pass = true; changed = true; }
  return changed;
}

/** What a Club Pass bought now is for: the open 30-day season (opened or rolled first: the store's checkout). */
export function passTarget(save: Pick<SaveData, 'season'> & ReceiptSave, now: Date = new Date()): string {
  tickPassSeason(save, now);
  return seasonOf(save, now).cycle!.id;
}

/**
 * A paid 30-day pass: on the open season (the one it was bought for, or the one after it if that ended before the
 * payment landed). A second one paid while this season's is on waits for the next season (passCredit): never lost.
 */
function activateCycle(save: Pick<SaveData, 'season'> & ReceiptSave, s: SeasonState, now: Date): boolean {
  if (!s.cycle) tickPassSeason(save, now);
  else rollSeason(s, now);
  const c = s.cycle!;
  if (c.pass) {
    s.passCredit = (s.passCredit ?? 0) + 1;
    return true;
  }
  c.pass = true;
  writeReceipt(save, `cyclepass:${c.n}`);
  return true;
}

/**
 * Unlock a Club Pass (a purchase): the open 30-day pass season's (target `cycle-N`, or none on a save that has one),
 * else the selected or captured Journey's permanently. False if that Journey's was already on.
 */
export function activatePass(save: Pick<SaveData, 'season'> & Partial<Pick<SaveData, 'shop' | 'gems'>>, now: Date = new Date(), target?: string): boolean {
  if (target && !/^(?:pass(?:0[1-9]|1[0-2])|journey-(?:0[1-9]|1[0-2])|\d{4}-(?:0[1-9]|1[0-2])|cycle-\d{1,5})$/.test(target)) return false;
  const active = seasonOf(save, now);
  if (target ? cycleNumber(target) !== null : !!active.cycle) return activateCycle(save, active, now);
  const s = target ? journeyOf(active, target.startsWith('pass') ? target : passItemId(target)) : active;
  if (!s) return false;
  if (s.pass) return false;
  s.pass = true;
  // The ceremony is a permanent welcome reward, available straight away rather than after a dozen matches.
  if (save.shop || 'settings' in save) grantItem(save, 'decor', `kick${passItemId(s.id)}`);
  return true;
}

/** The Club Pass on sale is on: the open 30-day season's, or (a save without one) the selected Journey's. */
export function passActive(save: Pick<SaveData, 'season'>, now: Date = new Date()): boolean {
  const s = seasonOf(save, now);
  rollSeason(s, now);
  return s.cycle ? s.cycle.pass : s.pass;
}

/**
 * The Club Pass for gems instead of money (GEM_PRICES.clubPass): the open 30-day season's (or, on a save without
 * one, the selected Journey's permanent pass). Gems are earned by playing, so a keen free player can earn it too.
 */
export function buyPassWithGems(save: Pick<SaveData, 'season' | 'gems'> & Partial<Pick<SaveData, 'shop' | 'iap'>>, now: Date = new Date()): GemBuyResult | { ok: false; reason: 'pending'; short: number } {
  if (save.iap?.pendingPass) return { ok: false, reason: 'pending', short: 0 };
  if (passActive(save, now)) return { ok: false, reason: 'maxed', short: 0 };
  const price = GEM_PRICES.clubPass;
  if (!spendGems(save, price, 'clubPass')) return { ok: false, reason: 'no-gems', short: price - gems(save) };
  activatePass(save, now, seasonOf(save, now).cycle?.id);
  return { ok: true, price, gems: gems(save) };
}

/**
 * The season's gems (economy v3): a few on free tiers 10, 20 and 30 (SEASON_GEMS), more on six pass tiers
 * (PASS_GEMS). Paid once per tier CLAIMED, whichever way it was claimed (one tier, CLAIM ALL), plus what a past
 * season's reached tiers never paid (an ended 30-day season's: every tier it reached). Receipts are per track id
 * (`cycle-N` is never reused), so nothing pays twice. Returns the gems paid now (0 nearly always): call it after
 * any claim.
 */
export function syncSeasonGems(save: Pick<SaveData, 'season' | 'gems'> & Partial<Pick<SaveData, 'shop'>>): number {
  const s = seasonOf(save);
  let paid = 0;
  const pay = (id: string, free: Iterable<number>, pass: Iterable<number>) => {
    for (const t of free) {
      const n = SEASON_GEMS[t];
      if (n && grantGemsOnce(save, `season:${id}:f${t}`, n, 'season')) paid += n;
    }
    for (const t of pass) {
      const n = PASS_GEMS[t];
      if (n && grantGemsOnce(save, `season:${id}:p${t}`, n, 'pass')) paid += n;
    }
  };
  for (const track of [s, ...Object.values(s.journeys ?? {}), ...(s.cycle ? [s.cycle] : [])]) pay(track.id, track.claimed, track.passClaimed);
  for (const e of s.ended ?? []) {
    const reached = Array.from({ length: Math.min(SEASON_TIERS, e.tier) }, (_, i) => i + 1);
    pay(e.id, reached, e.pass ? reached : []);
  }
  delete s.ended;
  const carry = Math.max(0, Math.floor(s.carryGems ?? 0));
  if (carry > 0) {
    addGems(save, carry, 'season');
    paid += carry;
  }
  delete s.carryGems;
  if (save.shop || 'settings' in save) syncSignatureEntitlements(save as Pick<SaveData, 'season' | 'shop' | 'gems'>);
  return paid;
}

/** Gems the pass track pays once per Journey, and the free track's (the offer card's numbers). */
export const PASS_TRACK_GEMS = sumGems(PASS_GEMS);
export const FREE_TRACK_GEMS = sumGems(SEASON_GEMS);

/** Everything one season's pass gives: its coins, its gems and its looks (the offer card says so with real numbers). */
export function passTotals(id: string): { coins: number; gems: number; items: ShopItem[] } {
  let coins = 0;
  const items: ShopItem[] = [];
  for (let t = 1; t <= SEASON_TIERS; t++) {
    const rw = passReward(t, id);
    coins += rw.coins;
    const it = rw.item && shopItem(rw.item.cat, rw.item.id);
    if (it) items.push(it);
  }
  return { coins, gems: PASS_TRACK_GEMS, items };
}

/** The pass tiers worth calling out on the track (the looks and the big coin prizes). */
export const PASS_HIGHLIGHTS = [1, 5, 10, 15, 20, 25, 30];

/** Coins instead of a PASS AWARD the player already owns (one comes round again after 20 seasons). */
export const AWARD_OWNED_COINS = 500;

/** A pass look handed over; a PASS AWARD already owned pays AWARD_OWNED_COINS instead. */
function handOver(save: Pick<SaveData, 'shop'>, cat: ShopCat, id: string): { coins: number; items: string[] } {
  if (grantItem(save, cat, id)) return { coins: 0, items: [itemKey(cat, id)] };
  return { coins: shopItem(cat, id)?.award ? AWARD_OWNED_COINS : 0, items: [] };
}

function claimPassOf(save: Pick<SaveData, 'shop'>, track: JourneyProgress, t: number): { coins: number; items: string[] } {
  if (!track.pass || !Number.isInteger(t) || t < 1 || t > seasonTier(track.xp) || track.passClaimed.includes(t)) return { coins: 0, items: [] };
  track.passClaimed.push(t);
  track.passClaimed.sort((a, b) => a - b);
  const rw = passReward(t, track.id);
  const got = rw.item ? handOver(save, rw.item.cat, rw.item.id) : { coins: 0, items: [] };
  return { coins: rw.coins + got.coins, items: got.items };
}

/**
 * Claim pass tier t of the selected track: its look is handed over now, its coins are returned for the caller to
 * pay (as the free track's claims are). Nothing when the pass is off, the tier isn't reached, or it was claimed.
 */
export function claimPassTier(save: Pick<SaveData, 'season' | 'shop'>, t: number): { coins: number; items: string[] } {
  return claimPassOf(save, activeTrack(seasonOf(save)), t);
}

/** A past season's unclaimed pass looks, handed over now (and coins for a PASS AWARD already owned). */
function claimCarried(save: Pick<SaveData, 'season' | 'shop'>): { coins: number; items: string[] } {
  const s = seasonOf(save);
  const out = { coins: 0, items: [] as string[] };
  for (const key of s.carryItems) {
    const [cat, id] = key.split(':');
    if (!(SHOP_CATS as readonly string[]).includes(cat) || !id) continue;
    const got = handOver(save, cat as ShopCat, id);
    out.coins += got.coins;
    out.items.push(...got.items);
  }
  s.carryItems = [];
  return out;
}

/** A past season's unclaimed pass looks, handed over now. (Coins for an award already owned: claimAllPass.) */
export function claimCarryItems(save: Pick<SaveData, 'season' | 'shop'>): string[] {
  return claimCarried(save).items;
}

/** Claim every reached pass tier (the selected Journey's and the 30-day season's) and any carried looks at once. */
export function claimAllPass(save: Pick<SaveData, 'season' | 'shop'>): { coins: number; items: string[] } {
  const carried = claimCarried(save);
  const items = [...syncSignatureEntitlements(save), ...carried.items];
  let coins = carried.coins;
  const s = seasonOf(save);
  for (const track of s.cycle ? [s.cycle, s] : [s]) {
    for (const t of unclaimedPassTiers(track)) {
      const got = claimPassOf(save, track, t);
      coins += got.coins;
      items.push(...got.items);
    }
  }
  return { coins, items };
}

/** Add new signature rewards to existing paid/earned passes, without replaying a coin or gem payout. */
export function syncSignatureEntitlements(save: Pick<SaveData, 'season' | 'shop'> & Partial<Pick<SaveData, 'gems'>>): string[] {
  const out: string[] = [];
  const grant = (id: string) => { if (grantItem(save, 'decor', id)) out.push(`decor:${id}`); };
  const s = seasonOf(save);
  for (const track of [s, ...Object.values(s.journeys ?? {})]) {
    if (!track.pass) continue;
    grant(`kick${passItemId(track.id)}`);
    if (track.passClaimed.includes(25)) grant(`net${passItemId(track.id)}`);
  }
  for (const key of [...shopOf(save).owned]) {
    const m = /^(?:kit|look|trail|goalfx):(pass\d{2})$/.exec(key);
    if (m) grant(`kick${m[1]}`);
  }
  // Old passes that already reached tier 28 have a durable gem receipt even after their season rolled over.
  for (const key of save.gems?.claimed ?? []) {
    const m = /^season:(\d{4}-\d{2}):p28$/.exec(key);
    if (m) { grant(`kick${passItemId(m[1])}`); grant(`net${passItemId(m[1])}`); }
  }
  return out;
}

/** A guaranteed six-piece identity, never a random pack and never purchasable with coins. */
export const SIGNATURE_SET_GEMS = GEM_PRICES.signatureCollection;
export interface SignatureSet { id: string; name: string; colour: string; items: ShopItem[] }
export function signatureSets(): SignatureSet[] {
  return SEASON_THEMES.map((theme, m) => ({ id: `pass${String(m + 1).padStart(2, '0')}`, name: theme.name, colour: theme.color,
    items: Object.values(seasonPassItems(`2000-${String(m + 1).padStart(2, '0')}`)) }));
}
export function signatureSet(id: string): SignatureSet | undefined { return signatureSets().find((s) => s.id === id); }
export function signatureMissing(save: Pick<SaveData, 'shop' | 'progress'>, set: SignatureSet): ShopItem[] {
  return set.items.filter((it) => !owns(save, it.cat, it.id));
}
export function signaturePrice(save: Pick<SaveData, 'shop' | 'progress'>, set: SignatureSet): number {
  return Math.ceil(SIGNATURE_SET_GEMS * signatureMissing(save, set).length / set.items.length);
}
/** Every shipped identity is immediately available as a guaranteed collection, independently of its Journey. */
export function buySignatureSet(save: Pick<SaveData, 'season' | 'shop' | 'progress' | 'gems'>, id: string, _now: Date = new Date()): GemBuyResult & { items?: ShopItem[] } {
  const set = signatureSet(id);
  if (!set) return { ok: false, reason: 'unknown', short: 0 };
  const items = signatureMissing(save, set);
  if (!items.length) return { ok: false, reason: 'maxed', short: 0 };
  const price = signaturePrice(save, set);
  if (!spendGems(save, price, `signature:${id}`)) return { ok: false, reason: 'no-gems', short: price - gems(save) };
  for (const it of items) grantItem(save, it.cat, it.id);
  return { ok: true, price, gems: gems(save), items };
}
/** One missing piece of a collection for good, at GEM_PRICES.signaturePiece. */
export function buySignaturePiece(save: Pick<SaveData, 'shop' | 'progress' | 'gems'>, id: string, i: number): GemBuyResult & { item?: ShopItem } {
  const it = signatureSet(id)?.items[i];
  if (!it) return { ok: false, reason: 'unknown', short: 0 };
  if (owns(save, it.cat, it.id)) return { ok: false, reason: 'maxed', short: 0 };
  const price = GEM_PRICES.signaturePiece;
  if (!spendGems(save, price, `signature:${id}:${it.cat}`)) return { ok: false, reason: 'no-gems', short: price - gems(save) };
  grantItem(save, it.cat, it.id);
  return { ok: true, price, gems: gems(save), item: it };
}
/** Apply the complete identity together, preserving unrelated crest, ball, club progress and match strength. */
export function equipSignatureSet(save: Pick<SaveData, 'shop' | 'progress' | 'settings'>, id: string): boolean {
  const set = signatureSet(id);
  if (!set || signatureMissing(save, set).length) return false;
  for (const it of set.items) equipItem(save, it.cat, it.id);
  return true;
}
