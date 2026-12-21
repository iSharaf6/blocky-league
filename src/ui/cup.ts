/**
 * BLOCKY CUP views inside ROAD TO GLORY: the bracket (the hub's BLOCKY CUP tab), the cup's tiles among the FIXTURES and the
 * trophy lift. The cup is part of every career season (rules: meta/cup.ts; the season: meta/career.ts); ui/career.ts
 * plays the ties. (It used to be a mode of its own, with its own entry and hub: retired.)
 */
import type { AppContext } from '../app';
import { sfx } from '../audio/sfx';
import { ads } from '../platform/ads';
import { drawSeen } from '../game/scenes/rota';
import { cupClubs, trophyCount, type CareerState } from '../meta/career';
import { townOf } from '../meta/market';
import {
  CUP_AFTER, CUP_DIV_SCALE, FINISH_NAMES, ROUND_NAMES, ROUND_PRIZE, ROUND_SHORT, ROUND_TIES, TROPHY_PRIZE, champion, cupFinish, cupPrizeTotal,
  userTie, type CupClub, type CupTie, type SeasonCup,
} from '../meta/cup';
import { cssHex } from '../render/palette';
import { buzz } from '../platform/haptics';
import { esc, fmt, mountMeta } from './club';
import { mysteryCrest } from './crest';
import { escBack } from './panes';
import { pixelIcon } from './pixelIcons';
import { scoreHtml, sep } from './text';
import './career.css';

function kitDot(c: CupClub | undefined): string {
  if (!c) return '<i class="mc-kd"></i>';
  return `<i class="mc-kd" style="background:${cssHex(c.kit.shirt)};--kd2:${cssHex(c.kit.shirt2)}"></i>`;
}

/** "DIV 4" after a club from another division than yours (where the giant killings come from). */
function divTag(c: CupClub | undefined, division: number): string {
  return c && c.division !== division ? `<em>DIV ${c.division}</em>` : '';
}

// ------------------------------------------------------------------ before the draw

/** Is `round`'s draw still to come? (meta/cup.ts has it decided; nobody is told before it is made: game/scenes/rota.ts.) */
export function drawToCome(st: CareerState, cup: SeasonCup, round: number): boolean {
  return cup.status === 'active' && round >= cup.round && !drawSeen(st, round);
}

/** When it is made: "DRAW AFTER MATCHDAY 4". */
export const drawWhen = (round: number): string => `DRAW AFTER MATCHDAY ${CUP_AFTER[round]}`;

// ------------------------------------------------------------------ the bracket

/** `hide`: this round is not drawn yet. You are in it, and nobody knows with whom. */
function tieHtml(cup: SeasonCup, t: CupTie, clubs: Map<string, CupClub>, division: number, hide = false): string {
  const you = t.home === cup.user || t.away === cup.user;
  const played = t.winner >= 0;
  const row = (slot: number, goals: number | null, pens: number | null) => {
    if (hide && slot !== cup.user) return `<div class="ct-row tbd">${mysteryCrest(13)}<span>?</span><b></b></div>`;
    if (slot < 0) return '<div class="ct-row tbd"><i class="mc-kd"></i><span>TBD</span><b></b></div>';
    const c = clubs.get(cup.slots[slot]);
    const cls = `${slot === cup.user ? 'me' : ''} ${played ? (t.winner === slot ? 'win' : 'lose') : ''}`;
    return `<div class="ct-row ${cls}">${kitDot(c)}<span>${esc(c?.short ?? '?')}${divTag(c, division)}</span><b>${goals ?? ''}${
      pens !== null ? `<small>(${pens})</small>` : ''
    }</b></div>`;
  };
  const next = !played && you && cup.status === 'active';
  return `<div class="cup-tie${you ? ' you' : ''}${next ? ' next' : ''}">
    ${row(t.home, t.hg, t.pens ? t.pens[0] : null)}${row(t.away, t.ag, t.pens ? t.pens[1] : null)}
  </div>`;
}

/** The draw, QF to the winner, your path highlighted: compact enough for a landscape phone. */
export function cupBracketHtml(cup: SeasonCup, clubs: Map<string, CupClub>, division: number, hidden: (round: number) => boolean = () => false): string {
  // Each round's prize rides on its header (numbers over words): what winning that column pays.
  const pay = (coins: number) => `<small>+${fmt(Math.round(coins * CUP_DIV_SCALE[division]))}</small>`;
  const col = (round: number) =>
    `<div class="cup-col"><h3 class="cup-rh">${ROUND_SHORT[round]}${pay(ROUND_PRIZE[round])}</h3><div class="cup-ties">${ROUND_TIES[round]
      .map((i) => tieHtml(cup, cup.ties[i], clubs, division, hidden(round)))
      .join('')}</div></div>`;
  const ch = champion(cup);
  const winner = ch >= 0 ? clubs.get(cup.slots[ch]) : undefined;
  const crown = `<div class="cup-col"><h3 class="cup-rh">CUP${pay(TROPHY_PRIZE)}</h3><div class="cup-ties">
      <div class="cup-winner${ch >= 0 && ch === cup.user ? ' you' : ''}${ch >= 0 ? ' crowned' : ''}">
        ${pixelIcon('trophy', ch >= 0 ? '#26262e' : '#b9b5aa', 4)}<b>${winner ? esc(winner.short) : '?'}</b>
      </div></div></div>`;
  return `<div class="cup-bracket compact">${col(0)}${col(1)}${col(2)}${crown}</div>`;
}

// ------------------------------------------------------------------ the hub's BLOCKY CUP tab

/** Where your run stands, in one line. */
function statusLine(st: CareerState, cup: SeasonCup, clubs: Map<string, CupClub>): string {
  const season = st.season!;
  if (cup.status === 'won') return `<b>WINNERS!</b><span>+${fmt(cup.earned)} PRIZE MONEY</span>`;
  if (cup.status === 'out') {
    const ch = champion(cup);
    const by = ch >= 0 ? `${esc(clubs.get(cup.slots[ch])?.short ?? '?')} WON THE CUP` : 'THE CUP GOES ON WITHOUT YOU';
    return `<b>${cupFinishText(cupFinish(cup))}</b><span>${by}</span>`;
  }
  const r = cup.round;
  if (drawToCome(st, cup, r)) return `<b>${ROUND_NAMES[r]}</b><span>${drawWhen(r)}</span>`;
  const ut = userTie(cup);
  const rival = ut && ut.rival >= 0 ? clubs.get(cup.slots[ut.rival]) : undefined;
  const opp = rival ? ` V ${esc(rival.short)}` : '';
  const when = season.matchday >= CUP_AFTER[r] ? 'NEXT UP' : `AFTER MATCHDAY ${CUP_AFTER[r]}`;
  return `<b>${ROUND_NAMES[r]}${opp}</b><span>${when}</span>`;
}

/** The BLOCKY CUP tab: where your run stands and the trophy cabinet in one strip, then the draw (prizes on its headers). */
export function cupTabHtml(st: CareerState): string {
  const season = st.season!;
  const cup = season.cup;
  const won = trophyCount(st);
  // This season's cup goes into the history (and the count) when the season ends.
  const cups = won.cups + (cup?.status === 'won' && !st.summary ? 1 : 0);
  const cabinet = `<span class="cup-cab" aria-label="Trophy cabinet: ${cups} cups, ${won.titles} league titles"><span><b>${cups}</b> CUP${cups === 1 ? '' : 'S'}</span><span><b>${
    won.titles
  }</b> TITLE${won.titles === 1 ? '' : 'S'}</span></span>`;
  if (!cup) {
    return `<div class="cup-head">${pixelIcon('trophy', '#ffd23a', 3)}<div class="cup-status"><b>NEXT SEASON</b><span>8 CLUBS${sep()}3 KNOCKOUT ROUNDS</span></div>${cabinet}</div>`;
  }
  const clubs = cupClubs(st);
  return `<div class="cup-head">${pixelIcon('trophy', '#ffd23a', 3)}<div class="cup-status">${statusLine(st, cup, clubs)}</div>${cabinet}</div>
    ${cupBracketHtml(cup, clubs, season.division, (r) => drawToCome(st, cup, r))}`;
}

// ------------------------------------------------------------------ YOUR SEASON rows

/** What a match of yours shows on its FIXTURES tile. */
export interface FixtureTile {
  /** MD4, QF, LAST 16. */
  tag: string;
  venue: 'H' | 'A' | 'N' | '?';
  /** Who against: the town ("Cobbleford"), or what is still to come. */
  who: string;
  /** Not drawn yet: a crest with a question on it. */
  mystery?: boolean;
  kit?: { shirt: number; shirt2: number };
  /** The score once it is played (its colour is the result); nothing before that. */
  score?: string;
  res?: 'w' | 'd' | 'l';
  next?: boolean;
  /** 'cup' (gold) or 'wc-ys' (ice) for a cup's round. */
  cls?: string;
  /** A league matchday: a tap opens its other results. */
  md?: number;
  aria: string;
}

/** One of your matches as a tile: when, home or away, who, and the score in the colour of the result. */
export function fixtureTile(o: FixtureTile): string {
  const inner = `<span class="mc-ysmd">${o.tag}</span>${o.mystery ? '' : `<span class="mc-chip ${o.venue === 'H' ? 'home' : o.venue === 'A' ? 'away' : ''}">${o.venue}</span>`}${
    o.mystery ? mysteryCrest(13) : o.kit ? `<i class="mc-kd" style="background:${cssHex(o.kit.shirt)};--kd2:${cssHex(o.kit.shirt2)}"></i>` : ''
  }<b class="fx-who${o.mystery ? ' two' : ''}">${esc(o.who)}</b>${o.score || o.next ? `<span class="fx-sc ${o.res ?? 'tbd'}">${o.score ?? 'NEXT'}</span>` : ''}`;
  const cls = `fx-tile ${o.cls ?? ''}${o.next ? ' next' : ''}`;
  const here = o.next ? ' data-pg-here' : '';
  return o.md === undefined
    ? `<div class="${cls}"${here} aria-label="${esc(o.aria)}">${inner}</div>`
    : `<button class="${cls}"${here} data-a="md" data-v="${o.md}" aria-label="${esc(o.aria)}: all results">${inner}</button>`;
}

/**
 * The cup's tile among the fixtures for `round`: your tie (opponent, score, through or out), the draw still to come,
 * or '' when your run ended before it. `next` marks the match up next, `hidden` that its draw has not been made.
 */
export function cupSeasonRow(cup: SeasonCup, round: number, clubs: Map<string, CupClub>, next: boolean, hidden = false): string {
  const idx = ROUND_TIES[round].find((i) => cup.ties[i].home === cup.user || cup.ties[i].away === cup.user);
  const tag = ROUND_SHORT[round];
  if (hidden && idx !== undefined) {
    return fixtureTile({ tag, venue: '?', who: drawWhen(round), mystery: true, cls: 'cup', next, aria: `Blocky Cup, ${ROUND_NAMES[round].toLowerCase()}, ${drawWhen(round).toLowerCase()}` });
  }
  if (idx === undefined) {
    // Not drawn yet (still to come while you're in), or a round you never reached.
    if (cup.status !== 'active' || round < cup.round) return '';
    return fixtureTile({ tag, venue: round === 2 ? 'N' : '?', who: 'BLOCKY CUP', cls: 'cup', aria: `Blocky Cup, ${ROUND_NAMES[round].toLowerCase()}, still to be drawn` });
  }
  const t = cup.ties[idx];
  const home = t.home === cup.user;
  const opp = clubs.get(cup.slots[home ? t.away : t.home]);
  const done = t.winner >= 0 && t.hg !== null && t.ag !== null;
  return fixtureTile({
    tag, venue: round === 2 ? 'N' : home ? 'H' : 'A', who: opp ? townOf(opp.name) : 'BLOCKY CUP', kit: opp?.kit, cls: 'cup', next,
    score: done ? `${scoreHtml(t.hg!, t.ag!)}${t.pens ? '<small>P</small>' : ''}` : undefined, res: done ? (t.winner === cup.user ? 'w' : 'l') : undefined,
    aria: `Blocky Cup, ${ROUND_NAMES[round].toLowerCase()}, ${opp?.name ?? 'to be drawn'}`,
  });
}

/** "WINNERS", "RUNNERS UP", "OUT IN THE SEMI FINALS": a finished run, for the summary and history. */
export function cupFinishText(finish: number): string {
  return finish >= 2 ? FINISH_NAMES[finish] : `OUT IN THE ${FINISH_NAMES[Math.max(0, finish)]}`;
}

// ------------------------------------------------------------------ trophy lift

/** The trophy lift after winning the final (once: the cup is marked celebrated), then `onNext`. */
export function cupTrophyScreen(app: AppContext, st: CareerState, onNext: () => void): void {
  const season = st.season!;
  const cup = season.cup!;
  const club = st.club!;
  const scr = mountMeta(app, 'cup-screen cup-trophy-screen shell');
  cup.celebrated = true;
  app.persist();
  const div = season.division;
  const lines =
    ROUND_SHORT.map((r, i) => `<div><span>${r} WIN</span><b><i></i>+${fmt(Math.round(ROUND_PRIZE[i] * CUP_DIV_SCALE[div]))}</b></div>`).join('') +
    `<div><span>TROPHY BONUS</span><b><i></i>+${fmt(Math.round(TROPHY_PRIZE * CUP_DIV_SCALE[div]))}</b></div>`;
  const total = cup.earned > 0 ? cup.earned : cupPrizeTotal(div);
  scr.render(
    `<div class="mc-body cup-liftbody">
      <div class="cup-lift">
        <div class="cup-rays" aria-hidden="true"></div>
        <div class="cup-big">${pixelIcon('trophy', '#ffd23a', 18)}</div>
        <h2 class="cup-champ-title">CHAMPIONS!</h2>
        <p class="cup-champ-sub">${esc(club.name.toUpperCase())} WIN THE BLOCKY CUP</p>
      </div>
      <div class="cup-liftside">
        <div class="mc-prize">${lines}<div class="total"><span>CUP PRIZE MONEY</span><b><i></i>+${fmt(total)}</b></div></div>
        <button class="btn btn-go btn-lg" data-a="next">CONTINUE</button>
      </div>
    </div>`,
    { next: onNext },
  );
  // No BACK here: Escape continues, like the button.
  escBack(onNext);
  const cols = [club.kit.shirt, club.kit.shirt2, 0xffd23a, 0xfbfbf4, 0x3cc15a, 0x2f7be8, 0xec4a3e];
  let bits = '';
  for (let i = 0; i < 72; i++) {
    const x = (Math.random() * 100).toFixed(1);
    const delay = (Math.random() * 2.6).toFixed(2);
    const dur = (2.6 + Math.random() * 2.4).toFixed(2);
    const spin = Math.floor(Math.random() * 900 - 450);
    const drift = Math.floor(Math.random() * 160 - 80);
    bits += `<i style="--x:${x}%;--d:${delay}s;--t:${dur}s;--r:${spin}deg;--dx:${drift}px;background:${cssHex(cols[i % cols.length])}"></i>`;
  }
  const conf = document.createElement('div');
  conf.className = 'cup-confetti';
  conf.setAttribute('aria-hidden', 'true');
  conf.innerHTML = bits;
  scr.root.appendChild(conf);
  sfx.goal();
  sfx.fanfare('trophy');
  sfx.coin();
  buzz('win');
  // (CrazyGames' own celebration: a trophy lifted is as good as it gets. Once: this screen shows once a cup.)
  ads.happyTime();
}
