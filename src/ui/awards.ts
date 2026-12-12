/**
 * SEASON AWARDS on screen (the rules are meta/awards.ts). No screen of its own; ui/career.ts and friends mount:
 * - the AWARDS RACE under the hub's league TABLE: the top five scorers, assists and clean sheets, yours marked;
 * - the AWARDS CARD over the season's summary, once: every award and who won it, one tap (or a key) and it is gone;
 * - the AWARDS tab of the summary, to look again;
 * - PLAYER AWARDS on the CLUB tab: what your players have won, season by season;
 * - the trophy line on a player (the card's caption, the STATS tab's detail).
 * Every name goes through plainName; no dots, dashes or emojis between facts.
 */
import { sfx } from '../audio/sfx';
import { plainName } from '../core/displayName';
import type { CareerState, SeasonSummary } from '../meta/career';
import {
  AWARD_MIN_RATED, AWARD_NAMES, AWARD_SHORT, LEADERS_TOP, awardStat, clubHonours, playerAwardLines, seasonLeaders,
  type AwardKind, type LeaderRow, type LeaderStat, type SeasonAward,
} from '../meta/awards';
import { buzz } from '../platform/haptics';
import type { PlayerDef } from '../sim/types';
import { pixelIcon } from './pixelIcons';
import { sep } from './text';
import './awards.css';

// (Its own escape, as ui/playerCard.ts has: the card imports this file for the trophy line.)
const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ESC[c]);

const ICON: Record<AwardKind, string> = { boot: 'ball', assists: 'run', glove: 'shield', pots: 'crown', young: 'star' };
const COLOR: Record<AwardKind, string> = { boot: '#ffd23a', assists: '#7fe0ff', glove: '#3cc15a', pots: '#ffd23a', young: '#ff8a2a' };

// ------------------------------------------------------------------ the AWARDS RACE (under the league table)

/** The three boards: what each counts (its title says it), and the award it decides. */
const BOARD: Record<LeaderStat, { title: string; unit: string; icon: string }> = {
  goals: { title: 'TOP SCORERS', unit: 'goals', icon: 'ball' },
  assists: { title: 'TOP ASSISTS', unit: 'assists', icon: 'run' },
  clean: { title: 'CLEAN SHEETS', unit: 'clean sheets', icon: 'shield' },
};

function leaderRow(r: LeaderRow, unit: string, below = false): string {
  return `<div class="aw-lr${r.mine ? ' mine' : ''}${below ? ' below' : ''}" aria-label="${r.rank}, ${esc(plainName(r.name))}, ${esc(r.short)}, ${r.n} ${unit}${r.mine ? ', your player' : ''}">
      <b class="aw-rk">${r.rank}</b><span class="aw-nm">${esc(plainName(r.name).toUpperCase())}<small>${esc(r.short)}</small></span><b class="aw-n">${r.n}</b>
    </div>`;
}

/** The three boards of the season so far (the hub's TABLE pane, under the table). */
export function leadersHtml(st: CareerState): string {
  if (!st.season || !st.club) return '';
  const boards = seasonLeaders(st, LEADERS_TOP);
  const body = (['goals', 'assists', 'clean'] as const)
    .map((k) => {
      const b = boards[k];
      const info = BOARD[k];
      const rows = b.rows.length ? b.rows.map((r) => leaderRow(r, info.unit)).join('') + (b.mine ? leaderRow(b.mine, info.unit, true) : '') : '<p class="aw-none">NOBODY YET</p>';
      return `<section class="aw-board"><h3 class="aw-bh">${pixelIcon(info.icon, 'currentColor', 1.2, 'inl')}<span>${info.title}</span></h3>${rows}</section>`;
    })
    .join('');
  return `<div class="aw-race" id="aw-race">
      <h3 class="aw-rh">${pixelIcon('trophy', 'currentColor', 1.4, 'inl')}<span>THE AWARDS RACE</span></h3>
      <p class="aw-note">EVERY CLUB IN THE LEAGUE${sep()}AWARDS AT THE SEASON'S END</p>
      <div class="aw-boards">${body}</div>
    </div>`;
}

// ------------------------------------------------------------------ the awards of a season (card and tab)

function awardRow(a: SeasonAward, i: number): string {
  return `<div class="aw-row${a.mine ? ' mine' : ''}" style="--i:${i}">
      <span class="aw-ic" style="--ac:${COLOR[a.kind]}">${pixelIcon(ICON[a.kind], '#26262e', 1.8)}</span>
      <span class="aw-t"><small>${AWARD_NAMES[a.kind]}</small><b>${esc(plainName(a.name).toUpperCase())}</b></span>
      <span class="aw-club">${a.mine ? 'YOURS' : esc(a.short)}</span>
      <b class="aw-stat">${awardStat(a)}</b>
    </div>`;
}

/** The summary's AWARDS tab ('' when the season has none). */
export function awardsPaneHtml(sum: SeasonSummary): string {
  const list = sum.awards ?? [];
  if (!list.length) return '';
  const won = list.filter((a) => a.mine).length;
  return `<div class="aw-pane">
      <p class="aw-note">${won ? `YOUR PLAYERS WON ${won} OF ${list.length}` : 'NONE FOR YOUR PLAYERS THIS TIME'}${sep()}RATING AWARDS NEED ${AWARD_MIN_RATED} GAMES</p>
      ${list.map((a, i) => awardRow(a, i)).join('')}
    </div>`;
}

/**
 * The awards card over the summary, once a season (summary.awardsSeen): every award, yours lit up. A tap anywhere,
 * Enter, Escape or Space closes it. False when there is nothing to show (no awards, or already seen).
 */
export function playAwardsCard(root: HTMLElement, sum: SeasonSummary, onSeen: () => void, onDone?: () => void): boolean {
  const list = sum.awards ?? [];
  if (!list.length || sum.awardsSeen) return false;
  sum.awardsSeen = true;
  onSeen();
  const mine = list.filter((a) => a.mine).length;
  const wrap = document.createElement('div');
  wrap.className = 'fv-moment-wrap aw-wrap';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  wrap.setAttribute('aria-label', `Season ${sum.season} awards`);
  wrap.innerHTML = `<div class="aw-card">
      <b class="aw-ct">${pixelIcon('trophy', '#26262e', 2)}SEASON ${sum.season} AWARDS</b>
      <div class="aw-list">${list.map((a, i) => awardRow(a, i)).join('')}</div>
      <button class="btn btn-go aw-go" data-a="awards">${mine ? 'GREAT!' : 'CONTINUE'}</button>
    </div>`;
  root.appendChild(wrap);
  if (mine) sfx.coin();
  else sfx.click();
  buzz(mine ? 'win' : 'success');
  const close = () => {
    if (!wrap.isConnected) return;
    wrap.remove();
    window.removeEventListener('keydown', key, true);
    onDone?.();
  };
  const key = (e: KeyboardEvent) => {
    if (!wrap.isConnected) {
      window.removeEventListener('keydown', key, true);
      return;
    }
    if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      close();
    }
  };
  wrap.addEventListener('click', (e) => {
    e.stopPropagation();
    close();
  });
  window.addEventListener('keydown', key, true);
  wrap.querySelector<HTMLButtonElement>('[data-a=awards]')?.focus({ preventScroll: true });
  return true;
}

// ------------------------------------------------------------------ the club's honours and a player's trophy line

/** PLAYER AWARDS on the CLUB tab: every award your players have won here, newest first ('' before the first). */
export function honoursSectionHtml(st: CareerState): string {
  const list = clubHonours(st);
  if (!list.length) return '';
  const rows = list
    .slice(0, 30)
    .map((h) => `<div class="fv-row aw-hon"><span class="aw-ic sm" style="--ac:${COLOR[h.k]}">${pixelIcon(ICON[h.k], '#26262e', 1.4)}</span><span class="fv-t">${AWARD_SHORT[h.k]} S${h.season}<small>${esc(plainName(h.name).toUpperCase())}</small></span><b>${awardStat({ kind: h.k, n: h.n })}</b></div>`)
    .join('');
  return `<section class="fv-sec"><h3 class="fv-h"><span>PLAYER AWARDS</span></h3>${rows}</section>`;
}

/** His awards for the STATS tab's record book: the three newest, then how many more ('' when he has none). */
export function awardTagsHtml(p: PlayerDef): string {
  const lines = playerAwardLines(p);
  if (!lines.length) return '';
  const tags = lines.slice(0, 3).map((t) => `<span class="aw-tag">${pixelIcon('trophy', 'currentColor', 1, 'inl')}${esc(t)}</span>`).join('');
  return `<div class="ss-aw" aria-label="Awards: ${esc(lines.join(', '))}"><span class="ss-awh">AWARDS</span>${tags}${lines.length > 3 ? `<span class="ss-awh">+${lines.length - 3} MORE</span>` : ''}</div>`;
}

/** His newest award and how many more ("GOLDEN BOOT S2 +1"), for a caption; '' when he has none. */
export function trophyTagHtml(p: PlayerDef): string {
  const lines = playerAwardLines(p);
  if (!lines.length) return '';
  return `<span class="aw-tag" title="${esc(lines.join(', '))}" aria-label="Awards: ${esc(lines.join(', '))}">${pixelIcon('trophy', 'currentColor', 1, 'inl')}${esc(lines[0])}${lines.length > 1 ? `<i>+${lines.length - 1}</i>` : ''}</span>`;
}
