/**
 * WINTER CUP inside ROAD TO GLORY (rules: meta/winterCup.ts). What ui/career.ts draws for it: the cup's panel on the
 * CUP tab (your road from the LAST 16 to the FINAL, the prizes, the days left), its rows among the fixtures, and the
 * trophy lift for winning it: the BLOCKY CUP's own ceremony (ui/cup.ts, career.css: the layout, the confetti, the
 * fanfare) in winter colours. The ties themselves are played by ui/career.ts playWinterTie, like the cup's.
 *
 * Text is upper case, words and numbers only (no dots or dashes between them).
 */
import type { AppContext } from '../app';
import { sfx } from '../audio/sfx';
import { PRESET_CLUBS, makeTeam } from '../meta/data';
import type { CareerState, LeagueClub, SeasonState } from '../meta/career';
import { isEquipped, owns } from '../meta/shop';
import {
  WINTER_BALL_ID, WINTER_BALL_WINS, WINTER_KIT_ID, WINTER_ROUNDS, WINTER_ROUND_COINS, WINTER_ROUND_NAMES, WINTER_ROUND_SHORT, winterCountdown,
  winterLive, winterOf, winterRoundDue, type SeasonWinter,
} from '../meta/winterCup';
import { ads } from '../platform/ads';
import { buzz } from '../platform/haptics';
import { cssHex } from '../render/palette';
import { overall } from '../sim/types';
import { esc, fmt, mountMeta } from './club';
import { escBack } from './panes';
import { pixelIcon } from './pixelIcons';
import { ShopStage, type StageClub } from './shopStage';
import { scoreHtml } from './text';
import './career.css';
import './winterCup.css';

// ------------------------------------------------------------------ prize pictures (the shop stage's own stills)

const stills = new Map<string, string>();

/** The Winter ball and the Winter kit on your captain, as the SHOP draws its tiles (once a session). */
export function winterStills(app: AppContext, kit?: LeagueClub['kit']): void {
  if (stills.has('ball') && stills.has('kit')) return;
  let stage: ShopStage | null = null;
  try {
    const seed = PRESET_CLUBS[app.save.clubIdx] ?? PRESET_CLUBS[0];
    const team = makeTeam(seed);
    const out = team.players.filter((p) => p.role !== 'GK').sort((a, b) => overall(b) - overall(a));
    const club: StageClub = { kit: kit ?? seed.kit, short: team.short, name: team.name, star: out[0] ?? team.players[9], mates: out.slice(1, 5), keeper: team.players[0] };
    stage = new ShopStage(club);
    if (stage.ok) {
      const ball = stage.still({ cat: 'ball', id: WINTER_BALL_ID }, 0.95, 160);
      const kitImg = stage.still({ cat: 'kit', id: WINTER_KIT_ID }, 1, 160);
      if (ball) stills.set('ball', ball);
      if (kitImg) stills.set('kit', kitImg);
    }
  } catch {
    // (No WebGL: the flat pictures below stand in.)
  } finally {
    stage?.dispose();
  }
}

/** Flat stand-ins: the ball in snow white and ice with its snowflake, the kit with its flake and frosty hem. */
const BALL_SVG = `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><circle cx="6" cy="6" r="5.6" fill="#fbfbf6" stroke="#26262e" stroke-width="0.6"/>
  <rect x="1.4" y="3" width="2" height="2" fill="#8fd8f7"/><rect x="8.6" y="7" width="2" height="2" fill="#8fd8f7"/><rect x="7.5" y="1.6" width="2" height="1.6" fill="#8fd8f7"/>
  <g fill="#2f8fd6"><rect x="5.5" y="3" width="1" height="6"/><rect x="3" y="5.5" width="6" height="1"/><rect x="4" y="4" width="1" height="1"/><rect x="7" y="4" width="1" height="1"/><rect x="4" y="7" width="1" height="1"/><rect x="7" y="7" width="1" height="1"/></g></svg>`;
const KIT_SVG = `<svg viewBox="0 0 12 12" shape-rendering="crispEdges" aria-hidden="true"><path d="M3 1h2l1 1 1-1h2l3 3-2 2-1-1v6H3V5L2 6 0 4z" fill="#f6fbff" stroke="#26262e" stroke-width="0.5"/>
  <rect x="3" y="10" width="6" height="1" fill="#8fd8f7"/><g fill="#4fb8ee"><rect x="5.5" y="4" width="1" height="4"/><rect x="4" y="5.5" width="4" height="1"/></g></svg>`;

function prizeImg(kind: 'ball' | 'kit'): string {
  const url = stills.get(kind);
  return url ? `<img class="wc-img" src="${url}" alt="" draggable="false">` : `<span class="wc-img flat">${kind === 'ball' ? BALL_SVG : KIT_SVG}</span>`;
}

/** One prize: its picture, what earns it, progress, and EQUIP once it's yours (data-a="wcequip", ui/career.ts). */
function prizeHtml(app: AppContext, kind: 'ball' | 'kit'): string {
  const tot = app.save.winter ? winterOf(app.save) : { wins: 0, cups: 0 };
  const id = kind === 'ball' ? WINTER_BALL_ID : WINTER_KIT_ID;
  const mine = owns(app.save, kind, id);
  const on = mine && isEquipped(app.save, kind, id);
  const name = kind === 'ball' ? 'WINTER BALL' : 'WINTER KIT';
  const how = kind === 'ball' ? `WIN ${WINTER_BALL_WINS} WINTER CUP TIES` : 'LIFT THE WINTER CUP';
  const have = kind === 'ball' ? Math.min(WINTER_BALL_WINS, tot.wins) : Math.min(1, tot.cups);
  const need = kind === 'ball' ? WINTER_BALL_WINS : 1;
  const act = on
    ? '<button class="btn btn-white wc-eq" disabled>EQUIPPED</button>'
    : mine
      ? `<button class="btn btn-go wc-eq" data-a="wcequip" data-k="${kind}">EQUIP</button>`
      : `<span class="wc-prog" aria-label="${have} of ${need}"><i style="width:${Math.round((have / need) * 100)}%"></i><b>${have}/${need}</b></span>`;
  return `<div class="wc-prize ${mine ? 'got' : ''}">
      ${prizeImg(kind)}
      <div class="wc-pt"><b>${name}</b><small>${mine ? 'YOURS TO KEEP' : how}</small>${act}</div>
    </div>`;
}

function crestOf(c: Pick<LeagueClub, 'kit'> | undefined): string {
  return c ? `<i class="mc-kd" style="background:${cssHex(c.kit.shirt)};--kd2:${cssHex(c.kit.shirt2)}"></i>` : '<i class="mc-kd"></i>';
}

/** Is this the round that is due now (lit on the CUP tab)? */
function dueRound(season: SeasonState): number {
  return winterRoundDue(season.winter, season.matchday);
}

/** The road, LAST 16 to the FINAL: who, where, and how it went. */
function roadHtml(w: SeasonWinter, due: number): string {
  return w.clubs.map((c, i) => {
    const res = w.results[i];
    const venue = i === 3 ? 'N' : i === 1 ? 'A' : 'H';
    const reached = i <= w.round && (w.status === 'active' || res !== null);
    const score = res ? `<b class="sc">${scoreHtml(res.my, res.their)}${res.pens ? '<small>PENS</small>' : ''}</b>` : '<b class="sc tbd">VS</b>';
    const wdl = res ? `<i class="mc-wdl ${res.won ? 'w' : 'l'}">${res.won ? 'W' : 'L'}</i>` : '<i class="mc-wdl"></i>';
    const who = reached ? `${crestOf(c)}<span class="nm-full">${esc(c.name)}</span><span class="nm-short">${esc(c.short)}</span>` : '<span>STILL TO COME</span>';
    return `<div class="mc-ys wc-ys${due === i ? ' next' : ''}"><span class="mc-ysmd">${WINTER_ROUND_SHORT[i]}</span><span class="mc-chip ${venue === 'H' ? 'home' : venue === 'A' ? 'away' : ''}">${venue}</span><span class="mc-ysopp">${who}</span>${score}${wdl}</div>`;
  }).join('');
}

/** The CUP tab's Winter Cup panel: the countdown, the road, the prizes. Empty when the season has none. */
export function winterTabHtml(app: AppContext, st: CareerState): string {
  const season = st.season;
  const w = season?.winter;
  if (!season || !w) return '';
  const live = winterLive();
  const due = dueRound(season);
  const state = w.status === 'won' ? 'WINNERS' : w.status === 'out' ? `OUT IN THE ${WINTER_ROUND_NAMES[Math.max(0, w.results.findIndex((r) => r && !r.won))]}` : !live ? 'THE EVENT IS OVER' : due >= 0 ? `${WINTER_ROUND_NAMES[due]} NOW` : `${WINTER_ROUND_NAMES[w.round]} AFTER MD ${w.after[w.round]}`;
  winterStills(app, st.club?.kit);
  return `<section class="wc-tab" aria-label="Winter Cup">
      <header class="wc-head">${pixelIcon('freeze', '#2f8fd6', 2)}<b>WINTER CUP</b>${live ? `<em class="wc-days">${winterCountdown()}</em>` : ''}<small>${state}</small></header>
      <div class="mc-fxlist wc-road">${roadHtml(w, due)}</div>
      <p class="wc-pay">${WINTER_ROUND_SHORT.map((r, i) => `<span>${r} <b>+${WINTER_ROUND_COINS[i]}</b></span>`).join('')}</p>
      <div class="wc-prizes">${prizeHtml(app, 'ball')}${prizeHtml(app, 'kit')}</div>
    </section>`;
}

/** The Winter Cup rounds due after league matchday `md` (index), as rows in the fixture list. */
export function winterRowsAfter(season: SeasonState, md: number): string {
  const w = season.winter;
  if (!w) return '';
  const due = dueRound(season);
  let out = '';
  w.after.forEach((a, i) => {
    if (a !== md + 1) return;
    const res = w.results[i];
    // (A round you never reached, or one the event's end took away, is left out.)
    if (!res && (w.status !== 'active' || i < w.round || !winterLive())) return;
    const c = w.clubs[i];
    const venue = i === 3 ? 'N' : i === 1 ? 'A' : 'H';
    const score = res ? `<b class="sc">${scoreHtml(res.my, res.their)}${res.pens ? '<small>PENS</small>' : ''}</b>` : '<b class="sc tbd">VS</b>';
    const wdl = res ? `<i class="mc-wdl ${res.won ? 'w' : 'l'}">${res.won ? 'W' : 'L'}</i>` : '<i class="mc-wdl"></i>';
    const who = i <= w.round ? `${crestOf(c)}<span class="nm-full">${esc(c.name)}</span><span class="nm-short">${esc(c.short)}</span>` : '<span>WINTER CUP</span>';
    out += `<div class="mc-ys cup wc-ys${due === i ? ' next' : ''}"><span class="mc-ysmd wc-md" aria-label="Winter Cup ${WINTER_ROUND_NAMES[i].toLowerCase()}">${WINTER_ROUND_SHORT[i]}</span><span class="mc-chip ${venue === 'H' ? 'home' : venue === 'A' ? 'away' : ''}">${venue}</span><span class="mc-ysopp">${who}</span>${score}${wdl}</div>`;
  });
  return out;
}

/** The next-match card's badge and stake for a Winter Cup tie (ui/career.ts winterCard). */
export function winterCardBits(round: number): { badge: string; days: string; stake: string } {
  return {
    badge: `<span class="mc-chip wc-chip">${pixelIcon('freeze', 'currentColor', 1.6, 'inl')}WINTER CUP</span>`,
    days: winterCountdown(),
    stake: round === WINTER_ROUNDS - 1 ? `LIFT IT +${WINTER_ROUND_COINS[round]} AND THE KIT` : `GO THROUGH +${WINTER_ROUND_COINS[round]}`,
  };
}

/** A prize just earned, as the toast says it (or ''). */
export function prizeLine(got: { ball: boolean; kit: boolean }): string {
  const prizes = [got.ball ? 'WINTER BALL' : '', got.kit ? 'WINTER KIT' : ''].filter(Boolean);
  return prizes.length ? `PRIZE EARNED: ${prizes.join(' AND ')}! EQUIP IT ON THE CUP TAB` : '';
}

// ------------------------------------------------------------------ the trophy lift

/** The trophy lift after winning the Winter Cup final (once: the season's cup is marked celebrated), then `onNext`. */
export function winterTrophyScreen(app: AppContext, st: CareerState, onNext: () => void): void {
  const w = st.season?.winter;
  const club = st.club;
  if (!w || !club) {
    onNext();
    return;
  }
  const scr = mountMeta(app, 'cup-screen cup-trophy-screen wc-trophy shell');
  w.celebrated = true;
  app.persist();
  winterStills(app, club.kit);
  const lines = WINTER_ROUND_SHORT.map((r, i) => `<div><span>${r} WIN</span><b><i></i>+${fmt(WINTER_ROUND_COINS[i])}</b></div>`).join('');
  const total = WINTER_ROUND_COINS.reduce((n, c) => n + c, 0);
  const cups = app.save.winter ? winterOf(app.save).cups : 1;
  scr.render(
    `<div class="mc-body cup-liftbody">
      <div class="cup-lift">
        <div class="cup-rays" aria-hidden="true"></div>
        <div class="cup-big">${pixelIcon('trophy', '#ffd23a', 18)}</div>
        <h2 class="cup-champ-title">CHAMPIONS!</h2>
        <p class="cup-champ-sub">${esc(club.name.toUpperCase())} WIN THE WINTER CUP</p>
      </div>
      <div class="cup-liftside">
        <div class="mc-prize">${lines}<div class="total"><span>WINTER CUP PRIZES</span><b><i></i>+${fmt(total)}</b></div></div>
        ${owns(app.save, 'kit', WINTER_KIT_ID) ? `<p class="wc-liftkit">${prizeImg('kit')}<span><b>WINTER KIT</b><small>${cups <= 1 ? 'EARNED TODAY' : 'ALREADY YOURS'}</small></span></p>` : ''}
        <button class="btn btn-go btn-lg" data-a="next">CONTINUE</button>
      </div>
    </div>`,
    { next: onNext },
  );
  escBack(onNext);
  // The cup's confetti (ui/cup.ts cupTrophyScreen), in snow and ice and gold.
  const cols = ['#ffffff', '#dff3fc', '#8fd8f7', '#4fb8ee', '#ffd23a', '#f6fbff'];
  let bits = '';
  for (let i = 0; i < 72; i++) {
    const x = (Math.random() * 100).toFixed(1);
    const delay = (Math.random() * 2.6).toFixed(2);
    const dur = (2.6 + Math.random() * 2.4).toFixed(2);
    const spin = Math.floor(Math.random() * 900 - 450);
    const drift = Math.floor(Math.random() * 160 - 80);
    bits += `<i style="--x:${x}%;--d:${delay}s;--t:${dur}s;--r:${spin}deg;--dx:${drift}px;background:${cols[i % cols.length]}"></i>`;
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
  ads.happyTime();
}
