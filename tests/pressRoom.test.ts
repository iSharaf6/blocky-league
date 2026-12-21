import { describe, expect, it } from 'vitest';
import { rotaTake } from '../src/game/scenes/rota';
import { hashString } from '../src/core/rng';
import { normalizeSettings } from '../src/core/save';
import {
  BACK_Z, HIT_S, PressClock, REPORTERS, REPORTER_AT, WALL_Z, askerOf, newPressFrame, pickAct, pressFrame, pressLength, type PressCue,
} from '../src/game/pressRoom';
import {
  createClub, defaultCareer, migrateCareer, newSeason, nextMatch, resolveCompTie, resolveCupTie, resolveMatchday, startNextSeason,
  type CareerState,
} from '../src/meta/career';
import { payBoard } from '../src/meta/board';
import { matchLift } from '../src/meta/life';
import { moraleOf } from '../src/meta/morale';
import {
  ASKED_MAX, FIT, PRESS_FROM, PRESS_GAP, QUESTIONS, QUESTION_BY_ID, STYLE_AT, TONES, VERDICT, VOW_COINS_BIG, WHY, defaultPress, fillPress, finishPress, levelAt, managerStyle, pressBig,
  pressContext, pressDue, pressGain, pressKey, pressOf, pressQuestions, pressWeek, readPress, settlePress, styleLine,
  type PressAnswer, type PressContext, type PressMood, type PressTone,
} from '../src/meta/press';
import { isDerby } from '../src/meta/story';
import { resolveWinterTie } from '../src/meta/winterCup';

function career(seed: number, division = 6): CareerState {
  const st = defaultCareer(seed);
  st.club = createClub({ name: 'Harbour Town', short: 'HAR', kit: { shirt: 0x2bb5a8, shirt2: 0xfbfbf4, pattern: 'plain', shorts: 0xfbfbf4, socks: 0x2bb5a8, gk: 0xffd23a }, formation: '4-4-2' }, seed);
  newSeason(st, division, 1);
  return st;
}

/** Play whatever is next: `my` goals to `their`. */
function play(st: CareerState, wallet: { coins: number }, my: number, their: number): void {
  const nm = nextMatch(st)!;
  st.events.queue = [];
  if (nm.competition === 'cup') resolveCupTie(st, my, their, my > their);
  else if (nm.competition === 'winter') resolveWinterTie(st, {}, my, their, my > their);
  else if (nm.competition !== 'league') resolveCompTie(st, my, their, my > their);
  else resolveMatchday(st, wallet, nm.md, nm.userHome ? my : their, nm.userHome ? their : my);
}

function toDerby(st: CareerState, wallet = { coins: 0 }, my = 1, their = 1): void {
  for (let g = 0; g < 40; g++) {
    const nm = nextMatch(st)!;
    if (nm.competition === 'league' && isDerby(st, nm.rival.id) && st.events.played > 0) return;
    play(st, wallet, my, their);
  }
}

const toneOf = (mood: PressMood, fit: string): PressTone => TONES.find((t) => FIT[mood][t] === fit)!;
const ctx = (o: Partial<PressContext> = {}): PressContext => ({
  stage: 'league', big: false, gap: 0, odds: 'even', pos: 4, md: 6, wins: 0, losses: 0, lastMark: 'W', margin: 1, owed: false, derbyLost: false,
  home: true, neutral: false, winter: false, abroad: false, rival: 'BRAMBLEWICK', captain: 'OKONKWO', signing: '', injured: '', ...o,
});

describe('press conference: the questions', () => {
  it('has forty and more, each with three answers of its own, in plain capitals that fit their boxes', () => {
    expect(QUESTIONS.length).toBeGreaterThanOrEqual(50);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(QUESTIONS.length);
    const lines = new Set<string>();
    const c = ctx({ rival: 'THISTLEDOWN', captain: 'VANDERBERGEN', signing: 'VANDERBERGEN', injured: 'VANDERBERGEN' });
    for (const q of QUESTIONS) {
      for (const [k, max] of [['ask', 78], ['fierce', 38], ['cool', 38], ['balanced', 40]] as const) {
        const s = fillPress(q[k], c, q.id);
        expect(s, `${q.id} ${k}`).toMatch(/^[A-Z0-9 ',.!?]+$/);
        expect(s.length, `${q.id} ${k}: ${s}`).toBeLessThanOrEqual(max);
        expect(lines.has(s), `${q.id} ${k} said twice`).toBe(false);
        lines.add(s);
      }
    }
    // Every mood comes up, and no tone is the right one much more than its share.
    for (const m of ['nervous', 'angry', 'buzzing', 'down'] as const) expect(QUESTIONS.filter((q) => q.mood === m).length).toBeGreaterThanOrEqual(8);
    for (const t of TONES) expect(QUESTIONS.filter((q) => FIT[q.mood][t] === 'best').length / QUESTIONS.length).toBeGreaterThan(0.2);
  });

  it('one tone fits each mood, one is fine, one falls flat, and there is a line and a verdict for all of it', () => {
    for (const m of Object.keys(FIT) as PressMood[]) {
      expect(TONES.map((t) => FIT[m][t]).sort()).toEqual(['best', 'fine', 'flat']);
      for (const t of TONES) for (const s of WHY[m][t]) expect(s.replace('{CAP}', 'X')).toMatch(/^[A-Z0-9 ',.!?]+$/);
    }
    for (const v of Object.values(VERDICT)) expect(v.length).toBeGreaterThanOrEqual(3);
  });

  it('asks about what is really going on', () => {
    const ids = (c: PressContext, n = 40): Set<string> => new Set(Array.from({ length: n }, (_, i) => pressQuestions(c, [], `s${i}`)).flat().map((q) => q.id));
    expect([...ids(ctx({ stage: 'derby', big: true }))].some((x) => x.startsWith('derby'))).toBe(true);
    for (let i = 0; i < 40; i++) expect(pressQuestions(ctx({ stage: 'derby', big: true }), [], `d${i}`)[0].id).toMatch(/^derby/);
    for (let i = 0; i < 40; i++) expect(pressQuestions(ctx({ stage: 'final', big: true }), [], `f${i}`)[0].id).toMatch(/^final/);
    expect([...ids(ctx({ losses: 3, lastMark: 'L', margin: -4 }))].some((x) => x.startsWith('beat'))).toBe(true);
    expect([...ids(ctx({ wins: 4 }))]).toContain('won-row');
    expect([...ids(ctx({ odds: 'underdogs' }))].some((x) => x.startsWith('dog'))).toBe(true);
    expect([...ids(ctx({ signing: 'BELLO' }))]).toContain('new-ready');
    expect([...ids(ctx({ injured: 'BELLO' }))]).toContain('hurt-out');
    // Nothing that isn't true: no signing, no injury, no derby, no final to ask about.
    for (const id of ids(ctx(), 200)) expect(id).not.toMatch(/^(new|hurt|derby|final|semi|title|up|drop|won|lost|beat|snow|far|owed)/);
  });

  it('two questions, three before a big match; never the same mood twice running; one promise at most', () => {
    for (let i = 0; i < 120; i++) {
      for (const c of [ctx({ wins: i % 5, lastMark: 'W' }), ctx({ stage: 'derby', big: true, odds: 'underdogs' }), ctx({ stage: 'cup', big: true }), ctx({ stage: 'final', big: true, neutral: true, home: false }), ctx({ stage: 'title', big: true, wins: 4 })]) {
        const list = pressQuestions(c, [], `m${i}`);
        expect(list.length).toBe(c.big ? 3 : 2);
        expect(new Set(list.map((q) => q.id)).size).toBe(list.length);
        for (let k = 1; k < list.length; k++) expect(list[k].mood, list.map((q) => q.id).join()).not.toBe(list[k - 1].mood);
        expect(list.filter((q) => q.vow).length).toBeLessThanOrEqual(1);
        for (const q of list) expect(q.when(c)).toBe(true);
      }
    }
  });

  it('does not repeat itself: what was asked lately waits', () => {
    const c = ctx({ wins: 3 });
    let asked: string[] = [];
    let prev: string[] = [];
    for (let i = 0; i < 12; i++) {
      const ids = pressQuestions(c, asked, `r${i}`).map((q) => q.id);
      for (const id of ids) expect(prev).not.toContain(id);
      prev = ids;
      asked = [...ids, ...asked].slice(0, ASKED_MAX);
    }
  });
});

describe('press conference: when', () => {
  it('never before the fifth match, before the big ones, about every fourth ordinary one, never where it is off', () => {
    let held = 0, matches = 0, bigs = 0, bigHeld = 0, ordinary = 0, ordHeld = 0;
    for (const seed of [11, 12, 13, 14, 15, 16]) {
      const st = career(seed);
      const wallet = { coins: 0 };
      let since = 99;
      for (let g = 0; g < 60; g++) {
        const nm = nextMatch(st);
        if (!nm) {
          if (!st.summary || (st.season?.number ?? 9) >= 3) break;
          startNextSeason(st);
          continue;
        }
        matches++;
        since++;
        const big = pressBig(st, nm);
        const due = pressDue(st, nm);
        expect(pressDue(st, nm, 'off')).toBe(false);
        expect(pressDue(st, nm, 'on', true)).toBe(false);
        if (!big) expect(pressDue(st, nm, 'big')).toBe(false);
        if (st.events.played < PRESS_FROM) expect(due).toBe(false);
        else if (big) { bigs++; if (due) bigHeld++; } else {
          ordinary++;
          if (due) { ordHeld++; expect(since).toBeGreaterThanOrEqual(PRESS_GAP); }
        }
        if (due) {
          held++;
          since = 0;
          finishPress(st, wallet, nm, pressContext(st, nm), []);
          // Once a match, however often PLAY is tapped.
          expect(pressDue(st, nm)).toBe(false);
        }
        const r = hashString(`${seed}|${g}`) % 3;
        play(st, wallet, r === 0 ? 2 : 1, r === 2 ? 2 : r === 0 ? 0 : 1);
      }
    }
    console.log(`press: ${held} in ${matches} matches (${((100 * held) / matches).toFixed(0)}%), big ${bigHeld}/${bigs}, ordinary ${ordHeld}/${ordinary}`);
    expect(bigHeld / bigs).toBeGreaterThan(0.85);
    expect(ordHeld / ordinary).toBeLessThan(0.27);
    expect(held / matches).toBeGreaterThan(0.2);
    expect(held / matches).toBeLessThan(0.5);
  });

  it('never on top of another scene before the same kick off: a cup draw, a lap of honour, a team talk', () => {
    const st = career(41);
    toDerby(st);
    st.events.played = 9;
    const nm = nextMatch(st)!;
    pressOf(st).at = -9;
    expect(pressDue(st, nm)).toBe(true);
    for (const id of ['cupdraw', 'lap', 'talk:fire']) {
      const was = { ...st.events.last };
      rotaTake(st, id, 20_000);
      expect(pressDue(st, nm), id).toBe(false);
      // (The match after it is another day.)
      st.events.played++;
      pressOf(st).at = -9;
      expect(pressDue(st, nm), id).toBe(true);
      st.events.played--;
      st.events.last = was;
    }
  });

  it('three whole matches go by between two ordinary ones', () => {
    expect(PRESS_GAP).toBe(4);
    const st = career(12);
    st.events.played = 9;
    const nm = nextMatch(st)!;
    pressOf(st).n = 2;
    if (!pressBig(st, nm) && !pressDue(st, nm)) return;
    for (const [at, due] of [[8, false], [7, false], [6, false], [5, true]] as const) {
      pressOf(st).at = at;
      if (!pressBig(st, nm)) expect(pressDue(st, nm), String(at)).toBe(due);
    }
  });

  it('a derby has one, whatever came before it', () => {
    const st = career(41);
    toDerby(st);
    const nm = nextMatch(st)!;
    st.events.played = 9;
    pressOf(st).at = st.events.played - 1;
    pressOf(st).n = 3;
    expect(pressBig(st, nm)).toBe(true);
    expect(pressDue(st, nm)).toBe(true);
    expect(pressContext(st, nm)).toMatchObject({ stage: 'derby', big: true });
  });
});

describe('press conference: what it is worth', () => {
  const answersFor = (st: CareerState, fit: string): { list: PressAnswer[]; c: PressContext } => {
    const nm = nextMatch(st)!;
    const c = pressContext(st, nm);
    return { c, list: pressQuestions(c, [], 'x').map((q) => ({ id: q.id, tone: toneOf(q.mood, fit) })) };
  };

  it('reading the room pays: morale, and every player a point better in the match', () => {
    const st = career(41);
    toDerby(st);
    const nm = nextMatch(st)!;
    const pace = (): number => { const m = nextMatch(st)!; return (m.userHome ? m.home : m.away).players.reduce((s, p) => s + p.stats.pace, 0); };
    for (const p of st.club!.squad) (p as { mor?: number }).mor = 50;
    const before = pace(), lift = matchLift(st, nm.userHome);
    const { c, list } = answersFor(st, 'best');
    const wallet = { coins: 100 };
    const r = finishPress(st, wallet, nm, c, list)!;
    expect(r.right).toBe(3);
    expect(r.lift).toBe(true);
    expect(matchLift(st, nm.userHome)).toBe(lift + 1);
    expect(pace()).toBe(before + 11);
    expect(moraleOf(st.club!.squad[0])).toBeGreaterThanOrEqual(59);
    expect(wallet.coins - 100).toBe(r.coins);
    // Spent with the match.
    play(st, wallet, 1, 1);
    expect(pressOf(st).lift).toBe(0);
  });

  it('a cool head before a derby relaxes the rivals, for that derby only', () => {
    const st = career(41);
    toDerby(st);
    const nm = nextMatch(st)!;
    const c = pressContext(st, nm);
    const q = QUESTIONS.find((x) => x.id === 'derby-paint')!;
    finishPress(st, { coins: 0 }, nm, c, [{ id: q.id, tone: 'cool' }]);
    expect(st.events.rivalFire).toBe(-1);
    play(st, { coins: 0 }, 1, 0);
    expect(st.events.rivalFire).toBe(0);
  });

  it('nothing said is ever worse than saying nothing', () => {
    for (const fit of ['flat', 'fine', 'best']) {
      for (const [my, their] of [[2, 0], [1, 1], [0, 3]] as const) {
        const said = career(41);
        toDerby(said);
        const quiet = migrateCareer(JSON.parse(JSON.stringify(said)), 1);
        const a = { coins: 50 }, b = { coins: 50 };
        const { c, list } = answersFor(said, fit);
        finishPress(said, a, nextMatch(said)!, c, list);
        finishPress(quiet, b, nextMatch(quiet)!, c, []);
        expect(matchLift(said, true)).toBeGreaterThanOrEqual(matchLift(quiet, true));
        expect(said.events.rivalFire).toBeLessThanOrEqual(quiet.events.rivalFire);
        play(said, a, my, their);
        play(quiet, b, my, their);
        expect(a.coins).toBeGreaterThanOrEqual(b.coins);
        expect(said.board.confidence).toBeGreaterThanOrEqual(quiet.board.confidence);
        expect(said.board.owed).toBeGreaterThanOrEqual(quiet.board.owed);
        said.club!.squad.forEach((p, i) => expect(moraleOf(p), `${fit} ${my}:${their} ${i}`).toBeGreaterThanOrEqual(moraleOf(quiet.club!.squad[i])));
      }
    }
  });

  it('a promise: kept, it pays on the hub; broken, it takes back less than the answer gave; a flat one is not held to', () => {
    const st = career(41);
    toDerby(st);
    const q = QUESTION_BY_ID.get('derby-win')!;
    const c = pressContext(st, nextMatch(st)!);
    expect(pressGain(q, 'fierce', c)).toMatchObject({ fit: 'best', vow: VOW_COINS_BIG });
    expect(pressGain(q, 'cool', c).vow).toBe(0);
    const kept = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    const wallet = { coins: 0 };
    finishPress(kept, wallet, nextMatch(kept)!, c, [{ id: q.id, tone: 'fierce' }]);
    expect(pressOf(kept).vow).toEqual({ coins: VOW_COINS_BIG, cost: 2 });
    const owed = kept.board.owed;
    settlePress(kept, true);
    expect(kept.board.owed - owed).toBe(VOW_COINS_BIG);
    expect(kept.story.moments.some((m) => m.title === 'PROMISE KEPT')).toBe(true);
    const had = wallet.coins;
    payBoard(kept, wallet);
    expect(wallet.coins - had).toBeGreaterThanOrEqual(VOW_COINS_BIG);
    const broken = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    for (const p of broken.club!.squad) (p as { mor?: number }).mor = 50;
    finishPress(broken, { coins: 0 }, nextMatch(broken)!, c, [{ id: q.id, tone: 'fierce' }]);
    settlePress(broken, false);
    expect(moraleOf(broken.club!.squad[0])).toBe(51);
    expect(broken.board.owed).toBe(owed);
    expect(pressOf(broken).vow).toBeNull();
  });

  it('small change: a perfect manager who wins every match earns well under 40 coins a match from it', () => {
    let coins = 0, matches = 0;
    for (const seed of [21, 22, 23]) {
      const st = career(seed, 3);
      pressOf(st).balanced = STYLE_AT[2];
      for (let g = 0; g < 70; g++) {
        const nm = nextMatch(st);
        if (!nm) {
          if (!st.summary || (st.season?.number ?? 9) >= 3) break;
          startNextSeason(st);
          continue;
        }
        const w = { coins: 0 };
        if (pressDue(st, nm)) {
          const c = pressContext(st, nm);
          const p = pressOf(st);
          const list = pressQuestions(c, p.asked, `${st.seed}|${pressKey(st, nm)}`).map((q) => ({ id: q.id, tone: toneOf(q.mood, 'best') }));
          finishPress(st, w, nm, c, list);
        }
        coins += w.coins + (pressOf(st).vow?.coins ?? 0);
        const before = { coins: 0 };
        if (nm.competition === 'league') pressWeek(st, before, { my: 1, their: 0 });
        coins += before.coins;
        matches++;
        play(st, { coins: 0 }, 2, 0);
      }
    }
    console.log(`press coins a match, never wrong and never beaten: ${(coins / matches).toFixed(1)}`);
    expect(coins / matches).toBeLessThan(40);
  });
});

describe('press conference: manager style', () => {
  it('grows with every answer, faster with the right ones, to three levels', () => {
    const st = career(5);
    play(st, { coins: 0 }, 1, 0);
    expect(managerStyle(st.events.press)).toBeNull();
    expect(styleLine(st)).toBeNull();
    const nm = nextMatch(st)!;
    const c = pressContext(st, nm);
    let ups = 0;
    for (let i = 0; i < 40; i++) {
      const r = finishPress(st, { coins: 0 }, nm, c, [{ id: 'any-dog', tone: 'fierce' }])!;
      if (r.levelUp) ups++;
      expect(r.style.k).toBeGreaterThanOrEqual(0);
      expect(r.style.k).toBeLessThanOrEqual(1);
    }
    expect(ups).toBe(3);
    expect(managerStyle(st.events.press)).toMatchObject({ tone: 'fierce', level: 3, title: 'VOLCANO' });
    expect(styleLine(st)!.title).toBe('VOLCANO');
    expect(STYLE_AT.map((n) => levelAt(n))).toEqual([1, 2, 3]);
  });

  it('its perks: wins lift more, defeats hurt less, sponsors pay a little', () => {
    const week = (o: Partial<ReturnType<typeof defaultPress>>, my: number, their: number): { d: number; coins: number } => {
      const st = career(5);
      st.events.press = { ...defaultPress(), ...o };
      const w = { coins: 0 };
      const m = moraleOf(st.club!.squad[0]);
      pressWeek(st, w, { my, their });
      return { d: moraleOf(st.club!.squad[0]) - m, coins: w.coins };
    };
    expect(week({ fierce: 80 }, 1, 0).d).toBe(3);
    expect(week({ fierce: 80 }, 0, 1).d).toBe(0);
    expect(week({ cool: 35 }, 0, 1).d).toBe(2);
    expect(week({ balanced: 80 }, 0, 1).coins).toBe(10);
    expect(week({}, 1, 0)).toEqual({ d: 0, coins: 0 });
  });
});

describe('press conference: saves', () => {
  it('an old save has none and loads; a new one comes back as it was; a damaged one is made whole', () => {
    const st = career(9);
    expect(st.events.press).toBeUndefined();
    const old = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(old.events.press).toBeUndefined();
    toDerby(st);
    const nm = nextMatch(st)!;
    const c = pressContext(st, nm);
    finishPress(st, { coins: 0 }, nm, c, [{ id: 'derby-win', tone: 'fierce' }]);
    const back = migrateCareer(JSON.parse(JSON.stringify(st)), 1);
    expect(back.events.press).toEqual(st.events.press);
    expect(readPress({ n: 'x', at: 1e12, asked: [4, 'a'], fierce: -4, vow: { coins: 9999, cost: 99 }, lift: 7 })).toEqual({ ...defaultPress(), at: 1e6, asked: ['a'], vow: { coins: VOW_COINS_BIG, cost: 2 } });
    expect(readPress([1])).toEqual(defaultPress());
    // A text card from before, still waiting in the queue, is still there to answer.
    const raw = JSON.parse(JSON.stringify(st));
    raw.events.queue = [{ id: 'e9', kind: 'press', season: 1, md: 2, title: 'PRESS CONFERENCE', text: 'What do you say?', icon: 'chat', who: [], choices: [{ label: 'A', hint: '', say: 'x', tone: 'info', fx: [] }, { label: 'B', hint: '', say: 'y', tone: 'info', fx: [{ t: 'rival', d: -1 }] }] }];
    expect(migrateCareer(raw, 1).events.queue[0].kind).toBe('press');
  });

  it('the setting: ON unless he says otherwise', () => {
    expect(normalizeSettings({}).pressRoom).toBe('on');
    expect(normalizeSettings({ pressRoom: 'big' }).pressRoom).toBe('big');
    expect(normalizeSettings({ pressRoom: 'off' }).pressRoom).toBe('off');
    expect(normalizeSettings({ pressRoom: 'maybe' }).pressRoom).toBe('on');
  });
});

describe('press conference: the scene', () => {
  it('runs intro, then ask, choose, act and room for each question, then the last card; nothing ever decides for you', () => {
    const k = new PressClock(2);
    const seen: string[] = [k.phase];
    for (let i = 0; i < 4000; i++) {
      if (k.tick(1 / 30)) seen.push(k.phase);
      if (k.phase === 'choose' && k.t > 20) {
        expect(k.answer('cool')).toBe(true);
        seen.push(k.phase);
        expect(k.answer('cool')).toBe(false);
      }
    }
    expect(seen).toEqual(['intro', 'ask', 'choose', 'act', 'room', 'ask', 'choose', 'act', 'room', 'done']);
    expect(k.tap()).toBe(false);
  });

  it('the reporters are only shown for an answer they loved, or a promise: a shrug goes straight on', () => {
    for (const quick of [false, true]) {
      const k = new PressClock(2, quick);
      const seen: string[] = [k.phase];
      let n = 0;
      for (let i = 0; i < 2000 && k.phase !== 'done'; i++) {
        if (k.tick(1 / 30)) seen.push(k.phase);
        if (k.phase === 'choose' && k.t > 0.5) {
          k.answer('cool', n++ === 1);
          seen.push(k.phase);
        }
      }
      expect(seen).toEqual(['intro', 'ask', 'choose', 'act', 'ask', 'choose', 'act', 'room', 'done']);
    }
    // (Not long, but long enough to read what it was worth.)
    const k = new PressClock(1, true);
    while (k.phase !== 'choose') k.tick(0.05);
    k.tick(0.5);
    k.answer('fierce', false);
    expect(k.hold - HIT_S).toBeGreaterThan(1);
  });

  it('before an ordinary match the whole thing is about ten seconds', () => {
    expect(pressLength(2, 0.7, false, true, 2)).toBeLessThan(10.5);
    expect(pressLength(2, 0.7, false, true, 0)).toBeLessThan(9);
    expect(pressLength(2, 0.7, true, true)).toBeLessThan(8);
  });

  it('a double tap never skips a part unseen, and an act always lands first', () => {
    const k = new PressClock(1);
    expect(k.tap()).toBe(false);
    k.tick(0.5);
    expect(k.tap()).toBe(true);
    expect(k.phase).toBe('ask');
    expect(k.tap()).toBe(false);
    expect(k.answer('fierce')).toBe(false);
    k.tick(0.4);
    k.tap();
    // (The answers slide in under a tapping finger: the same tap never picks one.)
    expect(k.phase).toBe('choose');
    expect(k.answer('fierce')).toBe(false);
    k.tick(0.45);
    expect(k.answer('fierce')).toBe(true);
    k.tick(HIT_S);
    expect(k.tap()).toBe(false);
    k.tick(0.3);
    expect(k.tap()).toBe(true);
    expect(k.phase).toBe('room');
  });

  it('is quick: 12 to 20 seconds with fast tapping, under 30 for a reader', () => {
    for (const n of [2, 3]) {
      expect(pressLength(n, 1.8, true)).toBeGreaterThan(8);
      expect(pressLength(n, 1.8, true)).toBeLessThan(20);
      expect(pressLength(n, 3, false)).toBeLessThan(30);
    }
  });

  it('is never acted the same way twice running, and nobody asks twice', () => {
    let last = -1;
    for (let i = 0; i < 60; i++) {
      const v = pickAct(hashString(`a${i}`), last);
      expect(v).not.toBe(last);
      expect([0, 1, 2]).toContain(v);
      last = v;
    }
    for (let n = 0; n < 20; n++) expect(new Set([0, 1, 2].map((i) => askerOf('x', i, n))).size).toBe(3);
    expect(REPORTERS[askerOf('any-school', 1, 4)].small).toBe(true);
    expect(REPORTERS.length).toBe(REPORTER_AT.length);
  });

  it('every pose is sound and the lens stays in the room, at every moment of every way to act it', () => {
    const f = newPressFrame();
    const cue: PressCue = { phase: 'intro', t: 0, time: 0, mood: 'nervous', tone: 'fierce', act: 0, fit: 'best', asker: 0, good: 1 };
    const check = (): void => {
      pressFrame(cue, f);
      for (const p of [f.manager, f.captain, ...f.crew]) for (const [k, v] of Object.entries(p)) if (typeof v === 'number') expect(Number.isFinite(v), k).toBe(true);
      const l = f.lens;
      expect(l.pz).toBeGreaterThan(WALL_Z + 0.1);
      expect(l.pz).toBeLessThan(BACK_Z + 1.5);
      expect(l.py).toBeGreaterThan(0.8);
      expect(l.shift).toBeLessThan(0.25);
    };
    for (const phase of ['intro', 'ask', 'choose', 'act', 'room', 'done'] as const) {
      for (const mood of Object.keys(FIT) as PressMood[]) for (const tone of TONES) for (const act of [0, 1, 2]) {
        for (let t = 0; t <= 1.6; t += 0.2) {
          Object.assign(cue, { phase, mood, tone, act, t, time: t * 3.1, fit: FIT[mood][tone], asker: (act * 2 + 1) % 7, good: act / 2 });
          check();
        }
      }
    }
  });
});

