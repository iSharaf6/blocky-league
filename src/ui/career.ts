/**
 * ROAD TO GLORY screens on the app shell (docs/UX.md): the hub (the next match with a big PLAY on the left, always on
 * screen, with compact SQUAD / TRAINING / TRANSFERS / STADIUM under it; the TABLE, FIXTURES, CUP and CLUB tabs in a
 * pane on the right, in pages (ui/pager.ts) that open on the match you play next), match launch and the one-screen
 * season summary. Nothing here scrolls.
 * Transfers live in one place, the market (ui/market.ts): its BACK returns here.
 * Rules live in meta/career.ts; this file only renders and wires them to AppContext.
 */
import type { AppContext } from '../app';
import { sfx } from '../audio/sfx';
import { plainName } from '../core/displayName';
import { ads } from '../platform/ads';
import {
  BOTTOM_DIVISION, CLUBS_PER_DIVISION, DIVISION_NAMES, MATCHDAYS, STADIUM_MAX, TOP_DIVISION, YOU,
  afterMatch, clubRating, compsDue, compTieReward, cupClubs, cupDue, cupTieReward, finishSeason, forfeitScore, groundBonus, leagueClubs, leagueTable,
  matchAttendance, matchDifficulty, matchReward, newSeason, nextMatch, payTable, refreshMarket, resolveCompTie, resolveCupTie, resolveMatchday,
  rivalStadiumLevel, startAsLegend, startNextSeason,
  type CareerState, type Fixture, type LeagueClub, type NextMatch, type SeasonState, type TableRow,
} from '../meta/career';
import { CUP_AFTER, ROUND_NAMES, cupPrize, retiredCupNote, type TieOutcome } from '../meta/cup';
import { COMP_NAMES, CONT_PRIZE, STAGE_NAMES, WORLD_PRIZE, type CompOutcome } from '../meta/comps';
import { payBoard } from '../meta/board';
import { payoutText, syncCareerGems } from '../meta/gemSources';
import { partDef, stadiumParts } from '../meta/ground';
import { bestProspectIndex, matchLift, promoteProspect, releaseProspect } from '../meta/life';
import { marketUnread, townOf } from '../meta/market';
import { masteryOf } from '../meta/mastery';
import { isDerby, storyTag } from '../meta/story';
// The long game (ui/glory.ts draws it): event cards, SIM THIS MATCH, the staff, what is coming up.
import { drawSeen, markDraw } from '../game/scenes/rota';
import { sceneMode } from '../game/scenes/core';
import { fanAttendance, pendingEvent } from '../meta/events';
import { HubVisit, isNew, seenTile, tellNews, usefulCard, type HubTile } from '../meta/hubVisit';
import { syncNetwork } from '../meta/premium';
import { unseenReports } from '../meta/staff';
import { SIMS_DONE, UNLOCKS, isOpen, rivalFire, simBlock, simMatch } from '../meta/week';
import type { MatchResult } from '../game/matchSession';
import { buzz } from '../platform/haptics';
import { clubTabHtml, compFinishText, compPages, matchFacts, recapHtml, seasonStripHtml } from './forever';
import { cssHex } from '../render/palette';
import { goalsOf } from '../sim/shootout';
import type { Kit, Side } from '../sim/types';
import { careerState, closeMeta, clubCreate, esc, fmt, mountMeta, openClub, topBar, type ToastKind } from './club';
import { withNet } from './connect';
import { cupFinishText, cupSeasonRow, cupTabHtml, cupTrophyScreen, drawToCome, fixtureTile } from './cup';
import { equipItem } from '../meta/shop';
import { WINTER_ROUND_NAMES, WINTER_WEATHER, resolveWinterTie, winterDue, type WinterStep } from '../meta/winterCup';
import { prizeLine, winterCardBits, winterRowsAfter, winterTabHtml, winterTrophyScreen } from './winterCup';
import { openMarket } from './market';
import { DIFFICULTIES, HALF_OPTIONS, shirtArt } from './menus';
import { playEvents } from './glory';
import { settleAwards, type SeasonAward } from '../meta/awards';
import { awardsPaneHtml, leadersHtml } from './awards';
import { playAwardsNight, starAward } from './awardsNight';
import { openedPart, playCup, playSeasonEnd, playStandOpen, sceneActive } from './scenes';
import { faceOffBefore, noteMatch, playFirstShirt, playHubScene, playPreSeason } from './scenesMore';
import { pixelIcon } from './pixelIcons';
import { pressBefore } from './pressRoom';
import { roadIntro } from './roadIntro';
import { scoreHtml, sep } from './text';
import './career.css';

export type HubTab = 'table' | 'fixtures' | 'cup' | 'club';

/** The hub's memory for the session (docs/UX.md section 8): the last tab looked at. */
const hubMemo = { tab: 'table' as HubTab };

interface Flash {
  msg: string;
  kind: ToastKind;
  /** Only worth the room when there is nothing else to say (the result you have just seen). */
  idle?: boolean;
}

/** This visit to the hub, and the one thing that may stop you in it (meta/hubVisit.ts). */
const visit = new HubVisit();

/** The season's end: how many scenes it has shown before START (two at the most; one more comes after it). */
const ENDING_MAX = 2;
const ending = { season: -1, n: 0 };
const endingLeft = (st: CareerState): boolean => {
  const s = st.season?.number ?? 0;
  if (ending.season !== s) Object.assign(ending, { season: s, n: 0 });
  return ending.n < ENDING_MAX;
};

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'TH' : (['TH', 'ST', 'ND', 'RD'][n % 10] ?? 'TH');
  return `${n}${s}`;
}

function toMenu(app: AppContext): void {
  visit.begin();
  closeMeta();
  app.mainMenu();
}

/**
 * After a match the 3D backdrop (demo match) and menu music are gone; mainMenu() restores both, then the
 * career screen replaces the main menu in the same task, so nothing flashes. `busy`: a scene is about to play over it (a
 * forfeit, a final lost), which is this visit's one interruption.
 */
function returnToCareer(app: AppContext, flash?: Flash, tab?: HubTab, busy = false): void {
  visit.begin(busy);
  app.mainMenu();
  openCareer(app, flash, tab);
}

/**
 * Entry point from the main menu (and the return point after every ROAD TO GLORY match). The very first visit opens
 * the "how it works" panel before anything else (a save already deep in a season has no use for it: it is marked
 * seen); it stays one tap away on the hub.
 */
export function openCareer(app: AppContext, flash?: Flash, tab?: HubTab): void {
  const st = careerState(app);
  retireOldCup(app, st);
  // The Scouting Network tier owned (meta/gems.ts): the career's copy follows the save's, for the next intake.
  syncNetwork(st, app.save);
  if (!app.save.settings.roadIntroSeen) {
    if (st.club && ((st.season?.matchday ?? 0) > 0 || st.history.length > 0)) {
      app.save.settings.roadIntroSeen = true;
      app.persist();
    } else {
      roadIntro(app, {
        first: true,
        onGo: () => {
          app.save.settings.roadIntroSeen = true;
          app.persist();
          openCareer(app, flash, tab);
        },
        onBack: () => toMenu(app),
      });
      return;
    }
  }
  if (!st.club) {
    clubCreate(app, () => openCareer(app, { msg: 'CLUB FOUNDED! GOOD LUCK', kind: 'good' }), () => toMenu(app));
    return;
  }
  if (!st.season) {
    newSeason(st, BOTTOM_DIVISION, 1);
    app.persist();
  } else if (st.season.matchday >= MATCHDAYS && !st.summary) {
    finishSeason(st, app.save);
    app.persist();
  }
  // Just won the BLOCKY CUP, or the WINTER CUP: the trophy lift (once), then the hub on the cup tab, or the season's end.
  const cup = st.season?.cup;
  if (cup && cup.status === 'won' && !cup.celebrated) {
    liftCup(app, st, cup, 'BLOCKY CUP', `blocky${st.season!.number}`, cupTrophyScreen);
    return;
  }
  const winter = st.season?.winter;
  if (winter && winter.status === 'won' && !winter.celebrated) {
    liftCup(app, st, winter, 'WINTER CUP', `winter${st.season!.number}`, winterTrophyScreen);
    return;
  }
  if (st.summary) {
    // (Going up, a title, going down: a scene of its own first, once a season; not after two cups were lifted.)
    if (!endingLeft(st)) seasonSummary(app, st);
    else if (playSeasonEnd(app.save, st, () => seasonSummary(app, st))) ending.n++;
    return;
  }
  refreshMarket(st);
  const nm = nextMatch(st);
  // A cup tie up next opens on the draw (the Continental and World Club Cups too); academy prospects on the CLUB tab.
  const cupNext = cupDue(st) >= 0 || nm?.competition === 'continental' || nm?.competition === 'world';
  const hub = (go?: 'market') => {
    let say = flash;
    // (The draw's day, and no scene to make it in: then the hub says who it is.)
    if (nm?.competition === 'cup' && !drawSeen(st, nm.cupRound)) {
      markDraw(st, nm.cupRound);
      app.persist();
      say = { msg: `THE DRAW: ${nm.rival.name.toUpperCase()} ${nm.neutral ? '' : nm.userHome ? 'AT HOME' : 'AWAY'}`, kind: 'info' };
    }
    careerHub(app, st, tab ?? (cupNext ? 'cup' : hubMemo.tab), say);
    if (go === 'market') openMarket(app, { backLabel: 'ROAD TO GLORY', onBack: () => openCareer(app) });
  };
  if (!visit.free) {
    hub();
    return;
  }
  // (Something has just happened that deserves a picture? ui/scenesMore.ts. It is then this visit's one interruption.)
  playHubScene(app, st, hub);
  if (sceneActive()) visit.take();
}

/**
 * A cup won: the lift, and you are on your way (its money is one line on the hub, or already on the season's summary).
 * Where the scene can't play, its trophy screen says it instead. Marked as celebrated either way.
 */
function liftCup(
  app: AppContext, st: CareerState, cup: { celebrated?: boolean; earned?: number }, name: string, key: string, screen: (app: AppContext, st: CareerState, next: () => void) => void,
): void {
  let seen = false;
  seen = playCup(app.save, st, true, name, key, () => {
    if (!seen) {
      screen(app, st, () => openCareer(app, undefined, 'cup'));
      return;
    }
    cup.celebrated = true;
    app.persist();
    // (CrazyGames' own celebration: a trophy lifted is as good as it gets.)
    ads.happyTime();
    openCareer(app, { msg: `${name} WINNERS!${cup.earned ? ` +${fmt(cup.earned)} COINS` : ''}`, kind: 'good' }, 'cup');
  });
  if (!seen) return;
  visit.take();
  if (endingLeft(st)) ending.n++;
}

/** Lines at the top of the screen, one after the other. */
function sayLines(scr: { root: HTMLElement; toast(msg: string, kind?: ToastKind): void }, lines: readonly Flash[]): void {
  let i = 0;
  const next = (): void => {
    if (i >= lines.length || !scr.root.isConnected) return;
    const l = lines[i++];
    scr.toast(l.msg, l.kind);
    if (i < lines.length) window.setTimeout(next, 2700);
  };
  next();
}

/**
 * The BLOCKY CUP used to be a mode of its own (SaveData.cup). It lives in every career season now, so an old cup
 * in the save is closed here, once, with a note on the hub. Its coins were paid tie by tie, so nothing is lost.
 */
function retireOldCup(app: AppContext, st: CareerState): void {
  if (app.save.cup === null || app.save.cup === undefined) return;
  const note = retiredCupNote(app.save.cup);
  app.save.cup = null;
  if (note) st.notice = note;
  app.persist();
}

function kitDot(c: LeagueClub | undefined): string {
  if (!c) return '';
  return `<i class="mc-kd" style="background:${cssHex(c.kit.shirt)};--kd2:${cssHex(c.kit.shirt2)}"></i>`;
}

function clubNames(c: LeagueClub | undefined): string {
  if (!c) return '?';
  return `<span class="nm-full">${esc(c.name)}</span><span class="nm-short">${esc(c.short)}</span>`;
}

function tableHtml(rows: TableRow[], info: Map<string, LeagueClub>, division: number): string {
  const n = rows.length;
  const body = rows
    .map((r, i) => {
      const pos = i + 1;
      const zone = pos <= 2 ? 'up' : pos > n - 2 && division < BOTTOM_DIVISION ? 'down' : '';
      const c = info.get(r.id);
      const gd = r.GD > 0 ? `+${r.GD}` : `${r.GD}`;
      return `<tr class="${zone} ${r.id === YOU ? 'you' : ''}">
        <td class="pos">${pos}</td>
        <td class="club">${kitDot(c)}${clubNames(c)}</td>
        <td>${r.P}</td><td>${r.W}</td><td>${r.D}</td><td>${r.L}</td>
        <td class="xs">${r.GF}</td><td class="xs">${r.GA}</td><td>${gd}</td>
        <td class="pts">${r.PTS}</td>
      </tr>`;
    })
    .join('');
  // (What the green and the red mean rides on the header: no line of its own under the table.)
  const upLabel = division > TOP_DIVISION ? 'GO UP' : 'PRIZE';
  return `<div class="mc-tablewrap"><table class="mc-table">
      <thead><tr><th>#</th><th class="club"><span class="mc-legend"><i class="up"></i>${upLabel}${division < BOTTOM_DIVISION ? '<i class="down"></i>GO DOWN' : ''}</span></th><th>P</th><th>W</th><th>D</th><th>L</th><th class="xs">GF</th><th class="xs">GA</th><th>GD</th><th>PTS</th></tr></thead>
      <tbody>${body}</tbody>
    </table></div>`;
}

/** Pages one screen each in the hub's right pane: `name` shows on the bar under them, `here` is the one it opens on. */
function pagesHtml(key: string, list: readonly { name: string; html: string; here?: boolean }[]): string {
  return `<div class="pgr cr-scroll cr-pages" data-key="${key}">${list
    .map((x) => `<div class="cr-page" data-pg-sec="${x.name}"${x.here ? ' data-pg-here' : ''}>${x.html}</div>`)
    .join('')}</div>`;
}

function fixtureScore(f: Fixture): string {
  if (f.hg === null || f.ag === null) return '<b class="sc tbd">VS</b>';
  return `<b class="sc">${scoreHtml(f.hg, f.ag)}${f.forfeit ? '<small>FF</small>' : ''}</b>`;
}

/**
 * Your season as tiles in pages, a match each (the cups' rounds slot in after the matchday they follow), opening on the
 * page with the next one. A tap on a matchday opens its other results (matchdayHtml).
 */
function fixturesHtml(st: CareerState, season: SeasonState, info: Map<string, LeagueClub>): string {
  const cup = season.cup;
  const cupClubMap = cup ? cupClubs(st) : null;
  const due = cupDue(st);
  // The cup round that comes after this league matchday (QF after MD2...), as its own tile.
  const cupAfter = (md: number): string => {
    const r = CUP_AFTER.findIndex((n) => n === md + 1);
    return cup && cupClubMap && r >= 0 ? cupSeasonRow(cup, r, cupClubMap, due === r, drawToCome(st, cup, r)) : '';
  };
  const tiles = season.fixtures
    .filter((f) => f.home === YOU || f.away === YOU)
    .sort((a, b) => a.md - b.md)
    .map((f) => {
      const home = f.home === YOU;
      const opp = info.get(home ? f.away : f.home);
      const done = f.hg !== null && f.ag !== null;
      const my = (home ? f.hg : f.ag) ?? 0;
      const their = (home ? f.ag : f.hg) ?? 0;
      return `${fixtureTile({
        tag: `MD${f.md + 1}`, venue: home ? 'H' : 'A', who: opp ? townOf(opp.name) : '?', kit: opp?.kit, md: f.md,
        next: f.md === season.matchday && due < 0 && winterDue(st) < 0,
        score: done ? scoreHtml(f.hg!, f.ag!) : undefined, res: done ? (my > their ? 'w' : my === their ? 'd' : 'l') : undefined,
        aria: `Matchday ${f.md + 1}, ${home ? 'home' : 'away'} to ${opp?.name ?? '?'}`,
      })}${cupAfter(f.md)}${winterRowsAfter(season, f.md)}`;
    })
    .join('');
  return `<div class="pgr cr-scroll cr-fixtures" data-key="cr-fix-${season.number}-${season.matchday}-${due}-${winterDue(st)}">${tiles}</div>`;
}

/** Every result of one matchday, yours first, in the fixtures' place. */
function matchdayHtml(season: SeasonState, info: Map<string, LeagueClub>, md: number): string {
  const yours = (f: Fixture) => f.home === YOU || f.away === YOU;
  const rows = season.fixtures
    .filter((f) => f.md === md)
    .sort((a, b) => Number(yours(b)) - Number(yours(a)))
    .map((f) => `<div class="mc-fx${yours(f) ? ' you' : ''}">
        <span class="h">${clubNames(info.get(f.home))}${kitDot(info.get(f.home))}</span>
        ${fixtureScore(f)}
        <span class="a">${kitDot(info.get(f.away))}${clubNames(info.get(f.away))}</span>
      </div>`)
    .join('');
  return `<div class="cr-in cr-scroll">
      <header class="cr-inh"><button class="btn btn-white fv-mini" data-a="md" data-v="-1" aria-label="Back to the fixtures">← ALL</button><b>MATCHDAY ${md + 1}</b></header>
      <div class="cr-mdrows">${rows}</div>
    </div>`;
}

/** One side of the next-match card: shirt, short name, full name, a fact line. */
function sideHtml(kit: Kit, short: string, name: string, meta: string): string {
  return `<div class="mc-side">${shirtArt(kit, 6)}<b>${esc(short)}</b><small>${esc(name)}</small><em>${meta}</em></div>`;
}

/** The match length chip on the next-match card: a tap goes round the half lengths (the same setting as SETTINGS). */
function lenChip(app: AppContext): string {
  const m = app.save.settings.halfMinutes;
  return `<button class="mc-chip gl-len" data-a="len" aria-label="Match length: ${m} minute halves. Tap to change">${pixelIcon('clock', 'currentColor', 1.1, 'inl')}${m} MIN</button>`;
}

/** The next league match: both clubs, the big PLAY (and SIM for an ordinary one), and what a result pays. */
function leagueCard(app: AppContext, st: CareerState, nm: NextMatch, table: TableRow[]): string {
  const club = st.club!;
  const season = st.season!;
  const pay = payTable(season.division, st.stadium);
  const youKit = nm.userHome ? nm.kits[0] : nm.kits[1];
  const themKit = nm.userHome ? nm.kits[1] : nm.kits[0];
  // League position only means something once a ball has been kicked.
  const place = (id: string) => (season.matchday > 0 ? `${sep()}${ordinal(table.findIndex((r) => r.id === id) + 1)}` : '');
  // HIGH morale, STRONG chemistry or the FAN ZONE at home: the side plays a point or two up (meta/life.ts).
  const lift = matchLift(st, nm.userHome);
  const liftTag = lift > 0
    ? `<i class="cr-lift" title="Morale, chemistry, a team talk and your crowd">+${lift}</i>`
    : lift < 0 ? `<i class="cr-lift down" title="Morale is low">${lift}</i>` : '';
  // What you said to the press before the derby shows on their side: fired up, or relaxed (meta/events.ts).
  const fire = rivalFire(st, nm.rival.id);
  const fireTag = fire > 0 ? `<i class="gl-fire" title="Fired up after the press conference">+${fire}</i>` : fire < 0 ? `<i class="gl-fire calm" title="Relaxed after the press conference">${fire}</i>` : '';
  const you = sideHtml(youKit, club.short, club.name, `OVR ${clubRating(club)}${liftTag}${place(YOU)}`);
  const them = sideHtml(themKit, nm.rival.short, nm.rival.name, `OVR ${nm.rival.rating}${fireTag}${place(nm.rival.id)}`);
  // The story of this match (a derby, a decider, a scrap at the bottom) takes the division chip and the pay line.
  const tag = storyTag(st, nm);
  const chip = tag ? `<span class="mc-chip story ${tag.tone}">${esc(tag.tag)}</span>` : `<span class="mc-chip div">DIV ${season.division}</span>`;
  const line = tag
    ? `<p class="mc-pay story">${esc(tag.line)}</p>`
    : `<p class="mc-pay">WIN +${fmt(pay.win)}${sep()}DRAW +${fmt(pay.draw)}${sep()}LOSS +${fmt(pay.loss)}${sep()}GOAL +${pay.goal}</p>`;
  // SIM THIS MATCH (meta/week.ts): an ordinary league match settled in one tap for half the coins. Derbies,
  // deciders and cup ties are always played, so the button is only there when it can be used.
  const why = simBlock(st);
  const sim = why === SIMS_DONE ? '<button class="btn gl-sim" disabled aria-label="No sims left today">SIM<small>BACK TOMORROW</small></button>'
    : why ? '' : '<button class="btn gl-sim" data-a="sim" aria-label="Sim this match: the result now, for half the coins">SIM<small>HALF COINS</small></button>';
  return `<section class="mc-next cr-next">
      <div class="mc-nexttop">
        ${chip}
        <span>MATCHDAY ${nm.md + 1}/${MATCHDAYS}${tag ? '' : `${sep()}AI ${DIFFICULTIES[matchDifficulty(season.division)]}`}</span>
        ${lenChip(app)}
        <span class="mc-chip ${nm.userHome ? 'home' : 'away'}">${nm.userHome ? 'HOME' : 'AWAY'}</span>
      </div>
      <div class="mc-vs">${nm.userHome ? you : them}<div class="mc-vsx">VS</div>${nm.userHome ? them : you}</div>
      <div class="gl-playrow ${sim ? '' : 'solo'}"><button class="btn btn-go btn-lg mc-play" data-a="play">PLAY MATCHDAY ${nm.md + 1}</button>${sim}</div>
      ${line}
    </section>`;
}

/** The next-match card for a CONTINENTAL or WORLD CLUB CUP fixture: the stage, both clubs, what is at stake. */
function compCard(app: AppContext, st: CareerState, nm: NextMatch): string {
  const club = st.club!;
  const youKit = nm.userHome ? nm.kits[0] : nm.kits[1];
  const themKit = nm.userHome ? nm.kits[1] : nm.kits[0];
  const rival = nm.rival as LeagueClub & { nation?: string };
  const you = sideHtml(youKit, club.short, club.name, `OVR ${clubRating(club)}`);
  const them = sideHtml(themKit, rival.short, rival.name, `OVR ${rival.rating}${rival.nation ? `${sep()}${esc(rival.nation)}` : ''}`);
  const world = nm.competition === 'world';
  const prize = world ? WORLD_PRIZE : CONT_PRIZE;
  const stage = nm.stage ?? 'group';
  const stake = stage === 'final' ? `LIFT IT +${fmt(prize.final + prize.trophy)}` : stage === 'sf' ? `REACH THE FINAL +${fmt(prize.sf)}` : `GROUP WIN +${fmt(prize.group)}`;
  const venue = nm.neutral ? '<span class="mc-chip">NEUTRAL</span>' : `<span class="mc-chip ${nm.userHome ? 'home' : 'away'}">${nm.userHome ? 'HOME' : 'AWAY'}</span>`;
  const label = nm.label.replace(`${COMP_NAMES[nm.competition as 'continental' | 'world']} `, '');
  return `<section class="mc-next cr-next cup-next ${world ? 'world-next' : 'cont-next'}">
      <div class="mc-nexttop">
        <span class="mc-chip cup">${pixelIcon('trophy', 'currentColor', 1.6, 'inl')}${world ? 'WORLD' : 'CONTINENTAL'}</span>
        <span>${esc(label)}${sep()}AI ${DIFFICULTIES[matchDifficulty(TOP_DIVISION)]}</span>
        ${lenChip(app)}
        ${venue}
      </div>
      <div class="mc-vs">${nm.userHome ? you : them}<div class="mc-vsx">VS</div>${nm.userHome ? them : you}</div>
      <button class="btn btn-go btn-lg mc-play" data-a="play">PLAY ${esc(STAGE_NAMES[stage] === 'GROUP' ? 'GROUP GAME' : STAGE_NAMES[stage])}</button>
      <p class="mc-pay">${stake}${stage === 'group' ? '' : `${sep()}LEVEL AFTER 90 GOES TO PENS`}</p>
    </section>`;
}

/** The next-match card for a WINTER CUP tie: its badge and days left, the round, both clubs, the snow, what's at stake. */
function winterCard(app: AppContext, st: CareerState, nm: NextMatch): string {
  const club = st.club!;
  const division = st.season!.division;
  const youKit = nm.userHome ? nm.kits[0] : nm.kits[1];
  const themKit = nm.userHome ? nm.kits[1] : nm.kits[0];
  const you = sideHtml(youKit, club.short, club.name, `OVR ${clubRating(club)}`);
  const them = sideHtml(themKit, nm.rival.short, nm.rival.name, `OVR ${nm.rival.rating}`);
  const round = WINTER_ROUND_NAMES[nm.cupRound] ?? WINTER_ROUND_NAMES[0];
  const venue = nm.neutral ? '<span class="mc-chip">NEUTRAL</span>' : `<span class="mc-chip ${nm.userHome ? 'home' : 'away'}">${nm.userHome ? 'HOME' : 'AWAY'}</span>`;
  const bits = winterCardBits(nm.cupRound);
  return `<section class="mc-next cr-next cup-next wc-next-card">
      <div class="mc-nexttop">
        ${bits.badge}
        <span>${round}</span>
        ${lenChip(app)}
        ${venue}
      </div>
      <div class="mc-vs">${nm.userHome ? you : them}<div class="mc-vsx">VS</div>${nm.userHome ? them : you}</div>
      <button class="btn btn-go btn-lg mc-play" data-a="play">PLAY THE ${round}</button>
      <p class="mc-pay">${bits.days ? `<b class="wc-daysleft">${bits.days}</b>${sep()}` : ''}${bits.stake}${sep()}AI ${DIFFICULTIES[matchDifficulty(division)]}</p>
    </section>`;
}

/** The next-match card for a BLOCKY CUP tie: the round, both clubs with their divisions, and what's at stake. */
function cupCard(app: AppContext, st: CareerState, nm: NextMatch): string {
  const club = st.club!;
  const division = st.season!.division;
  const youKit = nm.userHome ? nm.kits[0] : nm.kits[1];
  const themKit = nm.userHome ? nm.kits[1] : nm.kits[0];
  const you = sideHtml(youKit, club.short, club.name, `OVR ${clubRating(club)}${sep()}DIV ${division}`);
  const them = sideHtml(themKit, nm.rival.short, nm.rival.name, `OVR ${nm.rival.rating}${sep()}DIV ${nm.rivalDivision}`);
  const round = ROUND_NAMES[nm.cupRound];
  const venue = nm.neutral ? '<span class="mc-chip">NEUTRAL</span>' : `<span class="mc-chip ${nm.userHome ? 'home' : 'away'}">${nm.userHome ? 'HOME' : 'AWAY'}</span>`;
  const prize = cupPrize(nm.cupRound, true, division);
  const stake = nm.cupRound === 2 ? `LIFT THE CUP +${fmt(prize)}` : `GO THROUGH +${fmt(prize)}`;
  return `<section class="mc-next cr-next cup-next">
      <div class="mc-nexttop">
        <span class="mc-chip cup">${pixelIcon('trophy', 'currentColor', 1.6, 'inl')}CUP</span>
        <span>${round}${sep()}AI ${DIFFICULTIES[matchDifficulty(division)]}</span>
        ${lenChip(app)}
        ${venue}
      </div>
      <div class="mc-vs">${nm.userHome ? you : them}<div class="mc-vsx">VS</div>${nm.userHome ? them : you}</div>
      <button class="btn btn-go btn-lg mc-play" data-a="play">PLAY ${round}</button>
      <p class="mc-pay">${stake}${sep()}LEVEL AFTER 90 GOES TO PENS</p>
    </section>`;
}

function careerHub(app: AppContext, st: CareerState, tab0: HubTab, flash?: Flash): void {
  const scr = mountMeta(app, 'mc-career-screen shell');
  let tab = tab0;
  hubMemo.tab = tab;
  /** The matchday whose results are open on FIXTURES (-1: the list). */
  let open = -1;
  /** The part of the club open on CLUB ('': the tiles). */
  let part = '';
  /** START A NEW CLUB AS A LEGEND asks twice. */
  let confirmLegend = false;
  /** One of the club's own screens, from its tile (nothing on it is new any more); BACK comes here. */
  const tile = (to: HubTile) => {
    if (seenTile(st, to)) app.persist();
    openClub(app, { tab: to, backLabel: 'ROAD TO GLORY', onBack: () => openCareer(app, undefined, tab) });
  };
  /** A card to answer, over the hub (ui/glory.ts); what came of it is one line. */
  const answer = (): boolean => playEvents(app, scr.root, st, (said) => {
    draw();
    if (said) scr.toast(said.text, said.tone);
  });
  const draw = () => {
    const season = st.season!;
    const nm = nextMatch(st);
    const info = new Map(leagueClubs(st).map((c) => [c.id, c]));
    const table = leagueTable(st);
    const next = nm
      ? nm.competition === 'cup'
        ? cupCard(app, st, nm)
        : nm.competition === 'winter'
          ? winterCard(app, st, nm)
          : nm.competition === 'league'
          ? leagueCard(app, st, nm, table)
          : compCard(app, st, nm)
      : '<section class="mc-next cr-next cr-done"><b>SEASON DONE</b><button class="btn btn-go btn-lg mc-play" data-a="summary">SEE HOW YOU FINISHED</button></section>';
    const comps = !!(season.continental || season.world);
    // The CUPS tab: a page a cup, opening on the one you play next.
    const cupPages = () => {
      const winter = winterTabHtml(app, st);
      const pages = [
        ...(winter ? [{ name: 'WINTER CUP', html: winter, here: nm?.competition === 'winter' }] : []),
        // (Between ties too, once the Winter Cup is over for you: never a cup you are out of in front of the one you are in.)
        { name: 'BLOCKY CUP', html: cupTabHtml(st), here: nm?.competition === 'cup' || (nm?.competition === 'league' && !!season.winter && season.winter.status !== 'active') },
        ...compPages(st),
      ];
      return pagesHtml(`cr-cups-${season.number}-${nm?.competition ?? ''}-${pages.length}`, pages);
    };
    const body =
      tab === 'table'
        ? // The league, then the race for its season awards (ui/awards.ts): every club's scorers, assists, clean sheets.
          pagesHtml('cr-table', [{ name: 'LEAGUE TABLE', html: tableHtml(table, info, season.division) }, { name: 'THE AWARDS RACE', html: leadersHtml(st) }])
        : tab === 'cup'
          ? cupPages()
          : tab === 'club'
            ? clubTabHtml(st, part, confirmLegend)
            : open >= 0 ? matchdayHtml(season, info, open) : fixturesHtml(st, season, info);
    const tabs: [HubTab, string][] = [['table', 'TABLE'], ['fixtures', 'FIXTURES'], ['cup', comps || season.winter ? 'CUPS' : 'CUP'], ['club', 'CLUB']];
    const cupNext = cupDue(st) >= 0 || (!!nm && nm.competition !== 'league' && nm.competition !== 'cup');
    // Academy prospects waiting for a decision, or a card for another visit (COMING UP has it now), light up the CLUB tab, as a
    // cup tie due lights up CUP.
    const clubNext = st.academy.prospects.length > 0 || !!usefulCard(st);
    // What has opened since you last looked: a NEW on the tile it is about, until it is opened (meta/hubVisit.ts).
    const fresh = (tile: HubTile): string => (isNew(st, tile) ? '<b class="mc-badge new">NEW</b>' : '');
    // The STAFF button (meta/staff.ts): locked for a career's first matches, a count when a scout's report is in.
    const staffOpen = isOpen(st, 'staff');
    const reports = unseenReports(st).length;
    const staffBtn = staffOpen
      ? `<button class="btn btn-white" data-a="staff" aria-label="Staff${reports ? `, ${reports} scout ${reports === 1 ? 'report' : 'reports'} in` : ''}">${pixelIcon('duo', 'currentColor', 1.5)}<span>STAFF</span>${reports ? `<b class="mc-badge">${reports}</b>` : fresh('staff')}</button>`
      : `<button class="btn btn-white locked" data-a="stafflocked" aria-label="Staff: opens after a few matches">${pixelIcon('lock', 'currentColor', 1.5)}<span>STAFF</span></button>`;
    // Club news nobody has read: the badge clears when the NEWS list is opened.
    const unread = marketUnread(st);
    const quick = (a: string, icon: string, label: string, extra = '', aria = '') =>
      `<button class="btn btn-white" data-a="${a}"${aria ? ` aria-label="${aria}"` : ''}>${pixelIcon(icon, 'currentColor', 1.5)}<span>${label}</span>${extra}</button>`;
    const b = st.ground.building;
    const building = b ? `<em class="fv-building">${b.left} MD</em>` : `<small>LV ${st.stadium}</small>`;
    const buildAria = b ? `Stadium, building the ${partDef(b.id).name.toLowerCase()}, ${b.left} matchdays left` : '';
    scr.render(
      `${topBar('MENU', 'ROAD TO GLORY', `SEASON ${season.number}${sep()}${DIVISION_NAMES[season.division]}`, app.save.coins)}
      <div class="mc-body cr-body">
        <section class="pane cr-main">
          ${st.notice ? `<div class="cr-notice" role="status"><p>${esc(st.notice)}</p><button class="btn btn-white" data-a="dismiss">OK</button></div>` : ''}
          ${next}
          ${seasonStripHtml(st)}
          <nav class="cr-quick five" aria-label="Your club">
            ${quick('squad', 'shirt', 'SQUAD', fresh('squad'))}
            ${quick('train', 'bolt', 'TRAINING', fresh('train'))}
            ${staffBtn}
            ${quick('market', 'swap', 'TRANSFERS', unread ? `<b class="mc-badge">${unread}</b>` : '', `Transfers${unread ? `, ${unread} new` : ''}`)}
            ${quick('stadium', 'flag', 'STADIUM', `${building}${fresh('stadium')}`, buildAria)}
          </nav>
        </section>
        <section class="pane cr-side">
          <div class="cr-tabs">
            <div class="seg">${tabs
              .map(
                ([k, l]) =>
                  `<button class="${k === tab ? 'on' : ''}${(k === 'cup' && cupNext) || (k === 'club' && clubNext) ? ' due' : ''}" data-a="tab" data-v="${k}" aria-pressed="${k === tab}">${
                    k === 'cup' ? pixelIcon('trophy', 'currentColor', 1.3, 'inl') : ''
                  }${l}</button>`,
              )
              .join('')}</div>
            <button class="cr-how" data-a="how" aria-label="How ROAD TO GLORY works">?</button>
          </div>
          ${body}
        </section>
      </div>`,
      {
        back: () => toMenu(app),
        dismiss: () => {
          st.notice = null;
          app.persist();
          draw();
        },
        play: () => withNet(() => playMatchday(app, st)),
        // WINTER CUP: a prize earned goes on from the CUP tab (the ball or the kit, in every match you play).
        wcequip: (el) => {
          const k = el.dataset.k === 'kit' ? 'kit' : 'ball';
          if (equipItem(app.save, k, 'winter')) {
            app.persist();
            sfx.click();
            draw();
            scr.toast(k === 'ball' ? 'WINTER BALL ON FOR EVERY MATCH' : 'WINTER KIT ON FOR EVERY MATCH', 'good');
          }
        },
        // SIM THIS MATCH: one tap, the result now, half the coins; then the hub as it stands (the table, any card).
        sim: () => {
          const r = simMatch(st, app.save);
          if (!r) return;
          app.persist();
          visit.begin();
          sfx.coin();
          buzz('tap');
          const verdict = r.my > r.their ? 'WIN' : r.my === r.their ? 'DRAW' : 'LOSS';
          openCareer(app, { msg: `SIM: ${verdict} ${r.my}:${r.their} VS ${r.rival.short} / +${fmt(r.coins)} COINS`, kind: r.my > r.their ? 'good' : r.my === r.their ? 'info' : 'bad' });
        },
        // MATCH LENGTH: round the half lengths (the same setting as SETTINGS has).
        len: () => {
          const i = HALF_OPTIONS.indexOf(app.save.settings.halfMinutes);
          app.save.settings.halfMinutes = HALF_OPTIONS[(i + 1) % HALF_OPTIONS.length];
          app.persist();
          buzz('tap');
          draw();
          scr.toast(`${app.save.settings.halfMinutes} MINUTE HALVES`, 'info');
        },
        staff: () => tile('staff'),
        stafflocked: () => scr.toast(`STAFF OPENS AFTER ${staffLeft(st)} MORE ${staffLeft(st) === 1 ? 'MATCH' : 'MATCHES'}`, 'info'),
        // A part of the club opened from its tile, or back to the tiles.
        part: (el) => {
          part = el.dataset.v ?? '';
          confirmLegend = false;
          buzz('tap');
          draw();
        },
        // COMING UP: a tap goes where the thing is.
        soon: (el) => {
          const go = el.dataset.v;
          const here = () => openCareer(app, undefined, tab);
          if (go === 'market') openMarket(app, { backLabel: 'ROAD TO GLORY', onBack: here });
          else if (go === 'staff' || go === 'stadium' || go === 'squad' || go === 'train') tile(go);
          else if (pendingEvent(st)) answer();
        },
        summary: () => openCareer(app),
        how: () => roadIntro(app, { first: false, onGo: () => openCareer(app, undefined, tab), onBack: () => openCareer(app, undefined, tab) }),
        squad: () => tile('squad'),
        train: () => tile('train'),
        stadium: () => tile('stadium'),
        // One market, one BACK: straight to the transfer market, and its BACK lands here.
        market: () => openMarket(app, { backLabel: 'ROAD TO GLORY', onBack: () => openCareer(app, undefined, tab) }),
        tab: (el) => {
          tab = el.dataset.v as HubTab;
          hubMemo.tab = tab;
          confirmLegend = false;
          open = -1;
          // (THIS SEASON's strip goes straight to the board.)
          part = el.dataset.part ?? '';
          draw();
        },
        md: (el) => {
          open = Number(el.dataset.v);
          buzz('tap');
          draw();
        },
        // The academy: promote (into the reserves) or release; PROMOTE BEST is the one-tap helper.
        promote: (el) => promote(Number(el.dataset.i)),
        promotebest: () => promote(bestProspectIndex(st)),
        release: (el) => {
          const p = st.academy.prospects[Number(el.dataset.i)];
          if (!p || !releaseProspect(st, Number(el.dataset.i))) return;
          app.persist();
          draw();
          scr.toast(`${plainName(p.name).toUpperCase()} RELEASED`, 'info');
        },
        legend: () => {
          if (!confirmLegend) {
            confirmLegend = true;
            draw();
            return;
          }
          if (!startAsLegend(st, masteryOf(app.save))) return;
          app.persist();
          sfx.coin();
          buzz('win');
          openCareer(app, { msg: 'A NEW CLUB, A LEGEND IN CHARGE', kind: 'good' });
        },
      },
    );
  };
  const promote = (i: number) => {
    const p = st.academy.prospects[i];
    const r = promoteProspect(st, i);
    if (!p || !r.ok) {
      if (!r.ok && r.reason === 'squad-full') scr.toast('SQUAD FULL: SELL OR RELEASE FIRST', 'bad');
      return;
    }
    app.persist();
    sfx.coin();
    buzz('success');
    draw();
    // (The captain has a shirt for him: ui/scenesMore.ts.)
    playFirstShirt(app, st, r.player, () => scr.toast(`${plainName(p.name).toUpperCase()} JOINS THE SQUAD`, 'good'));
  };
  // Gems the career has earned since the last visit (objectives met, legacy levels, cups: meta/gemSources.ts): paid
  // once each, into the wallet beside the coins.
  const gemsPaid = syncCareerGems(app.save, st);
  if (gemsPaid.length) app.persist();
  // The board's coins earned since the last visit are paid here (once: an objective done).
  if (payBoard(st, app.save) > 0) app.persist();
  // A part of the ground has opened: the ribbon and the lights, if nothing else has stopped this visit.
  const opened = openedPart(st);
  let stood = false;
  const lines: Flash[] = [];
  const say = () => sayLines(scr, lines);
  if (opened && visit.free) stood = playStandOpen(app.save, st, opened, () => { if (stood) say(); });
  if (stood) visit.take();
  // The rest of the news is a line or two at the top of the screen, and a NEW on the tile it is about: nothing to press OK on.
  // (An opening that could not have its scene this time has it on the next visit.)
  const later = !!opened && !stood && !visit.free && sceneMode(app.save.settings.scenes) !== 'off';
  const told = tellNews(st, (m) => later && m.kind === 'build').filter((l) => !stood || !l.startsWith('NOW OPEN'));
  if (told.length) app.persist();
  const more: Flash[] = [...(gemsPaid.length ? [{ msg: payoutText(gemsPaid), kind: 'good' as const }] : []), ...told.map((msg) => ({ msg, kind: 'good' as const }))];
  if (flash && !(flash.idle && more.length)) lines.push(flash);
  lines.push(...more);
  draw();
  if (!stood) say();
  // Then the visit's one card, the most useful of those waiting. (None after a scene: they keep.)
  if (usefulCard(st) && visit.take()) answer();
}

/** Matches until STAFF opens (meta/week.ts UNLOCKS). */
function staffLeft(st: CareerState): number {
  const after = UNLOCKS.find((u) => u.id === 'staff')?.after ?? 2;
  return Math.max(1, after - st.events.played);
}

/** Play what's next on the road: a BLOCKY CUP tie when one is due, otherwise the league matchday. */
export function playMatchday(app: AppContext, st: CareerState): void {
  // Nose to nose in the tunnel before the return derby (ui/scenesMore.ts); no reporters that day.
  if (faceOffBefore(app, st, () => playMatchday(app, st))) return;
  // The reporters first, before some of them (ui/pressRoom.ts): what you tell them is in the teams made below.
  if (pressBefore(app, st, () => playMatchday(app, st))) return;
  const nm = nextMatch(st);
  const season = st.season;
  if (!nm || !season) return;
  if (nm.competition === 'cup') {
    playCupTie(app, st, nm);
    return;
  }
  if (nm.competition === 'winter') {
    playWinterTie(app, st, nm);
    return;
  }
  if (nm.competition !== 'league') {
    playCompTie(app, st, nm);
    return;
  }
  const { md, userHome, rival } = nm;
  const seasonNo = season.number;
  const division = season.division;
  const stadium = st.stadium;
  // Home games at your ground; away games at the rival's (sized by division).
  const venue = userHome ? stadium : rivalStadiumLevel(division, rival);
  const xi = kickOffXi(st);
  let ok = false;
  // A title, promotion or survival decider (meta/story.ts): lost, it can be played again once (main.ts, economy v3).
  const tag = storyTag(st, nm);
  const decider = tag && /DECIDER|SURVIVAL/.test(tag.tag) ? tag.tag : undefined;
  st.notice = null;
  closeMeta();
  app.startMatch({
    kind: 'career',
    decider,
    // A derby or a top-division match: the home end's grand tifo (game/tifoShow.ts).
    occasion: isDerby(st, rival.id) ? 'derby' : division === TOP_DIVISION ? 'top' : undefined,
    home: nm.home,
    away: nm.away,
    kits: nm.kits,
    humanSide: userHome ? 0 : 1,
    difficulty: matchDifficulty(division),
    halfMinutes: app.save.settings.halfMinutes,
    // (At home the fans' mood shows in the stands: fuller after a festival, thinner after a protest. meta/events.ts)
    attendance: Math.max(0.1, Math.min(1, matchAttendance(venue) + (userHome ? fanAttendance(st) : 0))),
    stadiumLevel: venue,
    // At home: your ground as you have built it, part by part (meta/ground.ts).
    ground: userHome ? stadiumParts(st.ground) : undefined,
    // Called once at full time: the table moves on here (as in the cup and Club Run), so the result is saved
    // with the match's coins. Closing the game on the full-time screen can't lose it or let the fixture be replayed.
    reward: (r) => {
      const cur = careerState(app);
      const [hg, ag] = r.score;
      ok = cur.season?.number === seasonNo && resolveMatchday(cur, app.save, md, hg, ag);
      const my = userHome ? r.score[0] : r.score[1];
      const their = userHome ? r.score[1] : r.score[0];
      if (ok) recordFacts(cur, r, userHome ? 0 : 1, xi, rival.name);
      return ok ? groundBonus(cur, matchReward(division, stadium, my, their), userHome, division) : { coins: 0, label: 'MATCH ALREADY SETTLED' };
    },
    nextLabel: 'BACK TO THE ROAD',
    onDone: (r) => {
      const [hg, ag] = r.score;
      app.persist();
      const my = userHome ? hg : ag;
      const their = userHome ? ag : hg;
      const verdict = my > their ? 'WIN' : my === their ? 'DRAW' : 'LOSS';
      // A plain-text toast: the score reads "2:1" (no dash: see ui/text.ts) and facts are split with a slash.
      returnToCareer(app, ok ? { msg: `${verdict} ${my}:${their} VS ${rival.short} / TABLE UPDATED`, kind: my > their ? 'good' : my === their ? 'info' : 'bad', idle: true } : undefined);
    },
    quitNote: 'Walking off counts as a 3:0 defeat in the league table.',
    onQuit: () => {
      const cur = careerState(app);
      const [hg, ag] = forfeitScore(userHome);
      if (cur.season?.number === seasonNo && resolveMatchday(cur, app.save, md, hg, ag, true)) {
        cur.notice = `You walked off against ${rival.name}: a 3:0 defeat.`;
      }
      app.persist();
      // (main.ts plays what the fans made of it over the hub: this visit's one interruption.)
      returnToCareer(app, undefined, undefined, true);
    },
  });
}

/**
 * A BLOCKY CUP tie: a knockout match (level after 90 goes to the shootout). The QF and SF are at the home side's
 * ground, the final at the big bowl. Settled at full time like a league match, so the result is saved with its coins.
 */
function playCupTie(app: AppContext, st: CareerState, nm: NextMatch): void {
  const season = st.season!;
  const { userHome, rival, neutral } = nm;
  const round = nm.cupRound;
  const seasonNo = season.number;
  const division = season.division;
  const stadium = st.stadium;
  const venue = neutral ? STADIUM_MAX : userHome ? stadium : rivalStadiumLevel(nm.rivalDivision, rival);
  const hs: Side = userHome ? 0 : 1;
  const them: Side = userHome ? 1 : 0;
  const xi = kickOffXi(st);
  let outcome: TieOutcome | null = null;
  // Only ever apply a result to the season and round it was played in.
  const current = (): CareerState | null => {
    const cur = careerState(app);
    return cur.season?.number === seasonNo && cupDue(cur) === round ? cur : null;
  };
  st.notice = null;
  closeMeta();
  app.startMatch({
    kind: 'career',
    // A cup tie lost can be played again once (main.ts, economy v3).
    decider: `BLOCKY CUP ${ROUND_NAMES[round]}`,
    home: nm.home,
    away: nm.away,
    kits: nm.kits,
    humanSide: hs,
    difficulty: matchDifficulty(division),
    halfMinutes: app.save.settings.halfMinutes,
    attendance: neutral ? 1 : matchAttendance(venue),
    stadiumLevel: venue,
    ground: userHome && !neutral ? stadiumParts(st.ground) : undefined,
    // A cup final under the lights.
    timeOfDay: neutral ? 'night' : undefined,
    knockout: true,
    reward: (r) => {
      const my = r.score[hs];
      const their = r.score[them];
      const won = r.winner !== undefined ? r.winner === hs : my > their;
      const so = r.match?.shootout;
      const pens: [number, number] | null = so && so.winner >= 0 ? [goalsOf(so.kicks[hs]), goalsOf(so.kicks[them])] : null;
      const cur = current();
      outcome = cur ? resolveCupTie(cur, my, their, won, pens) : null;
      if (cur && outcome) recordFacts(cur, r, hs, xi, rival.name);
      return cur ? groundBonus(cur, cupTieReward(division, stadium, my, their, outcome), userHome && !neutral, division) : cupTieReward(division, stadium, my, their, outcome);
    },
    nextLabel: 'BACK TO THE ROAD',
    onDone: () => {
      app.persist();
      const o = outcome as TieOutcome | null;
      // (Winning the final: the trophy lift says it all.)
      let flash: Flash | undefined;
      if (o && !o.trophy) {
        flash = o.won
          ? { msg: `THROUGH TO THE ${ROUND_NAMES[Math.min(2, round + 1)]}!`, kind: 'good' }
          : { msg: `KNOCKED OUT BY ${rival.short} / THE LEAGUE GOES ON`, kind: 'bad' };
      }
      // Back on the draw, to see who else went through.
      const lost = !!o && !o.won && round === 2;
      returnToCareer(app, flash, 'cup', lost);
      if (lost) playCup(app.save, careerState(app), false, 'BLOCKY CUP', `blocky${seasonNo}`, () => {});
    },
    quitNote: "Walking off counts as a 3:0 defeat: you're out of the cup.",
    onQuit: () => {
      const cur = current();
      if (cur && resolveCupTie(cur, 0, 3, false, null, true)) {
        cur.notice = `You walked off against ${rival.name}: out of the Blocky Cup. The league goes on.`;
      }
      app.persist();
      // (main.ts plays what the fans made of it over the hub: this visit's one interruption.)
      returnToCareer(app, undefined, undefined, true);
    },
  });
}

/**
 * A WINTER CUP tie: a knockout in the snow (level after 90 goes to the shootout) with your squad, at the league's own
 * difficulty; the LAST 16 and the SEMI FINAL at your ground, the QUARTER FINAL away, the final at the big bowl under the
 * lights. It pays the usual match fee and the round's small prize (fixed: nothing multiplies it). No replay of a lost
 * tie: its prizes are earned only. Settled at full time like the rest, so the result is saved with its coins.
 */
function playWinterTie(app: AppContext, st: CareerState, nm: NextMatch): void {
  const season = st.season!;
  const { userHome, rival, neutral } = nm;
  const round = nm.cupRound;
  const seasonNo = season.number;
  const division = season.division;
  const stadium = st.stadium;
  const venue = neutral ? STADIUM_MAX : userHome ? stadium : rivalStadiumLevel(division, rival);
  const hs: Side = userHome ? 0 : 1;
  const them: Side = userHome ? 1 : 0;
  const xi = kickOffXi(st);
  let step: WinterStep | null = null;
  // Only ever apply a result to the season and round it was played in.
  const current = (): CareerState | null => {
    const cur = careerState(app);
    return cur.season?.number === seasonNo && winterDue(cur) === round ? cur : null;
  };
  st.notice = null;
  closeMeta();
  app.startMatch({
    kind: 'career',
    home: nm.home,
    away: nm.away,
    kits: nm.kits,
    humanSide: hs,
    difficulty: matchDifficulty(division),
    halfMinutes: app.save.settings.halfMinutes,
    attendance: neutral ? 1 : matchAttendance(venue),
    stadiumLevel: venue,
    ground: userHome && !neutral ? stadiumParts(st.ground) : undefined,
    timeOfDay: neutral ? 'night' : undefined,
    weather: WINTER_WEATHER,
    knockout: true,
    reward: (r) => {
      const my = r.score[hs];
      const their = r.score[them];
      const won = r.winner !== undefined ? r.winner === hs : my > their;
      const so = r.match?.shootout;
      const pens: [number, number] | null = so && so.winner >= 0 ? [goalsOf(so.kicks[hs]), goalsOf(so.kicks[them])] : null;
      const cur = current();
      step = cur ? resolveWinterTie(cur, app.save, my, their, won, pens) : null;
      if (!cur || !step) return { coins: 0, label: 'WINTER CUP' };
      recordFacts(cur, r, hs, xi, rival.name);
      const fee = matchReward(division, stadium, my, their).coins;
      const label = step.champion ? 'WINTER CUP WINNERS!' : step.won ? `WINTER CUP ${WINTER_ROUND_NAMES[round]} WON` : 'OUT OF THE WINTER CUP';
      return groundBonus(cur, { coins: fee + step.coins, ...(step.coins > 0 ? { fixedCoins: step.coins } : {}), label }, userHome && !neutral, division);
    },
    nextLabel: 'BACK TO THE ROAD',
    onDone: () => {
      app.persist();
      const s = step as WinterStep | null;
      // (Winning the final: the trophy lift says it all, then the prize.)
      let flash: Flash | undefined;
      const prize = s ? prizeLine(s) : '';
      if (s && prize) flash = { msg: prize, kind: 'good' };
      else if (s && !s.champion) {
        flash = s.won
          ? { msg: `THROUGH TO THE WINTER CUP ${WINTER_ROUND_NAMES[Math.min(3, round + 1)]}!`, kind: 'good' }
          : { msg: `OUT OF THE WINTER CUP / THE LEAGUE GOES ON`, kind: 'bad' };
      }
      const lost = !!s && !s.won && round === 3;
      returnToCareer(app, flash, 'cup', lost);
      if (lost) playCup(app.save, careerState(app), false, 'WINTER CUP', `winter${seasonNo}`, () => {});
    },
    quitNote: "Walking off counts as a 3:0 defeat: you're out of the Winter Cup.",
    onQuit: () => {
      const cur = current();
      if (cur && resolveWinterTie(cur, app.save, 0, 3, false, null, true)) {
        cur.notice = `You walked off against ${rival.name}: out of the Winter Cup. The league goes on.`;
      }
      app.persist();
      // (main.ts plays what the fans made of it over the hub: this visit's one interruption.)
      returnToCareer(app, undefined, undefined, true);
    },
  });
}

/** The squad ids and names who start (taken at kick-off: appearances count the eleven who started). */
function kickOffXi(st: CareerState): { id: string; name: string }[] {
  return (st.club?.squad.slice(0, 11) ?? []).map((p) => ({ id: p.id, name: p.name }));
}

/** Appearances, goals, records and milestones from a full-time result (meta/life.ts via career.ts afterMatch). */
function recordFacts(st: CareerState, r: MatchResult, hs: Side, xi: { id: string; name: string }[], vs: string): void {
  try {
    const facts = matchFacts(r, hs, xi, st.club?.squad ?? [], vs);
    afterMatch(st, facts);
    noteMatch(st, facts);
  } catch {
    // (The record book never stands between a result and its coins.)
  }
}

/**
 * A CONTINENTAL or WORLD CLUB CUP fixture: group games can end level; the semi and the final are knockouts (level
 * after 90 goes to penalties), the final on neutral ground under the lights. Settled at full time, like the rest.
 */
function playCompTie(app: AppContext, st: CareerState, nm: NextMatch): void {
  const season = st.season!;
  const { userHome, rival, neutral } = nm;
  const seasonNo = season.number;
  const division = season.division;
  const stadium = st.stadium;
  const knockout = nm.stage !== 'group';
  const venue = neutral ? STADIUM_MAX : userHome ? stadium : STADIUM_MAX;
  const hs: Side = userHome ? 0 : 1;
  const them: Side = userHome ? 1 : 0;
  const xi = kickOffXi(st);
  const kind = nm.competition;
  const fixtureIndex = compsDue(st)?.idx;
  let outcome: CompOutcome | null = null;
  const current = (): CareerState | null => {
    const cur = careerState(app);
    return cur.season?.number === seasonNo && nextMatch(cur)?.competition === kind && compsDue(cur)?.idx === fixtureIndex ? cur : null;
  };
  st.notice = null;
  closeMeta();
  app.startMatch({
    kind: 'career',
    // A knockout lost (the semi final, the final) can be played again once (main.ts, economy v3).
    decider: knockout ? `${COMP_NAMES[kind as 'continental' | 'world']} ${STAGE_NAMES[nm.stage ?? 'sf']}` : undefined,
    home: nm.home,
    away: nm.away,
    kits: nm.kits,
    humanSide: hs,
    difficulty: matchDifficulty(TOP_DIVISION),
    halfMinutes: app.save.settings.halfMinutes,
    attendance: neutral ? 1 : matchAttendance(venue),
    stadiumLevel: venue,
    ground: userHome && !neutral ? stadiumParts(st.ground) : undefined,
    // European nights: always under the lights.
    timeOfDay: 'night',
    knockout,
    occasion: 'cup',
    reward: (r) => {
      const my = r.score[hs];
      const their = r.score[them];
      const won = r.winner !== undefined ? r.winner === hs : my > their;
      const so = r.match?.shootout;
      const pens: [number, number] | null = so && so.winner >= 0 ? [goalsOf(so.kicks[hs]), goalsOf(so.kicks[them])] : null;
      const cur = current();
      outcome = cur ? resolveCompTie(cur, my, their, won, pens) : null;
      if (cur && outcome) recordFacts(cur, r, hs, xi, rival.name);
      const base = compTieReward(division, stadium, my, their, outcome);
      return cur ? groundBonus(cur, base, userHome && !neutral, division) : base;
    },
    nextLabel: 'BACK TO THE ROAD',
    onDone: () => {
      app.persist();
      const o = outcome as CompOutcome | null;
      let flash: Flash | undefined;
      if (o && !o.trophy) {
        const name = COMP_NAMES[o.kind];
        flash = o.stage === 'group'
          ? { msg: `${o.won ? 'GROUP WIN' : 'GROUP GAME PLAYED'} / ${name}`, kind: o.won ? 'good' : 'info' }
          : o.won
            ? { msg: `THROUGH TO THE ${name} FINAL!`, kind: 'good' }
            : { msg: `OUT OF THE ${name} / THE LEAGUE GOES ON`, kind: 'bad' };
      }
      const big = !!o && (o.trophy || (!o.won && o.stage === 'final'));
      returnToCareer(app, flash, 'cup', big);
      // (The big two have no trophy screen of their own: the lift is over the hub; a final lost, the hug.)
      if (o && big) playCup(app.save, careerState(app), o.trophy, COMP_NAMES[o.kind], `${o.kind}${seasonNo}`, () => {});
    },
    quitNote: knockout ? "Walking off counts as a 3:0 defeat: you're out." : 'Walking off counts as a 3:0 defeat in the group.',
    onQuit: () => {
      const cur = current();
      if (cur && resolveCompTie(cur, 0, 3, false, null, true)) cur.notice = `You walked off against ${rival.name}: a 3:0 defeat in the ${COMP_NAMES[kind as 'continental' | 'world'].toLowerCase()}.`;
      app.persist();
      // (main.ts plays what the fans made of it over the hub: this visit's one interruption.)
      returnToCareer(app, undefined, undefined, true);
    },
  });
}

/** The summary's right pane: the season's STORY (the recap), its AWARDS or the final TABLE. Remembered for the session. */
type SumTab = 'story' | 'awards' | 'table';
const sumMemo = { tab: 'story' as SumTab };

/** The season whose title or promotion CrazyGames' celebration last marked (platform/ads.ts happyTime): once each. */
let happySeason = -1;

/**
 * The season's end on one screen: the verdict and the prize money left (with the cup runs), the season's STORY right (the
 * HIGHLIGHTS it ended with, YOUR SEASON, the headlines, the farewells), its AWARDS or the final table, and AWARDS NIGHT and
 * START below. No card ever comes over it: two scenes at most before START, one after it (`ending`), and that is all.
 */
function seasonSummary(app: AppContext, st: CareerState): void {
  const sum = st.summary!;
  const season = st.season!;
  // The season's awards, if the last match left them still to decide (meta/awards.ts): decided once, saved.
  if (settleAwards(st)) app.persist();
  const hasAwards = !!sum.awards?.length;
  const scr = mountMeta(app, 'mc-summary-screen shell');
  const info = new Map(leagueClubs(st).map((c) => [c.id, c]));
  const table = leagueTable(st);
  const [title, cls] = sum.champion
    ? ['CHAMPIONS!', 'champ']
    : sum.outcome === 'promoted'
      ? ['PROMOTED!', 'up']
      : sum.outcome === 'relegated'
        ? ['RELEGATED', 'down']
        : ['SEASON OVER', 'stay'];
  const next = DIVISION_NAMES[sum.nextDivision];
  const move = sum.outcome === 'promoted' ? `UP TO THE ${next}` : sum.outcome === 'relegated' ? `DOWN TO THE ${next}` : `STAYING IN THE ${next}`;
  const lines = sum.lines.length
    ? sum.lines.map((l) => `<div><span>${l.label}</span><b><i></i>+${fmt(l.coins)}</b></div>`).join('')
    : '<div><span>NO PRIZE MONEY</span><b><i></i>+0</b></div>';
  const past = st.history
    .slice(-5)
    .reverse()
    .map((h) => {
      // A BLOCKY CUP win shows as a trophy on its season (and the big two abroad as well).
      const won = [h.cup, h.continental, h.world].filter((x) => x === 3).length;
      const cupWon = won ? pixelIcon('trophy', 'currentColor', 1.6, 'inl').repeat(won) : '';
      return `<span class="mc-hist ${h.outcome}">S${h.season}${sep()}DIV ${h.division}${sep()}${ordinal(h.position)}${cupWon}</span>`;
    })
    .join('');
  // The season's cup runs, under the league result (prize money already paid tie by tie).
  const cup = season.cup;
  const runLine = (name: string, finish: number | undefined, text: (f: number) => string, earned: number) =>
    finish !== undefined
      ? `<div class="cup-sumline${finish === 3 ? ' won' : ''}">${pixelIcon('trophy', finish === 3 ? '#26262e' : '#b9b5aa', 2)}<span>${name}</span><b>${text(finish)}</b>${
          earned > 0 ? `<em>+${fmt(earned)}</em>` : ''
        }</div>`
      : '';
  const cupLines =
    runLine('BLOCKY CUP', sum.cup, cupFinishText, cup?.earned ?? 0) +
    runLine('CONTINENTAL', sum.continental, compFinishText, season.continental?.earned ?? 0) +
    runLine('WORLD CLUB CUP', sum.world, compFinishText, season.world?.earned ?? 0);
  let tab: SumTab = sumMemo.tab === 'awards' && !hasAwards ? 'story' : sumMemo.tab;
  const draw = () => {
    const pane =
      tab === 'story'
        ? recapHtml(st)
        : tab === 'awards'
          ? awardsPaneHtml(sum)
          : pagesHtml(`cr-sum-table-${sum.season}`, [{ name: 'FINAL TABLE', html: tableHtml(table, info, season.division) }, ...(past ? [{ name: 'PAST SEASONS', html: `<div class="mc-histrow">${past}</div>` }] : [])]);
    scr.render(
      `${topBar('MENU', `SEASON ${sum.season}`, 'FINAL WHISTLE', app.save.coins)}
      <div class="mc-body cr-body cr-sum ${cls === 'champ' || cls === 'up' ? 'cr-party' : ''}">
        <section class="pane cr-main">
          <div class="mc-result ${cls}">
            <b>${title}</b>
            <span>${ordinal(sum.position)} OF ${CLUBS_PER_DIVISION}${sep()}${DIVISION_NAMES[sum.division]}</span>
            <em>${move}</em>
          </div>
          ${cupLines}
          <div class="mc-prize">${lines}<div class="total"><span>PRIZE MONEY</span><b><i></i>+${fmt(sum.prize)}</b></div></div>
        </section>
        <section class="pane cr-side">
          <div class="cr-tabs"><div class="seg">
            <button class="${tab === 'story' ? 'on' : ''}" data-a="stab" data-v="story" aria-pressed="${tab === 'story'}">THE STORY</button>
            ${hasAwards ? `<button class="${tab === 'awards' ? 'on' : ''}" data-a="stab" data-v="awards" aria-pressed="${tab === 'awards'}">AWARDS</button>` : ''}
            <button class="${tab === 'table' ? 'on' : ''}" data-a="stab" data-v="table" aria-pressed="${tab === 'table'}">FINAL TABLE</button>
          </div></div>
          ${pane}
        </section>
      </div>
      <div class="mc-actions">
        ${hasAwards ? `<button class="btn btn-white cr-night" data-a="night">${pixelIcon('trophy', '#26262e', 1.8)}<span>AWARDS NIGHT</span></button>` : ''}
        <button class="btn btn-go btn-lg" data-a="next">START SEASON ${sum.season + 1}</button>
      </div>`,
      {
        back: () => toMenu(app),
        stab: (el) => {
          tab = el.dataset.v === 'table' ? 'table' : el.dataset.v === 'awards' && hasAwards ? 'awards' : 'story';
          sumMemo.tab = tab;
          draw();
        },
        next: () => {
          // (The Scouting Network tier owned decides the new season's academy intake: meta/premium.ts.)
          syncNetwork(st, app.save);
          // (Told: the HIGHLIGHTS page had them.)
          st.story.moments = [];
          const s = startNextSeason(st);
          app.persist();
          visit.begin();
          // One scene to start the new one with, then a quiet hub: whatever else there is keeps for the next visits.
          playPreSeason(app, st, () => openCareer(app, s ? { msg: `SEASON ${s.number} / ${DIVISION_NAMES[s.division]}`, kind: 'info', idle: true } : undefined));
          if (sceneActive()) visit.take();
        },
        night: () => night(),
      },
    );
  };
  /** AWARDS NIGHT, whole, when you ask for it; `only`: one winner, which the season's end shows by itself. */
  const night = (only?: SeasonAward) => playAwardsNight(scr.root, st, { quality: app.save.settings.quality, only, onDone: () => {} });
  // The board's verdict pays here. What it and the season's last match left to tell is the HIGHLIGHTS page (forever.ts).
  if (payBoard(st, app.save) > 0) app.persist();
  // The season's gems (the title, promotion, the cups, the last objectives: meta/gemSources.ts), paid once each.
  const gemsPaid = syncCareerGems(app.save, st);
  if (gemsPaid.length) app.persist();
  draw();
  if (gemsPaid.length) scr.toast(payoutText(gemsPaid), 'good');
  sfx.coin();
  // A promotion or a title: a party (the trophy lift's confetti, in the club's colours).
  if (cls === 'champ' || cls === 'up') {
    const club = st.club!;
    const cols = [club.kit.shirt, club.kit.shirt2, 0xffd23a, 0xfbfbf4, 0x3cc15a];
    let bits = '';
    for (let i = 0; i < 48; i++) {
      bits += `<i style="--x:${(Math.random() * 100).toFixed(1)}%;--d:${(Math.random() * 2).toFixed(2)}s;--t:${(2.6 + Math.random() * 2).toFixed(2)}s;--r:${Math.floor(Math.random() * 900 - 450)}deg;--dx:${Math.floor(Math.random() * 160 - 80)}px;background:${cssHex(cols[i % cols.length])}"></i>`;
    }
    const conf = document.createElement('div');
    conf.className = 'cup-confetti';
    conf.setAttribute('aria-hidden', 'true');
    conf.innerHTML = bits;
    scr.root.appendChild(conf);
    // (The bus has already had its brass.)
    if (!ending.n) {
      sfx.goal();
      sfx.fanfare(cls === 'champ' ? 'trophy' : 'promotion');
    }
    buzz('win');
    // CrazyGames' own celebration, once for this title or promotion (not again each time the summary is opened).
    if (happySeason !== season.number) {
      happySeason = season.number;
      ads.happyTime();
    }
  }
  // Room for one more scene before START: the biggest award one of yours won (with nothing else to see this time, the
  // player of the season, whoever he is). The whole night is the button beside START.
  if (hasAwards && !sum.awardsSeen) {
    sum.awardsSeen = true;
    app.persist();
    const star = starAward(sum.awards!);
    if (star && (star.mine || !ending.n) && endingLeft(st) && sceneMode(app.save.settings.scenes) === 'on' && night(star)) ending.n++;
  }
}

// Dev builds only: console hooks to jump a career forward (ui/devRoad.ts: __road.play(3), __road.seasonEnd(), __road.elite()).
if (import.meta.env.DEV && typeof window !== 'undefined') {
  void import('./devRoad').then((m) => {
    (window as unknown as { __road: typeof m.devRoad }).__road = m.devRoad;
  });
}
