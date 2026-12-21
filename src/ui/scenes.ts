/**
 * Runs the short scenes (game/scenes/ has their timing, words and rules; render/sceneStage.ts and render/scenes/ draw
 * them): the team talk, a forfeit, a player sold, going up, going down, a new stand, a cup won or a final lost. Drawn by
 * the game's own renderer over the whole frame (World.overlay) with one plate over it. A tap, SPACE, ENTER or ESC
 * skips it.
 *
 * What a scene is about has already happened and been saved before it starts, and `done` is always called exactly once,
 * whatever becomes of the scene: watched, skipped, switched off in Settings, no renderer, a lost graphics context, a fault
 * in the drawing. So nothing the player is owed ever waits on a picture.
 */
import { sfx } from '../audio/sfx';
import { crestFor, crestPixels } from '../core/crest';
import type { SaveData } from '../core/save';
import {
  SceneClock, SceneGate, cuesIn, cutFor, sceneDecision, sceneMode, type CueId, type SceneMode, type SceneScript,
} from '../game/scenes/core';
import { CUP, DOWN, FORFEIT, LOST, PARADE, SCRIPTS, SOLD, STAND, SoldVisit, farewell, soldScript, type Farewell } from '../game/scenes/scripts';
import { plateText } from '../game/signingUnveil';
import { rotaRecent, rotaTake, sceneToday } from '../game/scenes/rota';
import { MOOD_WAS, TALK_LABEL, TALK_STYLES, giveTalk, talkMood, type TalkMood, type TalkResult, type TalkStyle } from '../game/scenes/talk';
import { DIVISION_NAMES, nextMatch, type CareerState, type ClubState } from '../meta/career';
import { PART_IDS, groundLevel, partDef, stadiumParts, type GroundState, type PartId } from '../meta/ground';
import type { LifePlayer } from '../meta/life';
import { captainOf, decorOf, styleSide } from '../meta/style';
import { buzz } from '../platform/haptics';
import type { SceneStage, StageLook } from '../render/sceneStage';
import type { SceneClub } from '../render/scenes/ground';
import { CupStage } from '../render/scenes/cupStage';
import { ForfeitStage } from '../render/scenes/forfeitStage';
import { surname } from '../render/scenes/paint';
import { ParadeStage } from '../render/scenes/paradeStage';
import { RelegationStage } from '../render/scenes/relegationStage';
import { SoldStage } from '../render/scenes/soldStage';
import { StandStage } from '../render/scenes/standStage';
import { TalkStage } from '../render/scenes/talkStage';
import { World, type TimeOfDay } from '../render/world';
import { overall, type PlayerDef } from '../sim/types';
import './scenes.css';

export const gate = new SceneGate();
let current: { finish(): void } | null = null;
/** Dev only (`__scenes.hold(t)`): the scene held at `t` seconds for a picture; null runs it live. */
let devHold: number | null = null;
/** (Dev) the second a scene is held at, for the other runners on this player. */
export const heldAt = (): number | null => devHold;

/** A scene is on screen now. */
export function sceneActive(): boolean {
  return current !== null;
}

/** When the last scene left the screen (or one was announced): a scene that can wait never comes straight after it. */
let lastAt = -Infinity;
const GAP_MS = 45_000;

/** A scene is about to play over the screen now being opened: whatever that screen would have shown gives way to it. */
export function sceneComing(): void {
  lastAt = performance.now();
}

/** Skip the scene on screen now, if there is one (Android's back button, say). */
export function skipScene(): void {
  current?.finish();
}

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const reducedMotion = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = (): boolean => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;

/** Your club as the scenes draw it: its strip with everything the team wears on, its crest, its ground as built. */
export function sceneClub(save: SaveData, club: Pick<ClubState, 'name' | 'short' | 'kit' | 'squad'>, ground?: GroundState): SceneClub {
  const team = { players: club.squad };
  const captain = club.squad.find((p) => p.id === captainOf(team)) ?? club.squad[0];
  let strip = club.kit;
  let decor: SceneClub['decor'] = null;
  try {
    strip = styleSide(save, club.kit, team);
    decor = decorOf(save, club.kit, club.short, club.name);
  } catch {
    // (A look this build does not know: the plain strip.)
  }
  return {
    name: club.name, short: club.short, kit: club.kit, strip, squad: club.squad, captain, decor,
    crest: crestPixels(crestFor(club.name, club.short, club.kit), club.short, club.name),
    level: ground ? groundLevel(ground) : 3, parts: ground ? stadiumParts(ground) : undefined,
  };
}

// ------------------------------------------------------------------ what is heard

const CUE: { readonly [c in CueId]: () => void } = {
  whistle: () => { sfx.whistle('long'); buzz('whistle'); },
  boo: () => { sfx.crowdWhistles(1, 0, true); buzz('concede'); },
  groan: () => sfx.groan(0.9),
  gasp: () => sfx.gasp(),
  cheer: () => sfx.cheer(0.8),
  roar: () => { sfx.cheer(1.25); sfx.applause(0.9); buzz('win'); },
  applause: () => sfx.applause(0.8),
  clap1: () => sfx.highFive(),
  thud: () => { sfx.thump(); buzz('tackle'); },
  flop: () => { sfx.flop(); buzz('tap'); },
  whoosh: () => sfx.whoosh(),
  whip: () => sfx.whip(true),
  coin: () => sfx.coin(),
  coins: () => { sfx.coinsBurst(8); buzz('success'); },
  horn: () => sfx.sceneSound('horn'),
  splash: () => { sfx.sceneSound('splash'); buzz('tap'); },
  snip: () => { sfx.sceneSound('snip'); buzz('tap'); },
  clunk: () => sfx.sceneSound('clunk'),
  squeak: () => sfx.sceneSound('squeak'),
  clang: () => { sfx.post(16); buzz('post'); },
  post: () => { sfx.post(20); buzz('post'); },
  pop: () => sfx.sceneSound('pop'),
  fanfare: () => sfx.fanfare('promotion'),
  trophy: () => sfx.fanfare('trophy'),
  hope: () => sfx.sceneSound('hope'),
  laugh: () => sfx.sceneSound('laugh'),
  kick: () => { sfx.shot(0.8); buzz('shot'); },
};

export function play(id: CueId): void {
  try {
    CUE[id]();
  } catch {
    // (A sound never stops a scene.)
  }
}

// ------------------------------------------------------------------ the runner

export interface ScenePlate {
  /** The small tag over it, the headline, and the chips under it. */
  tag?: string;
  title: string;
  chips?: readonly { text: string; kind?: 'good' | 'gold' | 'bad' }[];
  /** When it comes in (seconds of the full scene). */
  at: number;
  /** The corner the scene leaves free (left out: the bottom left; the skip hint takes the other one). */
  side?: 'right';
}

/** The plate in its corner. */
export const plateDiv = (p: Omit<ScenePlate, 'at'>): string => `<div class="sc-plate${p.side ? ` ${p.side}` : ''}">${plateHtml({ ...p, at: 0 })}</div>`;
export const plateHtml = (p: ScenePlate): string => `${p.tag ? `<span class="sc-tag">${esc(p.tag)}</span>` : ''}<b class="sc-title">${esc(p.title)}</b>${
  p.chips?.length ? `<div class="sc-chips">${p.chips.map((c) => `<span class="sc-chip ${c.kind ?? ''}">${esc(c.text)}</span>`).join('')}</div>` : ''}`;

/** Shrink the headline until its line fits the plate (a long name on a phone). */
export function fitTitle(layer: HTMLElement): void {
  const el = layer.querySelector<HTMLElement>('.sc-title');
  if (!el) return;
  let px = parseFloat(getComputedStyle(el).fontSize) || 0;
  for (let i = 0; i < 30 && px > 16 && el.scrollWidth > el.clientWidth + 0.5; i++) el.style.fontSize = `${(px -= 2)}px`;
}

export const lookNow = (w: World): StageLook => ({ quality: w.quality, shadows: w.renderer.shadowMap.enabled, calm: reducedMotion() });

/** Can the game's renderer draw one now? */
export function canDraw(): { renderer: boolean; lost: boolean; busy: boolean } {
  const w = World.current;
  let lost = true;
  try {
    lost = !w || w.renderer.getContext().isContextLost();
  } catch {
    lost = true;
  }
  return { renderer: !!w, lost, busy: current !== null || !!w?.overlay?.full };
}

export interface Show {
  stage: SceneStage;
  html: string;
  label: string;
  /** Each frame: the step (s). Return true when it is over. */
  tick(dt: number, layer: HTMLElement): boolean;
  /** A tap or a skip key: true ends the scene, false it was only the next step of it. */
  press(layer: HTMLElement, code: string): boolean;
  /** A key that is not a skip key, or a tap on one of its buttons. */
  key?(code: string, layer: HTMLElement): void;
  tap?(el: HTMLElement, layer: HTMLElement): void;
  /** The longest it may run (s): a hidden tab draws no frames, and it still ends. 0: no limit. */
  cap: number;
}

/** The wipe that covers the cut in and the cut out (s each way). */
const WIPE_S = 0.2;

/** `left` seconds to go: the wipe comes across, so the scene is covered as the screen under it comes back. */
export function closing(layer: HTMLElement, left: number): void {
  if (left < WIPE_S) layer.classList.add('closing');
}

/** Put a stage on screen and run it to its end. False (with `done` not called) when it could not even open. */
export function open(show: Show, done: () => void): boolean {
  const w = World.current;
  if (!w) return false;
  const { stage } = show;
  try {
    stage.warm(w.renderer);
  } catch {
    try { stage.dispose(); } catch { /* (Nothing more to free.) */ }
    return false;
  }
  const layer = document.createElement('div');
  layer.className = 'screen sc-layer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', show.label);
  layer.innerHTML = `${show.html}<span class="sc-skip">${coarse() ? 'TAP TO SKIP' : 'PRESS SPACE TO SKIP'}</span><i class="sc-wipe" aria-hidden="true"></i>`;
  const prevOverlay = w.overlay;
  const prevFocus = document.activeElement as HTMLElement | null;
  const host = document.getElementById('ui') ?? document.body;
  let over = false;
  let cap = 0;

  const finish = () => {
    if (over) return;
    over = true;
    current = null;
    lastAt = performance.now();
    clearTimeout(cap);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    w.surface.removeEventListener('webglcontextlost', finish);
    if (w.overlay === stage) w.overlay = prevOverlay;
    layer.remove();
    // (The wipe goes on across what comes next: never a bare cut.)
    const off = document.createElement('i');
    off.className = 'sc-wipe off';
    off.setAttribute('aria-hidden', 'true');
    host.appendChild(off);
    window.setTimeout(() => off.remove(), 420);
    try {
      stage.dispose();
    } catch {
      // (The overlay is already off.)
    }
    if (prevFocus?.isConnected) prevFocus.focus({ preventScroll: true });
    done();
  };
  const SKIP = new Set(['Space', 'Enter', 'NumpadEnter', 'Escape']);
  // (A modal: no key reaches the screen under it while it is up.)
  const onKey = (e: KeyboardEvent) => {
    e.stopImmediatePropagation();
    // (Tab, and Enter or Space on a button of its own, are the button's.)
    const onButton = document.activeElement instanceof HTMLButtonElement && layer.contains(document.activeElement);
    if (e.code === 'Tab' || (onButton && e.code !== 'Escape' && SKIP.has(e.code))) return;
    e.preventDefault();
    if (e.repeat) return;
    if (SKIP.has(e.code)) {
      if (show.press(layer, e.code)) finish();
    } else show.key?.(e.code, layer);
  };
  const onKeyUp = (e: KeyboardEvent) => e.stopImmediatePropagation();

  stage.onFrame = (dt) => {
    if (over) return;
    // (The screen went away under it some other way.)
    if (!layer.isConnected) {
      finish();
      return;
    }
    try {
      if (show.tick(dt, layer)) finish();
    } catch {
      finish();
    }
  };
  if (show.cap > 0) cap = window.setTimeout(() => {
    if (devHold === null) finish();
  }, show.cap * 1000 + 2500);
  layer.addEventListener('pointerdown', (e) => {
    e.stopPropagation();
    if ((e.target as Element).closest('button')) return;
    e.preventDefault();
    if (show.press(layer, '')) finish();
  });
  layer.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (b) show.tap?.(b, layer);
  });
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  w.surface.addEventListener('webglcontextlost', finish);
  prevFocus?.blur?.();
  host.appendChild(layer);
  fitTitle(layer);
  current = { finish };
  w.overlay = stage;
  return true;
}

export interface SceneRun {
  /** Which event it is (SceneGate): the same one never plays twice. */
  key: string;
  mode: SceneMode;
  script: SceneScript;
  quick?: boolean;
  /** Not straight after another scene (its news has a card of its own as well). */
  yields?: boolean;
  /** The career it belongs to: how often a scene plays is remembered there (game/scenes/rota.ts). Seen in the last few days: its short cut. */
  st?: CareerState | null;
  /** What counts as "the same scene again" (left out: the scene's own kind). A star's goodbye is not a reserve's. */
  take?: string;
  plate: ScenePlate;
  build: (look: StageLook) => SceneStage;
}

/** Play a scene, then `done` (at once when it does not play). True when it is on screen. */
export function run(r: SceneRun, done: () => void): boolean {
  const today = sceneToday();
  const id = r.take ?? r.script.kind;
  const cut = cutFor(r.script, r.mode, r.quick || (!!r.st && !BIG.has(id) && rotaRecent(r.st, id, today)));
  if ((r.yields && performance.now() - lastAt < GAP_MS) || sceneDecision(gate, r.key, r.mode, canDraw()) || !cut) {
    done();
    return false;
  }
  let stage: SceneStage;
  try {
    stage = r.build(lookNow(World.current!));
  } catch {
    done();
    return false;
  }
  const clock = new SceneClock(cut.from, cut.from + cut.seconds, r.script.holds);
  let plated = false;
  const ok = open({
    stage, cap: cut.seconds, label: [r.plate.tag, r.plate.title].filter(Boolean).join(', '),
    html: plateDiv(r.plate),
    press: () => true,
    tick: (dt, layer) => {
      const was = clock.step(devHold === null ? dt : 0);
      const t = devHold ?? clock.t;
      if (devHold === null) for (const c of cuesIn(r.script.cues, was, t)) play(c.id);
      stage.update(t, devHold === null ? dt : 0);
      // (A short cut that opens past the plate's moment has it from the start.)
      if (!plated && t >= (cut.from > 0 ? Math.min(r.plate.at, cut.from + cut.seconds * 0.4) : r.plate.at)) {
        plated = true;
        layer.classList.add('plate-in');
      }
      if (devHold !== null) return false;
      closing(layer, clock.end - t);
      return clock.done;
    },
  }, done);
  if (!ok) done();
  else if (r.st) rotaTake(r.st, id, today);
  return ok;
}

/** Won once a season at most: always whole, however quickly the seasons go by. */
const BIG: ReadonlySet<string> = new Set(['parade', 'relegation', 'cupwon', 'finallost']);

// ------------------------------------------------------------------ the team talk

/**
 * The dressing room: how do they look, and what do you say? The talk is given (and `saved` called) the moment you
 * choose, before a frame of it is acted. `done` gets what it was worth, or null when you left without saying anything.
 * With SCENES off there is no room to walk into: the plain talk, as it always was.
 */
export function playTalk(save: SaveData, st: CareerState, saved: () => void, done: (r: TalkResult | null) => void): boolean {
  const club = st.club;
  const mode = sceneMode(save.settings.scenes);
  let mood: TalkMood = 'sleepy';
  try {
    const nm = nextMatch(st);
    mood = talkMood(st, nm ? { squad: (nm.userHome ? nm.away : nm.home).players, knockout: nm.competition !== 'league' } : null);
  } catch {
    // (No next match to be nervous about.)
  }
  const plain = (): false => {
    // (Nobody saw their faces: the talk on its own, with no extra for reading them.)
    const r = giveTalk(st, 'fire', mood === 'sleepy' ? 'sad' : mood);
    if (r) saved();
    done(r);
    return false;
  };
  const now = canDraw();
  if (!club || mode === 'off' || !now.renderer || now.lost || now.busy) return plain();
  let stage: TalkStage;
  try {
    stage = new TalkStage(sceneClub(save, club, st.ground), mood, lookNow(World.current!));
  } catch {
    return plain();
  }
  let result: TalkResult | null = null;
  let script: SceneScript | null = null;
  let clock: SceneClock | null = null;
  const say = (style: TalkStyle, layer: HTMLElement): void => {
    if (result) return;
    result = giveTalk(st, style, mood);
    // (The same talk again within days is told quicker; one of the other two is a scene you have not seen.)
    const today = sceneToday();
    const again = rotaRecent(st, `talk:${style}`, today);
    if (result) {
      rotaTake(st, `talk:${style}`, today);
      saved();
    }
    script = SCRIPTS[style === 'fire' ? 'talkFire' : style === 'calm' ? 'talkCalm' : 'talkLaugh'];
    const cut = cutFor(script, mode, again)!;
    clock = new SceneClock(cut.from, cut.from + cut.seconds, script.holds);
    half = cut.from + cut.seconds * 0.5;
    stage.pick(style);
    layer.classList.remove('asking');
    layer.classList.add('said');
    const lift = result ? result.lift + result.extra : 0;
    const plate = document.createElement('div');
    plate.className = 'sc-plate';
    plate.innerHTML = plateHtml({
      tag: result?.suits ? 'PERFECT TALK' : MOOD_WAS[mood], title: `MORALE +${lift}`, at: 0,
      chips: [{ text: '+1 NEXT MATCH', kind: 'good' }, ...(result?.suits ? [{ text: `+${result.extra} BONUS`, kind: 'gold' as const }] : [])],
    });
    layer.appendChild(plate);
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  };
  let plated = false;
  let half = 0;
  const ok = open({
    stage, cap: 0, label: 'Team talk. Look at their faces. What do you say?',
    html: `<div class="sc-ask"><small>TEAM TALK</small><span>LOOK AT THEIR FACES</span></div>
      <div class="sc-says">${TALK_STYLES.map((s) => `<button type="button" class="sc-say ${s}" data-s="${s}">${TALK_LABEL[s]}</button>`).join('')}</div>`,
    // (Before you have said anything there is nothing to skip: ESC, or BACK on a phone, walks out again.)
    press: (layer, code) => {
      if (script || code === 'Escape') return true;
      if (code) layer.querySelector<HTMLButtonElement>('.sc-say.calm')?.focus();
      return false;
    },
    key: (code, layer) => {
      if (script) return;
      const i = ['Digit1', 'Digit2', 'Digit3'].indexOf(code);
      if (i >= 0) say(TALK_STYLES[i], layer);
      const way = code === 'ArrowRight' || code === 'KeyD' ? 1 : code === 'ArrowLeft' || code === 'KeyA' ? -1 : 0;
      if (!way) return;
      const all = [...layer.querySelectorAll<HTMLButtonElement>('.sc-say')];
      const at = all.indexOf(document.activeElement as HTMLButtonElement);
      all[at < 0 ? 1 : (at + way + all.length) % all.length].focus();
    },
    tap: (el, layer) => {
      const s = el.dataset.s as TalkStyle | undefined;
      if (!script && s) say(s, layer);
    },
    tick: (dt, layer) => {
      if (!script || !clock) {
        stage.update(0, dt);
        return false;
      }
      const was = clock.step(devHold === null ? dt : 0);
      const t = devHold ?? clock.t;
      if (devHold === null) for (const c of cuesIn(script.cues, was, t)) play(c.id);
      stage.update(t, dt);
      if (!plated && t >= half) {
        plated = true;
        layer.classList.add('plate-in');
        if (result?.suits) sfx.coin();
      }
      if (devHold !== null) return false;
      closing(layer, clock.end - t);
      return clock.done;
    },
  }, () => done(result));
  if (!ok) return plain();
  document.querySelector('.sc-layer')?.classList.add('asking');
  sfx.whoosh();
  return true;
}

// ------------------------------------------------------------------ the others

const coins = (n: number): string => Math.max(0, Math.round(n)).toLocaleString('en-US');
const upper = (s: string): string => plateText(s);
let walks = 0;

/** You walked off: the referee, the fans, an ice cream, and the captain under his shirt. Then `done` (the usual screen). */
export function playForfeit(save: SaveData, club: Pick<ClubState, 'name' | 'short' | 'kit' | 'squad'>, ground: GroundState | undefined, time: TimeOfDay, done: () => void, st: CareerState | null = null): boolean {
  return run({
    st, key: `forfeit|${++walks}`, mode: sceneMode(save.settings.scenes), script: SCRIPTS.forfeit,
    plate: { tag: 'YOU WALKED OFF', title: 'FORFEIT', chips: [{ text: '3:0 DEFEAT', kind: 'bad' }], at: FORFEIT.fans + 0.35, side: 'right' },
    build: (look) => new ForfeitStage(sceneClub(save, club, ground), time, look),
  }, done);
}

/** How big a goodbye he gets, from what he did for the club (game/scenes/scripts.ts farewell). */
export function farewellOf(p: PlayerDef, squad: readonly PlayerDef[]): Farewell {
  const life = (q: PlayerDef): LifePlayer => q as LifePlayer;
  const captain = captainOf({ players: [...squad] }) === p.id;
  return farewell(
    { rating: overall(p), apps: life(p).apps ?? 0, goals: life(p).goals ?? 0, captain },
    squad.filter((q) => q.id !== p.id).map(overall), Math.max(0, ...squad.map((q) => life(q).apps ?? 0)),
  );
}

const visit = new SoldVisit();
/** The market was left: the next sale gets its whole scene again. */
export function leaveMarket(): void {
  visit.leave();
}

/**
 * A player gone for `fee`. `squad`: the squad as it was with him in it (who he was to it: a star's goodbye is bigger).
 * Only the first of a visit plays whole; the ones after it are the 1.2 second version.
 */
export function playSold(save: SaveData, st: CareerState, who: PlayerDef, squad: readonly PlayerDef[], fee: number, done: () => void = () => {}): boolean {
  const club = st.club;
  if (!club) {
    done();
    return false;
  }
  const size = farewellOf(who, squad);
  const quick = visit.sale(performance.now());
  return run({
    st, take: `sold:${size}`, key: `sold|${club.name}|${who.id}`, mode: sceneMode(save.settings.scenes), script: soldScript(size), quick,
    plate: { tag: 'SOLD', title: surname(who.name), chips: [{ text: `+${coins(fee)} COINS`, kind: 'gold' }], at: SOLD.land + 0.12 },
    build: (look) => new SoldStage(sceneClub(save, { ...club, squad: squad.length ? [...squad] : club.squad }, st.ground), who, size, look),
  }, done);
}

const SEASON_SEEN = 'scene:season';

/**
 * The season's end: the open top bus for a promotion or a title, a boot in a puddle and WE GO AGAIN for going down, and
 * nothing for staying put. `done` comes next (the summary and its AWARDS NIGHT).
 */
export function playSeasonEnd(save: SaveData, st: CareerState, done: () => void): boolean {
  const sum = st.summary;
  const club = st.club;
  const up = !!sum && (sum.champion || sum.outcome === 'promoted');
  // (Once a season, for good: the summary can be opened again after the game has been shut.)
  if (!sum || !club || (!up && sum.outcome !== 'relegated') || st.events.last[SEASON_SEEN] === sum.season) {
    done();
    return false;
  }
  st.events.last[SEASON_SEEN] = sum.season;
  const next = DIVISION_NAMES[sum.nextDivision];
  const mode = sceneMode(save.settings.scenes);
  const key = `season|${club.name}|${st.seed}|${sum.season}`;
  if (up) {
    const rises = sum.nextDivision < sum.division;
    return run({
      st, key, mode, script: SCRIPTS.parade,
      plate: {
        tag: `SEASON ${sum.season}`, title: sum.champion ? 'CHAMPIONS!' : 'PROMOTED!', at: PARADE.hit + 0.15,
        chips: [{ text: rises ? `UP TO THE ${upper(next)}` : `KINGS OF THE ${upper(next)}`, kind: 'gold' }],
      },
      build: (look) => new ParadeStage(sceneClub(save, club, st.ground), sum.champion ? 'CHAMPIONS' : 'GOING UP', rises ? `WELCOME TO THE ${upper(next)}` : `${upper(club.name)} TOWN`, look),
    }, done);
  }
  return run({
    st, key, mode, script: SCRIPTS.relegation,
    plate: { tag: `DOWN TO THE ${upper(next)}`, title: 'WE GO AGAIN', at: DOWN.up + 0.2 },
    build: (look) => new RelegationStage(sceneClub(save, club, st.ground), look),
  }, done);
}

/** The part of the ground whose NOW OPEN card is waiting (meta/career.ts buildWeek), or null. */
export function openedPart(st: CareerState): PartId | null {
  const m = st.story.moments.find((x) => x.kind === 'build');
  if (!m) return null;
  for (const id of PART_IDS) {
    const name = partDef(id).steps[(st.ground.built[id] ?? 0) - 1]?.name;
    if (name && m.text.includes(`THE ${name} IS`)) return id;
  }
  return null;
}

/** A part of the ground opened: the ribbon, the lights, the seats filling. `asked`: the player just finished it himself (never put off). */
export function playStandOpen(save: SaveData, st: CareerState, part: PartId, done: () => void, asked = false): boolean {
  const club = st.club;
  if (!club) {
    done();
    return false;
  }
  const level = st.ground.built[part] ?? 1;
  const def = partDef(part);
  const step = def.steps[level - 1];
  return run({
    st, yields: !asked, take: `stand:${part}`, key: `stand|${club.name}|${st.seed}|${part}|${level}`, mode: sceneMode(save.settings.scenes), script: SCRIPTS.stand,
    plate: {
      tag: 'NOW OPEN', title: step?.name ?? def.name, at: STAND.roar + 0.1,
      chips: step?.seats ? [{ text: `+${coins(step.seats)} SEATS`, kind: 'good' }] : [{ text: upper(def.does), kind: 'good' }],
    },
    build: (look) => new StandStage(sceneClub(save, club, st.ground), part, look),
  }, done);
}

/** A cup lifted, or a final lost. `cup`: its name in capitals. `key`: which one (a season's cup plays once). */
export function playCup(save: SaveData, st: CareerState, won: boolean, cup: string, key: string, done: () => void): boolean {
  const club = st.club;
  if (!club) {
    done();
    return false;
  }
  return run({
    st, key: `cup|${club.name}|${st.seed}|${key}|${won}`, mode: sceneMode(save.settings.scenes), script: won ? SCRIPTS.cupwon : SCRIPTS.finallost,
    plate: won
      ? { tag: cup, title: 'CHAMPIONS!', chips: [{ text: 'THE CUP IS YOURS', kind: 'gold' }], at: CUP.hit + 0.2 }
      : { tag: `${cup} FINAL`, title: 'SO CLOSE', chips: [{ text: 'BACK FOR IT NEXT SEASON' }], at: LOST.pull + 0.3 },
    build: (look) => new CupStage(sceneClub(save, club, st.ground), won, look),
  }, done);
}

// ------------------------------------------------------------------ dev

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __scenes: unknown }).__scenes = {
    get active() { return sceneActive(); },
    skip: skipScene,
    /** Hold the scene on screen at `t` seconds (null: run it). */
    hold(t: number | null) { devHold = t; },
    /** The big ones on demand (the phone lab times them): `__scenes.play.cup(save, st, true, 'BLOCKY CUP', 'x', done)`. */
    play: { cup: playCup, forfeit: playForfeit, season: playSeasonEnd, stand: playStandOpen, sold: playSold, talk: playTalk },
  };
}
