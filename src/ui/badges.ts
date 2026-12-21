/**
 * The SEASON and BADGES screen (the hub's SEASON tile), an app shell screen (docs/UX.md: one screen, only a list
 * scrolls, inside its own pane) with three tabs and CLAIM ALL pinned beside them whenever anything is waiting:
 * - CLUB PASS: the tracks (this 30-day PASS SEASON first, the OLD JOURNEYS behind one tap), one strip with the
 *   selected track, its tier, XP bar, days left and pass state; then the 30-tier track as one sideways list (opened
 *   on the current tier), the FREE row over the PASS row, column by column; and, while this season's pass isn't on,
 *   the CLUB PASS card beside the track: its two PASS AWARDS, big, and both prices. PASS BOOST (a rewarded ad: the
 *   next match's pass XP doubled) sits on the track's header where there are ads.
 * - BADGES: the five mastery tracks (meta/mastery.ts) as cards, the claimable and the nearest to a tier first.
 * - TITLES: the title worn, then every title earned, then the next ones to earn, nearest first; tap one to wear it.
 * The free track, badges and titles are earned by playing; the pass track needs the Club Pass.
 */
import type { AppContext } from '../app';
import { sfx } from '../audio/sfx';
import { levelOf, levelTitle } from '../core/save';
import {
  MASTERY_TIERS, MASTERY_TRACKS, TIER_NAMES, TRACK_INFO, badgePending, claimAll, claimMastery, masteryOf,
  earnedTitles, masteryLook, syncMasteryRewards, wornTitleDetails, tierReward, trackProgress, wearTitle, wornTitle, type MasteryState, type MasteryTrack,
} from '../meta/mastery';
import {
  spillJourney, xpCounts, AWARD_TIERS, BOOST_DAILY, PASS_BIG_COINS, SEASON_TIERS, activeTrack, armBoost, boostArmed, boostLeft, claimCarry, claimSeasonTier, cycleLabel,
  passDaysLeft, passReward, seasonOf, journeyList, selectCycle, selectJourney, seasonName, seasonProgress, seasonReward, seasonTheme, seasonTier,
  type JourneyProgress, type SeasonState,
} from '../meta/season';
import { buyPassWithGems, claimAllPass, claimCarryItems, claimPassTier, passTotals, syncSeasonGems, syncSignatureEntitlements, tickPassSeason } from '../meta/pass';
import { cycleAwards } from '../meta/passAwards';
import { equipItem, owns, shopItem, type ShopCat } from '../meta/shop';
import { localDay } from '../core/day';
import { ADBLOCKER_NOTE, ads } from '../platform/ads';
import { itemArt } from './comeback';
import { NO_AD_TEXT, adIcon } from './pixelIcons';
import { GEM_PRICES, PASS_GEMS, SEASON_GEMS, gems } from '../meta/gems';
import { confirmGems, gemArt, gemPrice } from './gemUi';
import { gameCenterReady, showGameCenterAchievements, showGameCenterLeaderboards } from '../platform/gameCenter';
import { buzz } from '../platform/haptics';
import { PRODUCT_PASS, iap } from '../platform/iap';
import { closeMeta, esc, fmt, mountMeta, onMetaClose, topBar, type MetaScreen } from './club';
import { pixelIcon } from './menus';
import { maskIcon } from './run';
import { openShop, storeNotReady } from './shop';
import { sep } from './text';
import './badges.css';

export type BadgesTab = 'badges' | 'season' | 'titles';

const TRACK_ICON: { [k in MasteryTrack]: string } = {
  finisher: 'target', playmaker: 'pass', wall: 'wall', magician: 'spark', keeper: 'glove',
};

function mastery(app: AppContext): MasteryState {
  return masteryOf(app.save);
}

function season(app: AppContext): SeasonState {
  return seasonOf(app.save);
}

// This session's memory (docs/UX.md 8): each list's scroll, kept across claims and tab switches.
const scrolls = new Map<string, number>();
/** The OLD JOURNEYS are shown in the track strip (this session; always while one of them is selected). */
let oldOpen = false;
/** A PASS BOOST ad is up. */
let boostBusy = false;

function keepScrolls(panel: HTMLElement): void {
  panel.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((el) => {
    scrolls.set(el.dataset.scrollKey ?? '', el.classList.contains('x') ? el.scrollLeft : el.scrollTop);
  });
}

function restoreScrolls(panel: HTMLElement): void {
  panel.querySelectorAll<HTMLElement>('[data-scroll-key]').forEach((el) => {
    const v = scrolls.get(el.dataset.scrollKey ?? '');
    if (v === undefined) return;
    if (el.classList.contains('x')) el.scrollLeft = v;
    else el.scrollTop = v;
  });
}

/** The season track opens on the tier that matters: the first one waiting to be claimed, else the next to reach. */
function aimTrack(panel: HTMLElement, s: JourneyProgress): void {
  const rail = panel.querySelector<HTMLElement>('.bd-rail');
  if (!rail) return;
  const reached = seasonTier(s.xp);
  let t = Math.min(SEASON_TIERS, reached + 1);
  for (let i = 1; i <= reached; i++) {
    if (!s.claimed.includes(i) || (s.pass && !s.passClaimed.includes(i))) {
      t = i;
      break;
    }
  }
  const col = rail.querySelector<HTMLElement>(`.bd-tn[data-t="${t}"]`);
  if (!col) return;
  // (Layout offsets, not client rects: the panel may still be mid entrance animation. One whole column of the tiers
  // before it still showing, the ones before that scrolled out of the rail: the labels sit beside it, over nothing.)
  const gap = parseFloat(getComputedStyle(col.parentElement ?? col).columnGap) || 0;
  rail.scrollLeft = Math.max(0, col.offsetLeft - col.offsetWidth - gap);
}

/** The BADGES screen (mastery badges, the season track, titles). `tab` picks the first tab shown. */
export function openBadges(app: AppContext, onBack: () => void, tab: BadgesTab = 'badges'): void {
  const scr = mountMeta(app, 'bd-screen shell');
  const back = (): void => {
    closeMeta();
    onBack();
  };
  // (Esc: mountMeta sends it to BACK.)
  // The 30-day pass season opens, or rolls if its days are up; permanent Journeys never expire.
  if (tickPassSeason(app.save)) app.persist();
  render(app, scr, back, tab, true);
  const refreshStore = (): void => {
    if (!scr.root.isConnected) return;
    const currentTab = scr.panel.querySelector<HTMLButtonElement>('.bd-tabs button.on')?.dataset.v as BadgesTab | undefined;
    render(app, scr, back, currentTab ?? tab);
  };
  // Store approval or rejection can arrive after checkout timed out, while another Journey/tab is selected.
  onMetaClose(iap.onStateChange(refreshStore));
  onMetaClose(iap.onGrant(refreshStore));
}

function render(app: AppContext, scr: MetaScreen, back: () => void, tab: BadgesTab, fresh = false): void {
  // The season's gems (free tiers 10, 20 and 30; six pass tiers): paid once per tier claimed, here after any claim.
  const newSignature = [...syncSignatureEntitlements(app.save), ...syncMasteryRewards(app.save)];
  const gemsPaid = syncSeasonGems(app.save);
  if (gemsPaid > 0 || newSignature.length) app.persist();
  const pending = badgePending(app.save);
  const m = mastery(app);
  const s = season(app);
  const tiers = MASTERY_TRACKS.reduce((n, k) => n + trackProgress(m, k).tier, 0);
  const track = activeTrack(s);
  const sub = tab === 'season' ? seasonName(track.id) : tab === 'badges' ? `${tiers}/${MASTERY_TRACKS.length * MASTERY_TIERS} TIERS` : `${earnedTitles(app.save).length} EARNED`;
  // SEASON first: the hub's SEASON tile opens here.
  const tabs: [BadgesTab, string][] = [['season', 'CLUB PASS'], ['badges', 'BADGES'], ['titles', 'TITLES']];
  const title = tab === 'season' ? 'CLUB PASS' : tab === 'titles' ? 'TITLES' : 'BADGES';
  const badgeClaims = MASTERY_TRACKS.reduce((x, t) => x + trackProgress(m, t).claimable, 0);
  const dot = (k: BadgesTab): string => {
    const n = k === 'badges' ? badgeClaims : k === 'season' ? pending - badgeClaims : 0;
    return n > 0 ? `<i class="bd-dot" aria-label="${n} to claim">${n}</i>` : '';
  };
  const body = tab === 'season' ? seasonHtml(app) : tab === 'titles' ? titlesHtml(app) : badgesHtml(app);
  const redraw = (t: BadgesTab = tab): void => render(app, scr, back, t);
  keepScrolls(scr.panel);
  scr.render(
    `${topBar('MENU', title, sub, app.save.coins)}
    <div class="bd-tabrow">
      <nav class="seg mc-tabs bd-tabs">${tabs.map(([k, l]) => `<button class="${k === tab ? 'on' : ''}" data-a="tab" data-v="${k}" aria-pressed="${k === tab}">${l}${dot(k)}</button>`).join('')}</nav>
      ${pending ? `<button class="btn btn-yellow pulse bd-all" data-a="all">CLAIM ALL<b>${pending}</b></button>` : ''}
    </div>
    ${body}`,
    {
      back,
      journey: (el) => {
        if (selectJourney(s, el.dataset.id ?? '')) { app.persist(); render(app, scr, back, 'season', true); }
      },
      // The 30-day pass season takes the XP again (the player's tap).
      cycle: () => {
        if (selectCycle(s)) { app.persist(); render(app, scr, back, 'season', true); }
        else app.persist();
      },
      oldJourneys: () => {
        oldOpen = !oldOpen;
        redraw('season');
      },
      // A PASS AWARD on the shop's stage, as it will look (the shop's BACK comes here).
      awardPreview: (el) => {
        const cat = el.dataset.cat as ShopCat | undefined;
        const id = el.dataset.id ?? '';
        if (!cat || !shopItem(cat, id)) return;
        openShop(app, { tab: cat, pick: id, onBack: () => openBadges(app, back, 'season'), backLabel: 'CLUB PASS' });
      },
      // PASS BOOST: one rewarded ad, the player's own tap, for double pass XP on his next match (BOOST_DAILY a day).
      boost: async () => {
        if (boostBusy) return;
        const day = localDay();
        if (boostArmed(s)) { scr.toast('PASS BOOST READY: PLAY A MATCH FOR DOUBLE PASS XP', 'info'); return; }
        if (boostLeft(s, day) <= 0) { scr.toast('NO PASS BOOSTS LEFT TODAY. BACK TOMORROW', 'info'); return; }
        if (!ads.rewardedAvailable) { scr.toast(NO_AD_TEXT, 'info'); redraw('season'); return; }
        boostBusy = true;
        redraw('season');
        const watched = await ads.rewarded().catch(() => false);
        boostBusy = false;
        // (Only an ad that played through arms it: one that did not grants nothing, and says so.)
        const armed = watched && armBoost(s, day);
        if (armed) {
          app.persist();
          sfx.powerup();
          buzz('success');
        }
        if (scr.root.isConnected) {
          redraw('season');
          scr.toast(armed ? 'PASS BOOST READY: YOUR NEXT MATCH GIVES DOUBLE PASS XP' : NO_AD_TEXT, armed ? 'good' : 'info');
        }
      },
      passPreview: () => openShop(app, { tab: 'signature', onBack: () => openBadges(app, back, 'season'), backLabel: 'SEASON' }),
      gc: () => void showGameCenterAchievements(),
      gcBoards: () => void showGameCenterLeaderboards(),
      tab: (el) => {
        const next = (el.dataset.v as BadgesTab) ?? 'badges';
        if (next === tab) return;
        render(app, scr, back, next, next === 'season');
      },
      claimTrack: (el) => {
        const k = el.dataset.k as MasteryTrack;
        const got = claimMastery(m, k);
        if (got.coins > 0) paid(app, scr, got.coins, got.tiers.length === 1 ? `${TRACK_INFO[k].name} ${TIER_NAMES[got.tiers[0].tier - 1]}` : `${got.tiers.length} TIERS`);
        redraw();
      },
      tier: (el) => {
        const t = Number(el.dataset.t);
        const coins = claimSeasonTier(s, t);
        if (coins > 0) {
          const name = seasonReward(t, track.id).title;
          paid(app, scr, coins, name ? `TITLE: ${name.toUpperCase()}` : `TIER ${t}`);
          redraw();
        } else {
          const rw = seasonReward(t, track.id);
          const state = track.claimed.includes(t) ? 'CLAIMED' : `${fmt(rw.coins)} COINS`;
          scr.toast(`TIER ${t}: ${rw.title ? `${rw.title.toUpperCase()}, ` : ''}${state}`);
        }
      },
      ptier: (el) => {
        const t = Number(el.dataset.t);
        if (!track.pass) {
          scr.toast('GET THE CLUB PASS TO CLAIM THIS TIER', 'info');
          return;
        }
        const got = claimPassTier(app.save, t);
        if (got.coins > 0) paid(app, scr, got.coins, `PASS TIER ${t}`);
        if (got.items.length) {
          app.persist();
          sfx.coin();
          buzz('success');
          scr.toast(passReward(t, track.id).award ? 'PASS AWARD: EQUIP IT IN THE SHOP' : 'NEW LOOK: EQUIP IT IN THE SHOP', 'good');
        }
        if (!got.coins && !got.items.length) scr.toast(t > seasonTier(track.xp) ? `REACH TIER ${t} TO CLAIM IT` : `PASS TIER ${t} CLAIMED`, 'info');
        redraw();
      },
      // The Club Pass, bought here: the store's own sheet confirms it; a store not ready yet says so (nothing charged).
      passBuy: async (el) => {
        if (!iap.canSell(PRODUCT_PASS)) {
          scr.toast(storeNotReady(), 'info');
          return;
        }
        (el as HTMLButtonElement).disabled = true;
        const r = await iap.buy(PRODUCT_PASS);
        if (r === 'ok') {
          sfx.coin();
          buzz('success');
          scr.toast('CLUB PASS ON: CLAIM YOUR PASS TIERS', 'good');
          // (Bought while an old Journey was selected: this season's track, with its pass, comes up to claim.)
          if (selectCycle(s)) app.persist();
        } else if (r === 'pending') scr.toast('WAITING FOR THE STORE. THE PASS SWITCHES ON WHEN IT CONFIRMS', 'info');
        else if (r === 'failed') scr.toast('THAT DID NOT GO THROUGH. TRY AGAIN IN A MOMENT', 'bad');
        if (scr.root.isConnected) redraw('season');
      },
      // The Club Pass for gems (earned by playing, or bought): asked once, with the price.
      passGems: () => {
        if (app.save.iap?.pendingPass) { scr.toast('STORE PAYMENT PENDING. YOUR PASS SWITCHES ON WHEN IT CONFIRMS', 'info'); return; }
        tickPassSeason(app.save);
        const c = seasonOf(app.save).cycle;
        confirmGems(scr.root, {
          title: 'GET THE CLUB PASS?', text: `${c ? `FOR ${cycleLabel(c.id)}, ${passDaysLeft(s)} DAYS LEFT` : 'FOR THIS SEASON'}. REACHED TIERS UNLOCK AT ONCE`, price: GEM_PRICES.clubPass, have: gems(app.save), yes: 'GET IT',
          getGems: iap.storefront ? () => openShop(app, { tab: 'coins', section: 'gems', backLabel: 'CLUB PASS', onBack: () => openBadges(app, back, 'season') }) : undefined,
          free: 'THE FREE TRACK PAYS EVERY TIER WITHOUT IT',
          onYes: () => {
            if (!buyPassWithGems(app.save).ok) return;
            selectCycle(s);
            app.persist();
            sfx.coin();
            buzz('success');
            redraw('season');
            scr.toast('CLUB PASS ON: CLAIM YOUR PASS TIERS', 'good');
          },
        });
      },
      pcarry: () => {
        const items = claimCarryItems(app.save);
        if (items.length) {
          app.persist();
          sfx.coin();
          buzz('success');
          scr.toast(items.length === 1 ? 'NEW LOOK: EQUIP IT IN THE SHOP' : `${items.length} NEW LOOKS: EQUIP THEM IN THE SHOP`, 'good');
        }
        redraw();
      },
      carry: () => {
        const coins = claimCarry(s);
        if (coins > 0) paid(app, scr, coins, 'LAST SEASON');
        redraw();
      },
      all: () => {
        // (claimAll pays its own coins into the wallet; the pass's are returned, so they're paid here.)
        const pass = claimAllPass(app.save);
        app.save.coins += pass.coins;
        const coins = claimAll(app.save) + pass.coins;
        if (coins > 0 || pass.items.length) {
          app.persist();
          sfx.coin();
          buzz('success');
          scr.toast(`+${fmt(coins)} COINS${pass.items.length ? ' AND NEW LOOKS: EQUIP THEM IN THE SHOP' : ''}`, 'good');
        }
        redraw();
      },
      titleLook: () => {
        const reward = wornTitleDetails(app.save)?.reward;
        if (reward && equipItem(app.save, reward.cat, reward.id)) { app.persist(); scr.toast(`WEARING: ${reward.name.toUpperCase()}`, 'good'); }
      },
      wear: (el) => {
        if (wearTitle(app.save, el.dataset.v ?? '')) {
          app.persist();
          sfx.click();
          scr.toast(el.dataset.v ? `WEARING: ${el.dataset.v.toUpperCase()}` : 'WEARING YOUR LEVEL TITLE', 'good');
        }
        redraw();
      },
      // A title not earned yet: how far there is to go.
      soon: (el) => {
        const k = el.dataset.k as MasteryTrack;
        const p = trackProgress(m, k);
        if (p.next !== null) scr.toast(`${fmt(p.next - p.count)} MORE ${TRACK_INFO[k].unit} FOR ${(el.dataset.v ?? '').toUpperCase()}`, 'info');
      },
    },
  );
  restoreScrolls(scr.panel);
  if (tab === 'season' && fresh) aimTrack(scr.panel, track);
  // (After the claim's own line: the gems that came with it.)
  if (gemsPaid > 0) window.setTimeout(() => scr.root.isConnected && scr.toast(`+${gemsPaid} GEMS FROM THE SEASON`, 'good'), 900);
}

/** Coins claimed: bank them, save, and say so. */
function paid(app: AppContext, scr: MetaScreen, coins: number, what: string): void {
  app.save.coins += coins;
  app.persist();
  sfx.coin();
  buzz('success');
  scr.toast(`+${fmt(coins)} COINS${what ? `  ${what}` : ''}`, 'good');
}

// ------------------------------------------------------------------ badges

/** The five badge cards, the claimable first, then the nearest to their next tier, the maxed last. */
function badgesHtml(app: AppContext): string {
  const m = mastery(app);
  const order = [...MASTERY_TRACKS].sort((a, b) => {
    const pa = trackProgress(m, a);
    const pb = trackProgress(m, b);
    const rank = (p: typeof pa) => (p.claimable ? 2 : p.next === null ? 0 : 1);
    return rank(pb) - rank(pa) || pb.frac - pa.frac;
  });
  const cards = order.map((k) => {
    const info = TRACK_INFO[k];
    const p = trackProgress(m, k);
    const pips = TIER_NAMES.map((n, i) => `<i class="${i < p.tier ? 'on' : ''}" title="Tier ${n}">${n}</i>`).join('');
    const nextRw = p.next !== null ? tierReward(k, p.tier + 1) : null;
    const next = nextRw
      ? `<p class="bd-next"><span>NEXT</span><em><i class="bd-coin"></i>${fmt(nextRw.coins)}</em><em>${esc(nextRw.title.toUpperCase())}</em></p>`
      : '<p class="bd-next done"><span>MAXED</span></p>';
    const claim = p.claimable
      ? `<button class="btn btn-yellow bd-claim pulse" data-a="claimTrack" data-k="${k}"><i class="bd-coin"></i>${fmt(claimCoins(k, m))}</button>`
      : '';
    const earnedLook = p.tier >= 8 ? masteryLook(k, 8) : p.tier >= 5 ? masteryLook(k, 5) : undefined;
    const look = earnedLook ? `<small class="bd-earned-look">EARNED LOOK: ${esc(earnedLook.name.toUpperCase())}</small>` : '<small class="bd-earned-look">MASTERED LOOKS AT V AND VIII</small>';
    const count = p.next !== null ? `${fmt(p.count)} / ${fmt(p.next)} ${info.unit}` : `${fmt(p.count)} ${info.unit}`;
    return `<div class="bd-track ${p.claimable ? 'ready' : ''}" style="--c:${info.color}" title="${esc(info.how)}">
      <span class="bd-ic">${maskIcon(TRACK_ICON[k], '#fff', 3)}</span>
      <div class="bd-body">
        <div class="bd-head"><b>${info.name}</b><span class="bd-pips" aria-label="Tier ${p.tier} of ${MASTERY_TIERS}">${pips}</span></div>
        <div class="bd-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(p.frac * 100)}"><i style="width:${(p.frac * 100).toFixed(1)}%"></i><span>${count}</span></div>
        <div class="bd-foot">${next}${claim}</div>${look}
      </div>
    </div>`;
  }).join('');
  const gc = gameCenterReady()
    ? '<button class="btn btn-white bd-gc" data-a="gc">ACHIEVEMENTS</button><button class="btn btn-white bd-gc" data-a="gcBoards">LEADERBOARDS</button>'
    : '';
  return `<div class="mc-body bd-bbody">
      <section class="pane">
        <div class="pane-h"><span>EIGHT TIERS. COINS, TITLES AND MASTERED LOOKS</span><span class="grow"></span>${gc}</div>
        <div class="pane-scroll bd-list" data-scroll-key="bd-badges">${cards}</div>
      </section>
    </div>`;
}

function claimCoins(k: MasteryTrack, m: MasteryState): number {
  const p = trackProgress(m, k);
  let c = 0;
  for (let t = m.claimed[k] + 1; t <= p.tier; t++) c += tierReward(k, t).coins;
  return c;
}

// ------------------------------------------------------------------ season

/**
 * The CLUB PASS tab: the tracks (this 30-day pass season, then the OLD JOURNEYS behind one tap), one purple strip
 * (the selected track, TIER n/30, its XP bar, its days left and pass state), then the track as one sideways list
 * beside the CLUB PASS card (while this season's pass isn't on). Last season's leftovers are chips over the track;
 * CLAIM ALL (beside the tabs) takes them too.
 */
function seasonHtml(app: AppContext): string {
  const s = season(app);
  const track = activeTrack(s);
  const c = s.cycle;
  const onCycle = !!c && track === c;
  const th = seasonTheme(track.id);
  const p = seasonProgress(track);
  const days = onCycle ? passDaysLeft(s) : 0;
  const pct = p.need ? (p.into / p.need) * 100 : 100;
  const next = onCycle ? journeyList(s).find((j) => j.key === spillJourney(s)) : undefined;
  const done = next ? `COMPLETE. XP NOW GOES TO ${esc(next.name.toUpperCase())}` : onCycle ? 'COMPLETE. A NEW SEASON SOON' : 'COMPLETE. SELECT ANOTHER TRACK';
  const bar = `<div class="bd-bar big" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}" aria-label="Selected track XP"><i style="width:${pct.toFixed(1)}%"></i><span>${p.need ? `${fmt(p.into)} / ${fmt(p.need)} XP` : done}</span></div>`;
  const chips = [
    s.carry ? `<button class="bd-chip" data-a="carry">LAST SEASON<b><i class="bd-coin"></i>${fmt(s.carry.coins)}</b><em>CLAIM</em></button>` : '',
    s.carryItems.length ? `<button class="bd-chip" data-a="pcarry">LAST PASS<b>${s.carryItems.length} ${s.carryItems.length === 1 ? 'LOOK' : 'LOOKS'}</b><em>CLAIM</em></button>` : '',
  ].join('');
  // This season's pass is for sale everywhere: for gems, and for money where a store sells it. (An old Journey's
  // pass was a one off, kept for good by those who bought it; it is no longer sold.)
  const offer = onCycle && !c.pass ? passOfferHtml(app) : !c && !s.pass ? legacyOfferHtml(app) : '';
  const showOld = oldOpen || !onCycle || !c;
  const journeys = journeyList(s).map(j => `<button class="${j.active ? 'on' : ''}" data-a="journey" data-id="${j.key}" aria-pressed="${j.active}" style="--journey:${j.color}"><b>${esc(j.name.toUpperCase())}</b><small>${j.tier}/30${j.pass ? `${sep()}PASS OWNED` : ''}</small></button>`).join('');
  const cth = c ? seasonTheme(c.id) : null;
  const cDays = c ? passDaysLeft(s) : 0;
  const cycleBtn = c && cth
    ? `<button class="bd-cyc ${onCycle ? 'on' : ''}" data-a="cycle" aria-pressed="${onCycle}" style="--journey:${cth.color}"><b>${cycleLabel(c.id)} ${esc(cth.name.toUpperCase())}</b><small>${cDays} ${cDays === 1 ? 'DAY' : 'DAYS'} LEFT${c.pass ? `${sep()}PASS ON` : ''}</small></button>`
    : '';
  const oldBtn = c
    ? `<button class="bd-oldbtn" data-a="oldJourneys" aria-expanded="${showOld}" ${onCycle ? '' : 'disabled'}><b>OLD JOURNEYS</b><small>${showOld ? (onCycle ? 'HIDE' : 'ONE SELECTED') : 'NO EXPIRY'}</small></button>`
    : '';
  return `<nav class="bd-journeys x" aria-label="Choose a track" data-scroll-key="bd-journeys">${cycleBtn}${oldBtn}${showOld ? journeys : ''}</nav><div class="bd-season" style="--c:${th.color}">
      <i class="bd-swatch" aria-hidden="true"></i>
      <b class="bd-theme">${onCycle ? `${cycleLabel(track.id)} ` : ''}${esc(th.name.toUpperCase())}</b>
      <div class="bd-stier" aria-label="Tier ${p.tier} of ${SEASON_TIERS}"><small>TIER</small><b>${p.tier}</b><small>/${SEASON_TIERS}</small></div>
      ${bar}
      <small class="bd-days ${onCycle ? 'left' : ''}">${onCycle ? `${days} ${days === 1 ? 'DAY' : 'DAYS'} LEFT` : 'NO EXPIRY'}</small>
      ${track.pass ? '<small class="bd-passon">PASS ON</small>' : ''}
    </div>
    <div class="mc-body bd-sbody ${offer ? `with-offer ${onCycle ? 'awards' : ''}` : ''}">
      ${offer}
      <section class="pane bd-trackpane">
        <div class="pane-h"><span class="bd-legend">${pixelIcon('star', '#c7970f', 1.4)}${onCycle ? `NEW SEASON EVERY 30 DAYS${sep()}REACHED REWARDS ARE KEPT` : `XP GOES TO THIS JOURNEY${sep()}SWITCH ANY TIME`}</span><span class="grow"></span>${onCycle ? boostHtml(s) : ''}${chips}</div>
        ${trackHtml(app, onCycle || track.pass)}
      </section>
    </div>`;
}

/**
 * PASS BOOST on the track's header: a rewarded ad, the player's own tap, for double pass XP on his next match. Shown
 * where a rewarded ad can play now (as full time's offers); once watched, BOOST READY until the match uses it.
 */
function boostHtml(s: SeasonState): string {
  if (boostArmed(s)) return `<span class="bd-boost on" role="status">${pixelIcon('bolt', '#26262e', 1.4)}BOOST READY<small>NEXT MATCH X2</small></span>`;
  if (!xpCounts(s)) return '';
  const left = boostLeft(s, localDay());
  if (left <= 0) return `<span class="bd-boost done">${pixelIcon('bolt', '#8a8578', 1.4)}BOOSTS<small>BACK TOMORROW</small></span>`;
  if (!ads.rewardedAvailable) return ads.adBlocked ? `<span class="bd-boost done">${ADBLOCKER_NOTE}</span>` : '';
  return `<button class="bd-boost" data-a="boost" ${boostBusy ? 'disabled' : ''} aria-label="Watch an ad for double pass XP on your next match, ${left} of ${BOOST_DAILY} left today">${adIcon()}${boostBusy ? 'ONE MOMENT' : 'PASS BOOST'}<small>X2 XP${sep()}${left} LEFT</small></button>`;
}

/**
 * The CLUB PASS card for this 30-day season: its two PASS AWARDS, big, each opening on the shop's stage; what else
 * it pays; and its price on the button (the store's own sheet confirms), or gems.
 */
function passOfferHtml(app: AppContext): string {
  const s = season(app);
  const c = s.cycle!;
  const totals = passTotals(c.id);
  const pending = !!app.save.iap?.pendingPass;
  const price = iap.shelf().find((x) => x.id === PRODUCT_PASS)?.price ?? '';
  const awards = cycleAwards(c.n).map((a, i) => {
    const it = shopItem(a.cat, a.id);
    const own = !!it && owns(app.save, a.cat, a.id);
    const name = (a.name || it?.name || '').toUpperCase();
    return `<button class="bd-aw" data-a="awardPreview" data-cat="${a.cat}" data-id="${esc(a.id)}" ${it ? '' : 'disabled'} aria-label="${esc(name)}, pass tier ${AWARD_TIERS[i]}${own ? ', owned' : ''}. Preview">
        <span class="bd-aw-art" aria-hidden="true">${it ? itemArt(it) : pixelIcon('trophy', '#ffd23a', 3)}</span>
        <b>${esc(name)}</b>
        <small>TIER ${AWARD_TIERS[i]}${own ? `${sep()}OWNED` : ''}</small>
        <em>PREVIEW</em>
      </button>`;
  }).join('');
  return `<aside class="bd-passoffer bd-awardcard">
      <b class="bd-po-name">CLUB PASS</b>
      <small class="bd-po-sub">${cycleLabel(c.id)} PASS AWARDS</small>
      <div class="bd-aws">${awards}</div>
      <ul class="bd-po-facts row"><li><b>+${fmt(totals.coins)}</b>COINS</li><li><b class="bd-po-gems">+${fmt(totals.gems)}</b>GEMS</li></ul>
      <div class="bd-po-buys">
        ${price ? `<button class="btn btn-yellow bd-po-buy" data-a="passBuy" ${pending ? 'disabled' : ''} aria-label="Get the Club Pass for this season, ${esc(price)}"><small>GET IT</small><b>${esc(price)}</b></button>` : ''}
        <button class="btn ${price ? 'btn-white' : 'btn-yellow'} bd-po-gembuy" data-a="passGems" ${pending ? 'disabled' : ''} aria-label="Get the Club Pass for this season for ${GEM_PRICES.clubPass} gems">${price ? 'OR' : 'GET IT'} ${gemPrice(GEM_PRICES.clubPass)}</button>
      </div>
      ${pending ? '<small class="bd-po-note">STORE PAYMENT PENDING. NO NEED TO BUY AGAIN</small>' : ''}
    </aside>`;
}

/** A save without a 30-day season yet (never shown once one opens): the selected Journey's pass, as before. */
function legacyOfferHtml(app: AppContext): string {
  const s = season(app);
  const totals = passTotals(s.id);
  const newLooks = totals.items.filter(it => !owns(app.save, it.cat, it.id)).length;
  const pending = !!app.save.iap?.pendingPass;
  const price = iap.shelf().find((x) => x.id === PRODUCT_PASS)?.price ?? '';
  return `<aside class="bd-passoffer">
      <span class="bd-po-ic" aria-hidden="true">${pixelIcon('crown', '#ffd23a', 3)}</span>
      <b class="bd-po-name">CLUB PASS</b>
      <ul class="bd-po-facts"><li><b>+${fmt(totals.coins)}</b>COINS</li><li><b class="bd-po-gems">+${fmt(totals.gems)}</b>GEMS</li><li><b>${newLooks}</b>NEW LOOKS</li></ul>
      <button class="btn btn-white" data-a="passPreview">PREVIEW COLLECTION</button>
      ${price ? `<button class="btn btn-yellow bd-po-buy" data-a="passBuy" ${pending ? 'disabled' : ''} aria-label="Get the Club Pass, ${esc(price)}"><small>GET IT</small><b>${esc(price)}</b></button>` : ''}
      <button class="btn btn-white bd-po-gembuy" data-a="passGems" ${pending ? 'disabled' : ''} aria-label="Get the Club Pass for ${GEM_PRICES.clubPass} gems">${price ? 'OR' : 'GET IT'} ${gemPrice(GEM_PRICES.clubPass)}</button>
    </aside>`;
}

/**
 * The track: a sticky label column (TIER, FREE, PASS), then a column per tier: its number, the free prize and
 * (where the pass exists) the pass prize, so the two rows always line up.
 */

/** A 30-day season's PASS AWARD on the pass track. */
const AWARD_KIND = { short: 'AWARD', long: 'pass award', icon: 'trophy' } as const;

/** How each Club Pass look reads on the pass track (its tile word, its spoken name, its icon). */
const PASS_KIND: { readonly [k in 'goalfx' | 'trail' | 'kit' | 'look' | 'decor']: { short: string; long: string; icon: 'bolt' | 'star' | 'shirt' | 'crown' | 'trophy' } } = {
  trail: { short: 'TRAIL', long: 'sprint trail', icon: 'bolt' },
  goalfx: { short: 'GOAL FX', long: 'goal explosion', icon: 'star' },
  kit: { short: 'KIT', long: 'premium kit', icon: 'shirt' },
  look: { short: 'LOOK', long: 'player look', icon: 'crown' },
  decor: { short: 'STADIUM', long: 'signature stadium piece', icon: 'star' },
};

function trackHtml(app: AppContext, withPass: boolean): string {
  const s = activeTrack(season(app));
  const th = seasonTheme(s.id);
  const reached = seasonTier(s.xp);
  const labels = `<span class="bd-lab num">TIER</span><span class="bd-lab free">FREE</span>${withPass ? `<span class="bd-lab pass">${s.pass ? 'PASS' : `${pixelIcon('lock', '#ffd23a', 1.4)}PASS`}</span>` : ''}`;
  const cells: string[] = [];
  for (let t = 1; t <= SEASON_TIERS; t++) {
    const rw = seasonReward(t, s.id);
    const got = s.claimed.includes(t);
    const ready = !got && t <= reached;
    // (Economy v3: free tiers 10, 20 and 30 pay gems too, and six pass tiers pay more.)
    const fGems = SEASON_GEMS[t] ?? 0;
    const pGems = PASS_GEMS[t] ?? 0;
    const gemTag = (n: number, done: boolean) => (n && !done ? `<u class="bd-gem">${gemArt(1.4)}${n}</u>` : '');
    const label = `Tier ${t}: ${rw.coins} coins${fGems ? ` and ${fGems} gems` : ''}${rw.title ? ` and the title ${rw.title}` : ''}${got ? ', claimed' : ready ? ', ready to claim' : ''}`;
    cells.push(`<b class="bd-tn ${t <= reached ? 'on' : ''} ${t === reached + 1 ? 'next' : ''}" data-t="${t}">${t}</b>`);
    cells.push(`<button class="bd-tile ${got ? 'got' : ready ? 'ready' : 'lock'} ${rw.title ? 'big' : ''}" data-a="tier" data-t="${t}" aria-label="${esc(label)}">
        ${rw.title ? `<span class="bd-star">${pixelIcon('star', got ? '#26262e' : '#c7970f', 1.4)}</span>` : ''}
        <span class="bd-coins">${got ? maskIcon('tick', '#238a3b', 1.6) : `<i class="bd-coin"></i>${rw.coins}`}</span>
        ${gemTag(fGems, got)}
        ${ready ? '<em>CLAIM</em>' : ''}
      </button>`);
    if (!withPass) continue;
    const pr = passReward(t, s.id);
    const pGot = s.passClaimed.includes(t);
    const pReady = s.pass && !pGot && t <= reached;
    // (A 30-day season's PASS AWARD reads as one: its name in words, AWARD on the tile.)
    const award = pr.award && pr.item ? shopItem(pr.item.cat, pr.item.id) : undefined;
    const kind = pr.award ? AWARD_KIND
      : pr.item ? pr.item.cat === 'decor' ? { ...PASS_KIND.decor, short: t === 1 ? 'CEREMONY' : 'NETS', long: t === 1 ? 'star ceremony' : 'signature nets' } : PASS_KIND[pr.item.cat as keyof typeof PASS_KIND] ?? AWARD_KIND : null;
    const what = pr.award ? `the pass award ${award?.name ?? ''}${pr.coins ? ` and ${pr.coins} coins` : ''}${pGems ? ` and ${pGems} gems` : ''}`
      : pr.item && kind ? `the ${th.name} ${kind.long}${pr.coins ? ` and ${pr.coins} coins` : ''}${pGems ? ` and ${pGems} gems` : ''}` : `${pr.coins} coins${pGems ? ` and ${pGems} gems` : ''}`;
    const pLabel = `Club Pass tier ${t}: ${what}${pGot ? ', claimed' : pReady ? ', ready to claim' : s.pass ? '' : ', with the pass'}`;
    const prize = pr.item
      ? `<span class="bd-coins bd-item">${kind!.short}${pr.coins ? `<small>+${pr.coins} COINS</small>` : ''}</span>`
      : `<span class="bd-coins">${pGot ? maskIcon('tick', '#238a3b', 1.6) : `<i class="bd-coin"></i>${pr.coins}`}</span>`;
    cells.push(`<button class="bd-tile ptile ${pGot ? 'got' : pReady ? 'ready' : 'lock'} ${pr.item || PASS_BIG_COINS[t] ? 'big' : ''} ${pr.award ? 'award' : ''}" data-a="ptier" data-t="${t}" aria-label="${esc(pLabel)}">
        ${pr.item ? `<span class="bd-star">${pixelIcon(kind!.icon, pGot ? '#26262e' : '#ffd23a', 1.4)}</span>` : ''}
        ${prize}
        ${gemTag(pGems, pGot)}
        ${pReady ? '<em>CLAIM</em>' : ''}
      </button>`);
  }
  // (The labels in their own column beside the rail, not stuck over it: a tier scrolled past goes out of the rail,
  // never under a label.)
  const grid = `bd-railgrid ${withPass ? 'with-pass' : ''} ${s.pass ? 'pass-on' : ''}`;
  return `<div class="bd-railwrap">
      <div class="bd-labcol" aria-hidden="true"><div class="${grid}">${labels}</div></div>
      <div class="pane-scroll x bd-rail" data-scroll-key="bd-season"><div class="${grid}">${cells.join('')}</div></div>
    </div>`;
}

// ------------------------------------------------------------------ titles

/** The title worn, every title earned, then the next badge titles to earn (nearest first). */
function titlesHtml(app: AppContext): string {
  const list = earnedTitles(app.save);
  const worn = wornTitle(app.save);
  const lvl = levelTitle(levelOf(app.save.progress.xp).level);
  const seen = new Set<string>();
  // (Newest and highest first: earnedTitles lists each track's tiers upwards.)
  const earned = list.filter((e) => (seen.has(e.title) ? false : (seen.add(e.title), true))).reverse();
  earned.sort((a, b) => Number(b.title === worn) - Number(a.title === worn));
  const items = earned.map((e) => `<button class="bd-title ${(e.tier ?? 0) >= 6 ? 'prestige' : ''} ${e.title === worn ? 'on' : ''}" style="--prestige:${e.color ?? '#c7970f'}" data-a="wear" data-v="${esc(e.title)}" aria-pressed="${e.title === worn}">
      <b>${esc(e.title)}</b><small>${esc(e.from)}${e.reward ? `${sep()}${esc(e.reward.name.toUpperCase())} EARNED` : ''}</small>
    </button>`);
  const level = `<button class="bd-title lvl ${worn ? '' : 'on'}" data-a="wear" data-v="" aria-pressed="${!worn}"><b>${esc(lvl)}</b><small>LEVEL TITLE</small></button>`;
  if (worn) items.splice(1, 0, level);
  else items.unshift(level);
  const m = mastery(app);
  const next = MASTERY_TRACKS.map((k) => ({ k, p: trackProgress(m, k) }))
    .filter(({ p }) => p.next !== null)
    .sort((a, b) => b.p.frac - a.p.frac)
    .map(({ k, p }) => {
      const t = tierReward(k, p.tier + 1).title;
      return `<button class="bd-title soon" data-a="soon" data-k="${k}" data-v="${esc(t)}" aria-label="${esc(t)}, not earned yet, ${Math.round(p.frac * 100)}%">
        <b>${esc(t)}</b><small>${TRACK_INFO[k].name} ${TIER_NAMES[p.tier]}</small><i class="bd-mini" style="--c:${TRACK_INFO[k].color}"><i style="width:${(p.frac * 100).toFixed(0)}%"></i></i>
      </button>`;
    });
  const wornLook = wornTitleDetails(app.save)?.reward;
  return `<div class="mc-body bd-tbody">
      <section class="pane">
        <div class="pane-h"><span>WEAR YOUR PROOF OF PLAY</span><span class="grow"></span>${wornLook ? `<button class="btn btn-white" data-a="titleLook">EQUIP ${esc(wornLook.name.toUpperCase())}</button>` : ''}</div>
        <div class="pane-scroll bd-titles" data-scroll-key="bd-titles">${items.join('')}${next.join('')}</div>
      </section>
    </div>`;
}
