/**
 * The STATS tab of MY CLUB (the owner: "should also show stats of players in my team, like appearances goals assists
 * and etc for gk all that yk when im looking at my team"). Two views on the app shell (docs/UX.md), both whole on one
 * screen, with a SEASON / ALL TIME switch over them:
 * - BEST: the four names people ask for as big cards (top scorer, most assists, most games, best average), and the
 *   club's own figures in one strip (this season's record, or the trophies and records of all time);
 * - PLAYERS: the squad ranked by the number picked (GOALS, ASSISTS, GAMES, RATING) as tiles in pages (ui/pager.ts), and
 *   beside it the picked player: four big numbers, then the rest of his (starts, minutes, cards, man of the match; a
 *   keeper's clean sheets, saves, goals against and penalties saved).
 * The numbers live on the players (meta/stats.ts); a save from before them reads as zeros.
 */
import { trophyCount, type CareerState, type ClubState } from '../meta/career';
import { seasonResults } from '../meta/board';
import { careerLine, ratingText, seasonLine, squadLeaders, type Leader, type LeaderKind, type StatLine } from '../meta/stats';
import { isInjured } from '../meta/morale';
import { overall, type PlayerDef } from '../sim/types';
import { buzz } from '../platform/haptics';
import { playerAge } from '../meta/market';
import { ceilOf } from '../meta/growth';
import { escHtml, numText, seasonOf } from './playerCard';
import { faceHtml } from './preview';
import { pixelIcon } from './pixelIcons';
import { plainName } from '../core/displayName';
import { forgetPage, showInPages } from './pager';
import { awardTagsHtml } from './awards';
import './squadStats.css';

export type StatsScope = 'season' | 'career';
export type StatsView = 'best' | 'players';
export interface StatsUi {
  /** The picked player's id. */
  id: string;
  scope: StatsScope;
  view: StatsView;
  /** What PLAYERS is ranked by. */
  by: LeaderKind;
}

/** What the screen remembers while the app is open: the view, the player and the scope last looked at. */
let last: StatsUi = { id: '', scope: 'season', view: 'best', by: 'goals' };

/** `id`: straight to that player's numbers (STATS on a player picked on the SQUAD tab). */
export function defaultStatsUi(club: ClubState, id?: string): StatsUi {
  const known = (x?: string) => !!x && club.squad.some((p) => p.id === x);
  return { ...last, id: known(id) ? id! : known(last.id) ? last.id : '', view: known(id) ? 'players' : last.view };
}

const LEADER_INFO: Record<LeaderKind, { icon: string; caption: string; chip: string; unit: (n: number) => string }> = {
  goals: { icon: 'ball', caption: 'TOP SCORER', chip: 'GOALS', unit: (n) => (n === 1 ? 'GOAL' : 'GOALS') },
  assists: { icon: 'run', caption: 'MOST ASSISTS', chip: 'ASSISTS', unit: (n) => (n === 1 ? 'ASSIST' : 'ASSISTS') },
  apps: { icon: 'shirt', caption: 'MOST GAMES', chip: 'GAMES', unit: (n) => (n === 1 ? 'GAME' : 'GAMES') },
  rating: { icon: 'star', caption: 'BEST RATING', chip: 'RATING', unit: () => 'AVERAGE' },
};
const KINDS: LeaderKind[] = ['goals', 'assists', 'apps', 'rating'];

const lineOf = (st: CareerState, p: PlayerDef, scope: StatsScope): StatLine => (scope === 'season' ? seasonLine(p, seasonOf(st)) : careerLine(p));
const kindText = (l: StatLine, k: LeaderKind): string => (k === 'rating' ? ratingText(l) : numText(l[k]));
/** (A rating counts in the ranking once he has been rated.) */
const kindNum = (l: StatLine, k: LeaderKind): number => (k === 'rating' ? (l.rated ? l.rate / l.rated : 0) : l[k]);

/** The squad ranked by a number, the most first; level, whoever needed fewer games; then the squad's own order. */
export function rankSquad(st: CareerState, club: ClubState, scope: StatsScope, by: LeaderKind): PlayerDef[] {
  return club.squad
    .map((p, i) => ({ p, i, l: lineOf(st, p, scope) }))
    .sort((a, b) => kindNum(b.l, by) - kindNum(a.l, by) || (by === 'apps' ? 0 : (a.l.apps || 1e9) - (b.l.apps || 1e9)) || a.i - b.i)
    .map((x) => x.p);
}

// ------------------------------------------------------------------ BEST

/** One of the four names: his face, what he leads, and the number as big as it goes. A tap opens his numbers. */
function leaderCard(club: ClubState, kind: LeaderKind, l?: Leader): string {
  const info = LEADER_INFO[kind];
  const p = l ? club.squad.find((x) => x.id === l.id) : undefined;
  if (!l || !p) return `<div class="ss-lead none"><small>${pixelIcon(info.icon, 'currentColor', 1.3)}${info.caption}</small><b class="ss-big">0</b><span>NOBODY YET</span></div>`;
  const n = kind === 'rating' ? (l.n / 10).toFixed(1) : numText(l.n);
  return `<button class="ss-lead r-${p.role}" data-a="slead" data-v="${kind}" data-id="${escHtml(l.id)}" aria-label="${info.caption}: ${escHtml(l.name)}, ${n} ${info.unit(l.n)}">
      <small>${pixelIcon(info.icon, 'currentColor', 1.3)}${info.caption}</small>
      ${faceHtml(p, club.kit, 'md')}<b class="ss-big">${n}</b>
      <span>${escHtml(plainName(l.name))}</span>
    </button>`;
}

const fig = (label: string, n: string, cls = ''): string => `<div class="ss-fig ${cls}"><b>${n}</b><small>${label}</small></div>`;

/** The club's figures: this season's record, or what it has won and its records of all time. */
function clubFigures(st: CareerState, scope: StatsScope): string {
  if (scope === 'season') {
    const res = seasonResults(st);
    const won = res.filter((r) => r.my > r.their || (r.my === r.their && r.won)).length;
    const lost = res.filter((r) => r.my < r.their || (r.my === r.their && r.won === false)).length;
    const sum = (f: (r: (typeof res)[number]) => number) => res.reduce((s, r) => s + f(r), 0);
    return [
      fig('PLAYED', String(res.length)), fig('WON', String(won), 'w'), fig('DRAWN', String(res.length - won - lost), 'd'), fig('LOST', String(lost), 'l'),
      fig('SCORED', String(sum((r) => r.my))), fig('LET IN', String(sum((r) => r.their))), fig('CLEAN SHEETS', String(res.filter((r) => r.their === 0 && !r.forfeit).length)),
    ].join('');
  }
  const t = trophyCount(st);
  const r = st.legacy.records;
  return [
    fig('SEASONS', String(st.history.length + (st.season && !st.summary ? 1 : 0))), fig('TITLES', String(t.titles), t.titles ? 'gold' : ''), fig('CUPS', String(t.cups + t.continental + t.world), t.cups + t.continental + t.world ? 'gold' : ''),
    fig('PROMOTIONS', String(st.history.filter((h) => h.outcome === 'promoted').length)),
    fig('BIGGEST WIN', r.biggestWin ? `${r.biggestWin.my}:${r.biggestWin.their}` : '0'), fig('RECORD FEE', r.recordSigning ? numText(r.recordSigning.paid) : '0'),
  ].join('');
}

function bestHtml(st: CareerState, club: ClubState, ui: StatsUi): string {
  const leaders = squadLeaders(club.squad, seasonOf(st), ui.scope);
  return `<div class="ss-best">
      <div class="ss-leaders">${KINDS.map((k) => leaderCard(club, k, leaders.find((l) => l.kind === k))).join('')}</div>
      <div class="ss-figs">${clubFigures(st, ui.scope)}</div>
    </div>`;
}

// ------------------------------------------------------------------ PLAYERS

function rowHtml(st: CareerState, p: PlayerDef, ui: StatsUi): string {
  const l = lineOf(st, p, ui.scope);
  const n = kindText(l, ui.by);
  return `<button class="ss-row r-${p.role} ${p.id === ui.id ? 'sel' : ''}" data-a="spick" data-id="${escHtml(p.id)}" aria-pressed="${p.id === ui.id}"
      aria-label="${escHtml(plainName(p.name))}, ${p.role}, ${n} ${LEADER_INFO[ui.by].chip.toLowerCase()}">
      <em class="sq-role">${p.role}</em>
      <span class="ss-nm">${escHtml(plainName(p.name))}${isInjured(p) ? '<i class="ss-hurt">OUT</i>' : ''}</span>
      <b class="${kindNum(l, ui.by) ? '' : 'nil'}">${n}</b>
    </button>`;
}

/** MINUTES in the detail's narrow number columns: 1,000 and up as 1.3K, 10,000 and up as 12K ("1,260" ran out of its column at 745 wide). */
export function minsText(n: number): string {
  if (n < 1000) return numText(n);
  const k = Math.round(n / 100) / 10;
  return k < 10 ? `${k.toFixed(1)}K` : `${Math.round(n / 1000)}K`;
}

function detailHtml(st: CareerState, club: ClubState, p: PlayerDef, scope: StatsScope): string {
  const l = lineOf(st, p, scope);
  const keeper = p.role === 'GK';
  const ovr = overall(p);
  const pot = ceilOf(p);
  const idx = club.squad.indexOf(p);
  const n = (v: number) => numText(v);
  // His four big ones, then the rest of his numbers, small.
  const big = keeper
    ? [fig('GAMES', n(l.apps)), fig('CLEAN SHEETS', n(l.clean)), fig('SAVES', n(l.saves)), fig('RATING', ratingText(l), 'avg')]
    : [fig('GAMES', n(l.apps)), fig('GOALS', n(l.goals)), fig('ASSISTS', n(l.assists)), fig('RATING', ratingText(l), 'avg')];
  const rest = keeper
    ? [fig('LET IN', n(l.conceded)), fig('PENS SAVED', n(l.pens)), fig('MINUTES', minsText(l.mins)), fig('MAN OF MATCH', n(l.motm))]
    : [fig('STARTS', n(l.starts)), fig('MINUTES', minsText(l.mins)), fig('MAN OF MATCH', n(l.motm)), fig('CARDS', `<i class="yc"></i>${n(l.yellow)}<i class="rc"></i>${n(l.red)}`)];
  return `<div class="ss-id">
      <span class="ss-face">${faceHtml(p, club.kit, 'md')}</span>
      <div class="ss-who"><b>${escHtml(plainName(p.name))}</b><span><span class="mc-role r-${p.role}">${p.role}</span><em>AGE ${playerAge(p)}</em><em>${idx < 0 ? '' : idx < 11 ? 'STARTER' : 'BENCH'}</em></span></div>
      <div class="ss-ovr"><small>OVR</small><b>${ovr}</b>${pot > ovr ? `<i>POT ${pot}</i>` : ''}</div>
    </div>
    <div class="ss-cells big">${big.join('')}</div>
    <div class="ss-cells">${rest.join('')}</div>
    ${awardTagsHtml(p)}`;
}

const listKey = (ui: StatsUi) => `ss-${ui.scope}-${ui.by}`;

function playersHtml(st: CareerState, club: ClubState, ui: StatsUi): string {
  const ranked = rankSquad(st, club, ui.scope, ui.by);
  if (!club.squad.some((p) => p.id === ui.id)) ui.id = ranked[0]?.id ?? '';
  const p = club.squad.find((x) => x.id === ui.id)!;
  return `<div class="ss-body">
      <div class="pgr ss-list" data-key="${listKey(ui)}">${ranked.map((q) => rowHtml(st, q, ui)).join('')}</div>
      <div class="pane ss-detail">${detailHtml(st, club, p, ui.scope)}</div>
    </div>`;
}

/** The whole tab: the switches in one row, then BEST or PLAYERS. */
export function statsTab(st: CareerState, club: ClubState, ui: StatsUi): string {
  const b = (on: boolean, a: string, v: string, label: string) => `<button class="${on ? 'on' : ''}" data-a="${a}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
  return `<div class="mc-body ss-tab">
      <div class="ss-bar">
        <div class="seg ss-seg">${b(ui.view === 'best', 'sview', 'best', 'BEST')}${b(ui.view === 'players', 'sview', 'players', 'PLAYERS')}</div>
        ${ui.view === 'players' ? `<div class="chips ss-by" role="group" aria-label="Ranked by">${KINDS.map((k) => b(ui.by === k, 'sby', k, LEADER_INFO[k].chip)).join('')}</div>` : '<span class="grow"></span>'}
        <div class="seg ss-seg">${b(ui.scope === 'season', 'sscope', 'season', 'SEASON')}${b(ui.scope === 'career', 'sscope', 'career', 'ALL TIME')}</div>
      </div>
      ${ui.view === 'best' ? bestHtml(st, club, ui) : playersHtml(st, club, ui)}
    </div>`;
}

/** The taps of the tab: a leader's card, a player's tile, and the switches over them. */
export function statsHandlers(ui: StatsUi, draw: () => void, root: () => HTMLElement): Record<string, (el: HTMLElement) => void> {
  const go = (part: Partial<StatsUi>) => {
    Object.assign(ui, part);
    last = { ...ui };
    buzz('tap');
    draw();
    showInPages(root().querySelector('.ss-row.sel'), false);
  };
  return {
    slead: (el) => go({ view: 'players', by: el.dataset.v as LeaderKind, id: el.dataset.id ?? ui.id }),
    spick: (el) => go({ id: el.dataset.id ?? ui.id }),
    sview: (el) => go({ view: el.dataset.v === 'players' ? 'players' : 'best' }),
    // (A new ranking starts with whoever tops it.)
    sby: (el) => {
      const by = el.dataset.v as LeaderKind;
      forgetPage(listKey({ ...ui, by }));
      go({ by, id: '' });
    },
    sscope: (el) => go({ scope: el.dataset.v === 'career' ? 'career' : 'season' }),
  };
}
