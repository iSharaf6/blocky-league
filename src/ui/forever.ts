/**
 * The forever game inside ROAD TO GLORY (no new screens: the hub's own panes). ui/career.ts mounts these pieces:
 * - THIS SEASON: the board's three objectives as one strip under the next match (a tap opens the CLUB tab).
 * - the CLUB tab: a tile for each part of the club with its one number (what is coming up, the board, the academy, the
 *   squad's mood, the story, legacy, the rival, the record book, awards, the Hall of Fame), all on one screen; a tap
 *   opens that part in the same pane (PROMOTE BEST PROSPECT, START AGAIN AS A LEGEND), its rows in pages.
 * - the CONTINENTAL / WORLD CLUB CUP sections of the CUPS tab.
 * - the season STORY on the summary (the recap): the board's verdict, the highlights, the legacy earned, farewells.
 * - the MOMENTS: one stamp card at a time for an objective done, a milestone, a new stand, a legacy level.
 * Rules live in meta/ (board, life, legacy, story, comps, ground); this file only draws them.
 */
import { sfx } from '../audio/sfx';
import { YOU, type CareerState } from '../meta/career';
import { boardView, confidenceWord, seasonResults } from '../meta/board';
import { COMP_FINISH, COMP_NAMES, CONT_FINAL_AFTER, CONT_GROUP_AFTER, CONT_SF_AFTER, compClub, fixtureWinner, groupTable, type Competition, type CompFixture } from '../meta/comps';
import { LEGACY_PERKS, canStartAsLegend, legacyLevel, nextPerk } from '../meta/legacy';
import { CHEMISTRY_NAMES, MORALE_NAMES, captainOf, chemistry, prospectCeiling, seasonTopScorer, type LifePlayer, type MatchFacts } from '../meta/life';
import type { MatchStat } from '../meta/stats';
import { seasonHeadlines } from '../meta/events';
import { partnerships, squadMorale, teamMood } from '../meta/morale';
import { styleLine } from '../meta/press';
import { headlineRows, soonRows, storyRows } from './glory';
import { honourRows } from './awards';
import { playerAge, playerPotential, wageOf } from '../meta/market';
import { keyStatsLine } from './playerCard';
import { takeMoment, type StoryMoment } from '../meta/story';
import type { MatchResult } from '../game/matchSession';
import { buzz } from '../platform/haptics';
import { cssHex } from '../render/palette';
import { overall, type Side } from '../sim/types';
import { esc, fmt } from './club';
import { pixelIcon } from './pixelIcons';
import { sceneActive } from './scenes';
import { plainName } from '../core/displayName';
import { scoreHtml, sep } from './text';
import './forever.css';

const stars = (n: number) => `<span class="fv-stars" aria-label="${n} star potential">${'★'.repeat(Math.max(0, n))}</span>`;

// ------------------------------------------------------------------ THIS SEASON (the hub's left pane)

/** The board's three objectives as one tappable strip: a tick, the short goal, the live progress. */
export function seasonStripHtml(st: CareerState): string {
  const views = boardView(st);
  if (!views.length) return '';
  const chips = views
    .map((v) => {
      const s = v.obj.state;
      return `<span class="fv-obj ${s}"><i class="fv-tick" aria-hidden="true">${s === 'done' ? '✓' : s === 'failed' ? '✕' : ''}</i><b>${esc(v.short)}</b><small>${esc(v.progress)}</small></span>`;
    })
    .join('');
  const done = views.filter((v) => v.obj.state === 'done').length;
  return `<button class="fv-strip" data-a="tab" data-v="club" data-part="board" aria-label="This season: ${done} of ${views.length} board objectives done. Open the club tab">
      <span class="fv-strip-h"><b>THIS SEASON</b><em>${done}/${views.length}</em></span>${chips}
    </button>`;
}

// ------------------------------------------------------------------ the CLUB tab

/** One part of the club: its tile (a name and what matters about it now), and its rows once opened. */
interface ClubPart {
  id: string;
  icon: string;
  title: string;
  /** The tile's one figure or word. */
  now: string;
  /** Something waits for you there: the tile lights up. */
  hot?: boolean;
  rows: string[];
  /** The least a row needs, in layout px. */
  rowH?: number;
  /** A button in the opened part's header (PROMOTE BEST). */
  act?: string;
}

function kitDot(kit: { shirt: number; shirt2: number }): string {
  return `<i class="mc-kd" style="background:${cssHex(kit.shirt)};--kd2:${cssHex(kit.shirt2)}"></i>`;
}

const empty = (text: string): string => `<p class="fv-empty">${text}</p>`;
const recRow = (label: string, value: string): string => `<div class="fv-row fv-rec"><span>${label}</span><b class="fv-t">${value}</b></div>`;

function soonPart(st: CareerState): ClubPart {
  const { rows, first, now } = soonRows(st);
  return { id: 'soon', icon: 'clock', title: 'COMING UP', now: first || 'NOTHING YET', hot: now > 0, rows: rows.length ? rows : [empty('NOTHING WAITING FOR YOU')] };
}

function boardRows(st: CareerState, verdict: boolean): string[] {
  return boardView(st).map((v) => {
    const s = v.obj.state;
    const right = s === 'done' ? `<b class="fv-ok">✓ +${fmt(v.obj.reward)}</b>` : s === 'failed' || verdict ? '<b class="fv-no">MISSED</b>' : `<b class="fv-pay">+${fmt(v.obj.reward)}</b>`;
    return `<div class="fv-row fv-objrow ${s}"><span class="fv-t">${esc(v.label)}</span>${verdict ? '' : `<small>${esc(v.progress)}</small>`}${right}</div>`;
  });
}

function boardPart(st: CareerState): ClubPart {
  const b = st.board;
  const rows = boardRows(st, false);
  const conf = `<div class="fv-conf"><span>CONFIDENCE</span><i class="fv-bar"><u style="width:${b.confidence}%"></u></i><b>${b.confidence}%</b><em>${confidenceWord(b.confidence)}</em></div>`;
  return { id: 'board', icon: 'flag', title: 'THE BOARD', now: `${b.confidence}% ${confidenceWord(b.confidence)}`, rows: [conf, ...(rows.length ? rows : [empty('NEW OBJECTIVES WHEN THE SEASON STARTS')])] };
}

function academyPart(st: CareerState): ClubPart {
  const ps = st.academy.prospects;
  const part = { id: 'academy', icon: 'star', title: 'YOUTH ACADEMY' };
  if (!ps.length) return { ...part, now: 'NEXT SEASON', rows: [empty(st.academy.season ? 'NEXT INTAKE: NEXT SEASON' : 'FIRST INTAKE: NEXT SEASON')] };
  const full = (st.club?.squad.length ?? 0) >= 23;
  const rows = ps.map((p, i) => `<div class="fv-row fv-prospect">
        <span class="mc-role r-${p.role}">${p.role}</span>
        <span class="fv-t">${esc(plainName(p.name))}<small>AGE ${playerAge(p)}${sep()}UP TO ${prospectCeiling(p)}${sep()}WAGE ${fmt(wageOf(p))}</small><small class="pc-keys">${keyStatsLine(p)}</small></span>
        ${stars(playerPotential(p))}
        <b class="mc-ovr">${overall(p)}</b>
        <button class="btn btn-go fv-mini" data-a="promote" data-i="${i}" ${full ? 'disabled' : ''} aria-label="Promote ${esc(p.name)}">PROMOTE</button>
        <button class="btn btn-white fv-mini" data-a="release" data-i="${i}" aria-label="Release ${esc(p.name)}">✕</button>
      </div>`);
  if (full) rows.unshift(empty('SQUAD FULL: SELL OR RELEASE FIRST'));
  return {
    ...part, now: `${ps.length} WAITING`, hot: true, rows, rowH: 56,
    act: `<button class="btn btn-yellow fv-mini" data-a="promotebest" ${full ? 'disabled' : ''}>PROMOTE BEST</button>`,
  };
}

function moodPart(st: CareerState): ClubPart {
  const club = st.club!;
  // The eleven's own morale (meta/morale.ts: each player has his, the badge on his chip says when it is high or low).
  const m = teamMood(st);
  const c = chemistry(club, st.season?.number ?? 1);
  const last = (n: string) => plainName(n.split(' ').pop() ?? n).toUpperCase();
  const pairs = partnerships(club).slice(0, 3).map((p) => `${esc(last(p.a.name))} + ${esc(last(p.b.name))}`);
  const cap = captainOf(club) as LifePlayer | undefined;
  // MANAGER STYLE (meta/press.ts): what the reporters call you, and what it is worth.
  const sty = styleLine(st);
  const form = st.story.form.length ? st.story.form.map((f) => `<i class="mc-wdl ${f === 'W' ? 'w' : f === 'D' ? 'd' : 'l'}">${f}</i>`).join('') : '<small>NO GAMES YET</small>';
  return {
    id: 'mood', icon: m === 2 ? 'happy' : m === 0 ? 'sad' : 'okay', title: 'THE SQUAD', now: `MORALE ${MORALE_NAMES[m]}`,
    rows: [
      `<div class="fv-row fv-rec m${m}"><span>MORALE</span><b class="fv-t">${MORALE_NAMES[m]}</b><small>${squadMorale(club)} OF 100</small></div>`,
      `<div class="fv-row fv-rec m${c}"><span>CHEMISTRY</span><b class="fv-t">${CHEMISTRY_NAMES[c]}</b></div>`,
      recRow('CAPTAIN', cap ? esc(plainName(cap.name).toUpperCase()) : '?'),
      `<div class="fv-row fv-rec fv-form"><span>FORM</span><b class="fv-t">${form}</b></div>`,
      ...(pairs.length ? [recRow('PARTNERS', pairs.join(sep()))] : []),
      ...(sty ? [`<div class="fv-row fv-rec fv-style"><span>YOUR STYLE</span><b class="fv-t"><i class="${sty.tone}">${sty.title}</i><small>${sty.perk}</small></b></div>`] : []),
    ],
  };
}

function storyPart(st: CareerState): ClubPart {
  const rows = storyRows(st);
  return { id: 'story', icon: 'chat', title: 'THE STORY SO FAR', now: rows.length ? `${rows.length} ${rows.length === 1 ? 'CHAPTER' : 'CHAPTERS'}` : 'NOT WRITTEN YET', rows: rows.length ? rows : [empty('YOUR CLUB WRITES ITS STORY MATCH BY MATCH')] };
}

function legacyPart(st: CareerState): ClubPart {
  const lg = st.legacy;
  const lv = legacyLevel(lg.points);
  const perk = nextPerk(lg.points);
  const rows = [
    `<div class="fv-lv"><b class="fv-lvn"><small>LV</small>${lv.level}</b><span class="fv-lvbar"><i class="fv-bar"><u style="width:${Math.round((lv.into / lv.need) * 100)}%"></u></i><small>${fmt(lg.points)} POINTS${sep()}${fmt(lv.next - lg.points)} TO LEVEL ${lv.level + 1}</small></span></div>`,
  ];
  if (perk) rows.push(recRow(`LEVEL ${perk.level}`, esc(perk.text)));
  for (const p of LEGACY_PERKS) if (lv.level >= p.level) rows.push(`<div class="fv-row fv-rec fv-got"><span>LEVEL ${p.level}</span><b class="fv-t">${esc(p.text)}</b><b class="fv-ok">✓</b></div>`);
  if (st.season?.division === 1 || lg.trebles > 0) rows.push(`<div class="fv-row fv-treble">${pixelIcon('crown', '#ffd23a', 2)}<span class="fv-t">THE TREBLE<small>LEAGUE AND BOTH CUPS IN ONE SEASON</small></span><b>${lg.trebles ? `${lg.trebles}X` : 'NOT YET'}</b></div>`);
  for (const e of lg.log.slice(0, 4)) rows.push(`<div class="fv-row fv-log"><span class="fv-t">${esc(plainName(e.text))}</span><b>+${fmt(e.points)}</b></div>`);
  return { id: 'legacy', icon: 'crown', title: 'CLUB LEGACY', now: `LEVEL ${lv.level}`, rows };
}

function rivalPart(st: CareerState): ClubPart | null {
  const r = st.story.rival;
  if (!r) return null;
  return {
    id: 'rival', icon: 'fire', title: 'YOUR RIVAL', now: r.met ? `${r.won}W ${r.drawn}D ${r.lost}L` : 'NOT MET YET',
    rows: [
      `<div class="fv-row fv-rival">${kitDot(r.kit)}<span class="fv-t">${esc(r.name.toUpperCase())}<small>FOLLOWS YOU UP THE LEAGUES</small></span></div>`,
      ...(r.met ? [recRow('MET', String(r.met)), recRow('WON', String(r.won)), recRow('DRAWN', String(r.drawn)), recRow('LOST', String(r.lost))] : [empty('YOU HAVE NOT MET YET')]),
    ],
  };
}

function recordsPart(st: CareerState): ClubPart {
  const r = st.legacy.records;
  const rows = [
    r.topScorer ? recRow('TOP SCORER', `${esc(plainName(r.topScorer.name).toUpperCase())}${sep()}${r.topScorer.goals} GOALS`) : '',
    r.mostApps ? recRow('MOST GAMES', `${esc(plainName(r.mostApps.name).toUpperCase())}${sep()}${r.mostApps.apps}`) : '',
    r.biggestWin ? recRow('BIGGEST WIN', `${r.biggestWin.my}:${r.biggestWin.their} V ${esc(r.biggestWin.vs.toUpperCase())}`) : '',
    r.recordSigning ? recRow('RECORD SIGNING', `${esc(plainName(r.recordSigning.name).toUpperCase())}${sep()}${fmt(r.recordSigning.paid)}`) : '',
  ].filter(Boolean);
  return { id: 'records', icon: 'shield', title: 'CLUB RECORDS', now: r.biggestWin ? `BEST WIN ${r.biggestWin.my}:${r.biggestWin.their}` : 'NONE YET', rows: rows.length ? rows : [empty('PLAY TO WRITE THE RECORD BOOK')] };
}

/** (ui/awards.ts: the season awards your players have won here; no tile until the first.) */
function awardsPart(st: CareerState): ClubPart | null {
  const rows = honourRows(st);
  return rows.length ? { id: 'awards', icon: 'trophy', title: 'PLAYER AWARDS', now: `${rows.length} WON`, rows } : null;
}

function hallPart(st: CareerState, confirm: boolean): ClubPart {
  const lg = st.legacy;
  const rows = [
    ...lg.legends.map((l) => `<div class="fv-row fv-legend"><span class="mc-role r-${l.role}">${l.role}</span><span class="fv-t">${esc(plainName(l.name).toUpperCase())}<small>${esc(l.club.toUpperCase())}${sep()}${esc(l.why)}</small></span>${pixelIcon('star', '#ffd23a', 1.6)}</div>`),
    ...lg.past.map((p) => `<div class="fv-row fv-past">${kitDot(p.kit)}<span class="fv-t">${esc(p.name.toUpperCase())}<small>${p.seasons} SEASONS${sep()}${p.titles} TITLES${sep()}${p.cups + p.continental + p.world} CUPS</small></span></div>`),
  ];
  const can = canStartAsLegend(st);
  if (can) {
    rows.unshift(`<div class="fv-anew" data-pg-h="3"><p>${confirm ? 'SURE? THIS CLUB GOES INTO THE HALL OF FAME. YOUR LEGACY, PERKS AND COINS STAY.' : 'YOU CONQUERED THE ELITE LEAGUE. START AGAIN WITH A NEW CLUB, AS A LEGEND.'}</p>
        <button class="btn ${confirm ? 'btn-red' : 'btn-yellow'}" data-a="legend">${confirm ? 'YES, START A NEW CLUB' : 'START A NEW CLUB AS A LEGEND'}</button></div>`);
  }
  const n = lg.legends.length + lg.past.length;
  return { id: 'hall', icon: 'crown', title: 'HALL OF FAME', now: can ? 'START AS A LEGEND' : n ? `${n} INSIDE` : 'EMPTY', hot: can, rows: rows.length ? rows : [empty('LEGENDS RETIRE INTO THE HALL OF FAME')] };
}

/**
 * The CLUB tab of the hub: everything the club is building up, a tile each with the one thing worth knowing about it,
 * all on one screen (`open`: the part opened, in the same pane, with a way back).
 */
export function clubTabHtml(st: CareerState, open = '', confirmLegend = false): string {
  if (!st.club) return '';
  const parts = [
    soonPart(st), boardPart(st), academyPart(st), moodPart(st), storyPart(st), legacyPart(st), rivalPart(st), recordsPart(st), awardsPart(st), hallPart(st, confirmLegend),
  ].filter((x): x is ClubPart => !!x);
  const cur = parts.find((x) => x.id === open);
  if (cur) {
    return `<div class="cr-in">
        <header class="cr-inh"><button class="btn btn-white fv-mini" data-a="part" data-v="" aria-label="Back to the club">← CLUB</button><b>${cur.title}</b>${cur.act ?? ''}</header>
        <div class="pgr cr-rows" data-key="cr-part-${cur.id}" style="--pg-cols:1;--pg-h:${cur.rowH ?? 34}px">${cur.rows.join('')}</div>
      </div>`;
  }
  return `<div class="pgr cr-parts" data-key="cr-parts">${parts
    .map((x) => `<button class="fv-tile${x.hot ? ' hot' : ''}" data-a="part" data-v="${x.id}">${pixelIcon(x.icon, 'currentColor', 2)}<span><small>${x.title}</small><b>${x.now}</b></span></button>`)
    .join('')}</div>`;
}

// ------------------------------------------------------------------ the CUPS tab: Continental and World Club Cups

/** One page of the CUPS tab: its name (on the bar under the pages) and `here`: it is the cup you play next. */
export interface CupPage { name: string; html: string; here?: boolean }

function compName(comp: Competition, id: string): string {
  if (id === YOU) return 'YOU';
  return esc(compClub(comp, id)?.short ?? '?');
}

function compRow(comp: Competition, f: CompFixture, label: string): string {
  const you = f.home === YOU || f.away === YOU;
  const played = f.hg !== null && f.ag !== null;
  const w = fixtureWinner(f);
  const side = (id: string) => {
    if (!id) return '<span class="fv-cs tbd">TBD</span>';
    const c = compClub(comp, id);
    return `<span class="fv-cs ${id === YOU ? 'me' : ''} ${played && w === id ? 'win' : ''}">${c ? kitDot(c.kit) : ''}${compName(comp, id)}</span>`;
  };
  const score = played ? `<b class="sc">${scoreHtml(f.hg!, f.ag!)}${f.pens ? '<small>PENS</small>' : ''}</b>` : '<b class="sc tbd">VS</b>';
  return `<div class="fv-row fv-fx ${you ? 'you' : ''}"><span class="mc-ysmd">${label}</span>${side(f.home)}${score}${side(f.away)}</div>`;
}

function compHead(comp: Competition, st: CareerState): string {
  const name = COMP_NAMES[comp.kind];
  let line = '';
  if (comp.status === 'won') line = `WINNERS!${sep()}+${fmt(comp.earned)}`;
  else if (comp.status === 'out') line = 'OUT OF IT THIS SEASON';
  else {
    const md = st.season?.matchday ?? 0;
    const next = comp.fixtures.find((f) => (f.home === YOU || f.away === YOU) && f.hg === null);
    line = next ? (next.after <= md ? 'NEXT UP' : `AFTER MATCHDAY ${next.after}`) : 'WAITING FOR THE DRAW';
  }
  return `<div class="cup-head fv-comphead ${comp.kind}">${pixelIcon('trophy', comp.kind === 'world' ? '#7fe0ff' : '#ffd23a', 3)}<div class="cup-status"><b>${name}</b><span>${line}</span></div></div>`;
}

/** A group's table, compact: position, club, played, points. */
function groupHtml(comp: Competition, gi: number): string {
  const rows = groupTable(comp, gi)
    .map((r, i) => {
      const c = compClub(comp, r.id);
      return `<tr class="${r.id === YOU ? 'you' : ''} ${i < 2 ? 'up' : ''}"><td class="pos">${i + 1}</td><td class="club">${c ? kitDot(c.kit) : ''}${compName(comp, r.id)}</td><td>${r.P}</td><td>${r.GD > 0 ? `+${r.GD}` : r.GD}</td><td class="pts">${r.PTS}</td></tr>`;
    })
    .join('');
  return `<table class="mc-table fv-group"><thead><tr><th>#</th><th class="club">GROUP ${gi === 0 ? 'A' : 'B'}</th><th>P</th><th>GD</th><th>PTS</th></tr></thead><tbody>${rows}</tbody></table>`;
}

/** The Continental and World Club Cups for the CUPS tab, a page each (the Continental's groups, then your matches). */
export function compPages(st: CareerState): CupPage[] {
  const s = st.season;
  if (!s) return [];
  const out: CupPage[] = [];
  const w = s.world;
  const isNext = (comp: Competition) => comp.fixtures.some((f) => (f.home === YOU || f.away === YOU) && f.hg === null && f.after <= (s.matchday ?? 0));
  if (w) {
    const [sf1, sf2, fin] = w.fixtures;
    out.push({ name: 'WORLD CLUB CUP', here: isNext(w), html: `${compHead(w, st)}<div class="fv-fxs">${compRow(w, sf1, 'SF')}${compRow(w, sf2, 'SF')}${compRow(w, fin, 'FINAL')}</div>` });
  }
  const c = s.continental;
  if (c) {
    const mine = c.fixtures.filter((f) => f.stage === 'group' && (f.home === YOU || f.away === YOU));
    const ko = c.fixtures.filter((f) => f.stage !== 'group');
    out.push({ name: 'CONTINENTAL CUP', here: isNext(c), html: `${compHead(c, st)}<div class="fv-groups">${groupHtml(c, 0)}${groupHtml(c, 1)}</div>` });
    out.push({
      name: 'YOUR CUP MATCHES',
      html: `<div class="fv-fxs">${mine.map((f, i) => compRow(c, f, `G${i + 1}`)).join('')}${ko.map((f) => compRow(c, f, f.stage === 'sf' ? 'SF' : 'FINAL')).join('')}</div>
      <p class="fv-cal">GROUP AFTER MD ${CONT_GROUP_AFTER.join(', ')}${sep()}SEMI ${CONT_SF_AFTER}${sep()}FINAL ${CONT_FINAL_AFTER}</p>`,
    });
  } else if (s.division !== 1 && !w) {
    out.push({ name: 'CONTINENTAL CUP', html: `<div class="fv-lockpage">${pixelIcon('lock', '#b9b5aa', 5)}<b>CONTINENTAL CUP</b><span>REACH THE ELITE LEAGUE TO PLAY THE BEST ABROAD</span></div>` });
  }
  return out;
}

/** "WINNERS", "OUT IN THE SEMI FINALS" for a Continental / World Club Cup run. */
export function compFinishText(f: number): string {
  return f >= 2 ? COMP_FINISH[f] : `OUT IN THE ${COMP_FINISH[Math.max(0, f)]}`;
}

// ------------------------------------------------------------------ the season STORY (the recap)

/** The season's story on the summary, in pages: YOUR SEASON (the board's verdict, the highlights, the legacy), the headlines, the farewells. */
export function recapHtml(st: CareerState): string {
  const sum = st.summary;
  if (!sum) return '';
  const res = seasonResults(st);
  const w = res.filter((r) => r.my > r.their || (r.my === r.their && r.won)).length;
  const l = res.filter((r) => r.my < r.their || (r.my === r.their && r.won === false)).length;
  const d = res.length - w - l;
  const cs = res.filter((r) => r.their === 0 && !r.forfeit).length;
  const best = res.reduce<(typeof res)[number] | null>((b, r) => (r.my - r.their > (b ? b.my - b.their : 0) ? r : b), null);
  const scorer = seasonTopScorer(st);
  const season = [
    sum.treble ? `<div class="fv-treblebig">${pixelIcon('crown', '#ffd23a', 3)}<b>THE TREBLE!</b></div>` : '',
    recRow('RECORD', `${w}W ${d}D ${l}L${sep()}${cs} CLEAN SHEETS`),
    scorer ? recRow('TOP SCORER', `${esc(plainName(scorer.name).toUpperCase())}${sep()}${scorer.goals} GOALS`) : '',
    best ? recRow('BIGGEST WIN', `${best.my}:${best.their}`) : '',
    sum.legacy ? recRow('LEGACY', `+${fmt(sum.legacy)} POINTS${sep()}LEVEL ${legacyLevel(st.legacy.points).level}`) : '',
    recRow('THE BOARD', `${st.board.confidence}% ${confidenceWord(st.board.confidence)}`),
    ...boardRows(st, true),
  ].filter(Boolean);
  // The season's headlines: what the event cards and the club's story left behind (meta/events.ts).
  const headlines = headlineRows(seasonHeadlines(st, sum.season, 5));
  const bye = (sum.retiring ?? [])
    .map((f) => `<div class="fv-row fv-legend"><span class="mc-role r-${f.role}">${f.role}</span><span class="fv-t">${esc(plainName(f.name).toUpperCase())}<small>AGE ${f.age}${sep()}${f.apps} GAMES${sep()}${f.goals} GOALS</small></span>${f.legend ? '<b class="fv-ok">LEGEND</b>' : ''}</div>`);
  const part = (name: string, rows: string[]) => rows.map((r) => r.replace(/^<(\w+)/, `<$1 data-pg-sec="${name}"`)).join('');
  return `<div class="pgr cr-scroll cr-rows" data-key="cr-sum-story-${sum.season}" style="--pg-cols:1;--pg-h:30px;--pg-gap:5px">${part('YOUR SEASON', season)}${part('HEADLINES', headlines)}${part('FAREWELL', bye)}</div>`;
}

// ------------------------------------------------------------------ the moments (stamp cards, one at a time)

const MOMENT_COLOR: Record<StoryMoment['kind'], string> = {
  board: '#3cc15a', milestone: '#2f7be8', build: '#ff8a2a', legacy: '#8a5cf6', record: '#ec4a3e', farewell: '#26262e', trophy: '#ffd23a', academy: '#1fb3a6', rival: '#ec4a3e',
};

/**
 * Show the moments waiting in the career (oldest first) over `root`, one stamp card at a time: a tap (or Enter,
 * Escape, Space) moves on. `onEach` runs after each is taken (save it), `onDone` when the last one goes.
 */
export function playMoments(root: HTMLElement, st: CareerState, onEach: () => void, onDone?: () => void): boolean {
  const first = takeMoment(st);
  if (!first) return false;
  onEach();
  const wrap = document.createElement('div');
  wrap.className = 'fv-moment-wrap';
  wrap.setAttribute('role', 'dialog');
  wrap.setAttribute('aria-modal', 'true');
  root.appendChild(wrap);
  let cur: StoryMoment | null = first;
  const show = (m: StoryMoment) => {
    const color = MOMENT_COLOR[m.kind];
    wrap.innerHTML = `<div class="fv-moment k-${m.kind}" style="--mc:${color}">
        <div class="fv-mic">${pixelIcon(m.icon, m.kind === 'trophy' ? '#26262e' : '#fff', 5)}</div>
        <b class="fv-mt">${esc(m.title)}</b>
        <p class="fv-mx">${esc(plainName(m.text))}</p>
        ${m.coins ? `<span class="fv-mcoins"><i></i>+${fmt(m.coins)}</span>` : ''}
        <button class="btn btn-go fv-mgo" data-a="moment">${st.story.moments.length ? 'NEXT' : 'GREAT!'}</button>
      </div>`;
    if (m.coins || m.kind === 'trophy') sfx.coin();
    else sfx.click();
    buzz(m.kind === 'trophy' || m.kind === 'legacy' ? 'win' : 'success');
    wrap.querySelector<HTMLButtonElement>('[data-a=moment]')?.focus({ preventScroll: true });
  };
  const next = () => {
    cur = takeMoment(st);
    onEach();
    if (cur) show(cur);
    else {
      wrap.remove();
      window.removeEventListener('keydown', key, true);
      onDone?.();
    }
  };
  const key = (e: KeyboardEvent) => {
    // (The screen went away under the card some other way: let the keys go.)
    if (!wrap.isConnected) {
      window.removeEventListener('keydown', key, true);
      return;
    }
    if (sceneActive()) return;
    if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      next();
    }
  };
  wrap.addEventListener('click', (e) => {
    e.stopPropagation();
    next();
  });
  window.addEventListener('keydown', key, true);
  show(cur);
  return true;
}

// ------------------------------------------------------------------ what a match leaves behind

/**
 * Appearances and goals from a full-time result: the eleven who started (`xi`, taken at kick-off), whoever was on
 * at the end, and the scorers (by name: a goal stays his even if he was later substituted).
 */
export function matchFacts(r: MatchResult, hs: Side, xi: readonly { id: string; name: string }[], squad: readonly { id: string; name: string }[], vs: string): MatchFacts {
  const m = r.match as Partial<MatchResult['match']> | undefined;
  const byName = new Map(squad.map((p) => [p.name, p.id]));
  const played = new Set(xi.map((p) => p.id));
  for (const p of m?.players ?? []) if (p.side === hs && byName.get(p.def.name) === p.def.id) played.add(p.def.id);
  const scorers: string[] = [];
  for (const g of m?.goals ?? []) {
    if (g.side !== hs || g.own) continue;
    const id = byName.get(g.name);
    if (id) scorers.push(id);
  }
  return { played: [...played], scorers, my: r.score[hs], their: r.score[hs === 0 ? 1 : 0], vs, stats: matchStats(r, hs, new Set(xi.map((p) => p.id)), byName, played) };
}

/**
 * What each of our players did (meta/stats.ts): minutes, assists, his rating, cards, a keeper's saves and goals against,
 * from the full-time ratings (game/ratings.ts). Undefined without ratings: the record book then counts appearances only.
 */
function matchStats(r: MatchResult, hs: Side, started: ReadonlySet<string>, byName: ReadonlyMap<string, string>, played: ReadonlySet<string>): MatchStat[] | undefined {
  const rows = r.ratings;
  if (!rows?.length) return undefined;
  // The ratings come best first, both sides: the very first is the man of the match.
  const motm = rows[0].side === hs ? rows[0].name : '';
  const out: MatchStat[] = [];
  const seen = new Set<string>();
  for (const row of rows) {
    if (row.side !== hs) continue;
    const id = byName.get(row.name);
    if (!id || !played.has(id) || seen.has(id)) continue;
    seen.add(id);
    const mins = Math.max(1, Math.round((row.off ?? 90) - (row.on ?? 0)));
    const conceded = row.conceded ?? 0;
    out.push({
      id, started: started.has(id), mins, goals: row.goals, assists: row.assists, rating: row.rating,
      yellow: row.yellow ?? 0, red: row.red ?? 0, motm: row.name === motm,
      saves: row.keeper ? row.saves ?? 0 : 0, conceded: row.keeper ? conceded : 0, pens: row.pensSaved ?? 0,
      clean: !!row.keeper && conceded === 0 && mins >= 60,
    });
  }
  return out;
}
