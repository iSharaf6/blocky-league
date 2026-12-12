/**
 * Players on CrazyGames (desktop): "it wont let me pass the ball at halftime" and "the game is bugging and i cant
 * kickoff. up 4-1 dont want to forfeit". The cause, reproduced in a host page around the built CrazyGames game: the
 * half-time ad is drawn by the portal's page, which keeps the keyboard when it ends, so SPACE scrolls the host page and
 * never reaches the match; and on the half-time screen a focused button (KEEP PLAYING leaves the focus on SECOND HALF)
 * never answered SPACE either. The fixes and safety nets are checked here.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reclaimKeyboard } from '../src/core/input';
import { KICK_NUDGE_S, LiveEdge, kickPrompt, pageHasFocus } from '../src/game/kickoffNudge';

declare const process: { getBuiltinModule(id: 'node:fs'): { readFileSync(path: string, enc: 'utf8'): string } };
const { readFileSync } = process.getBuiltinModule('node:fs');
const source = (p: string): string => readFileSync(p, 'utf8');
const between = (s: string, a: string, b: string): string => {
  const i = s.indexOf(a);
  const j = s.indexOf(b, i + a.length);
  expect(i, a).toBeGreaterThanOrEqual(0);
  return s.slice(i, j < 0 ? undefined : j);
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the kick-off prompt asks louder when the keys may not be getting through', () => {
  it('PRESS while the page has the keyboard; CLICK OR PRESS, pulsing bigger, after the wait or without the keyboard', () => {
    expect(kickPrompt('keyboard', 0, true)).toEqual({ verb: 'PRESS', nudge: false });
    expect(kickPrompt('keyboard', KICK_NUDGE_S - 0.1, true)).toEqual({ verb: 'PRESS', nudge: false });
    expect(kickPrompt('keyboard', KICK_NUDGE_S, true)).toEqual({ verb: 'CLICK OR PRESS', nudge: true });
    expect(kickPrompt('keyboard', 0, false)).toEqual({ verb: 'CLICK OR PRESS', nudge: true });
    expect(KICK_NUDGE_S).toBe(12);
  });

  it('touch says TAP, a pad PRESS (its buttons need no keyboard), both bigger after the wait', () => {
    expect(kickPrompt('touch', 0, false)).toEqual({ verb: 'TAP', nudge: false });
    expect(kickPrompt('touch', 13, true)).toEqual({ verb: 'TAP', nudge: true });
    expect(kickPrompt('gamepad', 0, false)).toEqual({ verb: 'PRESS', nudge: false });
    expect(kickPrompt('gamepad', 12, true)).toEqual({ verb: 'PRESS', nudge: true });
  });

  it('a browser that cannot say whether it has the keyboard is never taken for one without it', () => {
    vi.stubGlobal('document', { hasFocus: () => { throw new Error('no'); } });
    expect(pageHasFocus()).toBe(true);
    vi.stubGlobal('document', { hasFocus: () => false });
    expect(pageHasFocus()).toBe(false);
  });

  it('the prompt is solid and moves: the bigger pulse is a scale, never a fade', () => {
    const css = source('src/ui/coach.css');
    const nudge = between(css, '.hud .hud-kick.on.nudge {', '@media');
    expect(nudge).toContain('animation: kick-nudge');
    const keys = between(css, '@keyframes kick-nudge', '}\n}');
    expect(keys).toContain('scale(1.2)');
    expect(keys).not.toContain('opacity');
  });
});

describe('the game takes the keyboard back', () => {
  it('reclaimKeyboard lets go of a focused button and asks the frame for the keyboard', () => {
    const blur = vi.fn();
    const focus = vi.fn();
    const body = { tagName: 'BODY' };
    vi.stubGlobal('document', { body, activeElement: { tagName: 'BUTTON', blur } });
    vi.stubGlobal('window', { focus });
    reclaimKeyboard();
    expect(blur).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledTimes(1);
  });

  it('a text box keeps its focus, and a browser that refuses never throws', () => {
    const blur = vi.fn();
    vi.stubGlobal('document', { body: {}, activeElement: { tagName: 'INPUT', blur } });
    vi.stubGlobal('window', { focus: () => { throw new Error('denied'); } });
    expect(() => reclaimKeyboard()).not.toThrow();
    expect(blur).not.toHaveBeenCalled();
  });

  it('LiveEdge fires once each time play becomes live', () => {
    const e = new LiveEdge();
    expect(e.rose(false)).toBe(false);
    expect(e.rose(true)).toBe(true);
    expect(e.rose(true)).toBe(false);
    expect(e.rose(false)).toBe(false);
    expect(e.rose(true)).toBe(true);
  });

  it('the session reclaims it as live play resumes, and a click on the pitch kicks off while ours waits', () => {
    const s = source('src/game/matchSession.ts');
    expect(s).toContain('if (this.liveEdge.rose(live && !this.paused && !this.demo)) reclaimKeyboard();');
    const down = between(s, 'const down = () => {', "cv.addEventListener('pointerdown', down);");
    expect(down).toContain('if (this.kickWaiting && !this.paused) this.latch.pass = true;');
    const hud = between(s, 'const kickWait = ', 'const so = ');
    expect(hud).toContain('this.kickWaiting = kickWait;');
    expect(hud).toContain('kickPrompt(dev, this.kickWaitT, pageHasFocus())');
    expect(hud).toContain('nudge: ask.nudge');
  });

  it('a portal ad that lets go of the game gives the keyboard back to it', () => {
    const main = source('src/main.ts');
    const shield = between(main, 'function adShield(busy: boolean): void {', '\n}');
    expect(shield).toMatch(/if \(!busy\) \{[\s\S]*reclaimKeyboard\(\);[\s\S]*return;/);
  });

  it('half time: SPACE starts the second half whatever button has focus; ENTER still presses a focused button', () => {
    const menus = source('src/ui/menus.ts');
    const half = between(menus, '  halftime(m: Match', '  fulltime(\n');
    expect(half).toContain("if (e.code === 'Space' || (e.code === 'Enter' && !(e.target as HTMLElement | null)?.closest?.('button'))) go();");
  });
});
