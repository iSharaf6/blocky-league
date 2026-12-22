/**
 * Runs the press conference (meta/press.ts: the questions and what the answers do; game/pressRoom.ts: the running
 * order; render/pressStage.ts: the room). Drawn by the game's own renderer over the whole frame (World.overlay), with
 * the words on a screen of its own over the menus: the reporter's question top left, the three answers down the right
 * under the thumb, then what the answer was worth, and one last card.
 *
 * Touch, mouse, keys (1 2 3, the arrows, ENTER, ESC) and a controller (it is a `.screen`, so ui/padNav.ts steers it).
 * SKIP is always there and costs nothing: what was answered counts, the rest never happened. If it can't run (no
 * renderer, a lost context) the match simply starts.
 */
import type { AppContext } from '../app';
import { sfx } from '../audio/sfx';
import { hashString } from '../core/rng';
import { HIT_S, PressClock, REPORTERS, askerOf, pickAct, type PressPhase } from '../game/pressRoom';
import { nextMatch, type CareerState, type NextMatch } from '../meta/career';
import {
  FIT, MOOD_TEXT, VERDICT, WHY, fillPress, finishPress, pressCaptain, pressContext, pressDue, pressGain, pressKey, pressLine, pressOf, pressQuestions,
  type Fit, type PressAnswer, type PressContext, type PressGain, type PressQuestion, type PressResult, type PressTone,
} from '../meta/press';
import { storyTag } from '../meta/story';
import { styleSide } from '../meta/style';
import { ads } from '../platform/ads';
import { buzz } from '../platform/haptics';
import { PressStage } from '../render/pressStage';
import { World } from '../render/world';
import { pixelIcon } from './pixelIcons';
import { escHtml } from './text';
import './pressRoom.css';

/** Never on a portal's first visit (main.ts says so once, as the game loads). */
let firstVisit = false;
export function notePressVisit(first: boolean): void {
  firstVisit = first;
}

let current: { finish(): void } | null = null;
/** How each tone was acted last (game/pressRoom.ts pickAct): never the same twice running. */
const lastAct: Record<PressTone, number> = { fierce: -1, cool: -1, balanced: -1 };

/** Down the side in this order: green sits between red and blue. */
const ORDER: readonly PressTone[] = ['fierce', 'balanced', 'cool'];
const ICON: Record<PressTone, string> = { fierce: 'fire', balanced: 'scales', cool: 'freeze' };
const MOOD_ICON = { nervous: 'sad', angry: 'burst', buzzing: 'star', down: 'sad' } as const;
const FIT_WORD: Record<Fit, string> = { best: 'best', fine: 'fine', flat: 'flat' };

/** What it is before: the plate at the start. */
export function pressOccasion(st: CareerState, nm: NextMatch): string {
  const tag = storyTag(st, nm);
  return tag ? tag.tag : nm.competition === 'league' ? `MATCHDAY ${nm.md + 1}` : nm.label;
}

const chip = (icon: string, text: string, cls = ''): string => `<span class="pr-chip ${cls}">${pixelIcon(icon, 'currentColor', 1.4)}<b>${text}</b></span>`;

function gainChips(g: PressGain, big: boolean): string {
  const out: string[] = [];
  if (g.morale) out.push(chip('happy', `${g.fit === 'best' ? 'EVERYONE' : 'YOUR TEAM'} +${g.morale} MORALE`));
  if (g.extra === 'fans') out.push(chip('flag', 'FULLER STANDS'));
  if (g.extra === 'rivals') out.push(chip('freeze', 'RIVALS 1 WORSE'));
  if (g.extra === 'young') out.push(chip('star', 'YOUNG PLAYERS +3 MORE'));
  if (g.extra === 'coins') out.push(chip('coin', `SPONSORS PAY +${g.coins}`, 'gold'));
  if (g.vow) out.push(chip('trophy', `WIN ${big ? 'IT' : 'TODAY'}: +${g.vow} COINS`, 'gold'));
  return out.length ? out.join('') : chip('okay', 'NOTHING GAINED, NOTHING LOST', 'dull');
}

/**
 * The conference before `nm`, over the hub. `onDone` always comes, once, when it is over or skipped (its answers are in
 * and saved by then). False, and no call, when it can't run.
 */
export function playPress(app: AppContext, st: CareerState, nm: NextMatch, onDone: () => void): boolean {
  const world = World.current;
  const club = st.club;
  const cap = pressCaptain(st);
  if (!world || !club || !cap || current || world.overlay?.full) return false;
  try {
    if (world.renderer.getContext().isContextLost()) return false;
  } catch {
    return false;
  }
  const c: PressContext = pressContext(st, nm);
  const memory = pressOf(st);
  const seed = `${st.seed}|${pressKey(st, nm)}`;
  const list: PressQuestion[] = pressQuestions(c, memory.asked, seed);
  if (!list.length) return false;
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const kit = styleSide(app.save, club.kit, { players: club.squad.slice(0, 11) });
  // (The armband, the crown, the haircut: on him, whoever wears them in the match.)
  if (kit.looks) kit.captain = cap.id;
  let stage: PressStage;
  try {
    stage = new PressStage(cap, kit, { name: club.name, short: club.short, kit: club.kit, sponsor: st.events.sponsor?.name }, reduced || world.quality === 'low');
  } catch (e) {
    if (import.meta.env.DEV) console.error('press room', e);
    return false;
  }

  const clock = new PressClock(list.length, !c.big);
  const cue = stage.cue;
  const answers: PressAnswer[] = [];
  const base = hashString(`${seed}|act`);
  let gain: PressGain | null = null;
  let result: PressResult | null = null;
  let committed = false;
  let over = false;
  let shown: PressPhase | '' = '';
  let hit = false;

  const root = app.menus.root;
  const el = document.createElement('div');
  el.className = 'screen pr-screen';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Press conference');
  el.innerHTML = `<button class="pr-next" type="button" data-a="next" aria-label="Next"></button>
    <div class="pr-title"><b>PRESS CONFERENCE</b><span>${escHtml(pressOccasion(st, nm))}</span></div>
    <div class="pr-ask" hidden><div class="pr-who"><b></b><i></i><em></em></div><p></p></div>
    <span class="pr-mood" hidden></span>
    <div class="pr-side"></div>
    <button class="btn pr-skip" type="button" data-a="close" aria-label="Skip the press conference">SKIP</button>
    <p class="pr-live" role="status" aria-live="polite"></p>`;
  const $ = <T extends HTMLElement>(q: string): T => el.querySelector(q) as T;
  const nextEl = $<HTMLButtonElement>('.pr-next'), titleEl = $('.pr-title'), askEl = $('.pr-ask'), moodEl = $('.pr-mood'), side = $('.pr-side'), live = $('.pr-live');
  const under = [...root.children].filter((x): x is HTMLElement => x instanceof HTMLElement && x.classList.contains('screen'));
  for (const x of under) x.classList.add('pr-under');
  root.appendChild(el);
  // How far in the cards come, so that the camera keeps the captain clear of them.
  const measure = (): void => {
    const all = el.getBoundingClientRect();
    if (all.width > 0) stage.cards = (all.right - side.getBoundingClientRect().left) / all.width;
  };
  measure();
  const sized = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
  sized?.observe(el);
  const prevFocus = document.activeElement as HTMLElement | null;
  prevFocus?.blur?.();
  const prevOverlay = world.overlay;
  world.overlay = stage;
  ads.gameplayStop();

  /** Everything said so far goes in, once. */
  const commit = (): void => {
    if (committed) return;
    committed = true;
    result = finishPress(st, app.save, nm, c, answers, list.map((x) => x.id));
    app.persist();
  };

  const finish = (go: boolean): void => {
    if (over) return;
    over = true;
    current = null;
    window.removeEventListener('keydown', onKey, true);
    sized?.disconnect();
    world.surface.removeEventListener('webglcontextlost', lost);
    if (world.overlay === stage) world.overlay = prevOverlay;
    try {
      stage.dispose();
    } catch {
      // (A stage gone with its context.)
    }
    for (const x of under) x.classList.remove('pr-under');
    el.remove();
    if (go) {
      commit();
      onDone();
    }
  };
  const lost = (): void => finish(true);

  const question = (): PressQuestion => list[clock.i];

  const showAsk = (): void => {
    const qn = question();
    const who = REPORTERS[cue.asker];
    $('.pr-who b').textContent = who.name;
    $('.pr-who i').textContent = who.paper;
    $('.pr-who em').textContent = `${clock.i + 1} OF ${list.length}`;
    $('.pr-ask p').textContent = fillPress(qn.ask, c, qn.id);
    askEl.style.setProperty('--rc', `#${who.colour.toString(16).padStart(6, '0')}`);
    // (Afresh each time: it pops in again.)
    askEl.hidden = true;
    void askEl.offsetWidth;
    askEl.hidden = false;
    side.innerHTML = '';
    side.className = 'pr-side';
    moodEl.hidden = true;
    live.textContent = `${who.name}, ${who.paper}: ${fillPress(qn.ask, c, qn.id)}`;
    sfx.spawnBlip();
    sfx.duck(0.3, 12);
  };

  const showAnswers = (): void => {
    const qn = question();
    side.className = 'pr-side pr-answers';
    side.innerHTML = ORDER.map((t, i) => {
      const vow = qn.vow === t ? pressGain(qn, t, c).vow : 0;
      return `<button class="pr-ans ${t}" type="button" data-t="${t}" style="--at:${i * 0.05}s">
          <span class="pr-ic">${pixelIcon(ICON[t], '#fff', 3)}</span>
          <span class="pr-tx"><small>${t.toUpperCase()}</small><b>${escHtml(fillPress(qn[t], c, qn.id))}</b>${vow ? `<i class="pr-vow">PROMISE A WIN FOR +${vow}</i>` : ''}</span>
        </button>`;
    }).join('');
    // (The first two conferences say what the clue is for.)
    moodEl.innerHTML = `${pixelIcon(MOOD_ICON[qn.mood], 'currentColor', 1.5)}<b>${escHtml(c.captain)} ${MOOD_TEXT[qn.mood]}</b>${memory.n < 2 ? '<i>WHAT DOES HE NEED TO HEAR?</i>' : ''}`;
    moodEl.className = `pr-mood ${qn.mood}`;
    moodEl.hidden = false;
    if (root.classList.contains('pad-nav')) side.querySelector<HTMLElement>('.pr-ans')?.focus({ preventScroll: true });
  };

  const showVerdict = (): void => {
    if (!gain) return;
    const a = answers[answers.length - 1];
    const qn = question();
    const n = memory.n + clock.i;
    side.className = `pr-side pr-verdict ${FIT_WORD[gain.fit]}`;
    side.innerHTML = `<div class="pr-card">
        <b class="pr-v">${pressLine(VERDICT[gain.fit], memory.n, clock.i)}</b>
        <p class="pr-why">${escHtml(pressLine(WHY[qn.mood][a.tone], n, 0).replace('{CAP}', c.captain))}</p>
        <div class="pr-chips">${gainChips(gain, c.big)}</div>
      </div>`;
    live.textContent = side.textContent;
    if (gain.fit === 'best') {
      sfx.applause(0.7);
      if (a.tone !== 'balanced') sfx.cheer(0.5);
      if (gain.coins) sfx.coin();
      buzz('success');
    } else if (gain.fit === 'fine') sfx.applause(0.25);
    // (Flat: not a sound. The room says it.)
  };

  const showDone = (): void => {
    commit();
    askEl.hidden = true;
    moodEl.hidden = true;
    const r = result;
    side.className = 'pr-side pr-final';
    $('.pr-skip').hidden = true;
    if (!r) {
      side.innerHTML = '<button class="btn btn-go btn-lg pr-go" type="button" data-a="go">TO THE PITCH</button>';
      return;
    }
    const rows: string[] = [];
    if (r.lift) rows.push(chip('bolt', 'EVERY PLAYER +1 TODAY', 'big'));
    if (r.morale) rows.push(chip('happy', `MORALE +${r.morale}`));
    if (r.fans) rows.push(chip('flag', 'FULLER STANDS'));
    if (r.rivals) rows.push(chip('freeze', 'RIVALS 1 WORSE'));
    if (r.coins) rows.push(chip('coin', `+${r.coins} COINS`, 'gold'));
    if (r.vow) rows.push(chip('trophy', `WIN: +${r.vow} COINS`, 'gold'));
    if (!rows.length) rows.push(chip('okay', 'NOTHING GAINED, NOTHING LOST', 'dull'));
    const s = r.style;
    const head = r.levelUp ? 'LEVEL UP!' : r.lift ? 'TEAM READY!' : r.right ? 'GOOD TALK' : 'OH WELL';
    const from = r.levelUp || r.was.level !== s.level ? 0 : r.was.k;
    side.innerHTML = `<div class="pr-card">
        <b class="pr-v">${head}</b>
        <div class="pr-chips">${rows.join('')}</div>
        <div class="pr-style ${s.tone}${r.levelUp ? ' up' : ''}">
          <span class="pr-sh"><small>MANAGER STYLE</small><i>${s.level >= 3 ? 'TOP LEVEL' : `LEVEL ${s.level} OF 3`}</i></span>
          <span class="pr-bar"><i style="--from:${(from * 100).toFixed(1)}%;--to:${(s.k * 100).toFixed(1)}%"></i><b>${s.title}</b></span>
          <span class="pr-perk">${r.levelUp ? 'NEW: ' : s.level ? '' : 'LEVEL 1: '}${s.perk}</span>
        </div>
        <button class="btn btn-go btn-lg pr-go" type="button" data-a="go">TO THE PITCH</button>
      </div>`;
    live.textContent = side.textContent;
    if (r.levelUp) {
      sfx.objectiveDone();
      buzz('win');
    } else if (r.lift) sfx.cheer(0.9);
    if (r.lift) sfx.applause(0.8);
    if (root.classList.contains('pad-nav')) side.querySelector<HTMLElement>('.pr-go')?.focus({ preventScroll: true });
  };

  const answer = (tone: PressTone): void => {
    const qn = question();
    const g = pressGain(qn, tone, c);
    // (The reporters' own picture is for an answer they loved, or a promise: a shrug is not worth the wait.)
    if (over || !clock.answer(tone, g.fit === 'best' || g.vow > 0)) return;
    answers.push({ id: qn.id, tone });
    gain = g;
    const act = pickAct(base + clock.i * 7 + memory.n, lastAct[tone]);
    lastAct[tone] = act;
    cue.tone = tone;
    cue.act = act;
    cue.fit = FIT[qn.mood][tone];
    cue.good = answers.filter((a) => FIT[list.find((x) => x.id === a.id)!.mood][a.tone] === 'best').length / list.length;
    hit = false;
    // The picked one stays a moment, the others go; the question has been answered.
    side.classList.add('picked');
    side.querySelector(`.pr-ans.${tone}`)?.classList.add('on');
    moodEl.hidden = true;
    sfx.click();
    buzz('tap');
    if (tone === 'cool') sfx.whoosh();
  };

  /** The moment it lands. */
  const land = (): void => {
    if (hit) return;
    hit = true;
    askEl.hidden = true;
    if (cue.tone === 'fierce') {
      sfx.thump();
      if (cue.fit !== 'flat') sfx.gasp();
      buzz('success');
    }
    showVerdict();
  };

  const enter = (): void => {
    if (shown === clock.phase) return;
    const was = shown;
    shown = clock.phase;
    const qn = question();
    if (qn) cue.mood = qn.mood;
    nextEl.hidden = clock.phase === 'choose' || clock.phase === 'done';
    switch (clock.phase) {
      case 'ask':
        titleEl.classList.add('off');
        cue.asker = askerOf(qn.id, clock.i, memory.n);
        showAsk();
        break;
      case 'choose': showAnswers(); break;
      case 'act': break;
      case 'room':
        land();
        if (cue.fit === 'best' && cue.tone === 'fierce') sfx.cheer(0.8);
        break;
      case 'done':
        if (was !== 'done') showDone();
        break;
      default: break;
    }
  };

  const step = (dt: number): void => {
    if (over) return;
    if (!el.isConnected) {
      finish(false);
      return;
    }
    clock.tick(dt);
    enter();
    if (clock.phase === 'act' && clock.t >= HIT_S) land();
    cue.phase = clock.phase;
    cue.t = clock.t;
    cue.time = clock.time;
  };
  stage.onFrame = (dt) => {
    try {
      step(dt);
    } catch (e) {
      if (import.meta.env.DEV) console.error('press room', e);
      // A fault in the show never keeps a player from his match.
      finish(true);
    }
  };

  el.addEventListener('pointerdown', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (b && b !== nextEl) return;
    e.preventDefault();
    if (clock.tap()) enter();
  });
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const b = (e.target as Element).closest<HTMLElement>('button');
    if (!b) return;
    if (b === nextEl) {
      // (A controller's or a screen reader's press: a finger's was answered on its way down.)
      if (e.detail === 0 && clock.tap()) enter();
    } else if (b.dataset.t) answer(b.dataset.t as PressTone);
    else if (b.dataset.a === 'go' || b.dataset.a === 'close') {
      sfx.click();
      finish(true);
    }
  });
  const onKey = (e: KeyboardEvent): void => {
    // (A modal: no key reaches the hub underneath.)
    e.stopImmediatePropagation();
    if (e.key === 'Tab') return;
    e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape') {
      finish(true);
      return;
    }
    const go = e.code === 'Enter' || e.code === 'NumpadEnter' || e.code === 'Space';
    if (clock.phase === 'done') {
      if (go) finish(true);
      return;
    }
    if (clock.phase === 'choose') {
      const btns = [...side.querySelectorAll<HTMLElement>('.pr-ans')];
      const at = btns.indexOf(document.activeElement as HTMLElement);
      const n = /^(Digit|Numpad)([123])$/.exec(e.code);
      if (n) answer(ORDER[Number(n[2]) - 1]);
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') btns[(at + 1) % btns.length]?.focus();
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') btns[(at + btns.length - (at < 0 ? 0 : 1)) % btns.length]?.focus();
      else if (go) (btns[at] ?? btns[0])[at < 0 ? 'focus' : 'click']();
      return;
    }
    if (go && clock.tap()) enter();
  };
  window.addEventListener('keydown', onKey, true);
  world.surface.addEventListener('webglcontextlost', lost);
  current = { finish: () => finish(true) };
  if (import.meta.env.DEV) {
    /** Dev (`__press`): where it is, hold it still at a moment, let it run. */
    (window as unknown as { __press: unknown }).__press = {
      clock, cue, stage, c, list, answers, answer,
      step,
      hold: (on: boolean) => { stage.onFrame = on ? null : step; },
      enter: () => { cue.phase = clock.phase; cue.t = clock.t; cue.time = clock.time; enter(); },
      result: () => result,
    };
  }
  sfx.whoosh();
  sfx.applause(0.35);
  sfx.duck(0.35, 10);
  return true;
}

/** Skip the conference on screen, if there is one. */
export function skipPress(): void {
  current?.finish();
}

/** Will the reporters be here before this match? */
export function pressComing(app: AppContext, st: CareerState, nm: NextMatch | null): boolean {
  return pressDue(st, nm, app.save.settings.pressRoom ?? 'on', firstVisit);
}

/**
 * PLAY was tapped (ui/career.ts playMatchday): if there is a conference before this match, hold the kick-off, play it,
 * and call `kickOff` when it is over. True: held. The match it was for is marked, so `kickOff` can ask again.
 */
export function pressBefore(app: AppContext, st: CareerState, kickOff: () => void): boolean {
  if (current) return true;
  let nm: NextMatch | null = null;
  try {
    nm = nextMatch(st);
  } catch {
    nm = null;
  }
  if (!nm || !pressComing(app, st, nm)) return false;
  return playPress(app, st, nm, kickOff);
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  /** Dev (the phone lab): a conference now, whatever the calendar says. */
  (window as unknown as { __pressNow: unknown }).__pressNow = (app: AppContext, st: CareerState, done: () => void) => playPress(app, st, nextMatch(st)!, done);
}
