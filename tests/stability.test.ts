import { describe, expect, it } from 'vitest';
import {
  ERROR_KINDS_MAX, ErrorBudget, ErrorLog, FRAME_ERROR_LIMIT, FRAME_ERROR_WINDOW_MS, SaveWatch, installGlobalErrorHandlers, messageOf, saveBeforeAds,
} from '../src/core/stability';
import { Ads } from '../src/platform/ads';

/** An ErrorLog whose lines are kept, not printed. */
function quietLog(dev = false): { log: ErrorLog; lines: string[] } {
  const lines: string[] = [];
  return { log: new ErrorLog((line) => lines.push(line), dev), lines };
}

describe('frame error budget', () => {
  it('a system throwing every frame spends it within a fifth of a second, and says so once', () => {
    const b = new ErrorBudget();
    let trippedAt = -1;
    let trips = 0;
    for (let f = 0; f < 120; f++) {
      if (b.record(f * (1000 / 60))) {
        trips++;
        if (trippedAt < 0) trippedAt = f;
      }
    }
    expect(trips).toBe(1);
    expect(trippedAt).toBe(FRAME_ERROR_LIMIT - 1);
    expect((trippedAt * 1000) / 60).toBeLessThan(200);
    expect(b.tripped).toBe(true);
  });

  it('odd errors spread out never spend it', () => {
    const b = new ErrorBudget();
    const gap = FRAME_ERROR_WINDOW_MS / (FRAME_ERROR_LIMIT - 1) + 1;
    for (let i = 0; i < 500; i++) expect(b.record(i * gap)).toBe(false);
    expect(b.tripped).toBe(false);
    expect(b.recent).toBeLessThan(FRAME_ERROR_LIMIT);
  });

  it('counts only the window: errors older than it drop out', () => {
    const b = new ErrorBudget(3, 1000);
    expect(b.record(0)).toBe(false);
    expect(b.record(100)).toBe(false);
    // (The first two are over a second old by now.)
    expect(b.record(1200)).toBe(false);
    expect(b.recent).toBe(1);
    expect(b.record(1300)).toBe(false);
    expect(b.record(1400)).toBe(true);
  });

  it('reset (RESUME) arms it again', () => {
    const b = new ErrorBudget(2, 1000);
    b.record(0);
    expect(b.record(1)).toBe(true);
    expect(b.record(2)).toBe(false);
    b.reset();
    expect(b.tripped).toBe(false);
    expect(b.recent).toBe(0);
    expect(b.record(3)).toBe(false);
    expect(b.record(4)).toBe(true);
  });
});

describe('error log', () => {
  it('logs each kind once and counts the repeats', () => {
    const { log, lines } = quietLog();
    expect(log.report('frame render', new TypeError('x is undefined'))).toBe(true);
    for (let i = 0; i < 50; i++) expect(log.report('frame render', new TypeError('x is undefined'))).toBe(false);
    expect(log.report('frame update', new TypeError('x is undefined'))).toBe(true);
    expect(lines).toEqual(['[stability] frame render', '[stability] frame update']);
    expect(log.counts()['frame render | TypeError: x is undefined']).toBe(51);
    expect(log.total).toBe(52);
  });

  it('caps the kinds it prints outside dev with one line, but dev prints every new kind', () => {
    const prod = quietLog(false);
    const dev = quietLog(true);
    for (let i = 0; i < ERROR_KINDS_MAX + 20; i++) {
      prod.log.report('frame', new Error(`kind ${i}`));
      dev.log.report('frame', new Error(`kind ${i}`));
    }
    expect(prod.lines).toHaveLength(ERROR_KINDS_MAX + 1);
    expect(prod.lines[ERROR_KINDS_MAX]).toMatch(/counted, not logged/);
    expect(dev.lines).toHaveLength(ERROR_KINDS_MAX + 20);
  });

  it('reads any thrown value', () => {
    expect(messageOf(new RangeError('bad'))).toBe('RangeError: bad');
    expect(messageOf('plain')).toBe('plain');
    expect(messageOf({ code: 3 })).toBe('{"code":3}');
    expect(messageOf(undefined)).toBe('undefined');
  });

  it('window errors and unhandled rejections are logged once per kind', () => {
    const { log, lines } = quietLog();
    const win = new EventTarget();
    const off = installGlobalErrorHandlers(win, log);
    const boom = (): Event => Object.assign(new Event('error'), { error: new Error('boom'), filename: 'main.ts', lineno: 9 });
    win.dispatchEvent(boom());
    win.dispatchEvent(boom());
    win.dispatchEvent(Object.assign(new Event('unhandledrejection'), { reason: new Error('net down') }));
    expect(lines).toEqual(['[stability] uncaught at main.ts:9', '[stability] unhandled rejection']);
    expect(log.total).toBe(3);
    off();
    win.dispatchEvent(boom());
    expect(log.total).toBe(3);
  });
});

describe('save before risk', () => {
  it('SaveWatch: a save is written again only once something in it changed', () => {
    const save = { coins: 10 };
    const w = new SaveWatch(() => JSON.stringify(save));
    // (Never written this visit: write it.)
    expect(w.changed()).toBe(true);
    w.written();
    expect(w.changed()).toBe(false);
    save.coins = 11;
    expect(w.changed()).toBe(true);
    w.written();
    expect(w.changed()).toBe(false);
  });

  it('every ad is preceded by the save, and what the ad answers comes back unchanged', async () => {
    const order: string[] = [];
    const ads = {
      async midgame(at: string): Promise<void> {
        order.push(`midgame ${at}`);
      },
      async rewarded(): Promise<boolean> {
        order.push('rewarded');
        return true;
      },
      gameplayStart(): void {
        order.push('start');
      },
    };
    saveBeforeAds(ads, ['midgame', 'rewarded'], () => order.push('save'));
    await ads.midgame('halftime');
    expect(await ads.rewarded()).toBe(true);
    ads.gameplayStart();
    expect(order).toEqual(['save', 'midgame halftime', 'save', 'rewarded', 'start']);
  });

  it('a save that throws is logged and the ad still goes ahead', async () => {
    const { log, lines } = quietLog();
    let shown = 0;
    const ads = {
      async rewarded(): Promise<boolean> {
        shown++;
        return false;
      },
    };
    saveBeforeAds(ads, ['rewarded'], () => {
      throw new Error('quota exceeded');
    }, log);
    expect(await ads.rewarded()).toBe(false);
    expect(shown).toBe(1);
    expect(lines).toEqual(['[stability] save before ad rewarded']);
  });

  it('the real Ads: midgame and rewarded both save first, with the method still bound to its object', async () => {
    const ads = new Ads();
    let saves = 0;
    saveBeforeAds(ads, ['midgame', 'rewarded'], () => saves++);
    // (No SDK in a test: both give up at once, after the save.)
    await ads.midgame('match');
    expect(saves).toBe(1);
    expect(await ads.rewarded()).toBe(false);
    expect(saves).toBe(2);
    // (Only the ads: gameplay events never save.)
    ads.gameplayStart();
    ads.gameplayStop();
    expect(saves).toBe(2);
  });
});
