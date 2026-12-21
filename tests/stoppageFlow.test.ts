/**
 * EVERY STOPPAGE FLOWS (the owner: "the transition to offsides, fouls and anything that stops play, even like halftime,
 * much more seamless"). The rules, held on real matches played through the session's own frame loop with the real
 * camera, the real wipe and the real drawn frames: no camera jump without the wipe over it, nobody and no ball drawn
 * jumping to a set piece, and how soon after each kind of stoppage you can play again.
 */
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Input, setBindings } from '../src/core/input';
import { FoulPresentation } from '../src/game/foulPresentation';
import { IncidentReplays } from '../src/game/incidentReplay';
import { MatchSession, PRESENTATION } from '../src/game/matchSession';
import { MatchTally } from '../src/game/ratings';
import { BALL_OFS, FRAME_LEN, PF, ReplayBuffer, SENT_OFF_CODE, STATE_CODE, writeFrame } from '../src/game/replay';
import {
  DRAW_RUN, HALF_MENU_S, HalfBreak, MarkRunner, OUT_BEAT_S, OUT_BEAT_SET_PIECE_S, breath, outBeat, setsEveryone, takerMark,
} from '../src/game/stoppage';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { CameraRig } from '../src/render/cameraRig';
import { apartOnTheMark } from '../src/render/matchView';
import { WIPE_IN_S, WIPE_S, Wipe } from '../src/render/transition';
import { DT, HALF_L, HALF_W } from '../src/sim/constants';
import { netStoppages } from '../src/net/setup';
import { encodeState } from '../src/game/stateCodec';
import { EMPTY_PAD, Match } from '../src/sim/match';
import type { Player } from '../src/sim/player';

beforeEach(() => {
  vi.stubGlobal('window', Object.assign(new EventTarget(), { innerHeight: 393, innerWidth: 852 }));
  vi.stubGlobal('document', Object.assign(new EventTarget(), { hidden: false, getElementById: () => null }));
  vi.stubGlobal('navigator', {});
  setBindings();
});
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const kits = (m: Match) => [m.teams[0].kit, m.teams[1].kit];
const wipeOf = () => new Wipe(null, [{ color: 0x2264e8, crest: '' }, { color: 0xffffff, crest: '' }]);

/** The session's own frame loop: a real match, camera, wipe and footage. Only the GPU, the sound and the page are doubled. */
function rig(seed: number, humanSide: 0 | -1 = 0) {
  const m = new Match({ home: makeTeam(PRESET_CLUBS[5]), away: makeTeam(PRESET_CLUBS[6]), halfLength: 150, difficulty: 1.8, humanSide, seed });
  const input = new Input();
  input.lastDevice = 'touch';
  const frame = new Float32Array(FRAME_LEN);
  writeFrame(m, frame, 0);
  const apart = new Float32Array(22);
  const quiet = () => new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (t[k] ??= vi.fn()) }) as never;
  const view = {
    frame, headTop: 1.9, refState: { x: 0, z: 0, faceX: 1, faceZ: 0 }, ballGlide: { x: 0, y: 0, z: 0 }, linedUp: false,
    frameHook: null as ((f: Float32Array, dt: number) => void) | null, pins: new Map<number, [number, number]>(),
    apply(a: Float32Array, b: Float32Array, k: number, _t: number, dt: number) {
      for (let i = 0; i < FRAME_LEN; i++) frame[i] = a[i] + (b[i] - a[i]) * k;
      for (let i = 0; i < 22; i++) frame[i * PF + 4] = b[i * PF + 4];
      for (let i = 6; i < 11; i++) frame[BALL_OFS + i] = b[BALL_OFS + i];
      const g = view.ballGlide;
      frame[BALL_OFS] += g.x;
      frame[BALL_OFS + 1] += g.y;
      frame[BALL_OFS + 2] += g.z;
      if (view.linedUp) apartOnTheMark(frame, apart);
      else for (let i = 0; i < 22; i++) apart[i] *= Math.exp(-dt * 2.5);
      for (let i = 0; i < 22; i++) frame[i * PF] += apart[i];
      for (const [i, [x, z]] of view.pins) { frame[i * PF] = x; frame[i * PF + 1] = z; }
      view.frameHook?.(frame, dt);
    },
    pinPlayer(i: number | null, x = 0, z = 0) { if (i === null) view.pins.clear(); else view.pins.set(i, [x, z]); },
    showCard(_c: string, x: number, z: number) { Object.assign(view.refState, { x: x - 1.7, z, faceX: x, faceZ: z }); },
    celeb: { active: false, begin: vi.fn(), end: vi.fn(), holdS: 0 }, incidentMarks: quiet(),
  };
  for (const k of ['tickFlashes', 'flashPlayer', 'flashBall', 'refSignal', 'refPoint', 'clearFades', 'setBallHidden', 'setMarkerMode', 'setMarkerVisible',
    'setTeamRings', 'setTeamPips', 'setShadowBudget', 'faceCamera', 'updateReferee', 'setRival', 'replacePlayer']) (view as unknown as Record<string, unknown>)[k] = vi.fn();
  const camera = new THREE.PerspectiveCamera(24, 852 / 393, 0.5, 900);
  const cam = new CameraRig(camera);
  cam.players = frame;
  cam.setMode('broadcast');
  const calls: { t: number; title: string }[] = [];
  const session = Object.assign(Object.create(MatchSession.prototype), {
    match: m, input, buffer: new ReplayBuffer(600), incidentReplays: new IncidentReplays(), view, cam, demo: false, driver: null, paused: false,
    hud: Object.assign(quiet(), { root: { classList: { toggle: vi.fn() } }, commentaryOn: false }),
    present: Object.assign(quiet(), { call: (_k: string, title: string) => calls.push({ t: session.time as number, title }) }),
    opt: { kits: kits(m), celebration: 'classic', humanSide }, tally: new MatchTally(), lastPasser: [-1, -1], wearing: m.players.map(p => p.def),
    subQueue: [], subCut: null, moment: null, replay: null, replayIncident: null, replayDone: false, replayWanted: false, replayT: 0, introLeft: 0, lineupLeft: 0,
    interlude: null, motm: null, motmDone: true, acc: 0, time: 0, hitStopT: 0, cardT: 0, cineHud: false, recorded: 0, prevButtons: false, eatButtons: false, anyPress: false,
    slowT: 0, slowRate: 1, goalFrame: -1, halftimeFired: false, finishFired: false, postMatchStoryDone: true, sportsmanshipDone: true, netWaitS: 0,
    prev: frame.slice(), cur: frame.slice(), focusOut: {}, cardFocus: {}, sceneShot: { px: 0, py: 20, pz: 40, tx: 0, ty: 0, tz: 0, fov: 30 }, sceneKeep: [], sceneClear: 0,
    lunge: new Float32Array(22).fill(-1), lungeLeg: new Float32Array(22), tryAt: new Float64Array(22).fill(-100),
    latch: { pass: false, shoot: false, through: false, power: false, skill: false }, holdKick: null, foulOn: -1, foulAt: { x: 0, z: 0 }, foulBy: { x: 0, z: 0 },
    foulPresentation: new FoulPresentation(), ownerBefore: -1, activeBefore: -1, world: { quality: 'high', camera, focusShadows: vi.fn() },
    stadium: quiet(), effects: quiet(), fxKit: quiet(), weather: Object.assign(quiet(), { kind: 'clear' }), clips: { update: vi.fn(), stop: vi.fn(), recording: false }, clipName: '', clipLive: false,
    ghost: null, fun: null, celebNear: [], celebG: 0, goalWideS: PRESENTATION.goalWideS, celebDue: -1, megaShotT: -100, goldenGoalArmed: false,
    kickLogI: 0, kickLogT: new Float64Array(24).fill(-Infinity), kickLogS: new Array(24).fill('strike'), kickLogMine: new Uint8Array(24), tut: { passed: false, shot: false, chip: false },
    wipe: wipeOf(), cut: null, marks: new MarkRunner(), rush: 0, whistleT: -1, brk: null, returnT: 0, setting: false, storyOn: false, storyAt: { x: 0, z: 0 }, markAt: { x: 0, z: 0, facing: 0 },
    matchTunnel: quiet(), touch: null,
    holdLesson: () => false, updateFrameFx: vi.fn(), updateBlitz: vi.fn(), updateFades: vi.fn(), updateAtmosphere: vi.fn(), updateHud: vi.fn(), updateGhost: vi.fn(),
    updateQuickSub: vi.fn(), updateChance: vi.fn(), sideShowFrame: vi.fn(), takePoster: vi.fn(), onHalftime: vi.fn(), onFinish: vi.fn(),
  });
  return { m, session: session as MatchSession, s: session as Record<string, never> & { wipe: Wipe; replay: unknown; marks: MarkRunner; cur: Float32Array; time: number; anyPress: boolean; returnT: number }, view, cam, camera, frame, calls };
}
type Rig = ReturnType<typeof rig>;

/** Furthest the lens may move, and turn, in one frame with nothing over it (m, degrees); furthest a man or the ball may be drawn to. */
const CAM_M = 1.9;
const CAM_DEG = 4.5;
const MAN_M = 0.34;
const BALL_M = 1.5;

/** One frame, checked against the one before it. */
function watch(h: Rig) {
  const pos = new THREE.Vector3();
  const rot = new THREE.Quaternion();
  const men = new Float32Array(FRAME_LEN);
  let first = true;
  let covered = false;
  const faults: string[] = [];
  return {
    faults,
    frame(dt = DT) {
      h.session.update(dt);
      const cov = h.s.wipe.covered;
      const at = `${h.s.time.toFixed(2)}s ${h.m.phase} ${h.cam.mode}`;
      if (!first && !(cov && covered)) {
        const d = pos.distanceTo(h.camera.position);
        const a = (rot.angleTo(h.camera.quaternion) * 180) / Math.PI;
        if (d > CAM_M || a > CAM_DEG) faults.push(`${at}: the lens jumped ${d.toFixed(1)} m, ${a.toFixed(0)} degrees`);
        for (let i = 0; i < 22; i++) {
          const o = i * PF;
          if (h.frame[o + 4] === SENT_OFF_CODE || Math.abs(h.frame[o + 1]) > HALF_W + 20) continue;
          const j = Math.hypot(h.frame[o] - men[o], h.frame[o + 1] - men[o + 1]);
          // (Two men the sim parts in open play give way a little faster than a run.)
          if (j > (h.m.phase === 'play' ? MAN_M * 1.5 : MAN_M)) faults.push(`${at}: man ${i} jumped ${j.toFixed(1)} m`);
        }
        const B = BALL_OFS;
        const b = Math.hypot(h.frame[B] - men[B], h.frame[B + 1] - men[B + 1], h.frame[B + 2] - men[B + 2]);
        if (b > BALL_M) faults.push(`${at}: the ball jumped ${b.toFixed(1)} m`);
      }
      first = false;
      covered = cov;
      pos.copy(h.camera.position);
      rot.copy(h.camera.quaternion);
      men.set(h.frame);
    },
  };
}

/** Play is his again: the restart set, its taker at the ball, nothing over the picture. */
const playable = (h: Rig): boolean => h.m.phase === 'play' || (h.m.phase === 'restart' && !h.s.replay && h.cam.mode === 'broadcast' && !h.s.wipe.covered &&
  h.s.marks.ready(h.m.restart!.taker, h.s.cur));

function place(p: Player, x: number, z: number): void {
  Object.assign(p.pos, { x, z });
  p.vel.x = p.vel.z = 0;
  p.setState('move');
  p.order = null;
}

/** Everyone on a sensible mark and the ball at `on`'s feet, with a second of real footage behind it. */
function staged(seed: number, marks: Record<number, [number, number]>, on: number): Rig {
  const h = rig(seed);
  const m = h.m;
  Object.assign(m, { phase: 'play', phaseT: 0, restart: null, clock: 30 });
  m.drainEvents();
  const set = () => {
    for (const p of m.players) {
      const j = p.idx % 11;
      const d = m.attackDir(p.side);
      const [x, z] = marks[p.idx] ?? [d * [-46, -30, -32, -32, -30, -14, -16, -12, 4, 8, 6][j], [0, -22, -8, 8, 22, -16, 2, 18, -18, 2, 18][j]];
      place(p, x, z);
    }
    const p = m.players[on];
    p.facing = m.attackDir(p.side) > 0 ? 0 : Math.PI;
    m.ball.reset(p.footX(), p.footZ());
    Object.assign(m.ball, { owner: p.idx, lastTouch: p.idx, lastTouchSide: p.side });
    m.updateBallPath();
  };
  for (let i = 0; i < 70; i++) {
    set();
    h.session.update(DT);
  }
  set();
  return h;
}

describe('the drawn way to a set piece', () => {
  it('knows the sim\'s own dead-ball beat, who it sets, and where it stands the taker', () => {
    let seen = 0;
    for (let seed = 1; seed <= 3; seed++) {
      const m = new Match({ home: makeTeam(PRESET_CLUBS[1]), away: makeTeam(PRESET_CLUBS[4]), halfLength: 150, difficulty: 2, humanSide: -1, seed } as never);
      let out = 0;
      let was = m.phase;
      for (let i = 0; i < 60 * 150 && m.phase !== 'halftime'; i++) {
        m.step(DT, EMPTY_PAD);
        m.drainEvents();
        if (m.phase === 'goal' && m.phaseT > 1) m.resumeAfterGoal();
        if (m.phase === 'out') out = m.phaseT;
        if (was === 'out' && m.phase === 'restart' && m.restart) {
          seen++;
          const r = m.restart;
          expect(Math.abs(out - outBeat(m, r))).toBeLessThan(DT * 1.6);
          const k = takerMark(m, r, { x: 0, z: 0, facing: 0 });
          const p = m.players[r.taker];
          if (!setsEveryone(m, r)) expect(Math.hypot(p.pos.x - k.x, p.pos.z - k.z)).toBeLessThan(1.4);
        }
        was = m.phase;
      }
    }
    expect(seen).toBeGreaterThan(20);
    expect(OUT_BEAT_S).toBeLessThan(OUT_BEAT_SET_PIECE_S);
  }, 60000);

  it('the whistle\'s breath eases time down and back, and costs next to nothing', () => {
    let lost = 0;
    for (let t = 0; t < 0.5; t += DT) {
      const k = breath(t);
      expect(k).toBeGreaterThan(0.35);
      expect(k).toBeLessThanOrEqual(1);
      lost += (1 - k) * DT;
    }
    expect(lost).toBeLessThan(0.13);
    expect(breath(-1)).toBe(1);
  });

  it('a held match never leaves men frozen in mid stride: each eases off within a second', () => {
    const run = new MarkRunner();
    const a = new Float32Array(FRAME_LEN);
    const b = new Float32Array(FRAME_LEN);
    for (let i = 0; i < 22; i++) { b[i * PF] = 7 / 60; b[i * PF + 7] = 7; b[i * PF + 4] = STATE_CODE.move; }
    let last = 0;
    let v = 7;
    for (let i = 0; i < 60; i++) {
      run.hold(DT, a, b);
      run.pose(a, b);
      const x = run.b[0];
      expect(x).toBeGreaterThanOrEqual(last);
      const now = (x - (last || b[0])) * 60;
      expect(now).toBeLessThanOrEqual(v + 0.05);
      v = now;
      last = x;
    }
    expect(v).toBeLessThan(0.6);
    expect(run.b[7]).toBeLessThan(0.6);
  });

  it('half time: nobody jumps as they walk off, nobody runs, and the lens leaves the picture without a cut', () => {
    const m = new Match({ home: makeTeam(PRESET_CLUBS[0]), away: makeTeam(PRESET_CLUBS[1]), halfLength: 150, difficulty: 1.8, humanSide: 0, seed: 3 });
    for (let i = 0; i < 400; i++) m.step(DT, EMPTY_PAD);
    const f = new Float32Array(FRAME_LEN);
    writeFrame(m, f, 0);
    const from = { px: 9, py: 23, pz: 47, tx: 9, ty: 0, tz: 2, fov: 24 };
    const brk = new HalfBreak('half', from, 0);
    const shot = brk.shot({ ...from });
    expect(Math.hypot(shot.px - from.px, shot.py - from.py, shot.pz - from.pz)).toBeLessThan(0.01);
    let prev = f.slice();
    let lens = { ...shot };
    for (let i = 0; i < 60 * 40; i++) {
      const g = f.slice();
      brk.age += DT;
      brk.apply(g, DT);
      brk.shot(shot);
      const d = Math.hypot(shot.px - lens.px, shot.py - lens.py, shot.pz - lens.pz);
      expect(d).toBeLessThan(0.6);
      for (let k = 0; k < 22; k++) {
        const o = k * PF;
        if (Math.abs(g[o + 1]) > HALF_W + 20 || Math.abs(prev[o + 1]) > HALF_W + 20) continue;
        expect(Math.hypot(g[o] - prev[o], g[o + 1] - prev[o + 1])).toBeLessThan(MAN_M);
      }
      prev = g;
      lens = { ...shot };
    }
    expect(shot.py).toBeGreaterThan(40);
    // Everyone is in by the end of a long break, none of them standing in the tunnel's back wall.
    let out = 0;
    for (let k = 0; k < 22; k++) if (prev[k * PF + 1] < HALF_W + 20) out++;
    expect(out).toBeLessThan(4);
  });
});

describe('real matches, every frame of them', () => {
  it.each([[11, 0], [5, -1], [8, -1], [14, -1]] as const)('seed %i (side %i): no bare camera jump, nobody and no ball seen jumping, and you are soon playing again', (seed, side) => {
    const h = rig(seed, side as 0 | -1);
    const w = watch(h);
    const back: Record<string, number[]> = {};
    let stopped = -1;
    let kind = '';
    let was = h.m.phase as string;
    let card = false;
    for (let i = 0; i < 60 * 130; i++) {
      w.frame();
      const m = h.m;
      if (was === 'play' && m.phase === 'out') {
        stopped = h.s.time;
        kind = m.restart!.kind + (m.restart!.indirect ? ' offside' : '');
        card = false;
      }
      card ||= h.cam.mode === 'card';
      if (stopped >= 0 && playable(h)) {
        (back[card ? 'card' : kind] ??= []).push(h.s.time - stopped);
        stopped = -1;
      }
      was = m.phase;
      if (m.phase === 'halftime') break;
    }
    expect(w.faults.slice(0, 6)).toEqual([]);
    const most: Record<string, number> = { throwin: 2.1, goalkick: 2.1, corner: 1.6, freekick: 2.5, 'freekick offside': 2.5, penalty: 4.2, card: 5.4 };
    for (const [k, ts] of Object.entries(back)) expect(Math.max(...ts), `${k}: ${ts.map(t => t.toFixed(1)).join(' ')}`).toBeLessThan(most[k]);
    expect(Object.values(back).flat().length).toBeGreaterThan(4);
  }, 60000);

  it('offside: named at once, one look, and playing again inside two and a half seconds; a tap goes straight back', () => {
    for (const tap of [false, true]) {
      const h = staged(1, { 6: [HALF_L - 30, 0], 9: [HALF_L - 12, 1], 12: [HALF_L - 16, -14], 13: [HALF_L - 16, 14], 14: [-10, -20], 15: [-10, 20], 16: [-8, 6], 11: [HALF_L - 0.8, 0] }, 6);
      const p = h.m.players;
      h.m.order(p[6], 'pass', p[9].pos.x - p[6].pos.x, p[9].pos.z - p[6].pos.z, 0.6, 9, false);
      const w = watch(h);
      let at = -1;
      let said = -1;
      let looked = 0;
      let over = -1;
      for (let i = 0; i < 60 * 8 && over < 0; i++) {
        w.frame();
        if (at < 0 && h.m.phase === 'out') at = h.s.time;
        if (at < 0) continue;
        if (said < 0 && h.calls.at(-1)?.title === 'OFFSIDE') said = h.s.time - at;
        if (h.s.replay) looked++;
        if (tap && looked === 12) h.s.anyPress = true;
        if (playable(h)) over = h.s.time - at;
      }
      expect(h.m.stats.offsides[0]).toBe(1);
      expect(said).toBeLessThan(0.25);
      expect(looked).toBeGreaterThan(10);
      expect(over).toBeGreaterThan(0);
      expect(over).toBeLessThan(tap ? 1.4 : 2.5);
      expect(w.faults).toEqual([]);
    }
  });

  it('your throw in: a press while your man is still running for the ball waits for him, then goes at once', () => {
    const h = staged(6, { 17: [0, HALF_W - 3], 9: [2, HALF_W - 9], 8: [-14, 8], 7: [12, 6], 6: [-9, 4], 10: [16, 14] }, 17);
    const b = h.m.ball;
    Object.assign(b, { owner: -1, lastTouch: 17, lastTouchSide: 1 });
    b.pos.z = HALF_W - 0.5;
    Object.assign(b.vel, { x: 0, y: 0, z: 12 });
    h.m.kickId++;
    const w = watch(h);
    let early = 0;
    let ready = -1;
    let thrown = -1;
    for (let i = 0; i < 60 * 4 && thrown < 0; i++) {
      w.frame();
      if (h.m.phase !== 'restart' && ready < 0) continue;
      if (h.m.phase === 'play') { thrown = h.s.time; break; }
      const there = h.s.marks.ready(h.m.restart!.taker, h.s.cur);
      if (ready < 0) {
        if (there) ready = h.s.time;
        else if (early++ === 0) (h.s as unknown as { latch: { pass: boolean } }).latch.pass = true;
      }
    }
    expect(h.m.stats).toBeDefined();
    expect(early).toBeGreaterThan(3);
    expect(ready).toBeGreaterThan(0);
    expect(thrown).toBeGreaterThanOrEqual(ready);
    expect(thrown - ready).toBeLessThan(0.7);
    expect(w.faults).toEqual([]);
  });

  it('a goal: the scorer, the replay and the kick off, each behind the wipe, and never two shot changes on top of one another', () => {
    const h = staged(4, { 9: [HALF_L - 13, 1.5], 11: [HALF_L - 1, -18], 12: [HALF_L - 14, -14], 13: [HALF_L - 14, 14] }, 9);
    const b = h.m.ball;
    h.m.order(h.m.players[9], 'shot', h.m.attackDir(0) * HALF_L - b.pos.x, 2.2 - b.pos.z, 0.7, -1, false);
    const w = watch(h);
    const swaps: number[] = [];
    let cov = false;
    for (let i = 0; i < 60 * 14; i++) {
      w.frame();
      if (h.s.wipe.covered && !cov) swaps.push(h.s.time);
      cov = h.s.wipe.covered;
      if (h.m.phase === 'kickoff' && !h.s.wipe.active && swaps.length) break;
    }
    expect(h.m.score[0]).toBe(1);
    expect(h.m.phase).toBe('kickoff');
    expect(w.faults).toEqual([]);
    expect(swaps).toHaveLength(3);
    for (let i = 1; i < swaps.length; i++) expect(swaps[i] - swaps[i - 1]).toBeGreaterThan(1);
  });

  it('half time and back: one shot into the menu, one back out, the kick-off waiting for the men to be in their places', () => {
    const h = staged(9, {}, 9);
    h.m.clock = h.m.cfg.halfLength;
    (h.m as unknown as { endHalf(): void }).endHalf();
    const w = watch(h);
    let menu = 0;
    (h.session as unknown as { onHalftime: () => void }).onHalftime = () => { menu = h.s.time; };
    const from = h.s.time;
    for (let i = 0; i < 60 * 6; i++) w.frame();
    expect(menu - from).toBeGreaterThan(1.5);
    expect(menu - from).toBeLessThan(HALF_MENU_S + 0.2);
    expect(h.cam.mode).toBe('scene'); // The ground is still there behind the menu, and still moving.
    h.session.sweepOver(() => h.session.continueSecondHalf());
    for (let i = 0; i < 20; i++) w.frame();
    expect(h.m.phase).toBe('kickoff');
    expect(h.s.returnT).toBeGreaterThan(0);
    const clock = h.m.phaseT;
    for (let i = 0; i < 60; i++) w.frame();
    expect(h.m.phaseT).toBe(clock); // (The sim waits for the picture, not the picture for the sim.)
    for (let i = 0; i < 70; i++) w.frame();
    expect(h.s.returnT).toBeLessThanOrEqual(0);
    expect(h.cam.mode).toBe('broadcast');
    expect(w.faults).toEqual([]);
  });
});

describe('the football is untouched', () => {
  const football = (m: Match): string => JSON.stringify(encodeState(m));

  it.each([[5, -1], [11, 0]] as const)('seed %i: the same steps in the same order as the bare sim, whatever was held, wiped over or run on behind it', (seed, side) => {
    const h = rig(seed, side);
    const pads: never[] = [];
    const step = h.m.step.bind(h.m);
    h.m.step = ((dt: number, pad: never) => { pads.push((pad as unknown) === EMPTY_PAD ? pad : structuredClone(pad)); step(dt, pad); }) as never;
    for (let i = 0; i < 60 * 45 && h.m.phase !== 'goal'; i++) h.session.update(DT);
    delete (h.m as unknown as { step?: unknown }).step;
    const bare = new Match({ home: makeTeam(PRESET_CLUBS[5]), away: makeTeam(PRESET_CLUBS[6]), halfLength: 150, difficulty: 1.8, humanSide: side, seed });
    for (const pad of pads) { bare.step(DT, pad); bare.drainEvents(); }
    h.m.drainEvents();
    expect(football(h.m)).toBe(football(bare));
  }, 60000);

  it('online: every step is the driver\'s, on its own tick, and nothing is seen jumping there either', () => {
    const h = rig(5, 0);
    let ticks = 0;
    let waits = 0;
    Object.assign(h.session, { driver: {
      next: () => [EMPTY_PAD, EMPTY_PAD], after: (m: Match) => { ticks++; netStoppages(m); }, frame: () => {}, pace: () => 1,
    } });
    const w = watch(h);
    h.m.clock = h.m.cfg.halfLength - 45; // (Into the break and out of it again.)
    const frames = 60 * 110;
    for (let i = 0; i < frames; i++) {
      const before = ticks;
      w.frame();
      if (ticks === before) waits++;
    }
    // One step a frame but for the holds a tackle or a goal lands on, which are the same on both machines' own time.
    expect(waits).toBeLessThan(frames * 0.02);
    expect(w.faults.slice(0, 6)).toEqual([]);
    expect(h.m.half).toBe(2);
  }, 60000);
});

describe('the sizes of it', () => {
  it('the wipe is about a third of a second, and the drawn men no faster than the sim\'s own sprint', () => {
    expect(WIPE_S).toBeGreaterThan(0.28);
    expect(WIPE_S).toBeLessThan(0.42);
    expect(WIPE_IN_S).toBeLessThan(0.2);
    expect(DRAW_RUN).toBeLessThanOrEqual(9);
    expect(PRESENTATION.offsideFreezeS + PRESENTATION.offsideLeadS).toBeLessThan(1.4);
  });
});
