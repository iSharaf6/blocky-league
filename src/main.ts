// (First: the Android app's save file goes back into localStorage before anything reads it.)
import { keepSafe } from './platform/disk';
import '@fontsource/lilita-one/400.css';
import '@fontsource/silkscreen/700.css';
import './style.css';
import './ui/shell.css';
import { Vector3 } from 'three';
import type { AppContext, MatchKind, MatchRequest } from './app';
import { sfx } from './audio/sfx';
import { localDay } from './core/day';
import { ddaAssist, ddaRecord, suggestEasy, type Outcome } from './core/dda';
import { Input, currentDevice, holdsPage, isKey, reclaimKeyboard, setBindings, setDeviceSource } from './core/input';
import { adHold, adWait, sponsorDown, sponsorUp } from './ui/adHold';
import { PadNav } from './ui/padNav';
import {
  BASICS_STEPS, LOCKED_FEATURES, basicsDone, completeBasics, featureOpen, heroOf, noteGoals, straightToBasics, type LockedFeature,
} from './core/onboarding';
import {
  CONTROL_DEFAULTS, advanceDaily, controlsOf, dailyChallenges, dailyFor, levelOf, levelTitle, loadSave, matchStars, matchXp, nextStreak,
  streakMult, writeSave, type CamZoom, type ControlSettings, type MatchSummary, nextUnlock,
  type SaveData, momentStarsTotal, claimMomentXp } from './core/save';
import { adoptPortalStore, challengeCounts, holdPortalWrites, portalSaveSwapped, recordShowtime, saveBaseline, showtimeMode, type ChallengeKind } from './core/save';
import { GRADE_BONUS, type BountyKind, type DailyLive } from './game/funLayer';
import { lastGaspOf } from './game/lastGasp';
import { MatchSession, type MatchResult, type SessionOptions } from './game/matchSession';
import { PRESET_CLUBS, dedupeSurnames, makeTeam, resolveKitClash } from './meta/data';
import { CAT_LABEL, DEFAULT_ID, earnTokens, equipItem, equippedId, equippedSlots, grantItem, iapOf, inReach, lent, newInShop, shopItem, shopOf, type ShopCat, type ShopItem } from './meta/shop';
import { decorOf, styleMatch } from './meta/style';
import { atmosphereOf, chantRate, withCrowd, type Atmosphere } from './meta/atmosphere';
import { GEM_PRICES, GEM_REWARDS, gems, rewardGems, spendGems } from './meta/gems';
import { CALENDAR, adsLeft, advanceWeekly, calendarNext, calendarToday, claimCalendar, claimSweep, useAd, weeklyFor, weeklyObjectives } from './meta/loops';
import { payoutText, syncAchievementGems } from './meta/gemSources';
import { addFeats, matchFeats } from './meta/feats';
import { syncSeasonGems, syncSignatureEntitlements, tickPassSeason } from './meta/pass';
import { ADBLOCKER_NOTE, ads, breakDue, halfBreakDue, playIsHeld, playStep, type PlayState } from './platform/ads';
import { adFree, coinDoubler, iap, PRODUCT_NOADS, PRODUCT_STARTER } from './platform/iap';
import { PITCH_Y } from './render/stadium';
import { loadPixelFont } from './render/pixelFont';
import { World, type TimeOfDay } from './render/world';
import { BOX_DEPTH, BOX_W, HALF_L } from './sim/constants';
import { finishScenario } from './sim/scenario';
import type { Match } from './sim/match';
import type { FormationId, KickKind, MatchEvent, MatchMode, Side } from './sim/types';
import { DIFFICULTIES, DIFF_LEVEL, Menus, type MainInfo } from './ui/menus';
import { clubRating, clubTeam, type ClubState } from './meta/career';
import { clubRating as presetRating } from './meta/cup';
import { openCareer } from './ui/career';
import { careerState, closeMeta, openClub } from './ui/club';
import { openShop, shopOpen, storeNotReady } from './ui/shop';
import { captainCard, careerOf, goalOf, roadCard, seasonCard, transfersNews } from './ui/hubInfo';
import { openMarket } from './ui/market';
import { applyTextSize } from './ui/textSize';
import type { Projector } from './ui/hud';
import { openMoments } from './ui/moments';
import type { OnlineHost } from './ui/online';
import { SEP_MARK, installSepGuard, scoreHtml, sep } from './ui/text';
import { Lesson, lessonFailText, Trainer } from './ui/trainer';
import { TouchControls } from './ui/touch';
import { saveClip, shareClip } from './ui/clips';
import { openRun } from './ui/run';
import { openBadges } from './ui/badges';
import { BASICS } from './meta/moments';
import { recordMatchMeta, wornTitle, wornTitleDetails, type MasteryMatch } from './meta/mastery';
import { runTileText } from './meta/run';
import type { ClipSource } from './ui/menus';
import { accountsRequired, cloudAvailable, cloudBoot, cloudSession, cloudUser, openAccount, syncSoon } from './platform/cloud';
import { gameCenterSignInOnce, queueGameCenterSync, syncGameCenter } from './platform/gameCenter';
import { canStart, gateNow, gateWhy, onGateChange } from './platform/online';
import { connectOpen, markHub, openConnect, withNet } from './ui/connect';
import { checkNet, netUp } from './platform/reach';
import { buzz, installUiHaptics, setHapticsLevel, setHapticsQuiet } from './platform/haptics';
import { devPortal, inNativeApp, nativePlatform } from './platform/native';
import { FULL_POWER, LAST_SEEN_KEY, PaceWatch, kickWebView, minimizeApp, paceFromShell, quickReturn, saverWanted, skipFrame, watchDevice, type PowerState } from './platform/device';
import { allowReminders, clearReminders, setReminders } from './platform/reminders';
import { offerReminders, remindersFor } from './meta/reminders';
import { OwnClock, TopRate, drawingSurface, matchRate } from './platform/ownClock';
import type { WeatherKind } from './render/weather';
import { MatchRecoveryStore, RECOVERY_INTERVAL_S, RECOVERY_KEY, RECOVERY_SURVIVED_S, RecoveryGuard, recoveryRequest, recoveryRoute, type PendingMatch } from './game/matchRecovery';
import { rebuildRecoveryRequest, recoveryContext } from './game/matchRecoveryRequest';
import { standardCoinReward, skillGoalCoins, MAX_REWARDED_SKILL_GOALS, matchCoinPayout } from './meta/matchEconomy';
import { maybeAskForReview } from './platform/review';
import { homeOnly } from './meta/comeback';
import { HubVisit } from './meta/hubVisit';
import { comebackDev, comebackUi, itemName } from './ui/comeback';
import { trimSpareParts } from './render/characters';
import { wordmarkSvg } from './ui/brand';
import './ui/phoneHud.css';
import { notePressVisit } from './ui/pressRoom';
import { playForfeit, sceneActive, sceneComing, skipScene } from './ui/scenes';
import { setUnveilWorld, skipUnveil, unveilActive } from './ui/signingUnveil';
import {
  CONTEXT_RESTORE_WAIT_MS, ErrorBudget, ErrorLog, FRAME_ERROR_WINDOW_MS, SaveWatch, installGlobalErrorHandlers, saveBeforeAds, stabilityNotice,
  stabilityPanel,
} from './core/stability';

/**
 * Every error is logged once per kind (core/stability.ts), from the first line on: the uncaught ones here, the frame
 * loop's own as it skips the system that threw (frame, below).
 */
const errorLog = new ErrorLog(undefined, import.meta.env.DEV);
installGlobalErrorHandlers(window, errorLog);
/** A bad frame is skipped; too many too close together (frameFault) and the game saves, pauses and says so. */
const frameBudget = new ErrorBudget();
/** A brief studio entrance on the standalone site; portals only wait for actual loading. */
const bootAt = performance.now();
const SPLASH_MS = 1100;
const canvas = document.getElementById('game') as HTMLCanvasElement;
/** In the iPhone / iPad or Android app (platform/device.ts). A portal build folds this to false, and all it guards. */
const APP = (!import.meta.env.VITE_PORTAL || import.meta.env.VITE_PORTAL === 'none') && inNativeApp();
/** What the game draws on. The iPhone app: one that shows each picture as it is drawn (platform/ownClock.ts). */
// (Apple's simulator says so itself, GameCenterPlugin.swift, and draws on the page's own.
// Dev: ?surface=page draws on the page's own canvas, to compare the two on a phone.)
const surface = APP && nativePlatform() === 'ios' && !('__blSimulator' in window) && !(import.meta.env.DEV && /[?&]surface=page/.test(location.search)) ? drawingSurface(canvas) : canvas;
const world = new World(canvas, surface);
// A new signing's unveil (ui/signingUnveil.ts) is drawn by this renderer over the whole frame.
setUnveilWorld(world);
const input = new Input();
// The trainer's first-match teaching steps watch the stick and PASS through the live input (see ui/trainer.ts).
Trainer.input = input;
// Every on-screen key hint names the device in hand (core/input.ts).
setDeviceSource(() => input.lastDevice);
const menus = new Menus();
// The menus by gamepad (ui/padNav.ts): the D-pad or stick moves between buttons, A presses, B goes back.
const padNav = new PadNav(menus.root, input);
// SAVE CLIP is a file download and SHARE the system share sheet: both lead out of the game, so a portal build has
// neither (the literal check drops their code too) and its screens draw no clip row (Menus.clipRow).
if (!(import.meta.env.VITE_PORTAL === 'crazygames' || import.meta.env.VITE_PORTAL === 'poki' || (import.meta.env.DEV && devPortal()))) {
  menus.clipActions = { save: saveClip, share: shareClip };
}
const save = loadSave();
/**
 * What this browser's save was worth as the visit began, before anything in it is written: what CrazyGames' copy is
 * measured against, even when its SDK comes up late and a drill has been played meanwhile (core/save.ts adoptPortalStore).
 */
const saveAtLoad = saveBaseline(save);
let saveGeneration = 0;
/** An ad must pay the save/account that requested it, even though reload replaces contents in place. */
function rewardSaveGuard(): () => boolean {
  const generation = saveGeneration;
  const account = cloudSession()?.userId;
  // (Nobody signed in yet when it was asked: a session that arrives meanwhile is the same player, and a swapped save shows.)
  return () => generation === saveGeneration && (account === undefined || account === cloudSession()?.userId);
}
/**
 * A portal build (CrazyGames / Poki; in dev, ?portal=): no title screen (a first visit lands straight in the first
 * drill, a returning one on the hub), no link, download or share out of the game, no BACKUP (boot, mainMenu).
 */
const PORTAL = import.meta.env.VITE_PORTAL === 'crazygames' || import.meta.env.VITE_PORTAL === 'poki' || (import.meta.env.DEV && devPortal());
// (No press conference in a portal's first visit: ui/pressRoom.ts.)
notePressVisit(PORTAL && save.record.played === 0);
let session: MatchSession | null = null;
let demo: MatchSession | null = null;
/** The main menu (or a screen off it) is up, as opposed to the title screen or a match. */
let atMenu = false;
const recoveryDisk = {
  getItem: (k: string) => localStorage.getItem(k), setItem: (k: string, v: string) => localStorage.setItem(k, v), removeItem: (k: string) => localStorage.removeItem(k),
};
const matchRecovery = new MatchRecoveryStore(recoveryDisk);
/** A resumed match that keeps taking the game down is let go (RecoveryGuard); it has held once this runs out (s). */
const recoveryGuard = new RecoveryGuard(recoveryDisk);
let recoveringT = 0;
let ongoing: { session: MatchSession; request: MatchRequest; tally: Tally; recordPlayed: number; progressXp: number; context: string } | null = null;
let recoveryT = 0;

function clearMatchRecovery(): void { ongoing = null; matchRecovery.clear(); }

/**
 * When the match's own update last threw (frame): its state may be half a step, so no checkpoint is written over the
 * last good one for a while after (a reload must not bring the broken step back).
 */
let simFaultAt = -Infinity;

function checkpointMatch(force = false): void {
  const o = ongoing;
  if (!o || session !== o.session || o.session.driver) return;
  if (performance.now() - simFaultAt < FRAME_ERROR_WINDOW_MS) return;
  if (save.record.played !== o.recordPlayed || save.progress.xp !== o.progressXp) { clearMatchRecovery(); return; }
  if (!force && recoveryT < RECOVERY_INTERVAL_S) return;
  recoveryT = 0;
  try {
    const runtime = o.session.checkpoint();
    if (!runtime) return;
    matchRecovery.write({ version: 1, savedAt: new Date().toISOString(), recordPlayed: o.recordPlayed, progressXp: o.progressXp,
      context: o.context, route: recoveryRoute(o.request), request: recoveryRequest(o.request), options: o.session.opt, runtime, tally: { ...o.tally } });
  } catch { /* Recovery storage is optional; a quota or unavailable store must never freeze a match. */ }
}

/** The Android app: a burst of saves (full time banks several) goes into its file once. */
let keepTimer: ReturnType<typeof setTimeout> | undefined;
function keepSoon(): void {
  clearTimeout(keepTimer);
  keepTimer = setTimeout(keepSafe, 400);
}

/** The save as persist last wrote it: a moment of risk (saveBeforeRisk) writes it again only if it changed since. */
const saveWatch = new SaveWatch(() => JSON.stringify(save));

function persist(): boolean {
  const stored = writeSave(save);
  saveWatch.written();
  if (ongoing && (save.record.played !== ongoing.recordPlayed || save.progress.xp !== ongoing.progressXp)) clearMatchRecovery();
  // (Game Center, in the app: anything a save moved goes up once the burst settles. A no-op elsewhere.)
  queueGameCenterSync(save);
  if (APP) keepSoon();
  return stored;
}

/**
 * Before anything that may end the visit (an ad, the page hidden or closing, a lost graphics context, a run of bad
 * frames, RELOAD): the match in progress is checkpointed (`?quick=1` and the next visit resume it) and the save is
 * written if anything in it is not on disk yet (an unchanged one is not stamped and pushed to the cloud for nothing).
 */
function saveBeforeRisk(): void {
  try {
    checkpointMatch(true);
  } catch (e) {
    errorLog.report('checkpoint before risk', e);
  }
  try {
    if (saveWatch.changed()) persist();
  } catch (e) {
    errorLog.report('save before risk', e);
  }
  // (The Android app: and into the app's own file, on the disk before this returns.)
  if (APP) keepSafe();
}

// Every ad, an interstitial or a rewarded one, from any screen: the save and the match are on disk before it asks.
saveBeforeAds(ads, ['midgame', 'rewarded'], saveBeforeRisk, errorLog);

// Store purchases (platform/iap.ts) pay out into the one save and store it before the store is told it arrived.
// NO ADS switches the interstitials off (rewarded ads stay: they are the player's choice). Both read the live save.
ads.adFree = () => adFree(save);
// (Android: and on the disk before Google is told, so a purchase is never finished with nothing to show for it.)
iap.bind({
  save,
  persist: () => {
    const stored = persist();
    if (APP) keepSafe();
    return stored;
  },
});
iap.onGrant((g) => {
  // A purchase that completes while the shop is shut (a family approval, one the store re-delivers at launch) still says so.
  if (!shopOpen() && !g.restored) {
    const got = [g.gems ? `+${g.gems.toLocaleString('en-US')} GEMS` : '', g.coins ? `+${g.coins.toLocaleString('en-US')} COINS` : ''].filter(Boolean).join(' AND ');
    menus.toast(`PURCHASE ARRIVED${got ? `: ${got}` : ''}`);
  }
});

/**
 * Replace the running save with another (a file the player imported, or the cloud copy): every module holds
 * the one `save` object, so its contents are swapped in place. Then it is stored, the settings applied, and
 * the menu redrawn if one is up (a match in progress carries on and sees the new save at full time).
 */
function reload(d: SaveData): void {
  saveGeneration++;
  const n = PRESET_CLUBS.length;
  const idx = (i: number, dflt: number) => (Number.isInteger(i) && i >= 0 && i < n ? i : dflt);
  for (const k of Object.keys(save)) delete (save as unknown as Record<string, unknown>)[k];
  Object.assign(save, d);
  save.clubIdx = idx(save.clubIdx, 5);
  save.opponentIdx = idx(save.opponentIdx, save.clubIdx === 6 ? 5 : 6);
  applySettings();
  if (atMenu && !session) {
    closeMeta();
    mainMenu();
  }
}

/** CrazyGames' store has been read this visit (once: what the two copies were worth as the visit began decides). */
let portalAsked = false;
/** CrazyGames' copy of the save, when it is the one to keep and has not been swapped in yet (a match was on). */
let portalSave: SaveData | null = null;

/**
 * CrazyGames: the save also lives in its Data Module, with the player's account, on any device. Run once its SDK is
 * up: at boot, or later in the visit when the SDK was slow (boot waits for it only so long). The copy with more
 * progress is kept, measured against this browser's as the visit began (core/save.ts adoptPortalStore): the
 * browser's is written to the store and mirrored there from now on, or CrazyGames' is swapped in (settlePortalSave).
 */
function adoptPortalSave(): void {
  if (portalAsked) return;
  const store = ads.portalStore();
  if (!store) return;
  portalAsked = true;
  portalSave = adoptPortalStore(store, save, saveAtLoad, ads.portalUser());
  settlePortalSave();
}

/**
 * A guest signed in to CrazyGames mid-visit (platform/ads.ts onAuth): the save is settled again, for the account
 * now playing. Its own copy comes in if it has one (at the next safe point, never mid-match, and nothing the guest's
 * save does meanwhile is written over it); if it has none, the guest's progress goes into the account with him.
 */
function portalAuthChanged(uid: string): void {
  if (!portalAsked) return;
  const store = ads.portalStore();
  if (!store) return;
  settlePortalSave();
  // (A copy still waiting to come in, a match is on, is what this browser holds now: it is the one measured, and if
  // it is the one to keep it still waits, with the outgoing save's writes held.)
  const waiting = portalSave;
  const theirs = adoptPortalStore(store, waiting ?? save, undefined, uid);
  portalSave = theirs ?? waiting;
  if (!theirs && waiting) holdPortalWrites();
  settlePortalSave();
}

/**
 * CrazyGames' copy comes in, through the same door a cloud save or an imported file uses (reload), if one is
 * waiting and no match or drill is on: never mid-match. Until then nothing the outgoing save does is stored
 * (core/save.ts holds its writes). The hub and every kick-off ask first. True when it was swapped in.
 */
function settlePortalSave(): boolean {
  const theirs = portalSave;
  if (!theirs || session) return false;
  portalSave = null;
  portalSaveSwapped();
  reload(theirs);
  // (Arrived after the game was already on screen, a slow SDK: what changed under the player is said once.)
  if (gameEntered) menus.toast('YOUR SAVED PROGRESS IS LOADED');
  return true;
}

/** The game has been entered (the hub, a drill or a restored match is on screen): boot is over. */
let gameEntered = false;

/**
 * A match is over, or was walked off, and hands back to where it came from (the career road, the moments list),
 * unless CrazyGames' copy of the save is waiting to come in. Then it is the hub, where it does: those screens would
 * only show, and take changes to, a save that is about to be replaced.
 */
function handBack(go: () => void): void {
  if (portalSave && !session) mainMenu();
  else go();
}

/** The match camera distance from Settings (older saves: normal). */
function camZoom(): CamZoom {
  return save.settings.camZoom ?? 'normal';
}

/**
 * TRY TODAY (meta/comeback.ts): the look worn free in the match being set up (a ball, a trail, a goal explosion or a
 * celebration the player does not own). Set by startMatch for the session it builds, and cleared at once after.
 */
let trial: ShopItem | null = null;

/** A SHOP category's look to play with: the chosen one while it is yours (earned by level or bought), else none (the default). */
function equipped(cat: ShopCat): string | undefined {
  if (trial && trial.cat === cat) return trial.id;
  const id = equippedId(save, cat);
  return id === DEFAULT_ID[cat] ? undefined : id;
}

/** The ball look to play with: the chosen one if this level has earned it or it was bought, else the classic ball. */
function equippedSkin(): string | undefined {
  return equipped('ball');
}

/** The goal celebration to play: the chosen one if this level has earned it or it was bought, else the classic one. */
function equippedCelebration(): string | undefined {
  return equipped('celebration');
}

/** Live camera-distance change (Settings opened from the pause menu). Optional: older sessions lack it. */

function applyCamZoom(s: MatchSession | null): void {
  (s as { setCamZoom?: (z: CamZoom) => void } | null)?.setCamZoom?.(camZoom());
}

/** The PITCH TRAINER setting as last applied (applyControls: null before the first match). */
let trainerWas: boolean | null = null;

/**
 * Settings > Controls onto a match: pass assistance (ground / through), auto switch, switch move assist and
 * timed finishing. The sim reads them every tick, so a change from the pause menu applies at once.
 */
function applyControls(m: Match, c: ControlSettings = controlsOf(save.settings)): void {
  // (PITCH TRAINER switched back on: the cards he had outgrown come back in full.)
  if (trainerWas === false && c.trainer) Trainer.resetLearned();
  trainerWas = c.trainer;
  m.groundAssist = c.groundAssist;
  m.throughAssist = c.throughAssist;
  m.autoSwitch = c.autoSwitch;
  m.moveAssist = c.moveAssist;
  m.timedFinish = c.timedFinish;
  m.trainer = c.trainer;
  m.quickPass = c.quickPass;
}

/**
 * Per-frame control feedback for the match UI: the touch PASS / THROUGH buttons fill up while the pass is
 * charged (PASS: the sim's passCharge, 0..1 while held with the ball; THROUGH: its hold time against the
 * 0.8 s full-power lob), and the HUD drops a set-piece hint the moment an action button is pressed.
 */
function syncControlsUi(s: MatchSession | null): void {
  if (!s) return;
  const m = s.match;
  if (s.touch) {
    const pass = typeof m.passCharge === 'number' ? m.passCharge : -1;
    const lofting = m.passMode === 'through' || m.passMode === 'lob' || m.phase === 'restart';
    const through = lofting && m.throughCharge > 0 ? Math.min(1, m.throughCharge / 0.8) : -1;
    s.touch.setCharge(pass, through);
  }
  if (s.hud && !s.paused) {
    const c = input.read();
    s.hud.buttons(c.pass || c.shoot || c.through);
  }
  // Blitz: the HUD slot (and the touch ⚡ button) follow the power-up the human side holds.
  const hs = m.cfg.humanSide;
  if (s.hud && (hs === 0 || hs === 1) && m.cfg.mode === 'blitz') {
    const held = m.heldPower?.[hs] ?? null;
    s.hud.setHeldPower(held);
    s.hud.setPowerDevice(input.lastDevice);
    s.touch?.setPowerHeld(held);
  }
}

/** What the human side did this match, counted from events: headers, goals from outside the box, tackles won, skill moves, pickups. */
interface Tally {
  headers: number;
  longGoals: number;
  tacklesWon: number;
  skills: number;
  powerups: number;
  /** SKILL GOALs (sim/skills.ts 'skillGoal'): bonus XP and coins, a line on the full-time screen. */
  skillGoals: number;
  /** For the feats (meta/feats.ts): the most goals behind at any time, and whether the last goal is a final-minute winner. */
  behind: number;
  lastGasp: boolean;
  lastShot: { player: number; kind: KickKind; x: number; z: number; at: number } | null;
}

const newTally = (): Tally => ({ headers: 0, longGoals: 0, tacklesWon: 0, skills: 0, powerups: 0, skillGoals: 0, behind: 0, lastGasp: false, lastShot: null });

/** Match seconds over both halves. */
const matchAt = (m: Match) => (m.half - 1) * m.cfg.halfLength + m.clock;

function track(t: Tally, e: MatchEvent, m: Match, hs: Side): void {
  switch (e.type) {
    case 'kick':
      if (e.kind === 'shot' || e.kind === 'header') t.lastShot = { player: e.player ?? m.ball.lastTouch, kind: e.kind, x: e.x, z: e.z, at: matchAt(m) };
      break;
    case 'goal': {
      t.behind = Math.max(t.behind, m.score[hs === 0 ? 1 : 0] - m.score[hs]);
      t.lastGasp = e.side === hs && lastGaspOf(m, hs) === 'winner';
      if (e.side !== hs || e.own) break;
      const ls = t.lastShot;
      if (!ls || ls.player !== e.scorer || matchAt(m) - ls.at > 6) break;
      if (ls.kind === 'header') t.headers++;
      else if (HALF_L - m.attackDir(hs) * ls.x > BOX_DEPTH + 0.5 || Math.abs(ls.z) > BOX_W / 2 + 0.5) t.longGoals++;
      break;
    }
    case 'tackle':
      if (e.won && m.players[e.by]?.side === hs) t.tacklesWon++;
      break;
    case 'skill':
      if (m.players[e.player]?.side === hs) t.skills++;
      break;
    case 'beat':
      if (m.players[e.by]?.side === hs) t.skills++;
      break;
    case 'powerupTaken':
      if (e.side === hs) t.powerups++;
      break;
    case 'skillGoal':
      if (e.side === hs) t.skillGoals++;
      break;
    default:
      break;
  }
}

/** The daily challenges a match moves on as it is played (the rest are settled at full time: a win, the man of the match). */
const LIVE_KINDS: ReadonlySet<ChallengeKind> = new Set(['goals', 'goalsOne', 'headers', 'passes', 'longGoals', 'tackles', 'skills', 'powerups']);
/** Which live goals a daily challenge's kind leans the offers towards. */
const TILT: { readonly [k in ChallengeKind]?: readonly BountyKind[] } = {
  goals: ['score'], goalsOne: ['score'], headers: ['score'], longGoals: ['score', 'onTarget'], passes: ['passShot', 'oneTouch'],
  assists: ['passShot'], tackles: ['winBack'], skills: ['skill'], cleanWins: ['hold'], wins: ['hold'], hardWins: ['hold'],
};

const blitzOf = (req: MatchRequest): boolean => req.mode === 'blitz';

/**
 * Today's challenges as this match moves them (game/funLayer.ts DailyLive): what's stored, plus what the match has
 * counted so far (the same counts full time uses: save.ts challengeCounts), for the kinds that move during play.
 */
function liveDaily(t: Tally, hs: Side, blitz: boolean, difficulty: number): { list: (m: Match) => DailyLive[]; tilt: BountyKind[] } {
  const d = dailyFor(save.progress, localDay());
  const cs = dailyChallenges(d.day);
  const tilt = cs.filter((_, i) => !d.claimed[i]).flatMap((c) => TILT[c.kind] ?? []);
  const list = (m: Match): DailyLive[] => {
    const counts = challengeCounts({
      won: false, drawn: false, goals: m.score[hs], conceded: 0, assists: 0, tacklesWon: t.tacklesWon, passes: m.stats.passes[hs],
      skills: t.skills, headers: t.headers, longGoals: t.longGoals, powerups: t.powerups, motm: false, blitz, difficulty,
    });
    return cs.map((c, i) => {
      const now = LIVE_KINDS.has(c.kind) ? counts[c.kind] : 0;
      const have = c.kind === 'goalsOne' ? Math.max(d.progress[i], now) : d.progress[i] + now;
      return { text: c.text, have: Math.min(c.goal, have), goal: c.goal, coins: c.coins, claimed: d.claimed[i] };
    });
  };
  return { list, tilt };
}

function applySettings(): void {
  const s = save.settings;
  sfx.sfxOn = s.sfx;
  sfx.crowdOn = s.crowd;
  sfx.setMusic(s.music);
  if (s.music && !session) sfx.startMusic();
  world.setQuality(s.quality);
  // Key bindings, the touch stick style and the colour-blind aid (Settings), live in a match too.
  setBindings(s.keys, s.pad);
  TouchControls.stickMode = s.stick === 'fixed' ? 'fixed' : 'floating';
  menus.stick = TouchControls.stickMode;
  // AUTO SPRINT (the touch stick) and VIBRATION (haptics), Settings > Controls.
  TouchControls.autoSprint = controlsOf(s).autoSprint;
  setHapticsLevel(controlsOf(s).vibration);
  document.body.classList.toggle('cb', !!s.colorblind);
  // Menu and HUD text size (Settings > TEXT SIZE): never the touch controls, the pitch or the camera.
  applyTextSize(s.textSize);
  if (session) {
    // (Not online: each side's controls there were agreed before the kick-off, and a change on one machine
    // only would split the two games apart.)
    if (!session.driver) applyControls(session.match, basicsNow ? CONTROL_DEFAULTS : controlsOf(save.settings));
    if (basicsNow) session.match.trainer = true;
    session.hud?.setCommentary(s.commentary);
    session.hud?.setColorblind(!!s.colorblind);
    session.touch?.setStickMode(TouchControls.stickMode);
    applyCamZoom(session);
    (session as { setBallSkin?: (id?: string) => void }).setBallSkin?.(equippedSkin());
    (session as { setCelebration?: (id?: string) => void }).setCelebration?.(equippedCelebration());
    session.setQuickSubs(s.quickSubs !== false);
    session.setSideShows(s.sideShows !== false);
  }
  persist();
}

/** World point -> viewport CSS px through the match camera (the HUD keeps its captions off the ball). */
const projV = new Vector3();
/** The canvas box, read once a frame (and on resize): the HUD projects dozens of points a frame. */
let canvasRect = canvas.getBoundingClientRect();
const project: Projector = (x, y, z) => {
  projV.set(x, y + PITCH_Y, z).project(world.camera);
  if (!Number.isFinite(projV.x) || projV.z > 1) return null;
  const r = canvasRect;
  return { x: r.left + ((projV.x + 1) / 2) * r.width, y: r.top + ((1 - projV.y) / 2) * r.height };
};

function startDemo(): void {
  demo?.dispose();
  const a = Math.floor(Math.random() * PRESET_CLUBS.length);
  let b = Math.floor(Math.random() * PRESET_CLUBS.length);
  if (b === a) b = (a + 3) % PRESET_CLUBS.length;
  const home = makeTeam(PRESET_CLUBS[a]);
  const away = makeTeam(PRESET_CLUBS[b]);
  demo = new MatchSession(world, input, {
    home, away, halfLength: 600, difficulty: 3, humanSide: -1, seed: Math.floor(Math.random() * 1e9),
    kits: [home.kit, resolveKitClash(home.kit, away.kit)], attendance: 0.8, demo: true, timeOfDay: 'day',
    camZoom: camZoom(),
  });
  // Nobody plays the menu demo: it stays on the default controls whatever the player picked.
  applyControls(demo.match, CONTROL_DEFAULTS);
}

const app: AppContext = {
  save,
  menus,
  persist,
  startMatch: (req) => void startMatch(req),
  mainMenu: () => mainMenu(),
};

/**
 * COMING BACK (ui/comeback.ts; rules in meta/comeback.ts and meta/clubIncome.ts): the welcome week, WELCOME BACK, the
 * play streak, TRY TODAY, CLUB INCOME and the MATCH OF THE DAY. One object draws them for the menus and settles them.
 */
const comeback = comebackUi(app, {
  started: () => played() > 0 || onboarding().firstGoal,
  momentsOpen: () => featureOpen(onboarding(), 'moments'),
  gate: (go) => online(go)(),
});
menus.comeback = comeback;

/**
 * Today's gift if not yet claimed: the 7-day login calendar (meta/loops.ts CALENDAR: 100 coins on day 1, +50 a day
 * up to day 7, gems on days 3 and 7, a Scout Token on day 5, then round again). It counts the days the gift was
 * claimed, not days in a row: missing a day never costs the player their place (rewarding a return, never punishing
 * an absence: docs/ECONOMY.md).
 */
/** REMINDERS on (the phone asks its own question then) or off, kept in the save (meta/reminders.ts). */
async function chooseReminders(on: boolean): Promise<boolean> {
  const ok = on && (await allowReminders());
  save.settings.reminders = ok;
  persist();
  if (!ok) void clearReminders();
  return ok;
}
if (APP) menus.onReminders = chooseReminders;
function offerReminder(): void {
  menus.reminderOffer({ yes: () => chooseReminders(true), no: () => void chooseReminders(false), done: () => mainMenu() });
}

function giftToday(): { amount: number; streak: number; gems: number; tokens: number } | null {
  const c = calendarToday(save, localDay());
  return c ? { amount: c.reward.coins, streak: c.step, gems: c.reward.gems, tokens: c.reward.tokens } : null;
}

function mainInfo(): MainInfo {
  const info: MainInfo = modeInfo();
  const q = PRESET_CLUBS[save.clubIdx];
  // The campaign (core/onboarding.ts): the big tile is the next basics drill, then the first match, then PLAY NOW.
  const hero = heroOf(onboarding(), played());
  if (hero.kind === 'basics') {
    info.hero = { title: 'LEARN THE BASICS', kind: 'basics' };
    info.playNow = `STEP ${hero.step + 1} OF ${BASICS_STEPS} ${SEP_MARK} ${BASICS[hero.step]?.title ?? ''}`;
  } else if (q) {
    const p = playNowPlan();
    if (hero.kind === 'first') info.hero = { title: 'FIRST MATCH', kind: 'first' };
    info.playNow = `${p.club?.short ?? q.short} v ${PRESET_CLUBS[p.rival].short} ${SEP_MARK} ${DIFFICULTIES[p.difficulty]}`;
  }
  const user = cloudUser();
  // (An account the game made by itself, Game Center or this device, has no name to show: the button reads ACCOUNT.)
  if (user && !user.auto) info.account = user.name;
  // The hub (ui/hubInfo.ts): your captain in your club's kit, ROAD TO GLORY's next fixture, the transfer news.
  let career: ReturnType<typeof careerOf> = null;
  try {
    career = careerOf(save);
    info.road = roadCard(career);
    info.transfers = transfersNews(career);
  } catch {
    // A damaged career blob must never break the menu.
    career = null;
    info.road = { kind: 'create' };
  }
  try {
    info.captain = captainCard(save, career);
  } catch {
    info.captain = undefined;
  }
  try {
    // The SEASON tile: tier of 30, rewards waiting (badges too), and the Club Pass where this build sells it.
    // (The 30-day pass season opens, or rolls once its days are up, on the way into the hub.)
    if (tickPassSeason(save)) persist();
    info.season = seasonCard(save, iap.storefront);
  } catch {
    // (Retention bookkeeping never breaks the menu.)
  }
  // REMOVE ADS in the top bar: the app, until NO ADS is bought (the store's price, else the catalogue's).
  if (iap.storefront && !adFree(save)) {
    const noAds = iap.shelf().find((x) => x.id === PRODUCT_NOADS);
    if (noAds) info.noAds = { price: noAds.price };
  }
  const gift = giftToday();
  if (gift) info.gift = gift;
  // Tomorrow's gift once today's is claimed: the reason to come back, said plainly (no timer, no penalty).
  else if (save.gift) info.tomorrow = calendarNext(save).reward;
  try {
    // Gems (economy v3): any season tier's gems still owed are paid here, then the balance beside the coins. (The
    // career's gems are paid on the road itself, where it says so: ui/career.ts.)
    const newSignature = syncSignatureEntitlements(save);
    const gemsPaid = syncSeasonGems(save);
    if (gemsPaid > 0 || newSignature.length) persist();
    info.gems = gems(save);
    // This week's objectives, under today's challenges.
    const wk = weeklyFor(save, localDay());
    info.weekly = { list: weeklyObjectives(wk.week), progress: wk.progress, claimed: wk.claimed, gems: GEM_REWARDS.weekly };
  } catch {
    // (Retention bookkeeping never breaks the menu.)
  }
  // Progression: the level badge and today's challenges (rolled over to a new day here, and saved if so).
  const p = save.progress;
  const lv = levelOf(p.xp);
  info.level = { level: lv.level, title: wornTitle(save) ?? levelTitle(lv.level), into: lv.into, need: lv.need };
  info.unlock = nextUnlock(save.progress.xp, shopOf(save).owned);
  // NEXT GOAL under the hero (meta/goal.ts): the one thing to go for now in ROAD TO GLORY.
  const goal = goalOf(career, save.coins, info.unlock);
  if (goal) info.goal = goal;
  try {
    // The count on the SHOP tile: affordable things not seen yet, and the free daily pack.
    info.shopNew = newInShop(save, localDay());
  } catch {
    // (The shop's bookkeeping never breaks the menu.)
  }
  const dayBefore = p.daily.day;
  const daily = dailyFor(p, localDay());
  if (daily.day !== dayBefore) persist();
  info.daily = { list: dailyChallenges(daily.day), progress: daily.progress, claimed: daily.claimed, fresh: daily.fresh };
  info.streak = p.streak;
  return info;
}

/** What EVENTS shows (and the hub's locks): MOMENTS' stars, the Club Run's best, the modes still locked. */
function modeInfo(): Pick<MainInfo, 'moments' | 'run' | 'locked'> {
  const info: Pick<MainInfo, 'moments' | 'run' | 'locked'> = {};
  info.locked = LOCKED_FEATURES.filter((f) => !featureOpen(onboarding(), f));
  try {
    info.run = runTileText(save);
  } catch {
    info.run = save.run?.best ? `BEST: ROUND ${save.run.best}` : 'ONE MORE RUN';
  }
  const moStars = momentStarsTotal(save);
  info.moments = moStars ? `SHORT CHALLENGES ${SEP_MARK} ★ ${moStars}` : 'SHORT CHALLENGES';
  return info;
}

/** The save's campaign state (always whole once loaded: core/save.ts). */
function onboarding(): NonNullable<typeof save.onboarding> {
  save.onboarding ??= { basics: played() > 0 ? BASICS_STEPS : 0, firstGoal: played() > 0, unlockSeen: played() > 0 };
  return save.onboarding;
}

/**
 * One interruption a visit to the main menu, as on the road's hub (meta/hubVisit.ts): the modes opening, the welcome offer
 * and the gift that opens by itself never come one after the other. A visit lasts until the next match.
 */
const menuVisit = new HubVisit();

/** What the daily gift just brought into the SHOP's reach (said once, back on the menu). */
let giftReach: ShopItem | null = null;

const FEATURE_NAMES: Record<LockedFeature, string> = { career: 'ROAD TO GLORY', moments: 'MOMENTS', run: 'CLUB RUN', blitz: 'BLITZ' };

/**
 * The online rule (platform/online.ts; the app and the plain web game): what is progression needs a connection and a
 * signed-in account. Connected, `go` runs at once; otherwise CONNECT TO PLAY opens (RETRY signs in again) and `go`
 * runs as soon as the game is connected. QUICK MATCH, the first match and the basics never come through here.
 */
function online(go: () => void): () => void {
  return () => {
    if (gateNow() === 'open') go();
    else connectPanel(go);
  };
}

function connectPanel(go: () => void): void {
  openConnect({
    done: go,
    gate: gateNow,
    why: gateWhy,
    // (The sign-in code talks to the backend: the literal check keeps it out of the portal builds altogether.)
    // (The phone apps: a connection first, and with accounts not required that is all it takes.)
    retry: () => (!import.meta.env.VITE_PORTAL || import.meta.env.VITE_PORTAL === 'none'
      ? checkNet(true).then((up) => up && (!accountsRequired() || import('./platform/signin').then((m) => m.connect(true), () => false)))
      : Promise.resolve(false)),
  });
}

// Connected or dropped while the hub is up: its tiles change with it.
onGateChange(() => {
  if (atMenu && !session && !connectOpen() && document.querySelector('.hub-screen')) mainMenu();
});

function mainMenu(): void {
  // (Whatever way led here, no match is left running underneath with its result never counted.)
  if (session) endMatch();
  atMenu = true;
  // (The phone apps are played online: is there still a connection? The tiles change if not: onGateChange above.)
  if (APP) void checkNet();
  // (CrazyGames' copy of the save was waiting for a match to end: it comes in now, and the hub is drawn with it.)
  if (settlePortalSave()) return;
  basicsNow = false;
  Trainer.lesson = null;
  if (!demo) startDemo();
  if (save.settings.music) sfx.startMusic();
  // The first goal opened the locked modes: say so once, over the menu.
  const ob = onboarding();
  if (ob.firstGoal && !ob.unlockSeen && menuVisit.take()) {
    ob.unlockSeen = true;
    persist();
    menus.unlocked(() => mainMenu());
    return;
  }
  // The welcome offer, once ever, after the first win, where a store sells it (the app): the Starter Pack, told
  // plainly. Never shown twice and never on a timer.
  const starter = iap.available && !iap.owns(PRODUCT_STARTER) && !iapOf(save).welcome && save.record.won >= 1
    ? iap.products().find((x) => x.id === PRODUCT_STARTER) : undefined;
  if (starter && menuVisit.take()) {
    iapOf(save).welcome = true;
    persist();
    const worth = starter.coins + (shopItem('ball', 'gold')?.price ?? 0);
    menus.welcomeOffer({ price: starter.price, coins: starter.coins, worth, gems: starter.gems }, {
      // (The STORE's OFFERS section, where the pack is.)
      see: () => openShop(app, { tab: 'coins', section: 'offers' }),
      later: () => mainMenu(),
    });
    return;
  }
  // Achievements earned since the last visit pay their gems here, once each (meta/gemSources.ts), and say so below.
  let achPaid: ReturnType<typeof syncAchievementGems> = [];
  try {
    achPaid = syncAchievementGems(save);
    if (achPaid.length) persist();
  } catch {
    achPaid = [];
  }
  // COMING BACK (ui/comeback.ts): the welcome week's reward for a gift just claimed, the ticket office banked, and
  // WELCOME BACK due or not (a later day than the first, the gift unclaimed, once a day: never over a match, the
  // drills or the first match, which never come through here with the campaign still leading).
  let welcomeBack = false;
  try {
    welcomeBack = comeback.hubOpening(menuVisit.free);
    if (welcomeBack) menuVisit.take();
  } catch {
    // (Retention bookkeeping never breaks the menu.)
  }
  const info = mainInfo();
  const backup = (): void => menus.backup(save, { onImport: reload, back: () => settings() });
  // (No BACKUP inside the iPhone / iPad app: its export is a browser download, and iOS backs the app up itself. None
  // on a portal either: CrazyGames keeps the save with the player's account, and no file may leave the game there.)
  // REMOVE ADS, first in Settings where this build sells it (the app): bought, it reads NO ADS: ON.
  const settings = (): void => menus.settings(save, applySettings, mainMenu, 'general', {
    backup: PORTAL || inNativeApp() ? undefined : backup,
    removeAds: iap.storefront ? { price: info.noAds?.price ?? '', owned: adFree(save), buy: buyNoAds } : undefined,
    account: cloudAvailable() ? () => openAccount({ save, persist, reload }, settings) : undefined,
    invite: !PORTAL ? () => openAccount({ save, persist, reload }, settings, 'friend') : undefined,
    about: () => menus.developerAbout(settings),
  });
  menus.main(save, {
    playNow: () => withNet(playNow),
    account: cloudAvailable() ? () => openAccount({ save, persist, reload }, mainMenu) : undefined,
    invite: !PORTAL ? () => openAccount({ save, persist, reload }, mainMenu, 'friend') : undefined,
    gift: () => {
      const g = giftToday();
      if (!g) return mainMenu();
      const sameSave = rewardSaveGuard();
      const giftDay = localDay();
      let giftDoubled = false;
      menus.gift(g.amount, g.streak, ads.rewardedAvailable, {
        claim: async (double) => {
          if (!sameSave()) return false;
          // 2X: only an ad that played through doubles it. One that did not claims NOTHING: the gift is still there
          // to take as it is, or to try the ad for again (the screen says so).
          if (double && !(await ads.rewarded())) return false;
          if (!sameSave()) return false;
          const before = save.coins;
          if (!claimCalendar(save, giftDay, g.streak, double)) return false;
          persist();
          giftDoubled = double;
          giftReach = inReach(save, before, save.coins);
          return true;
        },
        // (An ad blocker: the 2X offer shows switched off and says so.)
        adNote: () => (ads.adBlocked ? ADBLOCKER_NOTE : ''),
        back: () => {
          // The apps, once: a reminder when tomorrow's is ready? (Never on a gift left unclaimed.)
          if (APP && !giftToday() && offerReminders(save, giftDay)) return offerReminder();
          mainMenu();
          // The ad doubled it: say what it added. Else, the gift put something in the SHOP within reach: say so once.
          if (giftDoubled) menus.toast(`GIFT DOUBLED: +${(g.amount * 2).toLocaleString('en-US')} COINS`);
          else if (giftReach) menus.toast(`NOW IN REACH IN THE SHOP: ${giftReach.name.toUpperCase()} ${CAT_LABEL[giftReach.cat].toUpperCase()}`);
          giftReach = null;
        },
      }, CALENDAR);
    },
    quick: () => withNet(() => quickMatch()),
    events: online(() => eventsMenu()),
    locked: (f) => menus.toast(`SCORE YOUR FIRST GOAL TO UNLOCK ${FEATURE_NAMES[f]}`),
    unlocks: () => {
      const ladder = (): void => menus.unlocks(save, mainMenu, () => openBadges(app, ladder));
      ladder();
    },
    career: online(() => openCareer(app)),
    // NEXT GOAL: straight to where it points (the ground, the market, the unlocks, the club tab or the road).
    goal: (go) => online(() => {
      if (go === 'stadium') openClub(app, { tab: 'stadium' });
      else if (go === 'market') openMarket(app);
      else if (go === 'unlocks') menus.unlocks(save, mainMenu, () => openBadges(app, mainMenu));
      // (The long game's goals: a scout report in MY CLUB > STAFF, a promise to keep on SQUAD, a mentor on TRAIN.)
      else if (go === 'staff' || go === 'squad' || go === 'train') openClub(app, { tab: go });
      else openCareer(app, undefined, go === 'academy' || go === 'board' ? 'club' : undefined);
    })(),
    club: online(() => openClub(app)),
    // TRANSFERS: straight into the market (no club yet: MY CLUB founds one first); its BACK comes home.
    transfers: online(() => openMarket(app)),
    season: online(() => openBadges(app, mainMenu, 'season')),
    shop: online(() => openShop(app)),
    // The coins: the shop's COINS tab where coins can be topped up (the app's store, a portal's free coins).
    coins: online(() => openShop(app, { tab: 'coins', section: 'coins' })),
    // The gems: the STORE's gem packs (the app), the free daily gems, the Scouting Network.
    gems: online(() => openShop(app, { tab: 'coins', section: 'gems' })),
    removeAds: info.noAds
      ? () => void buyNoAds().then((ok) => {
        // (Bought: the hub loses the button, if the player is still on it.)
        if (ok && atMenu && !session && document.querySelector('.hub-screen')) mainMenu();
      })
      : undefined,
    settings,
    howto: () => menus.howTo(mainMenu, input.lastDevice),
  }, info);
  if (achPaid.length) menus.toast(payoutText(achPaid));
  // Not connected (the app and the web game): the tiles that need it say CONNECT TO PLAY.
  markHub(document.querySelector('.hub-screen'), gateNow() !== 'open');
  // WELCOME BACK: the gift sheet opens by itself (the hub's own GIFT button, so it is the one sheet and one CLAIM).
  comeback.hubOpened(welcomeBack);
}

/**
 * REMOVE ADS from the hub or Settings (the app): the store's own sheet confirms the purchase. Where the store can't
 * sell it yet (not set up in App Store Connect, offline) it says so and nothing happens: no purchase is ever faked.
 */
async function buyNoAds(): Promise<boolean> {
  if (!iap.canSell(PRODUCT_NOADS)) {
    menus.toast(storeNotReady());
    return false;
  }
  const r = await iap.buy(PRODUCT_NOADS);
  if (r === 'ok') {
    menus.toast('NO ADS IS ON. THANK YOU!');
    buzz('success');
  }
  else if (r === 'pending') menus.toast('WAITING FOR THE STORE. NO ADS SWITCHES ON WHEN IT CONFIRMS');
  else if (r === 'failed') menus.toast('THAT DID NOT GO THROUGH. TRY AGAIN IN A MOMENT');
  return r === 'ok';
}

/** EVENTS (the hub's third tier): MOMENTS, CLUB RUN, BLITZ and, on the web, ONLINE. Their BACK comes here. */
function eventsMenu(): void {
  menus.events({
    back: () => mainMenu(),
    moments: () => openMoments(app, eventsMenu),
    run: () => openRun(app, eventsMenu),
    blitz: () => quickMatch('blitz'),
    // (The condition written out here, not through a variable: the bundler drops the whole branch, the import
    // with it, only when it can see the literal: see ONLINE below.)
    online: !import.meta.env.VITE_PORTAL || import.meta.env.VITE_PORTAL === 'none'
      ? inNativeApp() ? undefined : () => void import('./ui/online').then((o) => o.openOnline(onlineHost))
      : undefined,
    locked: (f) => menus.toast(`SCORE YOUR FIRST GOAL TO UNLOCK ${FEATURE_NAMES[f]}`),
  }, modeInfo());
}

/*
 * ONLINE ships in the web builds only: the own site and itch (VITE_PORTAL 'none'), and dev (unset). The portal builds
 * (CrazyGames, Poki) leave it out altogether: no tile, and none of its code in the bundle (the main menu's lazy
 * import is dead there once VITE_PORTAL is a literal), so a portal submission makes no WebRTC or STUN request.
 * The iPhone / iPad app wraps the itch build but shows no tile either (inNativeApp): hand-swapped codes with no
 * relay mostly fail on mobile data, and its "this browser" room means nothing in an app.
 */

/**
 * ONLINE (src/ui/online.ts, loaded on first use): it builds the match and drives it (lockstep); this puts it on
 * screen and takes it off. No coins, XP or record: an online friendly doesn't touch the save.
 */
const onlineHost: OnlineHost = {
  save,
  input,
  closeMenus: () => {
    atMenu = false;
    menus.close();
  },
  mainMenu: () => mainMenu(),
  play: (opt: SessionOptions) => {
    atMenu = false;
    menus.close();
    sfx.stopMusic();
    demo?.dispose();
    demo = null;
    endMatch();
    // (No basics lesson in an online match; the trainer's cards follow Settings as ever.)
    basicsNow = false;
    Trainer.lesson = null;
    Trainer.taught = basicsDone(onboarding());
    const s = new MatchSession(world, input, {
      ...opt, ballSkin: equippedSkin(), celebration: equippedCelebration(), goalFx: equipped('goalfx'), trail: equipped('trail'), colorblind: !!save.settings.colorblind,
      goalSong: equippedSlots(save, 'decor').song,
    });
    session = s;
    s.hud?.setCommentary(save.settings.commentary);
    s.hud?.setColorblind(!!save.settings.colorblind);
    s.hud?.setProjector(project);
    s.touch?.setStickMode(TouchControls.stickMode);
    const blitz = opt.mode === 'blitz';
    s.hud?.setBlitz(blitz);
    s.touch?.setBlitz(blitz);
    // (The same rule as any match: started once a ball is playable, taken back at a goal. See payPlay.)
    owePlay();
    window.addEventListener('keydown', pauseKey);
    return s;
  },
  end: () => {
    // (endMatch takes "gameplay started" back, if it is out.)
    endMatch();
  },
};

/** The preset club whose squad rating is closest to `mine`'s (a fair game): a tie goes to the next one along. */
function similarRival(mine: number): number {
  const n = PRESET_CLUBS.length;
  const r0 = presetRating(mine);
  let best = (mine + 1) % n;
  let gap = Infinity;
  for (let k = 1; k < n; k++) {
    const i = (mine + k) % n;
    const g = Math.abs(presetRating(i) - r0);
    if (g < gap) {
      gap = g;
      best = i;
    }
  }
  return best;
}

/**
 * MY CLUB (meta/career.ts), once founded: PLAY NOW kicks off with it, so every signing (the SHOP's scout packs,
 * the transfer market) and every training session plays. Null until a club exists (the blob isn't touched).
 */
function myClub(): ClubState | null {
  const raw = save.career as { club?: unknown } | null;
  if (!raw || typeof raw !== 'object' || !raw.club) return null;
  try {
    const club = careerState(app).club;
    return club && club.squad.length >= 11 ? club : null;
  } catch {
    return null;
  }
}

/** The preset club rated closest to `rating` (a fair game for MY CLUB). */
function rivalFor(rating: number): number {
  let best = 0;
  let gap = Infinity;
  for (let i = 0; i < PRESET_CLUBS.length; i++) {
    const g = Math.abs(presetRating(i) - rating);
    if (g < gap) {
      gap = g;
      best = i;
    }
  }
  return best;
}

/**
 * What PLAY NOW starts: your club (MY CLUB once you have founded one, else the Quick Match club) against the
 * closest-rated rival, classic rules; a new player gets Normal and 1.5-minute halves, a returning one the
 * difficulty and half length they set in Quick Match.
 */
function playNowPlan(): { home: number; rival: number; difficulty: number; halfMinutes: number; club: ClubState | null } {
  const home = PRESET_CLUBS[save.clubIdx] ? save.clubIdx : 0;
  const fresh = save.record.played === 0;
  const club = myClub();
  const rival = club ? rivalFor(clubRating(club)) : similarRival(home);
  // The very first match is on Easy (with the first-match ease on top: core/dda.ts), and short.
  return { home, rival, difficulty: fresh ? 0 : save.settings.difficulty, halfMinutes: fresh ? 1.5 : save.settings.halfMinutes, club };
}

/** Matches played on this save so far (a moment is not a match). */
const played = (): number => save.record.played;

/**
 * PLAY NOW: straight into a match, no setup screen and no fly-in. Title → PLAY NOW → kick-off is two taps. On a
 * fresh save it is the first match: the session waits for a button at kick-off, the AI eases off and the
 * trainer teaches MOVE and PASS (MatchRequest.firstMatch).
 */
function playNow(): void {
  const hero = heroOf(onboarding(), played());
  if (hero.kind === 'basics') {
    startBasics(hero.step);
    return;
  }
  const p = playNowPlan();
  const home = p.club ? clubTeam(p.club) : makeTeam(PRESET_CLUBS[p.home]);
  const away = makeTeam(PRESET_CLUBS[p.rival]);
  // (MY CLUB's names are its own: the rival's clashing surnames give way, as in a career fixture.)
  if (p.club) dedupeSurnames(home, away);
  startMatch({
    home, away,
    kits: [home.kit, resolveKitClash(home.kit, away.kit)],
    humanSide: 0,
    difficulty: p.difficulty,
    halfMinutes: p.halfMinutes,
    attendance: 0.9,
    stadiumLevel: 5,
    mode: 'classic',
    kind: 'playnow',
    firstMatch: played() === 0,
    skipIntro: true,
    rematch: true,
    reward: (r) => standardReward(r, p.difficulty),
    onDone: () => mainMenu(),
    onQuit: () => mainMenu(),
  });
}

/** Coins-free XP for finishing a basics drill (a taste of the level bar). */
const BASICS_XP = 30;
/** A basics drill is running (the trainer stays on, the prompts show; applySettings keeps it that way). */
let basicsNow = false;

/**
 * LEARN THE BASICS step `step` (meta/moments.ts BASICS): a tiny staged drill on the Moments engine, with the
 * trainer's one-at-a-time prompts. No result screen: a miss restarts it at once (`again`), a completed pass
 * or scoring drill goes to the next step, then the YOU'RE READY card offers the first match.
 */
function startBasics(step: number, again = false): void {
  const b = BASICS[Math.max(0, Math.min(BASICS.length - 1, step))];
  const homeIdx = PRESET_CLUBS[save.clubIdx] ? save.clubIdx : 0;
  const awayIdx = similarRival(homeIdx);
  const home = makeTeam(PRESET_CLUBS[homeIdx]);
  const away = makeTeam(PRESET_CLUBS[awayIdx]);
  const spec = again ? { ...b.spec, brief: `One more go. ${b.spec.brief}` } : b.spec;
  startMatch({
    home, away,
    kits: [home.kit, resolveKitClash(home.kit, away.kit)],
    humanSide: 0,
    difficulty: 0,
    // Never reached: the drill ends itself.
    halfMinutes: 10,
    attendance: 0.6,
    stadiumLevel: 4,
    mode: 'classic',
    kind: 'basics',
    basicsStep: step,
    scenario: spec,
    skipIntro: true,
    // The AI barely competes: this is a lesson, not a test.
    assist: 0.8,
    quitNote: 'You can pick the basics up again from the menu.',
    reward: () => ({ coins: 0, label: 'BASICS' }),
    onDone: () => mainMenu(),
    onQuit: () => mainMenu(),
  });
}

/** After the basics: the first real match (Easy, short, the first-match ease and kick-off hold). */
function firstMatch(): void {
  playNow();
}

/** Standard coin payout, scaled by difficulty. */
export function standardReward(r: MatchResult, difficulty: number): { coins: number; label: string } {
  const hs: Side = r.humanSide === 1 ? 1 : 0;
  const my = r.score[hs];
  const their = r.score[hs === 0 ? 1 : 0];
  return standardCoinReward(my, their, difficulty);
}

/** Quick Match. `mode` preselects CLASSIC / BLITZ (the BLITZ tile); otherwise the last one played. */
function quickMatch(mode?: MatchMode): void {
  // BACK keeps the options changed here (difficulty, half length, kick-off time, weather, mode): saved now, not only
  // at the next kick-off, so a reload doesn't lose them.
  const back = (): void => {
    persist();
    mainMenu();
  };
  menus.quickMatch(save, back, (h, a, m) => {
    save.clubIdx = h;
    save.opponentIdx = a;
    save.settings.lastMode = m;
    persist();
    const home = makeTeam(PRESET_CLUBS[h]);
    const away = makeTeam(PRESET_CLUBS[a]);
    const difficulty = save.settings.difficulty;
    withNet(() => void startMatch({
      home, away,
      kits: [home.kit, resolveKitClash(home.kit, away.kit)],
      humanSide: 0,
      difficulty,
      halfMinutes: save.settings.halfMinutes,
      attendance: 0.9,
      stadiumLevel: 5,
      mode: m,
      kind: 'quick',
      rematch: true,
      reward: (r) => standardReward(r, difficulty),
      onDone: () => mainMenu(),
      onQuit: () => mainMenu(),
    }));
  }, mode, !featureOpen(onboarding(), 'blitz'));
}

function pickTime(): TimeOfDay {
  const t = save.settings.timeOfDay;
  if (t !== 'random') return t;
  const r = Math.random();
  return r < 0.5 ? 'day' : r < 0.75 ? 'sunset' : 'night';
}

function pickWeather(): WeatherKind {
  const w = save.settings.weather;
  if (w !== 'random') return w;
  const r = Math.random();
  return r < 0.52 ? 'clear' : r < 0.7 ? 'overcast' : r < 0.8 ? 'drizzle' : r < 0.9 ? 'rain' : r < 0.98 ? 'snow' : 'blizzard';
}

function recordResult(r: MatchResult): void {
  const hs: Side = r.humanSide === 1 ? 1 : 0;
  const my = r.score[hs];
  const their = r.score[hs === 0 ? 1 : 0];
  const rec = save.record;
  rec.played++;
  rec.goalsFor += my;
  rec.goalsAgainst += their;
  if (my > their) {
    rec.won++;
    if (my - their >= 3) ads.happyTime();
  } else if (my === their) rec.drawn++;
  else rec.lost++;
}

/**
 * The portals' "gameplay started" for the match on screen (platform/ads.ts playStep): sent once a ball is actually
 * playable, not while the fly-in plays, a brief is read or the first match waits on its kick-off (the sim does not
 * step through any of those). A kick-off and a second half owe it; a goal (its celebration, its replay, until the
 * kick-off is live again), a cut scene (an incident's recap, a substitution, the referee's close-up, a tunnel scene),
 * half time and full time take it back the moment they begin, and owe it again; so do a pause and its resume.
 * `out` and `owed` are never both true, and starts and stops strictly alternate.
 */
const play: PlayState = { out: false, owed: false, liveS: -1 };
/** The sim's phase and its time in it when the debt was taken, or last looked at: it moves only while the sim steps. */
let playMark = '';
const simMark = (s: MatchSession): string => `${s.match.phase}:${s.match.phaseT}`;
function owePlay(): void {
  play.owed = true;
  play.liveS = -1;
  playMark = session ? simMark(session) : '';
}
/** Take "gameplay started" back now, if it is out (a pause, the half-time screen, the result, the end of a match). */
function stopPlay(): void {
  if (play.out) ads.gameplayStop();
  play.out = play.owed = false;
  play.liveS = -1;
}
/** Every frame: stop at a goal or a cut scene; start again once the sim is stepping in a phase the player can play in. */
function payPlay(dt: number): void {
  const s = session;
  if (!s || (!play.owed && !play.out)) return;
  const mark = simMark(s);
  // (A teaching drill holds the sim until the player's first press, and the phase clock stands still in open play:
  // the ball is at his feet waiting for him, which is as playable as it gets. Checked in the browser: without this
  // a first-time visitor's drill never sent "gameplay started" at all.)
  const stepped = mark !== playMark || s.teachingHeld;
  playMark = mark;
  const said = playStep(play, { phase: s.match.phase, scene: s.cutScene, stepped, held: s.paused || menus.open, dt });
  if (said === 'stop') ads.gameplayStop();
  else if (said === 'start') ads.gameplayStart();
}

/** Matches and moments finished this visit (an ad break is only ever between two of them). */
let finishedThisVisit = 0;
/** Results follow the whole scene chain. A fast rematch never cuts that moment short with an automatic ad. */
let resultShownAt = Infinity;

/** Roman numerals for badge tiers (the FT line: "FINISHER II"). */
const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];

/**
 * Mastery and season progress for a finished match or moment: the tier-ups as lines for the full-time screen.
 * The retention modules own the rules (meta/mastery.ts, meta/season.ts); a failure there never breaks full time.
 */
function retention(m: MasteryMatch | null, xp: number): string[] {
  const lines: string[] = [];
  try {
    // (recordMatchMeta creates the badge / season state on a brand-new save; a moment or drill adds no match numbers.)
    const none: MasteryMatch = { goals: 0, assists: 0, passes: 0, tackles: 0, cleanSheet: false, skills: 0, saves: 0 };
    // (The 30-day pass season rolls first if its days are up, so this match counts for the season now open.)
    tickPassSeason(save);
    const { badgeUps, seasonUps, boosted } = recordMatchMeta(save, m ?? none, xp, new Date(), m !== null);
    for (const up of badgeUps) lines.push(`BADGE UP: ${up.track.toUpperCase()} ${ROMAN[up.tier] ?? up.tier}`);
    if (seasonUps.length) lines.push(`SEASON TIER ${seasonUps[seasonUps.length - 1]} REACHED`);
    if (boosted) lines.push('PASS BOOST: DOUBLE PASS XP');
  } catch {
    // Progress bookkeeping must never stop the result screen.
  }
  return lines;
}

/** The session's goal clip, if the browser can record one and a goal was caught (the RENDER side's API). */
function clipOf(s: MatchSession): ClipSource | undefined {
  const api = s as MatchSession & {
    lastClip?: () => { blob: Blob; name: string } | null;
    clipSupported?: () => boolean;
    lastPoster?: () => Blob | null;
  };
  // (No clip to save or share on a portal: both lead out of the game. See menus.clipActions above.)
  if (import.meta.env.VITE_PORTAL === 'crazygames' || import.meta.env.VITE_PORTAL === 'poki' || (import.meta.env.DEV && devPortal())) return undefined;
  if (!api.clipSupported?.()) return undefined;
  return { clip: () => api.lastClip?.() ?? null, poster: () => api.lastPoster?.() ?? null };
}

async function startMatch(req: MatchRequest, recovered?: PendingMatch): Promise<void> {
  // The online rule: only exhibition (QUICK MATCH, the first match, the basics) kicks off without a connection, and in
  // the phone apps nothing does (platform/reach.ts). A match brought back after the app closed is always finished.
  // Reached from a screen that was open when the connection went: back to the hub, and the match starts on RETRY.
  if (!recovered && !canStart(req.kind)) {
    mainMenu();
    connectPanel(() => void startMatch(req));
    return;
  }
  // CrazyGames' copy of the save is waiting to come in (its SDK came up during the last match or drill): it does, on
  // the hub, before anything else kicks off.
  if (portalSave && !session) {
    mainMenu();
    return;
  }
  atMenu = false;
  menuVisit.begin();
  menus.close();
  sfx.stopMusic();
  const basics = req.kind === 'basics';
  // An interstitial only at a natural break before a new kick-off: never the first thing this visit, never in or
  // right after the basics, and not until two whole matches are behind the player (platform/ads.ts breakDue: a
  // REMATCH straight after the first ever match gets none). Never on a menu, never at half time on a portal.
  // (The apps: never here. Google Play allows none between PLAY and the match; theirs is on the way out of full time.)
  if (!APP && breakDue({
    recovered: !!recovered, basics, firstMatch: !!req.firstMatch, finishedThisVisit, sinceResultMs: performance.now() - resultShownAt, played: played(),
  })) {
    await ads.midgame(req.scenario ? 'moment' : 'match');
  }
  if (!recovered) clearMatchRecovery();
  demo?.dispose();
  demo = null;
  const { humanSide } = req;
  // COSMETICS 2.0 (meta/style.ts): your side in its premium kit and player looks (any clash is fixed on the other
  // side), and at home your ground in its stadium style. Looks only: nothing here changes play.
  // TRY TODAY (meta/comeback.ts): today's free look goes on for the first real match of the day. Never the drills, a
  // moment or the very first match; a match brought back after a reload keeps the looks it was saved with.
  const offer = !recovered && !basics && !req.scenario && !req.firstMatch && played() > 0 ? comeback.tryFor() : null;
  // (A look for your own ground waits for a home match.)
  const tried = offer && homeOnly(offer) && humanSide !== 0 ? null : offer;
  trial = tried;
  // (A whole team, a world, a walkout or a song sits in a slot: the match is dressed from the save as if it were owned.)
  const worn = tried ? lent(save, tried) : save;
  const kits = recovered?.options.kits ?? styleMatch(worn, req.kits, [req.home, req.away], humanSide);
  const decor = humanSide === 0 ? decorOf(worn, req.kits[0], req.home.short, req.home.name) : null;
  // CLUB ATMOSPHERE (meta/atmosphere.ts): at a home match, what the stadium style worn and the ground as built are
  // worth: a fuller ground, more chants, matchday income and the mascot's half time show. The meta only: nothing
  // here touches the match itself. (A career match is at home when it brings its ground; the others when you host.)
  let atmo: Atmosphere | null = null;
  try {
    const hosting = humanSide === 0 && !basics && !req.scenario && (req.kind === 'career' ? !!req.ground : !!decor);
    if (hosting) atmo = atmosphereOf(save, req.kind === 'career' ? careerState(app).ground : null);
    if (atmo && atmo.rating <= 0) atmo = null;
  } catch {
    atmo = null;
  }
  // A new player's first three matches are played in daylight and clear weather (no snow on a first kick-off).
  const early = played() < 3;
  // The hidden ease (core/dda.ts): the request's own, else the save's streaks decide. Shown nowhere.
  const assist = req.assist ?? ddaAssist(save.dda ?? { careerLosses: 0, quickLosses: [0, 0, 0, 0] }, played(), req.kind, req.difficulty);
  basicsNow = basics;
  Trainer.lesson = basics ? new Lesson(BASICS[req.basicsStep ?? 0]?.lesson ?? []) : null;
  Trainer.taught = basicsDone(onboarding());
  session = new MatchSession(world, input, {
    home: req.home,
    away: req.away,
    kits,
    halfLength: req.halfMinutes * 60,
    difficulty: DIFF_LEVEL[req.difficulty] ?? 1.8,
    humanSide,
    attendance: atmo ? withCrowd(req.attendance, atmo) : req.attendance,
    seed: Math.floor(Math.random() * 1e9),
    timeOfDay: req.timeOfDay ?? (early || basics ? 'day' : pickTime()),
    weather: req.weather ?? (early || basics ? 'clear' : pickWeather()),
    knockout: req.knockout,
    occasion: req.occasion,
    // Career and the cup stay classic; Quick Match passes the mode the player picked.
    mode: req.mode ?? 'classic',
    // HYPE and the SUPER SHOT (sim/hype.ts): every classic match (Blitz has its power-ups; not a moment or the basics).
    hype: (req.mode ?? 'classic') === 'classic' && !req.scenario && !basics,
    // The AI coach (sim/coach.ts): the other side changes its shape and its press with the scoreline (not a moment or the basics).
    coach: !req.scenario && !basics,
    firstMatch: !!req.firstMatch && played() === 0,
    scenario: req.scenario,
    skipIntro: req.skipIntro,
    stadiumLevel: Math.max(0, Math.min(5, Math.round(req.stadiumLevel ?? 5))),
    ground: req.ground,
    tutorial: !save.seenTutorial && !basics,
    camZoom: camZoom(),
    ballSkin: equippedSkin(),
    celebration: equippedCelebration(),
    goalFx: equipped('goalfx'),
    trail: equipped('trail'),
    // (Home or away, unlike the rest of the stadium style: audio/goalSongs.ts. Not in the drills, a goal every few seconds.)
    goalSong: basics ? undefined : equippedSlots(worn, 'decor').song,
    clubTitle: wornTitleDetails(save) ?? undefined,
    decor,
    colorblind: !!save.settings.colorblind,
    quickSubs: save.settings.quickSubs !== false,
    sideShows: save.settings.sideShows !== false,
    freeTry: tried ? itemName(tried) : undefined,
    assist,
    startScore: req.startScore,
    keeperBoost: req.keeperBoost,
    goldenFirst: req.goldenFirst,
    startPower: req.startPower,
    sideDifficulty: req.sideDifficulty,
    ...(recovered?.options ?? {}),
    ...(recovered ? { skipIntro: true } : {}),
  });
  // (TRY TODAY's look was for this session only: the menus and the next match read the player's own again.)
  trial = null;
  if (recovered) session.restoreCheckpoint(recovered.runtime);
  applyControls(session.match, basics ? CONTROL_DEFAULTS : controlsOf(save.settings));
  // (The session set the ground's crowd; a better atmosphere makes the home crowd sing more often.)
  if (atmo) sfx.setChantRate(chantRate(atmo));
  // The basics prompts live in the trainer: it is on for them whatever Settings says.
  if (basics) session.match.trainer = true;
  session.hud?.setCommentary(save.settings.commentary && !basics);
  session.hud?.setColorblind(!!save.settings.colorblind);
  session.hud?.setProjector(project);
  session.touch?.setStickMode(TouchControls.stickMode);
  const blitz = req.mode === 'blitz';
  session.hud?.setBlitz(blitz);
  session.touch?.setBlitz(blitz);
  if (basics && session.hud) {
    const hud = session.hud;
    const step = (req.basicsStep ?? 0) + 1;
    // No clock to beat and no fail state: the step number where the countdown was, no 5-4-3-2-1, and the
    // moment's verdicts in the drill's own words.
    hud.countdownLabel = `${step}/${BASICS_STEPS}`;
    // (Every man of ours in the drill shows through the score bug, the minimap and the controls: Hud.fadeTeam.)
    hud.fadeTeam = true;
    hud.setMatch(session.match);
    // A miss says why (CrazyGames' review: "One more go" never said what went wrong), in the device's own keys; the
    // banner stays up a little longer to be read.
    const drill = Trainer.lesson;
    hud.retitle = (b) => {
      if (/^\d+$/.test(b.title)) return null;
      // (`drill`: solid from the first frame, never faded in: style.css .hud-banner.drill.)
      if (b.title === 'FAILED') return { ...b, title: 'AGAIN!', sub: lessonFailText(drill?.failReason() ?? 'again', currentDevice(), 'default'), kind: `${b.kind} drill` };
      if (b.title === 'COMPLETE!') return { ...b, title: 'NICE!', sub: step < BASICS_STEPS ? `STEP ${step} OF ${BASICS_STEPS} DONE` : 'BASICS DONE', kind: `${b.kind} drill` };
      return b;
    };
  }
  // Count what the human does (headers, long-range goals, tackles, skills, pickups) for XP and the daily challenges.
  const tally = newTally();
  if (recovered) Object.assign(tally, recovered.tally);
  const hs: Side = humanSide === 1 ? 1 : 0;
  const lesson = Trainer.lesson;
  // LIVE GOALS (game/funLayer.ts): today's challenges, with this match counted in, move on the HUD as they happen
  // (their coins are still paid at full time, below). The bounties lean towards the ones still open.
  const fun = session.fun;
  const dailyLive = fun && !req.scenario && !basics ? liveDaily(tally, hs, blitzOf(req), req.difficulty) : null;
  if (fun && dailyLive) fun.setDaily(dailyLive.list(session.match), dailyLive.tilt);
  if (session.hud) {
    session.hud.onEvent = (e, m) => {
      track(tally, e, m, hs);
      lesson?.event(e, m);
      if (fun && dailyLive) fun.setDaily(dailyLive.list(m));
    };
  }
  const s = session;
  // The HUD's camera button (and V / VIEW) steps the camera: kept, so Settings > CAMERA and the next match agree.
  s.onCamZoom = (z) => {
    save.settings.camZoom = z;
    persist();
  };
  // (Not "gameplay started" yet: the fly-in, a brief or the first-match hold may come first. See payPlay.)
  owePlay();
  // TACTICS & SUBS: BACK returns to the pause (or half-time) screen; RESUME (SECOND HALF) goes straight back to play.
  const tacticsMenu = (back: () => void, resume?: () => void, resumeLabel?: string) =>
    menus.tactics(s.match, humanSide, kits, {
      setMentality: (v) => s.setMentality(humanSide, v),
      substitute: (slot, benchIdx) => s.substitute(humanSide, slot, benchIdx),
      // Match.setFormation is new in the sim; the optional call keeps older builds working (picker is a no-op).
      setFormation: (id) => (s.match as Match & { setFormation?: (side: Side, f: FormationId) => unknown }).setFormation?.(humanSide, id),
      back,
      resume,
      resumeLabel,
    });
  // QUIT at the pause and at half time alike: what walking off costs (a forfeit defeat where the request says so: the
  // career, the cup, a run), then out to where the match came from.
  const quitNote = req.quitNote ?? "This match won't count and you won't earn any coins.";
  const forfeit = !basics && /defeat/i.test(quitNote);
  const quitMatch = (): void => {
    if (forfeit) save.progress.streak = 0;
    const time = world.time;
    menus.close();
    endMatch();
    menuMusic();
    if (forfeit) sceneComing();
    handBack(req.onQuit ?? mainMenu);
    // (The defeat is settled and saved, its screen is up; over it, before a frame is drawn, what the fans made of it.)
    if (forfeit && !session) {
      const me = humanSide === 1 ? req.away : req.home;
      const st = careerState(app);
      const club = req.kind === 'career' && st.club ? st.club : { name: me.name, short: me.short, kit: me.kit, squad: me.players };
      playForfeit(save, club, st.club ? st.ground : undefined, time, () => {}, st.club ? st : null);
    }
  };
  s.onPause = () => {
    // (Paused before play was live, in the fly-in, a replay or a cut scene say: the start is still owed when the match
    // carries on, and the frame loop pays it once play is live. Paused in live play: it comes back with the resume.)
    const owed = play.owed || !play.out;
    stopPlay();
    const resumeMatch = (): void => {
      menus.close();
      s.resume();
      if (owed || playIsHeld(s.match.phase, s.cutScene)) owePlay();
      else {
        play.out = true;
        ads.gameplayStart();
      }
    };
    const pauseMenu = (): void =>
      menus.pause({
        quitNote,
        quitLabel: basics ? 'BACK TO MENU' : undefined,
        forfeit,
        tactics: basics ? undefined : () => tacticsMenu(pauseMenu, resumeMatch),
        resume: resumeMatch,
        howto: () => menus.howTo(pauseMenu, input.lastDevice),
        // Mid-match, the options that matter are the controls: open on that tab.
        settings: () => menus.settings(save, applySettings, pauseMenu, 'controls'),
        // The last goal's clip, once there is one.
        clip: basics ? undefined : clipOf(s),
        // LEARN THE BASICS: an experienced player can skip the rest (the modes still wait for a real goal).
        skip: basics ? () => {
          onboarding().basics = BASICS_STEPS;
          persist();
          menus.close();
          endMatch();
          mainMenu();
        } : undefined,
        quit: quitMatch,
      });
    pauseMenu();
  };
  s.onHalftime = () => {
    // (Taken back at the whistle already, by the frame loop: this is only ever the one stop, never a second.)
    stopPlay();
    // (The same wipe the menu came in under takes it away: game/matchSession.ts sweepOver.)
    const secondHalf = (): void => s.sweepOver(() => {
      menus.close();
      s.continueSecondHalf();
      // (The teams walk back out first: play is live again at the kick-off.)
      owePlay();
    });
    // The same set as the pause menu: TACTICS & SUBS, CONTROLS, SETTINGS and QUIT (FORFEIT), each back to this screen.
    const ht = (): void => menus.halftime(s.match, kits, secondHalf, () => tacticsMenu(ht, secondHalf, 'SECOND HALF'), {
      howto: () => menus.howTo(ht, input.lastDevice),
      settings: () => menus.settings(save, applySettings, ht, 'controls'),
      quit: quitMatch,
      quitNote,
      forfeit,
      ratings: s.ratings(),
    });
    // The mascot's HALF TIME SHOW (a home match with a mascot on the touchline): its coins are paid with the match at
    // full time, and said here.
    const show = (): void => {
      ht();
      if (atmo && atmo.show > 0 && !showSaid) {
        showSaid = true;
        menus.toast(`HALF TIME SHOW: +${atmo.show} COINS AT FULL TIME`);
      }
    };
    // The half-time break: the one pause football has mid-match, so the interstitial (when one is due: platform/ads.ts
    // halfBreakDue) comes now, before the half-time screen, and the screen after it. Never in a drill, a moment or
    // the first match, never before two matches are behind the player, never in a match being restored.
    if (!halfAdAsked && halfBreakDue({ recovered: !!recovered, basics, firstMatch: !!req.firstMatch, moment: !!req.scenario, played: played() })) {
      halfAdAsked = true;
      void ads.midgame('halftime').then(show, show);
    } else show();
  };
  /** The half-time break was asked for (once a match: the screen is redrawn from its sub-screens). */
  let halfAdAsked = false;
  /** The half time show was announced (the half-time screen is redrawn from its sub-screens). */
  let showSaid = false;
  /** The replay of a lost decider was offered (once per match: economy v3). */
  let replayAsked = false;
  s.onFinish = (r) => {
    checkpointMatch(true);
    stopPlay();
    // A LOST DECIDER (a cup tie, a final, a title or promotion decider: req.decider): one chance to play it again,
    // BEFORE anything is recorded or paid. Gems (a shown price, one tap) or a rewarded ad once a day; NO THANKS takes
    // the result as it stands. The replay carries no `decider`, so no match is ever replayed twice.
    if (req.decider && !replayAsked && !r.scenarioOutcome) {
      const mine = r.score[hs];
      const theirs = r.score[hs === 0 ? 1 : 0];
      const lost = r.winner !== undefined ? r.winner !== hs : mine < theirs;
      if (lost) {
        replayAsked = true;
        const again = (): void => {
          persist();
          menus.close();
          endMatch();
          void startMatch({ ...req, decider: undefined, skipIntro: true });
        };
        const offer = (): void => menus.replayOffer({
          what: req.decider ?? 'DECIDER', score: scoreHtml(mine, theirs), price: GEM_PRICES.replayMatch, have: gems(save),
          canAd: ads.rewardedAvailable && adsLeft(save, 'replay', localDay()) > 0,
          // (An ad blocker, with today's ad replay still unused: the offer shows switched off and says so.)
          adNote: ads.adBlocked && adsLeft(save, 'replay', localDay()) > 0 ? ADBLOCKER_NOTE : undefined,
        }, {
          // (A connection first: gems are never taken for a match that then could not kick off.)
          gems: () => withNet(() => {
            if (spendGems(save, GEM_PRICES.replayMatch, 'replayMatch')) again();
            else s.onFinish?.(r);
          }),
          // Only an ad that played through earns the replay: one that did not uses nothing up, and the offer stays.
          ad: async () => {
            const ok = (await ads.rewarded()) && useAd(save, 'replay', localDay());
            if (ok) {
              again();
              menus.toast('REPLAY EARNED. PLAY IT AGAIN');
            }
            return ok;
          },
          adNote: () => (ads.adBlocked ? ADBLOCKER_NOTE : ''),
          no: () => {
            menus.close();
            s.onFinish?.(r);
          },
          // (Back from the store the offer is still there: nothing was decided.)
          getGems: iap.storefront ? () => openShop(app, { tab: 'coins', section: 'gems', backLabel: 'BACK', onBack: () => { closeMeta(); offer(); } }) : undefined,
        });
        offer();
        return;
      }
    }
    if (basics && r.scenarioOutcome) {
      // LEARN THE BASICS: no result screen. A miss restarts the step at once; a goal goes on to the next one,
      // and the last one hands over to the first match. (Its goals don't count for the unlock: noteGoals.)
      const step = req.basicsStep ?? 0;
      const won = r.scenarioOutcome.won;
      let next = step;
      if (won) {
        save.progress.xp += BASICS_XP;
        next = completeBasics(onboarding(), step);
        retention(null, BASICS_XP);
        persist();
      }
      menus.close();
      endMatch();
      if (!won) startBasics(step, true);
      else if (next >= 0) startBasics(next);
      else {
        // The menu's live pitch behind the card (the drill's session is gone).
        if (!demo) startDemo();
        menus.basicsDone({ play: () => withNet(firstMatch), menu: () => mainMenu() });
      }
      return;
    }
    finishedThisVisit++;
    resultShownAt = performance.now();
    if (r.scenarioOutcome && req.scenario) {
      // A Football Moment: not a match (no record, coins, streak or challenges); XP for the try and the stars,
      // the best stars kept by moment id. RETRY runs the same request again, NEXT MOMENT hands back to the list.
      const o = r.scenarioOutcome;
      const p = save.progress;
      const xpFrom = p.xp;
      p.xp += claimMomentXp(save, req.scenario.id, o.stars);
      // MATCH OF THE DAY (meta/comeback.ts): today's featured moment, completed, pays its coins and gems once.
      try {
        comeback.momentDone(req.scenario.id, o.won);
      } catch {
        // (Retention bookkeeping never stops the result screen.)
      }
      noteGoals(onboarding(), 'moment', Math.max(0, r.score[hs] - (req.scenario.score?.[hs] ?? 0)));
      retention(null, p.xp - xpFrom);
      persist();
      const leave = (then: () => void) => {
        menus.close();
        endMatch();
        then();
      };
      // The verdict's music (src/audio/sfx.ts result): a win's fanfare, or the "go again" theme.
      sfx.result(o.won ? 'win' : 'loss');
      menus.momentResult(req.scenario, o, { from: xpFrom, to: p.xp, owned: shopOf(save).owned }, {
        retry: () => withNet(() => leave(() => void startMatch({ ...req, skipIntro: true }))),
        next: () => leave(() => {
          menuMusic();
          handBack(() => req.onDone(r, 0));
        }),
        nextLabel: req.nextLabel,
        menu: () => leave(() => mainMenu()),
      });
      return;
    }
    const firstEver = played() === 0;
    recordResult(r);
    save.seenTutorial = true;
    // Progression: the win streak boosts the coins (×1.1 a win, up to ×2); XP, stars and today's challenges.
    const my = r.score[hs];
    const their = r.score[hs === 0 ? 1 : 0];
    const won = r.winner === hs;
    const drawn = r.winner === undefined && my === their;
    const p = save.progress;
    p.streak = nextStreak(p.streak, won, drawn);
    p.bestStreak = Math.max(p.bestStreak, p.streak);
    const mult = won ? streakMult(p.streak) : 1;
    const paid = req.reward(r);
    // CLUB ATMOSPHERE at a home match: the matchday income on top of what the match pays (capped: meta/atmosphere.ts).
    const rewardLabel = atmo && atmo.income > 0 && paid.coins > 0 ? `${paid.label}${sep()}+${atmo.income}% ATMOSPHERE` : paid.label;
    // The Coin Doubler (a store purchase) doubles what the match itself pays (not challenges; the full-time ad's extra
    // fee is a second match fee, so that is doubled with it).
    const doubler = coinDoubler(save);
    // SHOWTIME (game/funLayer.ts): an S adds 10% to the match's coins, an A 5%.
    const fun = r.fun;
    const gradeK = fun ? GRADE_BONUS[fun.grade] : 0;
    const payout = matchCoinPayout(paid, { streak: won ? p.streak : 0, atmosphere: atmo?.income ?? 0, gradeBonus: gradeK, doubler });
    const reward = { coins: payout.coins, adBonus: payout.adBonus, label: doubler && payout.matchCoins > 0 ? `${rewardLabel}${sep()}MATCH FEE X2` : rewardLabel };
    const summary: MatchSummary = {
      won, drawn, goals: my, conceded: their,
      assists: (r.ratings ?? []).filter((x) => x.side === hs).reduce((n, x) => n + x.assists, 0),
      tacklesWon: tally.tacklesWon, passes: r.match.stats.passes[hs], skills: tally.skills, headers: tally.headers,
      longGoals: tally.longGoals, powerups: tally.powerups, motm: r.ratings?.[0]?.side === hs, blitz, difficulty: req.difficulty,
      skillGoals: tally.skillGoals,
    };
    const xpFrom = p.xp;
    // (LIVE GOALS done in the match bank their XP too.)
    p.xp += matchXp(summary) + (fun?.xp ?? 0);
    // Gems, in small steady amounts from play (meta/gems.ts GEM_REWARDS): every new level pays a couple.
    const levelsUp = Math.max(0, levelOf(p.xp).level - levelOf(xpFrom).level);
    let gemsEarned = levelsUp > 0 ? rewardGems(save, 'levelUp', levelsUp) : 0;
    const stars = matchStars(summary);
    p.stars += stars;
    const daily = dailyFor(p, localDay());
    const done = advanceDaily(daily, dailyChallenges(daily.day), summary);
    const bonus = done.reduce((n, x) => n + x.challenge.coins, 0);
    // Each daily challenge done also earns a Scout Token (packs cost tokens: earned, never bought).
    if (done.length) earnTokens(save, done.length);
    // All three of today's challenges done: the daily sweep's gems (once a day).
    const sweep = claimSweep(save, daily.day);
    gemsEarned += sweep;
    // THIS WEEK's objectives (meta/loops.ts): the ones this match completed pay coins (never doubled) and gems.
    const weeklyDone = advanceWeekly(save, daily.day, summary, done.length);
    const weeklyCoins = weeklyDone.reduce((n, x) => n + x.objective.coins, 0);
    gemsEarned += weeklyDone.reduce((n, x) => n + x.gems, 0);
    const weeklyLines = weeklyDone.map((x) => ({ text: `WEEKLY: ${x.objective.text} +${x.gems} GEMS`, coins: x.objective.coins }));
    // The mascot's HALF TIME SHOW at a home match (meta/atmosphere.ts): a few coins, never doubled.
    const showCoins = atmo?.show ?? 0;
    const showLine = showCoins ? [{ text: 'MASCOT HALF TIME SHOW', coins: showCoins }] : [];
    const sweepLine = sweep ? [{ text: `ALL 3 DAILY CHALLENGES +${sweep} GEMS`, coins: 0 }] : [];
    const levelLine = levelsUp ? [{ text: `LEVEL UP +${levelsUp * GEM_REWARDS.levelUp} GEMS`, coins: 0 }] : [];
    // SKILL GOALs pay a little on top (shown with the challenges done on the full-time screen).
    const skillCoins = skillGoalCoins(tally.skillGoals);
    const rewardedSkillGoals = Math.min(MAX_REWARDED_SKILL_GOALS, tally.skillGoals);
    const skillLine = rewardedSkillGoals ? [{ text: rewardedSkillGoals > 1 ? `${rewardedSkillGoals} SKILL GOALS` : 'SKILL GOAL', coins: skillCoins }] : [];
    // LIVE GOALS: their coins, like the challenges' (never doubled).
    const liveCoins = fun?.coins ?? 0;
    // (Named as the challenges they are: "2 LIVE GOALS" after a 0:5 read as two goals scored. CrazyGames' QA, 22 October.)
    const liveLine = fun && fun.done ? [{ text: fun.done > 1 ? `${fun.done} LIVE CHALLENGES DONE` : 'LIVE CHALLENGE DONE', coins: liveCoins }] : [];
    const show = fun && fun.style > 0 ? recordShowtime(save, showtimeMode(req.kind, blitz), fun.grade, fun.style) : null;
    let earned = reward.coins + bonus + skillCoins + liveCoins + weeklyCoins + showCoins;
    void gemsEarned;
    const coinsBefore = save.coins;
    save.coins += earned;
    // The SHOP item this match's coins brought into reach, if any (one line at full time; nothing otherwise).
    const reach = inReach(save, coinsBefore, save.coins);
    // The first real goal opens CAREER, MOMENTS, CLUB RUN and BLITZ (the menu says so next).
    noteGoals(onboarding(), req.kind, my);
    // The hidden ease's streaks, and the one visible hint: three quick-match defeats in a row above Easy.
    const outcome: Outcome = won ? 'win' : drawn ? 'draw' : 'loss';
    const kind: MatchKind | undefined = req.kind;
    let tryEasy: (() => void) | undefined;
    /** TRY EASY was pressed: Quick Match is on Easy from now, and a REMATCH from this screen is too. */
    let easyNow = false;
    if (save.dda) {
      ddaRecord(save.dda, kind, req.difficulty, outcome);
      if (suggestEasy(save.dda, kind, req.difficulty, outcome)) {
        tryEasy = () => {
          save.settings.difficulty = 0;
          easyNow = true;
          persist();
        };
      }
    }
    // Mastery badges and the season track (the RETENTION modules): tier-ups become a line at full time.
    // (Goals our own players scored, from the ratings: a HEAD START perk's goal or a golden double isn't a finish.)
    const scored = (r.ratings ?? []).filter((x) => x.side === hs).reduce((n, x) => n + x.goals, 0);
    const tierUps = retention({
      goals: scored, assists: summary.assists, passes: summary.passes, tackles: tally.tacklesWon, cleanSheet: their === 0,
      skills: tally.skills, saves: r.match.stats.saves?.[hs] ?? 0,
    }, p.xp - xpFrom);
    // What the match was (a hat trick, a comeback, a win in the snow): the achievements read these counts.
    addFeats(save, matchFeats({
      won, my, their, best: (r.ratings ?? []).reduce((n, x) => (x.side === hs ? Math.max(n, x.goals) : n), 0),
      headers: tally.headers, longGoals: tally.longGoals, skillGoals: tally.skillGoals, behind: tally.behind, lastGasp: tally.lastGasp,
      shootout: !!r.match.shootout, blitz, difficulty: req.difficulty, weather: s.opt.weather, timeOfDay: s.opt.timeOfDay,
    }));
    // COMING BACK (ui/comeback.ts): the first completed match of the day moves the play streak on and pays its day,
    // and TRY TODAY's look has had its match (full time shows both, with KEEP IT at the look's price).
    try {
      comeback.matchDone(tried);
    } catch {
      // (Retention bookkeeping never stops the result screen.)
    }
    req.onBanked?.(r, earned);
    persist();
    // Full time: the result goes to the cloud now (offline it waits on the device and goes up when the connection is back).
    syncSoon();
    // (And the phone apps ask whether there still is one, so the next PLAY knows.)
    if (APP) void checkNet();
    let doubled = false;
    let doubling = false;
    const sameRewardSave = rewardSaveGuard();
    // A happy moment: after a win, Apple's own rating prompt (the app only, rarely: platform/review.ts).
    if (won) window.setTimeout(() => void maybeAskForReview(save), 2500);
    // The full-time music with the screen (src/audio/sfx.ts result): a cup tie's brass is bigger, and a final's
    // (a knockout at a full neutral ground) opens with the trophy fanfare.
    sfx.result(outcome, req.knockout ? (req.attendance >= 1 ? 2 : 1) : 0);
    let leaving = false;
    menus.fulltime(r.match, kits, humanSide, reward, ads.rewardedAvailable && payout.adBonus > 0, {
      nextLabel: req.nextLabel,
      double: async () => {
        if (doubled || doubling || !sameRewardSave()) return false;
        doubling = true;
        try {
          const ok = await ads.rewarded();
          if (!ok || !sameRewardSave()) return false;
          doubled = true;
          save.coins += payout.adBonus;
          earned += payout.adBonus;
          req.onBanked?.(r, earned);
          persist();
          return true;
        } finally { doubling = false; }
      },
      // (An ad blocker: the bonus offer shows switched off and says so. No offer where there is no bonus to add.)
      adNote: () => (payout.adBonus > 0 && ads.adBlocked ? ADBLOCKER_NOTE : ''),
      next: () => {
        // (Nothing leaves this screen while its ad is asked for or plays: the buttons are off too, Menus.fulltime.)
        if (doubling || leaving) return;
        leaving = true;
        const go = (): void => {
          menus.close();
          endMatch();
          menuMusic();
          handBack(() => req.onDone(r, earned));
        };
        // The apps' other break, after the score: never on the way into a match (ads.ts keeps it clear of half time's).
        if (APP && breakDue({ recovered: false, basics, firstMatch: !!req.firstMatch, finishedThisVisit, sinceResultMs: Infinity, played: played() })) {
          void ads.midgame(req.scenario ? 'moment' : 'match').finally(go);
        } else go();
      },
      // One more: the same fixture and settings, straight to the kick-off (the coins above are already banked).
      rematch: req.rematch ? () => {
        if (doubling || leaving) return;
        withNet(() => {
          menus.close();
          endMatch();
          const easy = easyNow ? { difficulty: 0, reward: (x: MatchResult) => standardReward(x, 0) } : {};
          void startMatch({ ...req, ...easy, firstMatch: false, skipIntro: true });
        });
      } : undefined,
    }, r.ratings, {
      stars, xpFrom, xpTo: p.xp, streak: p.streak, mult,
      done: [...done.map((x) => ({ text: `${x.challenge.text} +1 SCOUT TICKET`, coins: x.challenge.coins })), ...sweepLine, ...weeklyLines, ...skillLine, ...liveLine, ...showLine, ...levelLine],
      owned: shopOf(save).owned,
    }, { tierUps, tryEasy, clip: clipOf(s), noAds: firstEver, shopReach: reach ? { name: reach.name, kind: CAT_LABEL[reach.cat] } : undefined,
      showtime: fun && show ? { grade: fun.grade, score: fun.style, best: show.before?.grade ?? null, newBest: show.newBest, bonus: gradeK } : undefined });
  };
  window.addEventListener('keydown', pauseKey);
  ongoing = { session: s, request: req, tally, recordPlayed: recovered?.recordPlayed ?? save.record.played, progressXp: recovered?.progressXp ?? save.progress.xp,
    context: recovered?.context ?? recoveryContext(app, recoveryRoute(req)) };
  checkpointMatch(true);
  if (recovered) {
    if (s.match.phase === 'halftime') s.onHalftime?.();
    else if (s.match.phase !== 'fulltime') s.requestPause();
  }
}

/** Rebuild the pending competition's callbacks without opening a hub that could mark its match abandoned. */
function tryResumeMatch(): boolean {
  const pending = matchRecovery.read(save.record.played, save.progress.xp);
  if (!pending) return false;
  const req = rebuildRecoveryRequest(app, pending, standardReward);
  if (!req || !recoveryGuard.start()) {
    matchRecovery.clear();
    return false;
  }
  recoveringT = RECOVERY_SURVIVED_S;
  // Saved setup wins over later preferences, while the fresh callbacks settle the original pending fixture.
  void startMatch(req, pending).catch(() => {
    endMatch();
    mainMenu();
    menus.toast('THE UNFINISHED MATCH COULD NOT BE RESTORED');
  });
  return true;
}

function pauseKey(e: KeyboardEvent): void {
  if (e.repeat || (e.target instanceof HTMLElement && (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)))) return;
  // (CTRL or CMD held: a browser shortcut, CTRL+P say, is not the pause key.)
  if (e.ctrlKey || e.metaKey) return;
  if (isKey('pause', e.code) && session && !session.paused && !menus.open) session.requestPause();
}

function endMatch(): void {
  clearMatchRecovery();
  // (No match, no gameplay: a start still out is taken back, once.)
  stopPlay();
  window.removeEventListener('keydown', pauseKey);
  session?.dispose();
  session = null;
  basicsNow = false;
  Trainer.lesson = null;
}

/**
 * Back from a match to the menus (the career's road, the moments' list, the main menu): the menu loop comes back,
 * crossfading out of the result screen's music (the career and its screens never start it themselves).
 */
function menuMusic(): void {
  if (save.settings.music) sfx.startMusic();
}

// Tabbed away, or the portal's frame lost focus (a click outside the game): the match pauses itself.
/**
 * The player has pressed, clicked or touched something in this visit. Until then nothing auto-pauses: a first visit
 * lands in a drill that waits for him, and a portal page that takes focus away while it loads (CrazyGames' QA saw
 * PAUSED over the first drill) must not hide it behind a pause menu. (The apps: leaving is always meant.)
 */
let touchedGame: boolean = APP;
for (const kind of ['pointerdown', 'keydown', 'touchstart'] as const) {
  window.addEventListener(kind, () => { touchedGame = true; }, { capture: true, once: true, passive: true });
}
const autoPause = (): void => {
  if (!touchedGame) return;
  // A full-screen half-time ad can blur the webview before its menu is mounted. The match is already at a
  // break: do not replace it with a hidden pause that survives the SECOND HALF action.
  if (session && !session.paused && !menus.open && session.match.phase !== 'halftime' && session.match.phase !== 'fulltime') session.requestPause();
};
/** A key pressed while an ad is asked for or is up never reaches the game (adShield). */
const swallowKey = (e: KeyboardEvent): void => {
  // (core/input.ts never hears it, so the page the game sits in is kept still from here: a held arrow or Space.)
  if (holdsPage(e)) e.preventDefault();
  e.stopImmediatePropagation();
};

/**
 * A portal's ad is being asked for or is on screen (platform/ads.ts onBusy; false when it has gone): the game takes
 * no input meanwhile. Every screen of its own (menus, HUD, touch controls: all under #ui) goes inert, so nothing
 * behind the ad can be tapped or tabbed to, and its keys are swallowed; whatever was held is let go. A match that is
 * running (only an ad the SDK started long after its request was given up on can find one) is paused, and the pause
 * menu is what the player comes back to. A transparent layer goes over all of it too (ui/adHold.ts): `inert` is
 * missing from older Safari, and the pitch's own canvas is outside #ui.
 */
function adShield(busy: boolean): void {
  // (First, and by itself: the layer comes down on every path, whatever the rest of this does.)
  adHold(busy);
  const ui = document.getElementById('ui');
  if (ui) ui.inert = busy;
  window.removeEventListener('keydown', swallowKey, true);
  if (!busy) {
    // The ad was drawn by the portal's page, which keeps the keyboard when it goes: ask for it back, or SPACE at half
    // time and the kick-off after it never reaches the game (players: "it wont let me pass the ball at halftime").
    reclaimKeyboard();
    return;
  }
  window.addEventListener('keydown', swallowKey, true);
  input.reset();
  autoPause();
}

/**
 * A portal has no title screen, so no TAP TO PLAY to wake the sound on: the first tap, click or key anywhere does
 * (a browser only lets sound start from one), and the menu music comes up with it if the hub is what is showing.
 */
function wakeAudioOnGesture(): void {
  const types = ['pointerdown', 'touchend', 'mousedown', 'keydown'] as const;
  const wake = (): void => {
    for (const t of types) window.removeEventListener(t, wake, true);
    sfx.unlock();
    if (atMenu && !session && save.settings.music) sfx.startMusic();
  };
  for (const t of types) window.addEventListener(t, wake, { capture: true, passive: true });
}

// (Hidden or closing: the match and any unsaved change go to disk first, saveBeforeRisk. A blur is only focus.)
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { saveBeforeRisk(); autoPause(); }
});
window.addEventListener('blur', () => { checkpointMatch(true); autoPause(); });
window.addEventListener('pagehide', () => saveBeforeRisk());

// ------------------------------------------------------------------ in the apps (platform/device.ts)

/** When this visit was last alive: one that starts soon after carries straight on (quickReturn, boot). */
function markSeen(): void {
  try {
    localStorage.setItem(LAST_SEEN_KEY, String(Date.now()));
  } catch {
    /* (No storage: the title screen, as on a first launch.) */
  }
}

/** Something on screen is moving that the player steers or watches (the menus and a paused match are not). */
function liveNow(): boolean {
  // (A match's own overlay, the commentary cam in its corner, holds still with it; off the pitch one is a full-screen
  // scene, a signing's unveil or the awards night.)
  // (A full screen scene over a paused match too, a forfeit's: it crawled at 5 pictures a second on a phone, held as still
  // as the match under it. 22 December 2026.)
  if (world.overlay?.full) return true;
  return session ? !session.paused : world.overlay !== null;
}

const paceWatch = new PaceWatch();
/** The lighter picture wanted now, and what is on: a change waits for a quiet moment (a canvas reallocation). */
let saverWant = false;
/** The phone's power, heat and screen, as the shell last said. */
let powerNow: PowerState = { ...FULL_POWER };
/** Whether this match keeps up with a screen faster than 60 (platform/ownClock.ts). */
const topRate = new TopRate();
let toppedFor: MatchSession | null = null;
/** The screen's own beat, for a match while iOS holds the page back. */
const ownClock = new OwnClock(paceFromShell);
let saverOn = false;
/** LOW POWER MODE's one line, said the next time nothing is live, once a visit. */
let powerNote: 'due' | 'said' | null = null;

function powerChanged(p: PowerState): void {
  saverWant = saverWanted(p);
  powerNow = p;
  if (saverWant) paceWatch.disarm();
  // (Android's battery saver does not hold the frame rate, so there is nothing to explain there.)
  if (p.lowPower && powerNote === null && nativePlatform() === 'ios' && surface === canvas) powerNote = 'due';
  if (!p.lowPower && powerNote === 'due') powerNote = null;
}

function tickPower(quiet: boolean): void {
  if (toppedFor !== session) {
    toppedFor = session;
    topRate.reset();
  }
  ownClock.want(surface !== canvas && liveNow() && !glLost ? matchRate(powerNow, topRate.topped) : 0);
  if (saverWant !== saverOn && quiet) {
    saverOn = saverWant;
    world.setSaver(saverOn);
    if (!saverOn) paceWatch.arm();
  }
  if (powerNote === 'due' && atMenu && !session) {
    powerNote = 'said';
    menus.toast('LOW POWER MODE LIMITS GAMES TO 30 FRAMES A SECOND');
  }
}

/** Android's back button or gesture: pause a live match, else the screen's own BACK, else out of the app (the hub). */
function phoneBack(): void {
  if (unveilActive()) {
    skipUnveil();
    return;
  }
  if (sceneActive()) {
    skipScene();
    return;
  }
  // (The store, opened from a lost decider, is up over a match that has ended: its own BACK, not the pause menu and FORFEIT.)
  if (session && !session.paused && !menus.open && !document.querySelector('#ui > .screen')) {
    session.requestPause();
    return;
  }
  if (!padNav.goBack()) void minimizeApp();
}

if (APP) {
  sfx.useShell();
  void clearReminders();
  void watchDevice({
    leave: () => {
      markSeen();
      saveBeforeRisk();
      if (save.settings.reminders) void setReminders(remindersFor(save, new Date()));
      autoPause();
      sfx.leaveApp();
    },
    back: () => {
      input.reset();
      sfx.backInApp();
      if (save.settings.reminders) void clearReminders();
    },
    power: powerChanged,
    memory: trimSpareParts,
    backButton: phoneBack,
  });
  setInterval(markSeen, 60_000);
  ads.beforeBreak = () => sponsorUp(wordmarkSvg(3, '#fbfbf4'));
  ads.afterBreak = sponsorDown;
}
window.addEventListener('resize', () => {
  world.resize();
  canvasRect = canvas.getBoundingClientRect();
});

/** Stop play as the player's own pause does (the gameplay stop goes with it, onPause), then put everything on disk. */
function holdForSafety(): void {
  const s = session;
  if (s && !s.paused && !menus.open && s.match.phase !== 'halftime' && s.match.phase !== 'fulltime') {
    try {
      s.requestPause();
    } catch (e) {
      errorLog.report('pause for safety', e);
    }
  }
  saveBeforeRisk();
}

/** Which stability panel is up (core/stability.ts stabilityPanel), if any. */
let panelFor: 'graphics' | 'fault' | null = null;
function showPanel(kind: 'graphics' | 'fault', title: string, buttons: { label: string; kind: 'go' | 'white'; act: () => void }[]): void {
  panelFor = kind;
  // (Said only when it is true: the checkpoint is there to resume.)
  const kept = !!session && matchRecovery.read(save.record.played, save.progress.xp) !== null;
  stabilityPanel({ title, line: kept ? 'YOUR MATCH IS SAVED' : 'YOUR PROGRESS IS SAVED', buttons });
}
function closePanel(): void {
  panelFor = null;
  stabilityPanel(null);
}
/** RELOAD: everything on disk, then the page again (an unfinished match resumes from its checkpoint: tryResumeMatch). */
function reloadGame(): void {
  saveBeforeRisk();
  location.reload();
}

/**
 * A lost graphics context (a GPU reset, the system taking the memory back, too many pages drawing): three stops drawing
 * until the browser gives it back. Meanwhile the match pauses through its own pause flow, the match and the save go to
 * disk, and GRAPHICS RESTARTING says why nothing moves. Restored: three's own listener (it runs first) has made a new
 * GL state, and every texture, buffer, shadow map and render target uploads again from what the scene still holds on
 * its next draw (nothing here keeps pixels on the GPU only: checked by loseContext() then restoreContext(), mid-match
 * and on the menus); the programs are compiled again up front (rebuildGraphics) and the player is on the pause menu as
 * he left it. No restore within CONTEXT_RESTORE_WAIT_MS: GRAPHICS COULD NOT RESTART and RELOAD (a late restore still
 * takes the panel down).
 */
let glLost = false;
let glWait: ReturnType<typeof setTimeout> | undefined;
world.surface.addEventListener('webglcontextlost', (e) => {
  // (Tells the browser the game wants the context back: without it, none comes.)
  e.preventDefault();
  glLost = true;
  console.warn('[stability] graphics context lost');
  holdForSafety();
  stabilityNotice('GRAPHICS RESTARTING');
  clearTimeout(glWait);
  glWait = setTimeout(graphicsFailed, CONTEXT_RESTORE_WAIT_MS);
});
world.surface.addEventListener('webglcontextrestored', () => {
  clearTimeout(glWait);
  glLost = false;
  console.warn('[stability] graphics context restored');
  try {
    rebuildGraphics();
  } catch (e) {
    errorLog.report('graphics restore', e);
    graphicsFailed();
    return;
  }
  stabilityNotice(null);
  if (panelFor === 'graphics') closePanel();
});
/** After a restore: the drawing buffer fitted again and every shader compiled now, on the pause menu, not mid-play. */
function rebuildGraphics(): void {
  world.resize();
  warmed = null;
}
/** Whether the game already reloaded itself for its graphics in the last minute (and if not, that it does now). */
function glReloadedLately(): boolean {
  const key = 'blocky-league-gl-reload';
  try {
    const at = Number(localStorage.getItem(key)) || 0;
    if (Date.now() - at < 60_000) return true;
    localStorage.setItem(key, String(Date.now()));
    return false;
  } catch {
    return true;
  }
}
function graphicsFailed(): void {
  saveBeforeRisk();
  // (In the apps nobody should have to press RELOAD: it loads again by itself and carries on where it was. Once a
  // minute at most: a phone that can't draw at all gets the panel, never a loop.)
  if (APP && !glReloadedLately()) {
    markSeen();
    location.reload();
    return;
  }
  stabilityNotice(null);
  showPanel('graphics', 'GRAPHICS COULD NOT RESTART', [{ label: 'RELOAD', kind: 'go', act: reloadGame }]);
}

/**
 * A per-frame system threw (frame): it is skipped for this frame and the error logged once. A run of them (the error
 * budget) holds the game: paused, saved, and SOMETHING WENT WRONG with RESUME (back to the pause menu) or RELOAD.
 */
function frameFault(where: string, e: unknown): void {
  errorLog.report(`frame ${where}`, e);
  const now = performance.now();
  if (where === 'update') simFaultAt = now;
  if (!frameBudget.record(now)) return;
  console.error(`[stability] ${frameBudget.limit} frame errors inside ${frameBudget.windowMs / 1000} s: the game is held`);
  holdForSafety();
  showPanel('fault', 'SOMETHING WENT WRONG', [
    { label: 'RESUME', kind: 'go', act: () => { frameBudget.reset(); closePanel(); } },
    { label: 'RELOAD', kind: 'white', act: reloadGame },
  ]);
}

/** LEARN THE BASICS: once the other side has kept the ball this long (s), the drill restarts at once. */
const BASICS_LOST_S = 2.5;
/**
 * A drill has only the players it needs (no one to take a throw-in, nobody to find from a goal kick), so the
 * ball going dead or the keeper holding it ends the attempt: AGAIN!, and the step starts over. A beat first,
 * so the whistle or the catch reads.
 */
const BASICS_DEAD_S = 0.9;
/** A ball out of play: the whistle's beat (s), inside the sim's 0.6 s before it sets the restart up. */
const BASICS_OUT_S = 0.45;
let basicsLostT = 0;
let basicsDeadT = 0;

/** No chasing an AI player round the pitch for half a minute in a lesson: lose it, and the step starts again. */
function basicsWatch(dt: number): void {
  const s = session;
  if (!basicsNow || !s || s.paused || s.teachingHeld) {
    basicsLostT = basicsDeadT = 0;
    return;
  }
  const m = s.match;
  // A wrong step that settles it (a shot before the cross, the cross taken down): AGAIN! and why, at once.
  const lesson = Trainer.lesson;
  lesson?.watch(m);
  if (lesson?.verdict && m.phase !== 'fulltime' && m.phase !== 'goal') {
    basicsLostT = basicsDeadT = 0;
    finishScenario(m);
    return;
  }
  const own = m.ball.owner;
  const theirs = m.phase === 'play' && own >= 0 && m.players[own].side !== m.cfg.humanSide && !m.players[own].isKeeper;
  const caught = m.phase === 'play' && own >= 0 && m.players[own].side !== m.cfg.humanSide && m.players[own].isKeeper && m.ball.held;
  const dead = m.phase === 'out' || m.phase === 'restart';
  basicsLostT = theirs ? basicsLostT + dt : 0;
  basicsDeadT = dead || caught ? basicsDeadT + dt : 0;
  // (A ball out ends it inside the sim's own beat (Match OUT_BEAT), never into the restart: a drill has nobody to take
  // it, and the sim would bring a sent-off keeper back on for a goal kick and hand control to another man.)
  const out = dead && (m.phase === 'restart' || basicsDeadT > BASICS_OUT_S);
  if (basicsLostT > BASICS_LOST_S || basicsDeadT > BASICS_DEAD_S || out) {
    lesson?.ended(basicsLostT > BASICS_LOST_S ? 'lost' : caught ? 'caught' : 'dead');
    basicsLostT = basicsDeadT = 0;
    // The session sees the whistle and ends the drill unsettled: AGAIN!, then main.ts restarts the step.
    finishScenario(m);
  }
}

/**
 * The iPhone / iPad app's perf line, every PERF_S s of a match (read off the phone through the device console):
 * frame rate, slow frames, the pixel ratio drawn at, the graphics setting and the viewport, then the display's
 * own pace (Hz), our main-thread ms a frame (mean / worst) and the longest frame. (`import.meta.env.VITE_PORTAL`
 * is a literal in every build: the portal builds drop all of it.)
 */
const PERF_BUILD = !import.meta.env.VITE_PORTAL || import.meta.env.VITE_PORTAL === 'none';
const PERF_S = 10;
const perf = { t: 0, frames: 0, slow: 0, work: 0, workMax: 0, worst: 0 };
function perfLog(dt: number, work: number): void {
  const g = world.governor;
  if (!session || session.paused) {
    perf.t = perf.frames = perf.work = perf.workMax = perf.worst = 0;
    perf.slow = g.slowFrames;
    return;
  }
  // (Longer is the app coming back from the background, not a frame.)
  if (dt > 0.25) return;
  perf.t += dt;
  perf.frames++;
  perf.work += work;
  perf.workMax = Math.max(perf.workMax, work);
  perf.worst = Math.max(perf.worst, dt);
  if (perf.t < PERF_S) return;
  const ms = (s: number) => (s * 1000).toFixed(1);
  console.log(`[perf] fps ${(perf.frames / perf.t).toFixed(1)} slow ${g.slowFrames - perf.slow} ratio ${world.pixelRatio.toFixed(2)} q ${world.quality} ${window.innerWidth}x${window.innerHeight}`
    + ` hz ${g.pace > 0 ? Math.round(1 / g.pace) : 0} work ${ms(perf.work / perf.frames)}/${ms(perf.workMax)}ms worst ${ms(perf.worst)}ms dpr ${window.devicePixelRatio}`);
  perf.t = perf.frames = perf.work = perf.workMax = perf.worst = 0;
  perf.slow = g.slowFrames;
}

let last = performance.now();
/** The match (or menu demo) whose shaders are all compiled (World.warmShaders). */
let warmed: MatchSession | null = null;
/** The apps: the web view's own frame gap (ms, smoothed), whatever the game draws on it. */
let rafAt = performance.now();
let rafMs = 1000 / 60;
/** The apps, every frame: watch the web view's pace (PaceWatch). True when this one is not drawn (skipFrame). */
function appSkips(now: number): boolean {
  const gap = now - rafAt;
  rafAt = now;
  if (gap > 0 && gap < 250) rafMs += (gap - rafMs) * 0.1;
  const live = liveNow();
  if (paceWatch.frame(gap / 1000, 1000 / rafMs, !live)) kickWebView();
  return skipFrame(now - last, live, !!session);
}
function frame(now: number): void {
  try {
    // (appSkips first, always: it keeps count of the page's own pace.)
    const before = rafAt;
    if (!APP || (!appSkips(now) && !ownClock.beating(performance.now()))) frameWork(now);
    // (A paused match is drawn a few times a second: a controller is still listened to at every frame, or short presses are lost.)
    else if (session?.paused) padNav.poll(Math.min(0.1, Math.max(0, now - before) / 1000));
  } catch (e) {
    frameFault('frame', e);
  }
  // (The next frame whatever this one did: one bad frame never freezes the game.)
  requestAnimationFrame(frame);
}
if (APP) {
  // (The shell calls it at each refresh of the screen: DeviceStatePlugin.pace.)
  (window as unknown as { __blTick: (due: number) => void }).__blTick = (due) => {
    try {
      const now = document.hidden ? null : ownClock.beat(due, performance.now());
      if (now === null) return;
      const live = liveNow();
      if (live) topRate.frame((now - last) / 1000, ownClock.hz);
      if (!skipFrame(now - last, live, !!session)) frameWork(now);
    } catch (e) {
      frameFault('frame', e);
    }
  };
}
function frameWork(now: number): void {
  const raw = Math.max(0, now - last) / 1000;
  const dt = Math.min(0.1, raw);
  last = now;
  // (Our own work this frame, for the dynamic resolution: a CPU-bound hitch is no reason to drop pixels.)
  const t0 = performance.now();
  canvasRect = canvas.getBoundingClientRect();
  const shown = session ?? demo;
  // Each system by itself: one that throws is skipped for this frame (frameFault), and the rest still run.
  try {
    shown?.update(dt);
  } catch (e) {
    frameFault('update', e);
  }
  try {
    payPlay(dt);
  } catch (e) {
    frameFault('play state', e);
  }
  try {
    basicsWatch(dt);
  } catch (e) {
    frameFault('basics', e);
  }
  try {
    padNav.poll(dt);
    syncControlsUi(session);
  } catch (e) {
    frameFault('controls', e);
  }
  recoveryT += dt;
  try {
    checkpointMatch();
  } catch (e) {
    frameFault('checkpoint', e);
  }
  // A new match: every shader up front, not one hitch per first goal, effect or marker mid-play. (Not while the
  // graphics context is lost: the restore compiles them, rebuildGraphics.)
  if (shown && shown !== warmed && !glLost) {
    warmed = shown;
    world.warmShaders();
  }
  try {
    world.render();
  } catch (e) {
    frameFault('render', e);
  }
  const work = (performance.now() - t0) / 1000;
  // A resolution change (a canvas reallocation: a hitch) waits for a dead ball, a pause or the menus, never
  // mid-move. (The real frame time: a stall over the 0.1 s cap is a hidden app, not a slow GPU. Nothing is drawn
  // while the context is lost, so those frames say nothing about the GPU.)
  const phase = session?.match.phase;
  const quiet = !session || session.paused || (phase !== 'play' && phase !== 'shootout');
  // (The apps draw the menus every other frame on purpose: that says nothing about the GPU either.)
  if (!glLost && (!APP || liveNow())) world.adapt(raw, work, quiet);
  if (APP) tickPower(quiet && !glLost);
  // (Real seconds: a match comes back paused, drawn a few times a second, and dt is never more than a tenth.)
  if (recoveringT > 0 && (recoveringT -= Math.min(1, raw)) <= 0) recoveryGuard.survived();
  if (PERF_BUILD && inNativeApp()) perfLog(raw, work);
}

function carriesOn(): boolean {
  try {
    return quickReturn(localStorage.getItem(LAST_SEEN_KEY), Date.now(), localStorage.getItem(RECOVERY_KEY) !== null);
  } catch {
    return false;
  }
}

async function boot(): Promise<void> {
  // The apps: back a moment after leaving (iOS may have taken the page away meanwhile), or a match left unfinished:
  // no splash, no title, straight on.
  const straightOn = APP && carriesOn();
  world.setQuality(save.settings.quality);
  // Bindings before anything reads a key (the title's SPACE / ENTER is fixed; the match keys are the player's).
  setBindings(save.settings.keys, save.settings.pad);
  applyTextSize(save.settings.textSize);
  TouchControls.stickMode = save.settings.stick === 'fixed' ? 'fixed' : 'floating';
  TouchControls.autoSprint = controlsOf(save.settings).autoSprint;
  setHapticsLevel(controlsOf(save.settings).vibration);
  // (Haptics: a tick on the primary buttons, platform/haptics.ts; none while an ad is up, below.)
  installUiHaptics(document);
  menus.stick = TouchControls.stickMode;
  ads.onMute = (m) => {
    sfx.setMuted(m);
    setHapticsQuiet(m);
  };
  // A portal: while an ad is asked for or is up, the game takes no input at all (adShield).
  if (PORTAL) ads.onBusy = adShield;
  // An interstitial awaited with nothing on screen says ONE MOMENT on that layer, if it lasts (ui/adHold.ts).
  if (PORTAL) ads.onWait = adWait;
  // CrazyGames: a guest who signs in mid-visit gets his account's save, not the guest's written over it.
  if (PORTAL) ads.onAuth = portalAuthChanged;
  // CrazyGames' SDK came up on a background retry, after boot stopped waiting for it: the save is settled with its
  // store then, exactly as for an init that was merely slow (never mid-match: adoptPortalSave).
  if (PORTAL) ads.onLate = adoptPortalSave;
  // The store (the apps' native one, or the dev fake): loads in the background, the shop looks when it opens.
  void iap.init();
  // Every screen's text goes through the divider guard (see ui/text.ts): no glyph the fonts lack.
  // (The whole page: menus, the HUD, the trainer card and anything else that writes text.)
  installSepGuard(document.body);
  // Never let a slow or blocked portal SDK hold the title screen hostage; the studio splash gets its moment.
  // Both UI fonts are asked for now (the pixel face used to arrive only once the title drew with it, a swap
  // after the splash had gone).
  // (The SDK may take up to 12 s on a bad line; the game waits 3 s for it and carries on. When it does come up, late,
  // what hangs on it still happens: the loading and gameplay events (platform/ads.ts) and the save below.)
  const sdkUp = ads.init();
  const ready = Promise.all([
    Promise.race([sdkUp, new Promise<void>((r) => setTimeout(r, 3000))]),
    // Fonts must not strand the player on the loader when a font request hangs.
    Promise.race([
      Promise.all([
        // (Silkscreen ships in its bold face only, as the pause menu and settings: the HUD, the cut scenes and the stadium's
        // boards, banners and signs on canvases (render/pixelFont.ts) all draw in it, and the thin face can never show.)
        loadPixelFont(),
        document.fonts?.load("16px 'Lilita One'").catch(() => []),
      ]),
      new Promise<void>((r) => setTimeout(r, 3000)),
    ]),
    new Promise<void>((r) => setTimeout(r, PORTAL || straightOn ? 0 : Math.max(0, SPLASH_MS - (performance.now() - bootAt)))),
  ]);
  // The menu's live pitch is built, and drawn once (compiling its shaders), UNDER the splash while it plays:
  // the splash only moves on the compositor, so this work doesn't stall it, and the title then comes in on a
  // ready scene instead of the build (and a frozen first frame) coming after the splash. One frame first, so
  // the splash is on screen and animating before the main thread gets busy. (Or a moment, in a background tab
  // or a portal's hidden preload: no frames come there, and the boot must not wait for one.)
  await new Promise<void>((r) => {
    requestAnimationFrame(() => r());
    setTimeout(r, 60);
  });
  const status = document.getElementById('boot-status');
  if (status) status.textContent = 'GETTING THE PITCH READY';
  const t0 = performance.now();
  startDemo();
  const t1 = performance.now();
  world.render();
  const t2 = performance.now();
  performance.measure('bl:demo', { start: t0, end: t1 });
  performance.measure('bl:firstRender', { start: t1, end: t2 });
  await ready;
  // CrazyGames: the save also lives in its Data Module (the player's account). The SDK is normally up by now, so
  // the copy to keep is settled before any screen reads the save; a slow one settles it when it arrives (never
  // mid-match: adoptPortalSave), and from then on every save is mirrored there.
  adoptPortalSave();
  void sdkUp.then(adoptPortalSave);
  // The 30-day pass season, on load: opened on the first visit of this version, rolled if its days are up.
  try { tickPassSeason(save); } catch { /* (Never stops the boot.) */ }
  performance.mark('bl:ready');
  requestAnimationFrame(frame);
  document.getElementById('boot')?.setAttribute('aria-busy', 'false');
  document.getElementById('boot')?.classList.add('gone');
  // (Off the page once it has faded: its loading bar went on filling, unseen, behind the whole game, and any running
  // animation has the browser put every frame on screen again. On a phone that is heat, and heat is frames.)
  setTimeout(() => document.getElementById('boot')?.remove(), 1200);
  // The browser chrome was grey for the splash; the game itself sits under a sky.
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', '#5cc8f5');
  ads.loadingDone();
  // Game Center (the iPhone / iPad app only): sign in, then report anything earned or beaten since last time.
  void gameCenterSignInOnce().then((ok) => {
    if (ok) void syncGameCenter(save);
  });
  const params = new URLSearchParams(location.search);
  if (import.meta.env.DEV && params.has('quick')) {
    // (Dev: &wear=celebration:trexride,goalfx:kraken owns and puts those on first: a look checked as a match starts with it.)
    for (const w of (params.get('wear') ?? '').split(',').filter(Boolean)) {
      const [cat, id] = w.split(':') as [ShopCat, string];
      grantItem(save, cat, id);
      equipItem(save, cat, id);
    }
    if (!params.has('wear') && tryResumeMatch()) return;
    const home = makeTeam(PRESET_CLUBS[save.clubIdx]);
    const away = makeTeam(PRESET_CLUBS[save.opponentIdx]);
    startMatch({
      home, away, kits: [home.kit, resolveKitClash(home.kit, away.kit)], humanSide: 0,
      difficulty: save.settings.difficulty, halfMinutes: save.settings.halfMinutes, attendance: 0.9,
      // (Dev: ?quick=1&level=2&tod=night looks at a smaller ground or another time of day; &club=1 plays MY CLUB.)
      stadiumLevel: params.has('level') ? Number(params.get('level')) : 5,
      ...(['day', 'sunset', 'night'].includes(params.get('tod') ?? '') ? { timeOfDay: params.get('tod') as 'day' | 'sunset' | 'night', weather: 'clear' as const } : {}),
      mode: params.has('blitz') ? 'blitz' : 'classic',
      reward: (r) => standardReward(r, save.settings.difficulty), onDone: () => mainMenu(),
    });
    return;
  }
  const enter = (): void => {
    gameEntered = true;
    applySettings();
    if (tryResumeMatch()) return;
    // A portal's first visit: straight into the first basics drill. Everyone else: the hub.
    if (straightToBasics(onboarding(), played(), PORTAL)) startBasics(0);
    else mainMenu();
    // The phone apps, opened with no connection: said at once, over the hub, not at the first PLAY.
    if (APP && !netUp()) {
      connectPanel(() => {
        if (atMenu && !session && document.querySelector('.hub-screen')) mainMenu();
      });
    }
  };
  if (PORTAL) {
    // No title screen on a portal (CrazyGames: a new player is in the game at once, no click needed): a first visit
    // lands in the first drill, a returning one on the hub, or back in a match left unfinished. With no TAP TO PLAY
    // to wake the sound on, the first tap, click or key anywhere does it.
    wakeAudioOnGesture();
    // (The game sits in the portal's frame: ask for the keyboard, so the first key press is ours where the browser
    // allows it without a click. Harmless where it does not.)
    try {
      window.focus();
    } catch {
      // No focus to take: the first click on the game gives it.
    }
    enter();
  } else if (straightOn) {
    // (The shell lets sound start without a tap.)
    sfx.unlock();
    enter();
  } else {
    menus.title(() => {
      sfx.unlock();
      enter();
    });
  }
  // The shell's PageWatch asks for this: the page is up (a dead or blank one is loaded again).
  if (APP) (window as unknown as { __blAlive?: boolean }).__blAlive = true;
  // Cloud saves (a no-op until a backend is configured): pull the newer copy, then keep pushing changes. Then the
  // silent sign-in (platform/signin.ts: Game Center in the app, else this device's own account), kept up from here on.
  // (The literal check keeps the sign-in code out of the portal builds altogether.)
  void cloudBoot({ save, persist, reload }).then(() => {
    if ((!import.meta.env.VITE_PORTAL || import.meta.env.VITE_PORTAL === 'none') && accountsRequired()) {
      void import('./platform/signin').then((m) => m.watchConnection({ save, persist, reload }), () => {});
    }
  });
}

if (import.meta.env.DEV) {
  (window as unknown as { __bl: unknown }).__bl = {
    get session() {
      return session;
    },
    get demo() {
      return demo;
    },
    world,
    input,
    save,
    app,
    /**
     * COMING BACK (ui/comeback.ts comebackDev): `dayLater()` moves every stored day back one (a night has passed:
     * the gift, WELCOME BACK, the streak, TRY TODAY, the MATCH OF THE DAY, the office full), `hoursLater(8)` only the
     * ticket office, `state()` what the rules see, `measure()` every panel's scroll height against its own.
     */
    comeback: comebackDev(app),
    /**
     * Keeping the game alive (core/stability.ts): the error log (`log.counts()`), the frame error budget, whether the
     * graphics context is lost and which panel is up. (Lose it: `world.renderer.getContext().getExtension('WEBGL_lose_context')`.)
     */
    stability: {
      log: errorLog,
      budget: frameBudget,
      get lost() {
        return glLost;
      },
      get panel() {
        return panelFor;
      },
    },
    /** Advance the game by n frames even when the pane is hidden (rAF paused). */
    step(n: number, dt = 1 / 60) {
      for (let i = 0; i < n; i++) {
        (session ?? demo)?.update(dt);
        // (As the frame loop does: the portals' "gameplay started" is paid here, so a hidden pane can check it.)
        payPlay(dt);
        basicsWatch(dt);
        padNav.poll(dt);
      }
      syncControlsUi(session);
      world.render();
    },
    /** HYPE: fill a side's meter now (default the human's): his next open-play shot is a SUPER SHOT (classic matches). */
    superShot(side?: 0 | 1) {
      return session?.fun?.devSuperShot(side) ?? false;
    },
    /** LIVE GOALS: put one up now ('score', 'passShot', 'skill', 'winBack', 'onTarget', 'oneTouch', 'hold', 'superGoal'). */
    objective(kind?: BountyKind) {
      return session?.fun?.devObjective(kind) ?? false;
    },
    key(code: string, down: boolean) {
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code }));
    },
    /** LEARN THE BASICS: start drill `step` (0 PASS, 1 SHOOT, 2 CROSS) now. */
    basics(step: number) {
      menus.close();
      if (session) endMatch();
      startBasics(step);
    },
    /**
     * Set pieces: give yourself one now (in open play): 'freekick' (in range: the reticle on the goal), 'wide' (a wide
     * free kick: the landing ring), 'corner', 'penalty', or 'shootout' (straight to penalties).
     */
    stage(kind: 'freekick' | 'wide' | 'corner' | 'penalty' | 'shootout' = 'freekick') {
      return session?.devStage(kind) ?? false;
    },
    /** The AI coach: put the score at (yours, theirs) now; it changes its plan at the next dead ball and says so on the ticker. */
    score(mine: number, theirs: number) {
      return session?.devScore(mine, theirs) ?? false;
    },
  };
  // The sound's dev panel: window.__blaudio (src/audio/dev.ts: cues, half / full time jumps, mix measurements).
  void import('./audio/dev').then((d) => d.installAudioDev());
}

export const ready = boot();
