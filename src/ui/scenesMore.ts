/**
 * Runs the second dozen of short scenes (game/scenes/more.ts says when each plays, how long it is and what is heard;
 * render/scenes/more*.ts draw them) on the shared scene player (ui/scenes.ts): the first day, the cup draw, the derby
 * face off, the hat trick ball, a first shirt, a hospital visit, a new contract, a crisis meeting, a lap of honour, a
 * snowball fight, pre season and deadline day.
 *
 * Everything a scene is about has already happened and been saved. `done` always comes exactly once: watched, skipped,
 * switched off, not its turn, or a fault in the drawing. A tap or SPACE skips; in the draw it first picks a ball, and in
 * the stare it is the stare. Only the face off gives anything: a fuller home end for this one match, or a point of
 * morale away (both of them things meta/events.ts and meta/morale.ts already did).
 */
import type { AppContext } from '../app';
import { sfx } from '../audio/sfx';
import { crestFor, crestPixels } from '../core/crest';
import type { SaveData } from '../core/save';
import { SceneClock, sceneMode, type CueId, type SceneMode } from '../game/scenes/core';
import {
  DRAW, FACE, LAST, MORE, blinkAt, deadlineDay, drawTone, faceOffDue, hospitalDue, hubScene, markHubScene, markSnow, moreCues, moreCut, preSeasonDue, renewed, snowDue, stareTap,
  type DrawTone, type HubScene, type LastMatch, type MoreCueId, type MoreId, type MoreSound,
} from '../game/scenes/more';
import { rotaAllows, rotaRecent, rotaTake, sceneToday } from '../game/scenes/rota';
import { DIVISION_NAMES, clubRating, nextMatch, type CareerState, type NextMatch } from '../meta/career';
import { ROUND_NAMES } from '../meta/cup';
import type { EventCard, EventChoice } from '../meta/events';
import type { MatchFacts } from '../meta/life';
import { playerAge, townOf } from '../meta/market';
import { addMorale } from '../meta/morale';
import { pressKey, pressOf } from '../meta/press';
import { isDerby } from '../meta/story';
import { captainOf } from '../meta/style';
import { buzz } from '../platform/haptics';
import type { SceneStage, StageLook } from '../render/sceneStage';
import type { SceneClub } from '../render/scenes/ground';
import { BeachStage } from '../render/scenes/moreBeach';
import { ContractStage } from '../render/scenes/moreContract';
import { CrisisStage } from '../render/scenes/moreCrisis';
import { CupDrawStage } from '../render/scenes/moreCupDraw';
import { DeadlineStage } from '../render/scenes/moreDeadline';
import { FaceOffStage, type FaceSide } from '../render/scenes/moreFaceOff';
import { FirstDayStage } from '../render/scenes/moreFirstDay';
import { FirstShirtStage } from '../render/scenes/moreFirstShirt';
import { HatTrickStage } from '../render/scenes/moreHatTrick';
import { HospitalStage } from '../render/scenes/moreHospital';
import { LapStage } from '../render/scenes/moreLap';
import { SnowStage } from '../render/scenes/moreSnow';
import { surname } from '../render/scenes/paint';
import { World } from '../render/world';
import { plateText } from '../game/signingUnveil';
import type { PlayerDef, TeamDef } from '../sim/types';
import { pressComing } from './pressRoom';
import { canDraw, closing, fitTitle, heldAt, lookNow, open, plateDiv, plateHtml, play, sceneActive, sceneClub, type ScenePlate } from './scenes';
import './scenesMore.css';

const OWN: ReadonlySet<string> = new Set<MoreSound>([
  'motor', 'bang', 'jingle', 'snap', 'creak', 'roll', 'sting', 'sneeze', 'scribble', 'snore', 'rip', 'beep', 'hoist', 'drip', 'snow', 'splat', 'gull', 'claws', 'phones', 'fax', 'tick', 'camera',
  'heart', 'murmur', 'wind',
]);
/** The ones you feel as well. */
const BUZZ: ReadonlySet<string> = new Set<MoreSound>(['bang', 'snap', 'splat']);

/** Hear one (a sound never stops a scene). */
function hear(id: MoreCueId): void {
  if (!OWN.has(id)) {
    play(id as CueId);
    return;
  }
  try {
    sfx.moreSound(id as MoreSound);
    if (id === 'heart') buzz('tap');
    else if (BUZZ.has(id)) buzz('tackle');
  } catch {
    // (No sound here.)
  }
}

const upper = (s: string): string => plateText(s);
const plural = (n: number, one: string): string => `${n} ${one}${n === 1 ? '' : 'S'}`;

interface MoreRun {
  id: MoreId;
  mode: SceneMode;
  st: CareerState;
  /** It had to ask the rota first. */
  optional?: boolean;
  plate: Omit<ScenePlate, 'at'>;
  build: (look: StageLook) => SceneStage;
  /** Called as it goes on screen. */
  started?: () => void;
}

/** Can one be drawn at all just now? */
const clear = (mode: SceneMode): boolean => {
  if (mode === 'off' || sceneActive()) return false;
  const now = canDraw();
  return now.renderer && !now.lost && !now.busy;
};

/** Build its stage, or null when it will not. */
function make<S extends SceneStage>(build: (look: StageLook) => S): S | null {
  try {
    return build(lookNow(World.current!));
  } catch (e) {
    if (import.meta.env.DEV) console.error('scene', e);
    return null;
  }
}

/** A scene that only plays. True when it is on screen (`done` comes later); false when `done` has already been called. */
function show(r: MoreRun, done: () => void): boolean {
  const today = sceneToday();
  const cut = clear(r.mode) ? moreCut(r.id, r.mode, rotaRecent(r.st, r.id, today)) : null;
  const stage = cut && make(r.build);
  if (!cut || !stage) {
    done();
    return false;
  }
  const script = MORE[r.id];
  const clock = new SceneClock(cut.from, cut.from + cut.seconds, script.holds);
  let plated = false;
  const ok = open({
    stage, cap: cut.seconds + (script.holds?.length ?? 0) * 0.1, label: [r.plate.tag, r.plate.title].filter(Boolean).join(', '), html: plateDiv(r.plate),
    press: () => true,
    tick: (dt, layer) => {
      const held = heldAt();
      const was = clock.step(held === null ? dt : 0);
      const t = held ?? clock.t;
      if (held === null) for (const c of moreCues(script, was, t)) hear(c);
      stage.update(t, held === null ? dt : 0);
      if (!plated && t >= (cut.from > 0 ? Math.min(script.plate, cut.from + cut.seconds * 0.45) : script.plate)) {
        plated = true;
        layer.classList.add('plate-in');
      }
      if (held !== null) return false;
      closing(layer, clock.end - t);
      return clock.done;
    },
  }, done);
  if (!ok) {
    done();
    return false;
  }
  rotaTake(r.st, r.id, today, r.optional);
  r.started?.();
  return true;
}

const setting = (save: SaveData): SceneMode => sceneMode(save.settings.scenes);
const mine = (save: SaveData, st: CareerState): SceneClub => sceneClub(save, st.club!, st.ground);

// ------------------------------------------------------------------ the hub's own (at most one a visit)

/** The last match, noted at full time so the hub can make something of it (never saved: nothing is owed). */
let last: LastMatch | null = null;
export function noteMatch(st: CareerState, f: Pick<MatchFacts, 'my' | 'their' | 'vs' | 'scorers'>): void {
  last = { played: st.events.played, my: f.my, their: f.their, vs: f.vs, scorers: [...f.scorers] };
}

export type AfterScene = 'market' | undefined;

/**
 * Before the hub is drawn: whatever has just happened to the club that deserves a picture, or nothing at all. `then`
 * comes once, at once when there is nothing; with 'market' when deadline day sent you there.
 */
export function playHubScene(app: AppContext, st: CareerState, then: (go?: AfterScene) => void): void {
  const { save } = app;
  const mode = setting(save);
  let s: HubScene | null = null;
  try {
    s = clear(mode) ? hubScene(st, { today: sceneToday(), coins: save.coins, last }) : null;
  } catch {
    // (A career it cannot read: an ordinary day.)
  }
  if (!s) {
    then();
    return;
  }
  markHubScene(st, s);
  const over = (): void => then();
  // (Its mark goes into the save with it: closing the game half way through never brings it back.)
  const started = (): void => app.persist();
  const club = st.club!;
  const who = 'who' in s ? club.squad.find((p) => p.id === (s as { who: string }).who) : undefined;
  switch (s.id) {
    case 'firstday':
      show({
        id: 'firstday', mode, st, started, plate: { tag: 'YOUR FIRST DAY', title: upper(club.name), chips: [{ text: 'IT IS ALL YOURS NOW', kind: 'gold' }] },
        build: (look) => new FirstDayStage(mine(save, st), look),
      }, over);
      return;
    case 'cupdraw':
      playDraw(app, st, s.round, over);
      return;
    case 'lap':
      show({
        id: 'lap', mode, st, optional: true, started,
        plate: s.why === 'derby'
          ? { tag: 'DERBY WINNERS', title: 'THE TOWN IS YOURS', chips: [{ text: `${last?.my ?? 1}:${last?.their ?? 0} AGAINST ${upper(townOf(st.story.rival?.name ?? 'THEM'))}`, kind: 'gold' }] }
          : { tag: 'LAP OF HONOUR', title: 'FIVE IN A ROW', chips: [{ text: 'NOBODY CAN STOP YOU', kind: 'gold' }] },
        build: (look) => new LapStage(mine(save, st), look),
      }, over);
      return;
    case 'hattrick':
      if (who) {
        const { goals } = s;
        show({
          id: 'hattrick', mode, st, optional: true, started, plate: { tag: goals > 3 ? `${goals} GOALS` : 'HAT TRICK', title: surname(who.name), chips: [{ text: 'HE KEPT THE BALL', kind: 'gold' }] },
          build: (look) => new HatTrickStage(mine(save, st), who, look),
        }, over);
        return;
      }
      break;
    case 'crisis':
      show({
        id: 'crisis', mode, st, optional: true, started, plate: { tag: 'FIVE WITHOUT A WIN', title: 'TOGETHER', chips: [{ text: 'IT TURNS TODAY', kind: 'good' }] },
        build: (look) => new CrisisStage(mine(save, st), look),
      }, over);
      return;
    case 'deadline':
      playDeadline(app, st, then);
      return;
  }
  then();
}

// ------------------------------------------------------------------ the cup draw

/** Pick a ball. Whichever you pick, it is the club meta/cup.ts drew long ago. */
function playDraw(app: AppContext, st: CareerState, round: number, done: () => void): void {
  const { save } = app;
  const mode = setting(save);
  const nm = nextMatch(st);
  const club = st.club!;
  if (!nm) {
    done();
    return;
  }
  const r = nm.rival;
  const tone: DrawTone = drawTone(clubRating(club), r.rating, isDerby(st, r.id) || r.name === st.story.rival?.name);
  const name = ROUND_NAMES[round] ?? ROUND_NAMES[0];
  const cut = moreCut('cupdraw', mode)!;
  const stage = make((look) => new CupDrawStage(mine(save, st), { name: r.name, crest: crestPixels(crestFor(r.name, r.short, r.kit), r.short, r.name), colour: r.kit.shirt, colour2: r.kit.shirt2 }, tone, `${name} DRAW`, look));
  if (!stage) {
    done();
    return;
  }
  const script = MORE.cupdraw;
  // (SHORT: the ball is already in his hands.)
  let picked = cut.from > 0;
  let waited = 0;
  let plated = false;
  let told = false;
  let clock = new SceneClock(cut.from, cut.from + cut.seconds, script.holds);
  const pick = (layer: HTMLElement, x?: number, y?: number): void => {
    if (picked) return;
    picked = true;
    stage.choose(x, y);
    clock = new SceneClock(0, cut.seconds, script.holds);
    layer.classList.remove('scm-ask', 'scm-nudge');
    buzz('tap');
  };
  let at: { x: number; y: number } | null = null;
  const point = (e: PointerEvent): void => { at = { x: (e.clientX / Math.max(1, innerWidth)) * 2 - 1, y: 1 - (e.clientY / Math.max(1, innerHeight)) * 2 }; };
  window.addEventListener('pointerdown', point, true);
  const finish = (): void => {
    window.removeEventListener('pointerdown', point, true);
    done();
  };
  const ok = open({
    stage, cap: 0, label: `${name} draw. Pick a ball`,
    html: `<div class="scm-prompt">PICK A BALL</div>${plateDiv({
      tag: name, title: upper(r.name),
      chips: [{ text: tone === 'rival' ? 'YOUR RIVALS' : tone === 'hard' ? 'A TOUGH ONE' : 'YOU CAN BEAT THEM', kind: tone === 'easy' ? 'good' : tone === 'hard' ? 'bad' : 'gold' }, { text: nm.neutral ? 'NEUTRAL GROUND' : nm.userHome ? 'AT HOME' : 'AWAY' }],
    })}`,
    press: (layer, code) => {
      if (picked) return true;
      // (ESC walks past the bowl: they are who they are.)
      if (code === 'Escape') return true;
      pick(layer, code ? undefined : at?.x, code ? undefined : at?.y);
      return false;
    },
    tick: (dt, layer) => {
      const held = heldAt();
      if (!picked && (held === null || held < 0)) {
        stage.update(0, dt);
        waited += dt;
        // (Nobody there? The bowl gets on with it.)
        if (held === null && waited > 9) pick(layer);
        return false;
      }
      layer.classList.remove('scm-ask', 'scm-nudge');
      const was = clock.step(held === null ? dt : 0);
      const t = held ?? clock.t;
      if (held === null) for (const c of moreCues(script, was, t)) hear(c);
      stage.update(t, held === null ? dt : 0);
      if (!told && t >= DRAW.look) {
        told = true;
        if (held === null) hear(tone === 'rival' ? 'sting' : tone === 'hard' ? 'gasp' : 'roar');
      }
      if (!plated && t >= (cut.from > 0 ? DRAW.look : script.plate)) {
        plated = true;
        layer.classList.add('plate-in');
      }
      if (held !== null) return false;
      closing(layer, clock.end - t);
      return clock.done;
    },
  }, finish);
  if (!ok) {
    finish();
    return;
  }
  rotaTake(st, 'cupdraw', sceneToday());
  app.persist();
  if (!picked) document.querySelector('.sc-layer')?.classList.add('scm-ask', 'scm-nudge');
  hear('murmur');
}

// ------------------------------------------------------------------ deadline day

function playDeadline(app: AppContext, st: CareerState, then: (go?: AfterScene) => void): void {
  const { save } = app;
  const mode = setting(save);
  const cut = moreCut('deadline', mode, rotaRecent(st, 'deadline', sceneToday()))!;
  const stage = make((look) => new DeadlineStage(mine(save, st), look));
  if (!stage) {
    then();
    return;
  }
  let go: AfterScene;
  let asked = false;
  let tickAt = 0;
  const script = MORE.deadline;
  const offers = st.tm.sales.reduce((n, s) => n + s.offers.length, 0);
  const clock = new SceneClock(cut.from, LAST.ask, script.holds);
  const ask = (layer: HTMLElement): void => {
    if (asked) return;
    asked = true;
    clock.t = LAST.ask;
    layer.classList.add('scm-choose');
    layer.querySelector<HTMLButtonElement>('.scm-btn')?.focus({ preventScroll: true });
  };
  const ok = open({
    stage, cap: 0, label: 'Deadline day. The window shuts after this match. Open the market, or later',
    html: `<div class="scm-end"><div class="scm-say"><small>THE WINDOW SHUTS AFTER THIS MATCH</small><span>${offers ? plural(offers, 'OFFER') + ' WAITING' : 'DEADLINE DAY'}</span></div>
      <button type="button" class="scm-btn" data-v="market">OPEN THE MARKET</button><button type="button" class="scm-btn later" data-v="later">LATER</button></div>`,
    // (A tap before the end only gets you to the question; ESC, or BACK on a phone, is LATER.)
    press: (layer, code) => {
      if (code === 'Escape') return true;
      if (asked) return false;
      ask(layer);
      return false;
    },
    tap: (el) => {
      if (el.dataset.v === 'market') go = 'market';
      over();
    },
    tick: (dt, layer) => {
      const held = heldAt();
      const was = clock.t;
      if (!asked) clock.step(held === null ? dt : 0);
      const t = held ?? clock.t;
      if (held === null && !asked) for (const c of moreCues(script, was, t)) hear(c);
      stage.update(t, held === null ? dt : 0);
      if (t >= LAST.ask) {
        ask(layer);
        tickAt += dt;
        if (tickAt >= 1 && held === null) {
          tickAt -= 1;
          hear('tick');
        }
      }
      return ended;
    },
  }, () => then(go));
  let ended = false;
  function over(): void { ended = true; }
  if (!ok) {
    then();
    return;
  }
  rotaTake(st, 'deadline', sceneToday(), true);
  app.persist();
}

// ------------------------------------------------------------------ the derby's face off

const side = (name: string, short: string, team: TeamDef, kit: FaceSide['kit'], captain: PlayerDef | undefined): FaceSide => {
  const out = team.players.filter((p) => p.role !== 'GK');
  const cap = captain ?? out[Math.min(5, out.length - 1)] ?? team.players[0];
  return { name, crest: crestPixels(crestFor(name, short, kit), short, name), kit, captain: cap, men: out.filter((p) => p.id !== cap.id).slice(0, 3) };
};

/**
 * In the tunnel before a derby. True when it is on screen: `then` comes when it is over, and the match goes on from
 * there (no press conference straight after it). False, and no call, when this is not a derby for it.
 */
export function faceOffBefore(app: AppContext, st: CareerState, then: () => void): boolean {
  const { save } = app;
  const mode = setting(save);
  const nm: NextMatch | null = nextMatch(st);
  const club = st.club;
  const today = sceneToday();
  if (!nm || !club || !clear(mode) || !faceOffDue(st, nm, today, pressComing(app, st, nm)) || pressOf(st).key === pressKey(st, nm)) return false;
  const own = mine(save, st);
  const [us, them] = nm.userHome ? [nm.home, nm.away] : [nm.away, nm.home];
  const [ourKit, theirKit] = nm.userHome ? [nm.kits[0], nm.kits[1]] : [nm.kits[1], nm.kits[0]];
  // (The strip they really wear today: the away one where it is the away one, and everything the team has on it.)
  const worn = ourKit.shirt === own.kit.shirt ? own.strip : ourKit;
  const cap = club.squad.find((p) => p.id === captainOf({ players: us.players }));
  const blink = blinkAt(st.seed + (st.season?.number ?? 0) * 131 + nm.md * 17);
  const stage = make((look) => new FaceOffStage({ ...side(club.name, club.short, us, worn, cap), crest: own.crest }, side(nm.rival.name, nm.rival.short, them, theirKit, undefined), blink, look, nm.userHome));
  if (!stage) return false;
  const script = MORE.faceoff;
  const from = moreCut('faceoff', mode)!.from;
  const clock = new SceneClock(from, 60, script.holds);
  let end: { how: 'won' | 'early' | 'missed'; at: number } | null = null;
  let plated = false;
  let blinked = false;
  const settle = (how: 'won' | 'early' | 'missed', layer: HTMLElement): void => {
    if (end) return;
    end = { how, at: clock.t };
    stage.settle(how, clock.t);
    layer.classList.remove('scm-ask', 'scm-now');
    let chip = 'NOTHING LOST';
    if (how === 'won') {
      // A little lift, the way it is given everywhere else: a fuller home end for this match, or a point of morale away.
      if (nm.userHome) {
        if (!st.events.fans || st.events.fans.d < 1) st.events.fans = { d: 1, left: 1 };
        chip = 'FULLER STANDS TODAY';
      } else {
        for (const p of club.squad.slice(0, 11)) addMorale(p, 1);
        chip = 'YOUR ELEVEN +1 MORALE';
      }
      app.persist();
    }
    const plate = layer.querySelector<HTMLElement>('.sc-plate');
    if (plate) plate.innerHTML = plateHtml({ tag: 'DERBY DAY', title: how === 'won' ? 'HE BLINKED!' : how === 'early' ? 'TOO SOON' : 'NOBODY BLINKED', chips: [{ text: chip, kind: how === 'won' ? 'good' : undefined }], at: 0 });
    fitTitle(layer);
    if (heldAt() !== null) return;
    if (how === 'won') { hear('whoosh'); buzz('success'); }
  };
  const after: { readonly [k in 'won' | 'early' | 'missed']: readonly [number, MoreCueId][] } = {
    won: [[0.42, 'thud'], [0.46, 'roar'], [0.56, 'flop'], [0.7, 'flop'], [0.86, 'flop'], [0.9, 'pop']],
    early: [[0.02, 'sneeze'], [0.55, 'gasp'], [1.15, 'laugh'], [1.45, 'clap1'], [1.6, 'applause']],
    missed: [[0.45, 'clap1'], [0.6, 'applause']],
  };
  const ok = open({
    stage, cap: 0, label: 'Derby face off. Tap when he blinks',
    html: `<div class="scm-prompt">TAP WHEN HE BLINKS</div>${plateDiv({ tag: 'DERBY DAY', title: 'FACE OFF' })}`,
    press: (layer, code) => {
      if (code === 'Escape') return true;
      if (end) return clock.t - end.at > 0.7;
      const how = stareTap(clock.t, blink);
      // (Before the stare is on, a tap only gets you to it.)
      if (how) settle(how, layer);
      else if (clock.t < FACE.bump) clock.t = FACE.bump - 0.02;
      return false;
    },
    tick: (dt, layer) => {
      const held = heldAt();
      const was = clock.step(held === null ? dt : 0);
      const t = held ?? clock.t;
      if (held === null && !end) for (const c of moreCues(script, was, t)) hear(c);
      if (!end) {
        layer.classList.toggle('scm-ask', t >= FACE.ask - 0.1);
        // (A late hint for whoever missed it: the strip goes green, with half the time still to go.)
        layer.classList.toggle('scm-now', t >= blink + 0.4 && t < blink + FACE.window);
        if (!blinked && t >= blink) { blinked = true; if (held === null) hear('tick'); }
        if (held === null && t > blink + FACE.window) settle('missed', layer);
      }
      stage.update(t, held === null ? dt : 0);
      if (!end || held !== null) return false;
      const u = t - end.at, w = was - end.at;
      for (const [at, id] of after[end.how]) if (at > w && at <= u) hear(id);
      if (!plated && u >= script.plate) {
        plated = true;
        layer.classList.add('plate-in');
      }
      closing(layer, FACE.out - u);
      return u >= FACE.out;
    },
  }, then);
  if (!ok) return false;
  rotaTake(st, 'faceoff', today, true);
  // (The reporters have gone home: one or the other, never both.)
  pressOf(st).key = pressKey(st, nm);
  app.persist();
  if (import.meta.env.DEV) (window as unknown as { __face: unknown }).__face = { blink, settle: (how: 'won' | 'early' | 'missed') => settle(how, document.querySelector<HTMLElement>('.sc-layer')!) };
  return true;
}

// ------------------------------------------------------------------ the ones that answer something you did

/** An academy boy is in the squad (already saved). Then `done`. */
export function playFirstShirt(app: AppContext, st: CareerState, who: PlayerDef, done: () => void): boolean {
  if (!rotaAllows(st, 'firstshirt', sceneToday())) {
    done();
    return false;
  }
  return show({
    id: 'firstshirt', mode: setting(app.save), st, optional: true, started: () => app.persist(),
    plate: { tag: 'FIRST SHIRT', title: surname(who.name), chips: [{ text: `NUMBER ${who.number}`, kind: 'gold' }, { text: `AGE ${playerAge(who)}` }] },
    build: (look) => new FirstShirtStage(mine(app.save, st), who, look),
  }, done);
}

/**
 * An event card has been answered (already saved): a new deal is signed in front of you, or the squad goes to see the man
 * who is hurt. Then `done`. True when one is on screen: it has said what happened, so nothing else needs to.
 */
export function playCardScene(app: AppContext, st: CareerState, card: EventCard, choice: EventChoice, done: () => void): boolean {
  const ward = hospitalDue(st, card, sceneToday());
  const hurt = ward && st.club?.squad.find((p) => p.id === ward.who);
  if (ward && hurt) {
    return show({
      id: 'hospital', mode: setting(app.save), st, optional: true, started: () => app.persist(),
      plate: { tag: 'GET WELL SOON', title: surname(hurt.name), chips: [{ text: `BACK IN ${ward.weeks} MATCHES`, kind: 'good' }] },
      build: (look) => new HospitalStage(mine(app.save, st), hurt, look),
    }, done);
  }
  const deal = renewed(card, choice);
  const who = deal && st.club?.squad.find((p) => p.id === deal.who);
  if (!deal || !who || rotaRecent(st, 'contract', sceneToday())) {
    done();
    return false;
  }
  return show({
    id: 'contract', mode: setting(app.save), st, started: () => app.persist(),
    plate: { tag: 'NEW CONTRACT', title: surname(who.name), chips: [{ text: `SIGNED FOR ${plural(deal.years, 'YEAR')}`, kind: 'good' }] },
    build: (look) => new ContractStage(mine(app.save, st), who, deal.years, look),
  }, done);
}

/** The training ground, opened in December or January: once a season there is no training. Then `done`. */
export function playSnow(app: AppContext, st: CareerState, done: () => void = () => {}): boolean {
  if (!st.club || !snowDue(st, sceneToday(), new Date().getMonth()) || !clear(setting(app.save))) {
    done();
    return false;
  }
  markSnow(st);
  return show({
    id: 'snow', mode: setting(app.save), st, optional: true, started: () => app.persist(),
    plate: { tag: 'TRAINING', title: 'SNOWED OFF', chips: [{ text: 'THEY GOT YOU', kind: 'gold' }] },
    build: (look) => new SnowStage(mine(app.save, st), look),
  }, done);
}

/** A new season has just begun (already saved). Then `done` (its hub). */
export function playPreSeason(app: AppContext, st: CareerState, done: () => void): boolean {
  if (!preSeasonDue(st, sceneToday())) {
    done();
    return false;
  }
  const s = st.season!;
  return show({
    id: 'preseason', mode: setting(app.save), st, started: () => app.persist(),
    plate: { tag: 'PRE SEASON', title: `SEASON ${s.number}`, chips: [{ text: upper(DIVISION_NAMES[s.division]), kind: 'gold' }] },
    build: (look) => new BeachStage(mine(app.save, st), look),
  }, done);
}

// ------------------------------------------------------------------ dev

if (import.meta.env.DEV && typeof window !== 'undefined') {
  (window as unknown as { __more: unknown }).__more = { playHubScene, faceOffBefore, playFirstShirt, playCardScene, playSnow, playPreSeason, noteMatch, playDraw, playDeadline, show, deadlineDay };
}
