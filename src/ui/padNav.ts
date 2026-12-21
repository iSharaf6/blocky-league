import { gamepads, padAxis, padDown, type Input } from '../core/input';
import { flipPage, stepInPages } from './pager';

/**
 * Menus by gamepad (a player on CrazyGames: "I can't use my controller"). In a match the pad has always played (core/
 * input.ts reads it every frame); the menus answered only a mouse, a finger or the keys, so a pad player could not get
 * to a match, past half time or out of the pause menu. Here, polled every frame (main.ts frame), on the screen on top:
 *  - the D-pad or the left stick moves the focus to the nearest button that way (held: it repeats);
 *  - A presses the focused button (on its release, so the press never carries on into the match or the next screen);
 *  - the shoulder buttons (LB, RB) turn the pages of the list on screen (ui/pager.ts);
 *  - B goes back (the screen's BACK, the quit question's KEEP PLAYING, else ESC, which every screen's BACK answers).
 * A screen that comes up while the pad is in hand has its main button focused, so A alone goes on. Nothing happens
 * with no menu screen up (the match has the pad then), while an ad holds the game, or while Settings listens for a
 * button to bind. The focused button wears a solid yellow outline. Every pad read is guarded (core/input.ts): a frame
 * whose permissions policy refuses the gamepad API just has no pads.
 */

export type NavDir = 'up' | 'down' | 'left' | 'right';

/** Standard mapping: A, B, the D-pad. */
const A = 0;
const B = 1;
/** The shoulders turn a list's pages (ui/pager.ts): LB back, RB on. */
const LB = 4;
const RB = 5;
const DPAD: [number, NavDir][] = [[12, 'up'], [13, 'down'], [14, 'left'], [15, 'right']];
/** The left stick past this counts as a D-pad press. */
const STICK = 0.55;
/** A held direction repeats after this (s), then every REPEAT_S. */
const REPEAT_FIRST_S = 0.42;
const REPEAT_S = 0.15;

const FOCUSABLE = 'button:not([disabled]), [role="button"]:not([aria-disabled="true"]), select:not([disabled])';
const STYLE_ID = 'pad-nav-style';
const STYLE = `#ui.pad-nav .screen :is(button, [role="button"], select):focus { outline: 4px solid #ffd23f; outline-offset: 2px; }`;

/**
 * The index in `boxes` of the nearest one from `from` in direction `dir` (screen pixels, y down), or -1. Nearer along
 * the way counts most; off to the side counts double, so a column moves straight down it.
 */
export function nextInDir(from: { x: number; y: number }, dir: NavDir, boxes: readonly { x: number; y: number }[]): number {
  let best = -1;
  let score = Infinity;
  boxes.forEach((c, i) => {
    const dx = c.x - from.x;
    const dy = c.y - from.y;
    const along = dir === 'right' ? dx : dir === 'left' ? -dx : dir === 'down' ? dy : -dy;
    const across = dir === 'left' || dir === 'right' ? Math.abs(dy) : Math.abs(dx);
    if (along <= 2) return;
    const s = along + across * 2;
    if (s < score) {
      score = s;
      best = i;
    }
  });
  return best;
}

/** The pad's menu buttons this frame, over every connected pad: A, B and the one direction pushed (null: none). */
export function readMenuPad(): { a: boolean; b: boolean; dir: NavDir | null } {
  let a = false;
  let b = false;
  let dir: NavDir | null = null;
  for (const gp of gamepads()) {
    if (!gp) continue;
    a ||= padDown(gp, A);
    b ||= padDown(gp, B);
    for (const [i, d] of DPAD) if (!dir && padDown(gp, i)) dir = d;
    if (!dir) {
      const x = padAxis(gp, 0);
      const y = padAxis(gp, 1);
      if (Math.max(Math.abs(x), Math.abs(y)) > STICK) dir = Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right' : 'left') : (y > 0 ? 'down' : 'up');
    }
  }
  return { a, b, dir };
}

/** The shoulder button held this frame: RB 1, LB -1, neither (or both) 0. */
function readShoulders(): number {
  let n = 0;
  for (const gp of gamepads()) if (gp) n += (padDown(gp, RB) ? 1 : 0) - (padDown(gp, LB) ? 1 : 0);
  return Math.sign(n);
}

export class PadNav {
  private flip = 0;
  private aDown = false;
  private bDown = false;
  /** The screen A / B went down on: released over another one (it changed meanwhile), they do nothing. */
  private aOn: Element | null = null;
  private bOn: Element | null = null;
  private dir: NavDir | null = null;
  private dirT = 0;
  private screen: Element | null = null;
  /** The pad has been used for the menus since the last mouse, touch or key. */
  private padMode = false;

  constructor(private readonly root: HTMLElement, private readonly input: Pick<Input, 'lastDevice'>) {
    if (typeof document !== 'undefined' && !document.getElementById(STYLE_ID)) {
      try {
        const st = document.createElement('style');
        st.id = STYLE_ID;
        st.textContent = STYLE;
        document.head.appendChild(st);
      } catch {
        /* no outline: the focus still moves */
      }
    }
    // A mouse, a finger or a key takes the menus back from the pad (and its outline goes).
    // (Only a real one: B's own ESC, sent below, is not the keyboard taking over.)
    const off = (e: Event): void => {
      if (e.isTrusted) this.setPadMode(false);
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('pointerdown', off, true);
      window.addEventListener('keydown', off, true);
    }
  }

  private setPadMode(on: boolean): void {
    if (this.padMode === on) return;
    this.padMode = on;
    this.root.classList.toggle('pad-nav', on);
  }

  /** The menu screen on top, or null (none up, an ad holds the game, or Settings is listening for a button). */
  private topScreen(): HTMLElement | null {
    if ((this.root as HTMLElement & { inert?: boolean }).inert) return null;
    if (typeof document !== 'undefined' && document.querySelector('.ad-hold')) return null;
    const screens = this.root.querySelectorAll<HTMLElement>(':scope > .screen');
    const top = screens[screens.length - 1] ?? null;
    if (!top || top.querySelector('.listen')) return null;
    return top;
  }

  private targets(screen: HTMLElement): HTMLElement[] {
    const H = typeof window !== 'undefined' ? window.innerHeight : 1e4;
    const W = typeof window !== 'undefined' ? window.innerWidth : 1e4;
    return [...screen.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
      // (`.pg-off`: on another page of its list, ui/pager.ts. It has a place on the frame but nobody can see it.)
      if (el.closest('[hidden], [inert], .pg-off, .pgr-dot')) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && r.right > 0 && r.bottom > 0 && r.left < W && r.top < H;
    });
  }

  /** The screen's main button: its big go button (the hub: its hero card), else the first one. */
  private primary(list: HTMLElement[]): HTMLElement | null {
    return list.find((el) => el.matches('.btn-go.btn-lg, .btn-go.btn-xl')) ?? list.find((el) => el.matches('.btn-go, .hub-hero')) ?? list[0] ?? null;
  }

  private focus(el: HTMLElement | null): void {
    if (!el) return;
    try {
      el.focus();
    } catch {
      /* not focusable after all */
    }
  }

  /** Android's back button: the screen on top's own BACK. False when there is nothing to go back from (the hub, the title). */
  goBack(): boolean {
    // (A card over the screen goes first, or nothing does: never the BACK of the screen underneath it.)
    const held = !!(this.root as HTMLElement & { inert?: boolean }).inert || (typeof document !== 'undefined' && !!document.querySelector('.ad-hold'));
    const card = held ? null : this.topCard();
    if (card) {
      this.back(card);
      return true;
    }
    const top = this.topScreen();
    if (!top) return !!(this.root as HTMLElement & { inert?: boolean }).inert || !!this.root.querySelector('.listen');
    if (top.querySelector('.hub-hero, [data-a="start"]')) return false;
    this.back(top);
    return true;
  }

  /** The card on top of everything (a gem sheet, a purchase, an award), or null. */
  private topCard(): HTMLElement | null {
    if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return null;
    const cards = [...(document.querySelectorAll<HTMLElement>('[aria-modal="true"]') ?? [])].filter((el) => !el.closest('[hidden]') && el.getClientRects().length > 0);
    return cards[cards.length - 1] ?? null;
  }

  private back(on: HTMLElement): void {
    const screen = this.topCard() ?? on;
    const list = this.targets(screen);
    const btn = list.find((el) => el.matches('[data-a="stay"], [data-a="back"], [data-a="close"], [data-a="later"], [data-a="no"], [data-g="no"], .back'));
    if (btn) {
      btn.click();
      return;
    }
    // (Every screen's BACK answers ESC: Menus.listenKey.)
    try {
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Escape', key: 'Escape' }));
    } catch {
      /* no keyboard events here */
    }
  }

  /** Every frame. */
  poll(dt: number): void {
    let pad: ReturnType<typeof readMenuPad>;
    try {
      pad = readMenuPad();
    } catch {
      return;
    }
    const screen = this.topScreen();
    const aWas = this.aDown;
    const bWas = this.bDown;
    this.aDown = pad.a;
    this.bDown = pad.b;
    if (!screen) {
      this.screen = null;
      this.aOn = this.bOn = null;
      this.dir = null;
      return;
    }
    const used = (pad.a && !aWas) || (pad.b && !bWas) || (!!pad.dir && pad.dir !== this.dir);
    if (used) {
      this.setPadMode(true);
      this.input.lastDevice = 'gamepad';
    }
    const fresh = screen !== this.screen;
    this.screen = screen;
    const list = this.targets(screen);
    const focused = list.find((el) => el === document.activeElement) ?? null;
    // A new screen with the pad in hand: its main button is ready for A (a direction held into it moves nothing yet).
    if (fresh && this.padMode && !focused) {
      this.focus(this.primary(list));
      this.dir = pad.dir;
      this.dirT = REPEAT_FIRST_S;
      if (pad.a && !aWas) this.aOn = screen;
      if (pad.b && !bWas) this.bOn = screen;
      return;
    }
    const flipWas = this.flip;
    this.flip = readShoulders();
    if (this.flip && !flipWas && flipPage(this.flip as 1 | -1, focused)) {
      this.setPadMode(true);
      this.input.lastDevice = 'gamepad';
      // (The tile it was on has gone with its page: the first one of the new page takes over.)
      const tile = focused?.closest('.pg-off') ? focused.closest('.pgr')?.querySelector<HTMLElement>('.pgr-track > :not(.pg-off)') : null;
      if (tile) this.focus(tile.matches('button') ? tile : tile.querySelector<HTMLElement>('button'));
      return;
    }
    if (pad.a && !aWas) this.aOn = screen;
    if (pad.b && !bWas) this.bOn = screen;
    // A: on its release, on the screen it went down on.
    if (!pad.a && aWas && this.aOn === screen) {
      this.aOn = null;
      const now = list.find((el) => el === document.activeElement) ?? null;
      if (now) now.click();
      else this.focus(this.primary(list));
      return;
    }
    if (!pad.b && bWas && this.bOn === screen) {
      this.bOn = null;
      this.back(screen);
      return;
    }
    // The D-pad / stick: a press moves at once, a hold repeats.
    if (!pad.dir) {
      this.dir = null;
      return;
    }
    let step = false;
    if (pad.dir !== this.dir) {
      this.dir = pad.dir;
      this.dirT = REPEAT_FIRST_S;
      step = true;
    } else {
      this.dirT -= dt;
      if (this.dirT <= 0) {
        this.dirT = REPEAT_S;
        step = true;
      }
    }
    if (!step) return;
    const cur = list.find((el) => el === document.activeElement) ?? null;
    if (!cur) {
      this.focus(this.primary(list));
      return;
    }
    // (On a page of a list: its own tiles first, and off its left or right edge the page turns.)
    const next = stepInPages(cur, pad.dir);
    if (next) {
      this.focus(next);
      return;
    }
    const at = cur.getBoundingClientRect();
    const others = list.filter((el) => el !== cur);
    const boxes = others.map((el) => {
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    const i = nextInDir({ x: at.left + at.width / 2, y: at.top + at.height / 2 }, pad.dir, boxes);
    if (i >= 0) this.focus(others[i]);
  }
}
