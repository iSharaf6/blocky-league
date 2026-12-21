import { describe, expect, it } from 'vitest';
import { makeTeam, PRESET_CLUBS } from '../src/meta/data';
import { DT, HALF_L, PEN_SPOT } from '../src/sim/constants';
import { Match } from '../src/sim/match';

const pad = (o: object = {}) => ({ mx: 0, mz: 0, sprint: false, pass: false, shoot: false, through: false, power: false, skill: false, digital: false, ...o });
type Inner = { startShootout(): void; goOut(kind: string, side: number, x: number, z: number): void };

describe('taking off the man over the ball', () => {
  it.each(['freekick', 'penalty', 'shootout'] as const)('at a %s, whoever comes on takes it: the match goes on', (kind) => {
    for (const seed of [1, 4]) {
      const m = new Match({
        home: makeTeam(PRESET_CLUBS[seed]), away: makeTeam(PRESET_CLUBS[seed + 3]), halfLength: 400, difficulty: 1.8, humanSide: 0, seed, knockout: true,
      } as never);
      const inner = m as unknown as Inner;
      for (let i = 0; i < 600 && m.phase !== 'play'; i++) m.step(DT, pad({ pass: i % 40 < 3 }) as never);
      m.ball.owner = -1;
      const gx = (m as unknown as { attackDir(s: number): number }).attackDir(0) * HALF_L;
      const back = Math.sign(gx) * (kind === 'penalty' ? PEN_SPOT : 22);
      if (kind === 'shootout') inner.startShootout();
      else inner.goOut(kind, 0, gx - back, kind === 'penalty' ? 0 : 3);
      const ready = () => (kind === 'shootout' ? m.shootout?.stage === 'aim' && m.shootout.turn === 0 : m.phase === 'restart');
      for (let i = 0; i < 3000 && !ready(); i++) m.step(DT, pad({ shoot: i % 60 < 20 }) as never);
      expect(ready(), `${kind} ${seed}`).toBe(true);
      const taker = m.players[kind === 'shootout' ? m.shootout!.taker : m.restart!.taker];
      expect(m.substitute(0, taker.slot, m.bench[0].findIndex((d) => (d.role === 'GK') === taker.isKeeper))).toBe(true);
      expect(m.ball.owner).toBe(taker.idx);
      const kicks = m.shootout?.kicks[0].length ?? 0;
      const over = () => (kind === 'shootout' ? m.shootout!.kicks[0].length > kicks || m.shootout!.stage !== 'aim' : m.phase !== 'restart');
      let t = 0;
      for (; t < 40 && !over(); t += DT) {
        const k = Math.floor(t * 60) % 90;
        m.step(DT, pad({ pass: k < 5, shoot: k > 30 && k < 50 }) as never);
        m.drainEvents();
      }
      expect(t, `${kind} ${seed}`).toBeLessThan(40);
    }
  });
});

describe('what is drawn on is not always on the page (platform/ownClock.ts)', () => {
  it("nothing asks the match renderer's own canvas where it is: on an iPad that stopped the match under an error", () => {
    const files = import.meta.glob<string>('../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
    expect(Object.keys(files).length).toBeGreaterThan(100);
    // (These two make canvases and renderers of their own.)
    for (const [f, text] of Object.entries(files)) {
      if (/(preview|shopStage)\.ts$/.test(f)) continue;
      expect(text, f).not.toMatch(/domElement\.(getBoundingClientRect|style|classList|addEventListener|parent)/);
    }
  });
});
