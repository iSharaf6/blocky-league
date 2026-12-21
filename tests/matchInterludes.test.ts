import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import {
  INTERLUDE_SECONDS, MatchInterlude, applyInterlude, interludeOrder, interludeShot,
  type MatchInterludeKind,
} from '../src/game/matchInterludes';
import { FRAME_LEN, PF, STATE_CODE, writeFrame } from '../src/game/replay';
import { MatchSession, type SessionOptions } from '../src/game/matchSession';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { MatchTunnel } from '../src/render/matchTunnel';
import { Match } from '../src/sim/match';
import { HALF_W } from '../src/sim/constants';
import { SCENE_STYLE } from '../src/game/scenePoses';
import { MOTM_S } from '../src/game/showcase';
import { FULL_BIG_S, FULL_STORY_S } from '../src/game/stoppage';
import { HALF_MENU_S } from '../src/game/stoppage';
import { SEP_MARK } from '../src/ui/text';

const home = Array.from({ length: 11 }, (_, i) => i);
const away = home.map((i) => i + 11);
const newShot = () => ({ px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 0 });

describe('local match stories', () => {
  it.each<MatchInterludeKind>(['victory', 'debrief', 'sportsmanship'])('%s ends once, within a few seconds, with a safe opening-tap grace', (kind) => {
    const scene = new MatchInterlude(kind, home, away);
    expect(scene.tick(0.1, true)).toBe(false);
    expect(scene.tick(0.1, true)).toBe(false);
    expect(scene.tick(0.1, false)).toBe(false);
    expect(scene.tick(0.1, true)).toBe(true);
    expect(scene.tick(0.1, false)).toBe(true);
    const full = new MatchInterlude(kind, home, away);
    for (let i = 0; i < Math.ceil(INTERLUDE_SECONDS[kind] * 10) + 2; i++) full.tick(0.1, false);
    expect(full.done).toBe(true);
    expect(INTERLUDE_SECONDS[kind]).toBeLessThanOrEqual(4.6);
  });

  it('holds a captain-first cast snapshot, including only eligible actors supplied by the session', () => {
    const ids = [0, 2, 5, 8];
    const sorted = interludeOrder(ids, 5);
    const scene = new MatchInterlude('sportsmanship', sorted, [11, 12]);
    sorted.pop();
    expect(scene.actors).toEqual([5, 0, 2, 8, 11, 12]);
    expect(interludeOrder(ids, -1)).toEqual(ids);
    expect(scene.actors).not.toContain(1);
  });

  it('opponents approach one another, greet once, then pass and applaud instead of freezing in the greeting', () => {
    const scene = new MatchInterlude('sportsmanship', home, away);
    const f = new Float32Array(FRAME_LEN);
    applyInterlude(f, scene, 0);
    const gap = f[11 * PF] - f[0];
    expect(gap).toBeGreaterThan(5);
    expect(scene.takeGreeting()).toBe(false);
    scene.age = INTERLUDE_SECONDS.sportsmanship * 0.5;
    applyInterlude(f, scene, 2);
    expect(f[11 * PF] - f[0]).toBeLessThan(1.3);
    expect(f[4]).toBe(STATE_CODE.celebrate);
    expect(scene.takeGreeting()).toBe(true);
    expect(scene.takeGreeting()).toBe(false);
    const greeting = f[13];
    scene.age = INTERLUDE_SECONDS.sportsmanship;
    applyInterlude(f, scene, 4);
    expect(f[0]).toBeGreaterThan(f[11 * PF]);
    expect(f[13]).not.toBe(greeting);
    expect(Math.sin(f[3])).toBeGreaterThan(0.99);
  });

  it('shows the winning club celebrating with actual captain-first actors, home or away', () => {
    const f = new Float32Array(FRAME_LEN);
    for (const side of [0, 1] as const) {
      const scene = new MatchInterlude('victory', interludeOrder(home, 7), interludeOrder(away, 19), { leadSide: side });
      scene.age = INTERLUDE_SECONDS.victory * 0.55;
      applyInterlude(f, scene, 0);
      expect(scene.actors).toHaveLength(5);
      expect(scene.actors.every((idx) => side === 0 ? idx < 11 : idx >= 11)).toBe(true);
      const captain = side === 0 ? 7 : 19;
      expect(f[captain * PF + 13]).toBe(4);
      expect(f[scene.actors[1] * PF + 13]).toBe(13);
    }
  });

  it('lets losing teammates argue, then ends the exchange as their captain steps between them', () => {
    const f = new Float32Array(FRAME_LEN);
    const scene = new MatchInterlude('debrief', home, away, { humanSide: 1, leadSide: 0 });
    scene.age = INTERLUDE_SECONDS.debrief * 0.4;
    applyInterlude(f, scene, 0);
    const captainBefore = f[11 * PF + 1];
    expect(scene.actors).toEqual([11, 12, 13, 14, 15]);
    expect(f[12 * PF + 13]).toBe(SCENE_STYLE.argue);
    expect(f[13 * PF + 13]).toBe(SCENE_STYLE.argue);
    expect(f[14 * PF + 4]).toBe(STATE_CODE.dejected);
    expect(f[12 * PF]).toBeLessThan(f[11 * PF]);
    expect(f[13 * PF]).toBeGreaterThan(f[11 * PF]);
    scene.age = INTERLUDE_SECONDS.debrief * 0.95;
    applyInterlude(f, scene, 0);
    expect(f[11 * PF + 1]).toBeGreaterThan(captainBefore);
    expect(f[11 * PF + 8]).toBeLessThan(0); // The captain's palms-down calming gesture.
    expect(f[12 * PF + 13]).toBe(SCENE_STYLE.walkTalk);
    expect(f[13 * PF + 13]).toBe(SCENE_STYLE.walkTalk);
  });

  it.each<MatchInterludeKind>(['victory', 'debrief', 'sportsmanship'])('%s changes the drawn frame while preserving simulation actors, ball and random state', (kind) => {
    const m = new Match({ home: makeTeam(PRESET_CLUBS[0]), away: makeTeam(PRESET_CLUBS[1]), halfLength: 150, difficulty: 1.8, humanSide: 0, seed: 27 });
    const original = JSON.stringify(m);
    const source = new Float32Array(FRAME_LEN);
    writeFrame(m, source, 0);
    const drawn = source.slice();
    const scene = new MatchInterlude(kind, home, away);
    scene.age = INTERLUDE_SECONDS[kind] * 0.5;
    applyInterlude(drawn, scene, 2);
    expect([...drawn]).not.toEqual([...source]);
    expect(JSON.stringify(m)).toBe(original);
    expect([...source.slice(22 * PF)]).toEqual([...drawn.slice(22 * PF)]);
  });

  it('keeps each moving lens on the pitch side of the boards, with finite low framing on phone draw scales', () => {
    for (const kind of ['victory', 'debrief', 'sportsmanship'] as const) {
      const scene = new MatchInterlude(kind, home, away);
      const shot = newShot();
      for (const tall of [1.9, 2.47]) for (let i = 0; i <= 60; i++) {
        scene.age = i / 60 * INTERLUDE_SECONDS[kind];
        interludeShot(scene, shot, tall);
        expect(Object.values(shot).every(Number.isFinite)).toBe(true);
        expect(shot.pz).toBeLessThan(HALF_W);
        expect(Math.hypot(shot.px - shot.tx, shot.pz - shot.tz)).toBeGreaterThan(5);
        expect(shot.py).toBeGreaterThan(1);
        expect(shot.py).toBeLessThan(2);
        expect(shot.fov).toBeGreaterThanOrEqual(34);
      }
    }
  });
});

describe('the dressing-room passage set', () => {
  it('is absent during play and disposes only its own geometry when a match exits', () => {
    const tunnel = new MatchTunnel(0x2230d6, 0xeb5832);
    const parent = new THREE.Group();
    parent.add(tunnel.group);
    expect(tunnel.group.visible).toBe(false);
    tunnel.show(true);
    expect(tunnel.group.visible).toBe(true);
    const mesh = tunnel.group.children[0] as THREE.Mesh;
    const geometry = vi.spyOn(mesh.geometry, 'dispose');
    const sharedMaterial = vi.spyOn(mesh.material as THREE.Material, 'dispose');
    tunnel.dispose();
    expect(geometry).toHaveBeenCalledOnce();
    expect(sharedMaterial).not.toHaveBeenCalled();
    expect(parent.children).toHaveLength(0);
    expect(tunnel.group.visible).toBe(false);
    vi.restoreAllMocks();
  });
});

/** Exercise the session's real scene lifetime with a real simulation, without creating a WebGL surface in Node. A derby, unless told. */
function sessionFixture(occasion: 'derby' | null = 'derby') {
  const m = new Match({ home: makeTeam(PRESET_CLUBS[0]), away: makeTeam(PRESET_CLUBS[1]), halfLength: 150, difficulty: 1.8, humanSide: 0, seed: 27 });
  const controls = { pass: false, shoot: false, through: false, skill: false, power: false, sprint: false };
  const view = { headTop: 2.1, frameHook: null as ((f: Float32Array) => void) | null,
    celeb: { end: vi.fn() }, apply: vi.fn(), setMarkerVisible: vi.fn(), setBallHidden: vi.fn() };
  const cam = { mode: 'broadcast', setMode: vi.fn((mode: string) => { cam.mode = mode; }), cut: vi.fn(), glideTo: vi.fn(),
    lens: vi.fn((out: object) => Object.assign(out, { px: 0, py: 22, pz: 46, tx: 0, ty: 0, tz: 0, fov: 24 })) };
  const session = Object.assign(Object.create(MatchSession.prototype), {
    match: m, opt: { kits: [m.teams[0].kit, m.teams[1].kit], occasion },
    demo: false, driver: null, moment: null, paused: false, interlude: null, subCut: null, sceneKeep: [], sceneClear: 0,
    time: 0, prevButtons: false, anyPress: false, eatButtons: false, acc: 0,
    finishFired: false, halftimeFired: false, sportsmanshipDone: false, postMatchStoryDone: false,
    lineupLeft: 0, subQueue: [], motm: null,
    hud: { hideIntro: vi.fn(), setSkippable: vi.fn(), show: vi.fn() },
    input: { read: () => controls }, view, cam, matchTunnel: { show: vi.fn(), extend: vi.fn() },
    present: { hideChant: vi.fn(), showPlate: vi.fn(), hidePlate: vi.fn(), hideScore: vi.fn(), showScore: vi.fn(), call: vi.fn(), endCall: vi.fn() },
    sceneShot: newShot(), prev: new Float32Array(FRAME_LEN), cur: new Float32Array(FRAME_LEN),
    clearLatch: vi.fn(), resetView: vi.fn(), motmBeat: vi.fn(() => false), ratings: () => [],
    onHalftime: vi.fn(), onFinish: vi.fn(),
  }) as MatchSession;
  return { m, session, controls, view, cam,
    internals: session as unknown as { flow(dt: number): void; startMatchInterlude(kind: MatchInterludeKind): boolean; stepMatchInterlude(dt: number): void;
      motmBeat(dt: number): boolean; interlude: MatchInterlude | null; motm: { t: number; idx: number; lost: boolean; mates: number[] } | null; } };
}

describe('scene transitions in a match session', () => {
  it('wears an earned club title beside the human captain and in the fixture card, without giving it to the opponent', () => {
    const { m, session } = sessionFixture();
    const captions = session as unknown as {
      opt: SessionOptions; lineupPlate(side: 0 | 1): void; fixtureCard(seconds: number): void;
      present: { showPlate: ReturnType<typeof vi.fn> }; hud: { show: ReturnType<typeof vi.fn> };
    };
    captions.opt.clubTitle = { title: 'THE COMEBACK CLUB', from: 'Resilience Journey', color: '#ffbf40' };
    captions.lineupPlate(0);
    expect(captions.present.showPlate).toHaveBeenLastCalledWith('LINE UP', m.teams[0].name.toUpperCase(),
      expect.stringMatching(/^CAPTAIN .+ \/ THE COMEBACK CLUB$/), expect.any(String), '#ffbf40');
    captions.fixtureCard(2);
    expect(captions.hud.show).toHaveBeenLastCalledWith(`${m.teams[0].short} v ${m.teams[1].short}`,
      `${m.teams[0].short} ${SEP_MARK} THE COMEBACK CLUB`, 'small intro', 1.8);
    captions.lineupPlate(1);
    expect(captions.present.showPlate.mock.lastCall?.[2]).not.toContain('THE COMEBACK CLUB');
    captions.opt.clubTitle = undefined;
    captions.fixtureCard(2);
    expect(captions.hud.show.mock.lastCall?.[1]).toBe(`${m.teams[0].name} v ${m.teams[1].name}`);
  });

  it('half time is one shot into the menu: the lens lifts off the whistle, the menu opens once, the ground stays alive behind it', () => {
    const { m, session, internals, view, cam } = sessionFixture();
    m.phase = 'halftime';
    m.phaseT = 0.2;
    internals.flow(0.1);
    expect(cam.mode).toBe('broadcast'); // The whistle has its moment in the live picture first.
    m.phaseT = 0.5;
    const before = JSON.stringify(m);
    internals.flow(0.1);
    expect(cam.mode).toBe('scene');
    expect(cam.cut).not.toHaveBeenCalled();
    expect(view.frameHook).not.toBeNull();
    expect(session.onHalftime).not.toHaveBeenCalled();
    m.phaseT = HALF_MENU_S + 0.01;
    internals.flow(0.1);
    expect(session.onHalftime).toHaveBeenCalledOnce();
    expect(cam.mode).toBe('scene');
    expect(view.frameHook).not.toBeNull(); // They are still walking off behind the menu.
    internals.flow(0.1);
    expect(session.onHalftime).toHaveBeenCalledOnce();
    m.phaseT = 0.5;
    expect(JSON.stringify(m)).toBe(before);
  });

  it('a tap during the walk off goes straight to the half-time menu', () => {
    const { m, session, internals } = sessionFixture();
    m.phase = 'halftime';
    m.phaseT = 0.6;
    internals.flow(0.1);
    const i = session as unknown as { anyPress: boolean; brk: { age: number } };
    i.brk.age = 0.1;
    i.anyPress = true;
    internals.flow(0.1);
    expect(session.onHalftime).not.toHaveBeenCalled(); // (The tap that was already on its way at the whistle.)
    i.brk.age = 0.5;
    i.anyPress = true;
    internals.flow(0.1);
    expect(session.onHalftime).toHaveBeenCalledOnce();
  });

  it('shows sportsmanship after a draw, before the result, once, then removes its cast', () => {
    const { m, session, internals, view } = sessionFixture();
    m.phase = 'fulltime';
    m.phaseT = 10;
    internals.flow(0.1);
    expect(session.staging.interlude).toBe('sportsmanship');
    expect(session.onFinish).not.toHaveBeenCalled();
    for (let i = 0; i < 32; i++) if (internals.interlude) internals.stepMatchInterlude(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
    expect(view.frameHook).toBeNull();
    internals.flow(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
    expect(internals.interlude).toBeNull();
  });

  it.each(['victory', 'debrief'] as const)('tells one story of the result (%s), then the result, exactly once, without changing the match', (kind) => {
    const { m, session, internals, view } = sessionFixture();
    m.score = kind === 'victory' ? [2, 1] : [1, 2];
    m.phase = 'fulltime';
    m.phaseT = 10;
    const before = JSON.stringify(m);
    internals.flow(0.1);
    expect(session.staging.interlude).toBe(kind);
    expect(session.onFinish).not.toHaveBeenCalled();
    for (let i = 0; i < 60; i++) if (internals.interlude) internals.stepMatchInterlude(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
    expect(JSON.stringify(m)).toBe(before);
    expect(view.frameHook).toBeNull();
    internals.flow(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
  });

  it('one tap at full time goes straight to the result, past the award too', () => {
    const { m, session, internals, controls } = sessionFixture();
    const award = vi.fn(() => true);
    Object.assign(session, { motmBeat: award });
    m.score = [2, 1];
    m.phase = 'fulltime';
    m.phaseT = 10;
    internals.flow(0.1);
    expect(session.staging.interlude).toBe('victory');
    for (let i = 0; i < 5; i++) internals.stepMatchInterlude(0.1);
    controls.pass = true;
    internals.stepMatchInterlude(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
    expect(award).not.toHaveBeenCalled();
    expect((session as unknown as { eatButtons: boolean }).eatButtons).toBe(true);
    internals.flow(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
  });

  it('an ordinary match goes from the whistle to the man of the match to the result in about seven seconds; a big one keeps its story, in about eight', () => {
    const { m, session, internals } = sessionFixture(null);
    const award = vi.fn(() => true);
    Object.assign(session, { motmBeat: award });
    m.score = [2, 1];
    m.phase = 'fulltime';
    m.phaseT = 10;
    internals.flow(0.1);
    expect(session.staging.interlude).toBe('');
    expect(award).toHaveBeenCalled();
    expect(session.onFinish).not.toHaveBeenCalled();
    expect(FULL_STORY_S + MOTM_S).toBeLessThanOrEqual(6.6);
    for (const k of ['victory', 'debrief', 'sportsmanship'] as const) expect(FULL_BIG_S + INTERLUDE_SECONDS[k] + MOTM_S, k).toBeLessThanOrEqual(8.4);
  });

  it('runs a real MOTM award after the prior scenes, with applause cast and one final callback', () => {
    const { m, session, internals, controls, view } = sessionFixture();
    m.phase = 'fulltime'; m.phaseT = 10; m.score = [0, 1];
    const award = { begin: vi.fn(), update: vi.fn(), end: vi.fn() };
    Object.assign(session, { postMatchStoryDone: true, sportsmanshipDone: true, motmDone: false, matchAward: award,
      motmBeat: (MatchSession.prototype as unknown as { motmBeat: (dt: number) => boolean }).motmBeat,
      ratings: () => [{ idx: 7, rating: 8.6, goals: 0, assists: 1 }] });
    const before = JSON.stringify(m);
    internals.flow(0.1);
    expect(session.staging.motm).toBe(7);
    expect(internals.motm?.lost).toBe(true);
    expect(internals.motm?.mates).toHaveLength(3);
    expect(award.begin).toHaveBeenCalledOnce();
    expect(session.onFinish).not.toHaveBeenCalled();
    const f = new Float32Array(FRAME_LEN);
    internals.motm!.t = MOTM_S * 0.7;
    view.frameHook!(f);
    expect(f[7 * PF + 13]).toBe(SCENE_STYLE.modestAward);
    expect(f[7 * PF + 8]).toBeCloseTo(0.7);
    expect(f[internals.motm!.mates[0] * PF + 13]).toBe(13);
    // Fresh controls can skip this beat, and its hold is consumed before result transitions.
    controls.shoot = true;
    internals.flow(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
    expect((session as unknown as { eatButtons: boolean }).eatButtons).toBe(true);
    expect(JSON.stringify(m)).toBe(before);
    internals.flow(0.1);
    expect(session.onFinish).toHaveBeenCalledOnce();
  });

  it.each(['driver', 'demo', 'moment'] as const)('never inserts a timed scene into %s play', (key) => {
    const { m, internals, session } = sessionFixture();
    m.phase = 'fulltime';
    (session as unknown as Record<string, unknown>)[key] = key === 'demo' ? true : {};
    expect(internals.startMatchInterlude('victory')).toBe(false);
    expect(internals.interlude).toBeNull();
  });

  it('omits solo story props and awards when both sides are configured as human, even before a network driver attaches', () => {
    const { m, internals, session } = sessionFixture();
    (session as unknown as { opt: SessionOptions }).opt.humanSides = [true, true];
    m.phase = 'fulltime';
    expect(internals.startMatchInterlude('victory')).toBe(false);
    Object.assign(session, { motmDone: false, motmBeat: (MatchSession.prototype as unknown as { motmBeat(dt: number): boolean }).motmBeat,
      ratings: () => [{ idx: 7, rating: 8.6, goals: 0, assists: 1 }] });
    expect(internals.motmBeat(0.1)).toBe(false);
    expect(session.staging.motm).toBe(-1);
  });
});
