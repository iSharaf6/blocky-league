/**
 * A player on CrazyGames: "I can't use my controller". The pad is read by polling navigator.getGamepads() every frame
 * (no gamepadconnected needed), on the standard mapping: the left stick or D-pad moves, A pass (and the kick-off), B
 * shoot, X through, RT / RB sprint, LB skill, START pause. The menus answer it too (ui/padNav.ts). A frame whose
 * permissions policy refuses the API (it throws) has no pads, and nothing breaks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_PAD, Input, actionKey, fillKeys, gamepads, padAxis, padDown, setBindings } from '../src/core/input';
import { PadNav, nextInDir, readMenuPad } from '../src/ui/padNav';

type Btn = { pressed: boolean; value: number };
const pad = (down: number[] = [], axes: [number, number] = [0, 0]): Gamepad => ({
  id: 'stub pad', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [...axes, 0, 0],
  buttons: Array.from({ length: 17 }, (_, i): Btn => ({ pressed: down.includes(i), value: down.includes(i) ? 1 : 0 })),
}) as unknown as Gamepad;

let pads: (Gamepad | null)[] = [];
let throws = false;

class Target extends EventTarget {}

beforeEach(() => {
  pads = [];
  throws = false;
  setBindings();
  vi.stubGlobal('navigator', {
    getGamepads: () => {
      if (throws) throw new DOMException('gamepad is not allowed in this document', 'SecurityError');
      return pads;
    },
  });
  vi.stubGlobal('window', Object.assign(new Target(), { innerWidth: 852, innerHeight: 393 }));
  vi.stubGlobal('document', Object.assign(new Target(), { hidden: false }));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('reading the pad', () => {
  it('polls getGamepads every read: a pad that appears later is read with no connect event', () => {
    const input = new Input();
    expect(input.read().pass).toBe(false);
    pads = [null, pad([0])];
    const c = input.read();
    expect(c.pass).toBe(true);
    expect(input.lastDevice).toBe('gamepad');
  });

  it('maps the standard layout: A pass, B shoot, X through, RT and RB sprint, LB skill, START pause', () => {
    const input = new Input();
    const press = (i: number) => {
      pads = [pad([i])];
      return input.read();
    };
    expect(press(0).pass).toBe(true);
    expect(press(1).shoot).toBe(true);
    expect(press(2).through).toBe(true);
    expect(press(7).sprint).toBe(true);
    expect(press(5).sprint).toBe(true);
    expect(press(4).skill).toBe(true);
    pads = [pad([9])];
    expect(input.gamepadPause()).toBe(true);
    pads = [pad([])];
    expect(input.gamepadPause()).toBe(false);
    expect(DEFAULT_PAD.pass).toEqual([0]);
  });

  it('moves with the left stick (past its dead zone) and the D-pad, up on the stick being up on the screen', () => {
    const input = new Input();
    pads = [pad([], [0.1, 0.1])];
    let c = input.read();
    expect(c.sx).toBe(0);
    expect(c.sy).toBe(0);
    pads = [pad([], [1, 0])];
    c = input.read();
    expect(c.sx).toBeCloseTo(1);
    pads = [pad([], [0, -1])];
    expect(input.read().sy).toBeCloseTo(1);
    pads = [pad([12])];
    expect(input.read().sy).toBe(1);
    pads = [pad([15])];
    expect(input.read().sx).toBe(1);
  });

  it('a blocked API (permissions policy) or a broken pad never throws: no pad, no input', () => {
    const input = new Input();
    throws = true;
    expect(gamepads()).toEqual([]);
    expect(() => input.read()).not.toThrow();
    expect(input.gamepadPause()).toBe(false);
    expect(Input.padButtonDown(new Set())).toBe(-1);
    throws = false;
    const broken = { get buttons(): never { throw new Error('gone'); }, get axes(): never { throw new Error('gone'); } } as unknown as Gamepad;
    pads = [broken];
    expect(padDown(broken, 0)).toBe(false);
    expect(padAxis(broken, 0)).toBe(0);
    expect(() => input.read()).not.toThrow();
    vi.stubGlobal('navigator', {});
    expect(gamepads()).toEqual([]);
  });

  it('prompts name the pad buttons once the pad is in hand', () => {
    expect(actionKey('pass', 'gamepad')).toBe('A');
    expect(actionKey('shoot', 'gamepad')).toBe('B');
    expect(actionKey('pause', 'gamepad')).toBe('START');
    expect(fillKeys('PRESS {pass} TO KICK OFF', 'gamepad')).toBe('PRESS A TO KICK OFF');
  });
});

describe('the menus by pad', () => {
  it('nextInDir finds the nearest button that way, straight along a column before across', () => {
    const boxes = [{ x: 100, y: 200 }, { x: 300, y: 100 }, { x: 110, y: 300 }];
    expect(nextInDir({ x: 100, y: 100 }, 'down', boxes)).toBe(0);
    expect(nextInDir({ x: 100, y: 100 }, 'right', boxes)).toBe(1);
    expect(nextInDir({ x: 100, y: 100 }, 'up', boxes)).toBe(-1);
    expect(nextInDir({ x: 100, y: 200 }, 'down', boxes)).toBe(2);
  });

  it('reads A, B and a direction from the D-pad or the stick', () => {
    pads = [pad([0, 13])];
    expect(readMenuPad()).toEqual({ a: true, b: false, dir: 'down' });
    pads = [pad([1], [-0.9, 0.1])];
    expect(readMenuPad()).toEqual({ a: false, b: true, dir: 'left' });
    throws = true;
    expect(readMenuPad()).toEqual({ a: false, b: false, dir: null });
  });

  /** A screen of buttons laid out at fixed boxes, enough of the DOM for PadNav. */
  function screenOf(specs: { a: string; x: number; y: number; cls?: string }[]) {
    const doc = document as unknown as Record<string, unknown>;
    doc.activeElement = null;
    doc.head = { appendChild: () => {} };
    doc.getElementById = () => null;
    doc.createElement = () => ({});
    doc.querySelector = () => null;
    const clicks: string[] = [];
    const buttons = specs.map((s) => {
      const el = {
        dataset: { a: s.a },
        click: () => clicks.push(s.a),
        focus: () => { doc.activeElement = el; },
        closest: () => null,
        matches: (sel: string) => sel.split(',').some((q) => {
          const t = q.trim();
          if (t.startsWith('[data-a=')) return t.includes(`"${s.a}"`);
          return t.split('.').filter(Boolean).every((c) => (s.cls ?? '').split(' ').includes(c));
        }),
        getBoundingClientRect: () => ({ left: s.x - 40, top: s.y - 15, right: s.x + 40, bottom: s.y + 15, width: 80, height: 30 }),
      };
      return el;
    });
    const screen = { querySelectorAll: () => buttons, querySelector: () => null };
    const classes = new Set<string>();
    const root = {
      inert: false,
      querySelectorAll: () => [screen],
      classList: { toggle: (c: string, on: boolean) => (on ? classes.add(c) : classes.delete(c)) },
    } as unknown as HTMLElement;
    return { root, screen, buttons, clicks, classes, focused: () => (doc.activeElement as { dataset: { a: string } } | null)?.dataset.a ?? null };
  }

  it('moves the focus with the D-pad, presses the focused button on A, goes back on B', () => {
    const s = screenOf([
      { a: 'back', x: 60, y: 30 },
      { a: 'tactics', x: 100, y: 350 },
      { a: 'go', x: 700, y: 350, cls: 'btn btn-go btn-lg' },
    ]);
    const input = { lastDevice: 'keyboard' as const } as { lastDevice: 'keyboard' | 'gamepad' | 'touch' };
    const nav = new PadNav(s.root, input);
    nav.poll(1 / 60);
    expect(s.focused()).toBe(null);
    // The first push: the main button takes the focus, and the pad is the device now (prompts read A, B).
    pads = [pad([15])];
    nav.poll(1 / 60);
    expect(s.focused()).toBe('go');
    expect(input.lastDevice).toBe('gamepad');
    expect(s.classes.has('pad-nav')).toBe(true);
    pads = [pad([])];
    nav.poll(1 / 60);
    pads = [pad([14])];
    nav.poll(1 / 60);
    expect(s.focused()).toBe('tactics');
    // Held: it repeats only after a beat.
    nav.poll(0.1);
    expect(s.focused()).toBe('tactics');
    pads = [pad([])];
    nav.poll(1 / 60);
    pads = [pad([15])];
    nav.poll(1 / 60);
    expect(s.focused()).toBe('go');
    pads = [pad([])];
    nav.poll(1 / 60);
    // A presses on its release (never carried on into the match).
    pads = [pad([0])];
    nav.poll(1 / 60);
    expect(s.clicks).toEqual([]);
    pads = [pad([])];
    nav.poll(1 / 60);
    expect(s.clicks).toEqual(['go']);
    // B: the screen's BACK.
    pads = [pad([1])];
    nav.poll(1 / 60);
    pads = [pad([])];
    nav.poll(1 / 60);
    expect(s.clicks).toEqual(['go', 'back']);
  });

  it('does nothing while Settings listens for a button, nor with no menu up', () => {
    const s = screenOf([{ a: 'go', x: 100, y: 100, cls: 'btn btn-go' }]);
    (s.screen as { querySelector: (q: string) => unknown }).querySelector = (q: string) => (q === '.listen' ? {} : null);
    const nav = new PadNav(s.root, { lastDevice: 'keyboard' });
    pads = [pad([0])];
    nav.poll(1 / 60);
    pads = [pad([])];
    nav.poll(1 / 60);
    expect(s.clicks).toEqual([]);
    expect(s.focused()).toBe(null);
    const none = screenOf([{ a: 'go', x: 100, y: 100 }]);
    (none.root as unknown as { querySelectorAll: () => unknown[] }).querySelectorAll = () => [];
    const nav2 = new PadNav(none.root, { lastDevice: 'keyboard' });
    pads = [pad([0])];
    nav2.poll(1 / 60);
    pads = [pad([])];
    nav2.poll(1 / 60);
    expect(none.clicks).toEqual([]);
  });
});
