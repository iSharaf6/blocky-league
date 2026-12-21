/**
 * AWARDS NIGHT on screen (game/awardsNight.ts is the running order, render/awardsStage.ts the stage): the season
 * review's cards, each award's name plate, SKIP ALL, and the tap (or SPACE) that moves on. Mounted over the season's
 * summary when the player asks for it (AWARDS NIGHT, beside START); by itself the season's end shows one winner only
 * (`only`), and nothing at all where the show can't run.
 *
 * CrazyGames: nothing is being played here (the menus), so gameplay stays stopped (ads.gameplayStop, said again in
 * case). Every word is upper case on a solid block; no dots, dashes or emojis between facts.
 */
import { sfx } from '../audio/sfx';
import { CEREMONY_ORDER, NightClock, beatSeconds, nameSize, nightBeats, plateOf, reviewCardAt, reviewLines, type Beat, type ReviewLine } from '../game/awardsNight';
import type { AwardKind, SeasonAward } from '../meta/awards';
import { YOU, leagueClubs, rivalSquad, type CareerState } from '../meta/career';
import { ads } from '../platform/ads';
import { buzz } from '../platform/haptics';
import { crestFor, crestPixels } from '../core/crest';
import { hashString } from '../core/rng';
import { plainName } from '../core/displayName';
import { stadiumParts } from '../meta/ground';
import { AwardsStage, type StageWinner } from '../render/awardsStage';
import { cssHex } from '../render/palette';
import { World, type Quality } from '../render/world';
import type { PlayerDef } from '../sim/types';
import { esc, onMetaClose } from './club';
import './awardsNight.css';

const ACCENT: Record<AwardKind, string> = { boot: '#ffd23a', assists: '#7fe0ff', glove: '#3cc15a', pots: '#ffd23a', young: '#ff8a2a' };
const STATS = { pace: 50, shooting: 50, passing: 50, dribbling: 50, defending: 50, keeping: 50, stamina: 80 };

/** Who stands on the stage for `a`: his own look, in his own club's kit (yours in yours). */
export function winnerOf(st: CareerState, a: SeasonAward): StageWinner & { number?: number } {
  const clubs = leagueClubs(st);
  const club = clubs.find((c) => c.id === (a.mine ? YOU : a.club)) ?? clubs.find((c) => c.id === a.club);
  const kit = club?.kit ?? st.club!.kit;
  let def: PlayerDef | undefined;
  if (a.mine || club?.id === YOU) def = st.club?.squad.find((p) => p.id === a.id);
  else if (club) {
    try {
      def = rivalSquad(club).find((p) => p.id === a.id);
    } catch {
      def = undefined;
    }
  }
  const keeper = a.role === 'GK';
  return {
    def: def ?? { id: a.id, name: a.name, number: 0, role: a.role, stats: STATS, look: { skin: 2, hair: 1, hairColor: 1, beard: 0, boots: 0x1c1c22 } },
    kit,
    keeper,
    number: def?.number,
  };
}

export interface NightOptions {
  quality: Quality;
  /** Just this one, with no season review before it: the season's end shows one winner, the rest is the player's own tap. */
  only?: SeasonAward;
  /** The show is over (watched, skipped, or it could not go on). */
  onDone: () => void;
}

/** The winner the season's end shows by itself: the biggest award one of yours won, else the player of the season. */
export function starAward(list: readonly SeasonAward[]): SeasonAward | undefined {
  const by = (k: AwardKind): number => CEREMONY_ORDER.indexOf(k);
  return [...list].sort((a, b) => Number(b.mine) - Number(a.mine) || by(b.kind) - by(a.kind))[0];
}

function reviewHtml(lines: readonly ReviewLine[]): string {
  return lines
    .map(
      (l, i) => `<div class="an-rc t-${l.tone}" style="--at:${reviewCardAt(i).toFixed(2)}s">
        <span class="an-rl">${esc(l.label)}</span><b class="an-rv">${esc(l.value)}</b><span class="an-rn">${esc(l.note)}</span>
      </div>`,
    )
    .join('');
}

/** Play the night over `root` (the summary screen). False when it can't (no awards to give, or no stage). */
export function playAwardsNight(root: HTMLElement, st: CareerState, opt: NightOptions): boolean {
  const sum = st.summary;
  const list = sum?.awards ?? [];
  if (!sum || !st.club || !list.length) return false;
  const beats = nightBeats(opt.only ? [opt.only] : list, !opt.only);
  const kinds = beats.flatMap((b) => (b.kind === 'award' ? [b.award.kind] : []));
  // Drawn by the game's own renderer, over everything (World.overlay): no world, no show (the card instead).
  const world = World.current;
  if (!world || world.overlay?.full) return false;
  const club = st.club;
  let stage: AwardsStage;
  const winners = new Map(list.map((a) => [a.kind, winnerOf(st, a)]));
  try {
    stage = new AwardsStage(opt.quality, {
      name: club.name,
      short: club.short,
      kit: club.kit,
      crest: crestPixels(crestFor(club.name, club.short, club.kit), club.short, club.name),
      level: st.stadium,
      parts: stadiumParts(st.ground),
      seed: hashString(`${st.seed}|awards|${sum.season}`),
    });
  } catch {
    return false;
  }
  // (Every winner built and, with the ground, compiled before the first frame: no hitch when an award starts.)
  try {
    stage.prepare(winners, world.renderer);
  } catch {
    stage.dispose();
    return false;
  }
  const review = reviewLines(st);
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  const wrap = document.createElement('div');
  wrap.className = 'an-wrap';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', `Season ${sum.season} awards night`);
  wrap.innerHTML = `<div class="an-top">
      <span class="an-tag"><b>AWARDS NIGHT</b><i class="an-count"></i></span>
      ${opt.only ? '' : '<button class="btn an-skip" type="button" data-a="skip">SKIP ALL</button>'}
    </div>
    <div class="an-review" hidden></div>
    <div class="an-plate" hidden></div>
    <span class="an-hint">${coarse ? 'TAP' : 'SPACE'} ${opt.only ? 'TO SKIP' : 'FOR NEXT'}</span>
    <p class="an-live" role="status" aria-live="polite"></p>`;
  root.appendChild(wrap);
  // The stage shows through: the summary under the layer is hidden while it is up (ui/awardsNight.css .an-on).
  root.classList.add('an-on');
  const prevOverlay = world.overlay;
  world.overlay = stage;
  const countEl = wrap.querySelector('.an-count') as HTMLElement;
  const reviewEl = wrap.querySelector('.an-review') as HTMLElement;
  let plateEl = wrap.querySelector('.an-plate') as HTMLElement;
  const liveEl = wrap.querySelector('.an-live') as HTMLElement;

  // Nothing is played while it is up (it never is in the menus: said again in case).
  ads.gameplayStop();

  const clock = new NightClock(beats);
  let time = 0;
  let shown = -1;
  let lifted = false;
  let over = false;
  /** Dev only (`__night.hold(2, 0.8)`): the show held on a beat at a moment, for screenshots. */
  let held: { i: number; k: number } | null = null;
  if (import.meta.env.DEV) {
    (window as unknown as { __night?: unknown }).__night = {
      hold: (i: number, k: number) => (held = { i: Math.max(0, Math.min(beats.length - 1, i)), k }),
      play: () => (held = null),
      state: () => ({ i: clock.i, k: clock.k, done: clock.done, beats: beats.map((b) => (b.kind === 'review' ? 'review' : b.award.kind)) }),
      /** Milliseconds a frame of the beat on costs (drawn `n` times back to back, the GPU waited for). */
      bench: (n = 60) => {
        const b = clock.beat;
        if (!b) return 0;
        const t0 = performance.now();
        const onFrame = stage.onFrame;
        stage.onFrame = null;
        for (let i = 0; i < n; i++) {
          stage.frame(b.kind, clock.k, time + i / 60, 1 / 60);
          stage.draw(world.renderer);
        }
        stage.onFrame = onFrame;
        world.renderer.getContext().finish();
        return (performance.now() - t0) / n;
      },
    };
  }

  const setBeat = (b: Beat) => {
    lifted = false;
    if (b.kind === 'review') {
      stage.showReview(kinds);
      countEl.textContent = 'SEASON REVIEW';
      reviewEl.innerHTML = reviewHtml(review);
      reviewEl.hidden = false;
      plateEl.hidden = true;
      liveEl.textContent = review.map((l) => `${l.label} ${l.value} ${l.note}`).join(', ');
      sfx.whoosh();
      return;
    }
    const a = b.award;
    const w = winners.get(a.kind)!;
    stage.showAward(a.kind, w);
    countEl.textContent = opt.only ? `SEASON ${sum.season}` : `${b.i + 1} OF ${b.n}`;
    reviewEl.hidden = true;
    reviewEl.innerHTML = '';
    const p = plateOf(a, w.number);
    // (A fresh element each time: its slide in plays again.)
    const fresh = plateEl.cloneNode(false) as HTMLElement;
    fresh.className = `an-plate${p.mine ? ' mine' : ''}`;
    fresh.style.setProperty('--ac', ACCENT[a.kind]);
    fresh.style.setProperty('--kc', cssHex(w.kit.shirt));
    fresh.innerHTML = `<span class="an-pt">${esc(p.title)}</span><b class="an-pn ${nameSize(plainName(p.name))}">${esc(plainName(p.name))}</b><span class="an-ps"><em>${esc(p.stat)}</em><i class="an-club">${esc(p.club)}</i></span>`;
    fresh.hidden = false;
    plateEl.replaceWith(fresh);
    plateEl = fresh;
    liveEl.textContent = `${p.title}, ${plainName(p.name)}, ${p.stat}, ${p.club}`;
    sfx.whoosh();
    sfx.applause(0.5);
  };

  const finish = (done: boolean) => {
    if (over) return;
    over = true;
    window.removeEventListener('keydown', key, true);
    world.surface.removeEventListener('webglcontextlost', lost);
    if (world.overlay === stage) world.overlay = prevOverlay;
    try {
      stage.dispose();
    } catch {
      // (A stage already gone with its context.)
    }
    wrap.remove();
    root.classList.remove('an-on');
    if (done) opt.onDone();
  };

  // The show moves on once per frame the world draws (stage.onFrame, from World.render: one clock, no frame of its own).
  const tick = (dt: number) => {
    if (over) return;
    if (!wrap.isConnected) {
      finish(false);
      return;
    }
    try {
      if (held) {
        clock.i = held.i;
        clock.t = held.k * beatSeconds(beats[held.i]);
      } else clock.tick(dt);
      time += dt;
      const b = clock.beat;
      if (!b) {
        finish(true);
        return;
      }
      if (clock.i !== shown) {
        shown = clock.i;
        setBeat(b);
      }
      if (b.kind === 'award' && !lifted && clock.k >= 0.62) {
        lifted = true;
        sfx.cheer(1.2);
        if (b.award.mine) {
          sfx.fanfare('trophy');
          buzz('win');
        } else sfx.applause(0.8);
      }
      stage.frame(b.kind, clock.k, time, dt);
    } catch {
      // A stage that cannot draw (a fault): straight on to the card.
      finish(true);
    }
  };
  stage.onFrame = tick;

  const next = () => {
    if (over) return;
    clock.next();
    if (clock.done) finish(true);
  };
  const skipAll = () => {
    if (over) return;
    clock.skipAll();
    finish(true);
  };
  const key = (e: KeyboardEvent) => {
    if (!wrap.isConnected) {
      window.removeEventListener('keydown', key, true);
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      e.stopPropagation();
      if (!e.repeat) next();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      skipAll();
    }
  };
  wrap.addEventListener('click', (e) => {
    e.stopPropagation();
    if ((e.target as Element).closest('[data-a=skip]')) {
      sfx.click();
      skipAll();
    } else next();
  });
  // The graphics context lost part way: the card instead (main.ts brings the world back as it always does).
  const lost = () => finish(true);
  world.surface.addEventListener('webglcontextlost', lost);
  window.addEventListener('keydown', key, true);
  // The summary closed under it some other way: let the stage go (no card: there is no screen for it).
  onMetaClose(() => finish(false));
  return true;
}
