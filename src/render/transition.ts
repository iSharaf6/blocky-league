import { cssHex, shade } from './palette';

/**
 * THE WIPE: the one transition in a match. A solid band in a club's colour with its crest on it sweeps across the
 * picture, the shot changes while it covers everything, and the new one is already moving as it clears. Into a replay
 * and out of it, to the referee, a substitution, a corner's set-up, the half-time menu and back: always this, never a
 * blink and never a bare cut.
 *
 * It is a DOM layer, moved a frame at a time by the game's own clock (never a CSS animation, which would run on while
 * the game waits), so one and the same sweep passes under the score bug in a match and over a menu that is opening.
 * Transform only: no filter, no opacity, nothing repainted while it moves.
 */
/** Across the picture, holding it, and off again (s): 0.35 in all. */
export const WIPE_IN_S = 0.14;
export const WIPE_HOLD_S = 0.05;
export const WIPE_OUT_S = 0.16;
export const WIPE_S = WIPE_IN_S + WIPE_HOLD_S + WIPE_OUT_S;
/** It never holds the picture longer than this, whatever it is asked to wait for (s). */
export const WIPE_HOLD_MAX_S = 0.5;

/** A side's colour and crest (markup) on the band. */
export interface WipeDress {
  color: number;
  crest: string;
}

/** How bright a colour reads (0..1): a white shirt's band needs a dark edge, a dark one a light edge. */
function bright(c: number): number {
  return (((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11) / 255;
}

/** The band's two ends are voxel stairs down a slant (percent of its box): the same shape on each layer. */
function stairs(): string {
  const n = 9;
  const slant = 9;
  const right: string[] = [];
  const left: string[] = [];
  for (let i = 0; i < n; i++) {
    const x = slant * (1 - i / (n - 1));
    const t = (i / n) * 100;
    const b = ((i + 1) / n) * 100;
    right.push(`${(100 - slant + x).toFixed(2)}% ${t.toFixed(2)}%`, `${(100 - slant + x).toFixed(2)}% ${b.toFixed(2)}%`);
    left.unshift(`${x.toFixed(2)}% ${b.toFixed(2)}%`, `${x.toFixed(2)}% ${t.toFixed(2)}%`);
  }
  return `polygon(${[...right, ...left].join(',')})`;
}

export class Wipe {
  /** The layer (null where there is no page: tests). */
  readonly root: HTMLDivElement | null = null;
  private readonly band: HTMLDivElement | null = null;
  private readonly badge: HTMLDivElement | null = null;
  private readonly crests: HTMLElement[] = [];
  private state: 'off' | 'in' | 'hold' | 'out' = 'off';
  private t = 0;
  private dir = 1;
  private crest = true;
  private dressed = -1;
  /** Something behind it is not ready to be seen yet (men still to be set): it holds, WIPE_HOLD_MAX_S at most. */
  wait = false;

  constructor(private readonly host: HTMLElement | null, private readonly sides: readonly [WipeDress, WipeDress]) {
    if (!host || typeof document === 'undefined') return;
    const root = (this.root = document.createElement('div'));
    root.className = 'wipe';
    root.setAttribute('aria-hidden', 'true');
    root.innerHTML = '<div class="wipe-band"><i class="wipe-a"></i><i class="wipe-b"></i><i class="wipe-c"></i></div><div class="wipe-crest"></div>';
    const cut = stairs();
    for (const el of root.querySelectorAll<HTMLElement>('.wipe-band > i')) el.style.clipPath = cut;
    this.band = root.querySelector<HTMLDivElement>('.wipe-band');
    this.badge = root.querySelector<HTMLDivElement>('.wipe-crest');
    for (const s of sides) {
      const el = document.createElement('span');
      el.innerHTML = s.crest;
      this.badge!.appendChild(el);
      this.crests.push(el);
    }
    host.prepend(root);
  }

  /** On its way across, over the picture or on its way off. */
  get active(): boolean {
    return this.state !== 'off';
  }

  /** Nothing behind it can be seen. */
  get covered(): boolean {
    return this.state === 'hold';
  }

  /** The shot behind it has changed, unseen: whatever is still to be put in its place may be, until it clears. */
  get changed(): boolean {
    return this.state === 'hold' && this.swapped;
  }

  /** How much of the picture it hides, roughly (0..1): tests and the film harness. */
  get cover(): number {
    if (this.state === 'off') return 0;
    if (this.state === 'hold') return 1;
    return this.state === 'in' ? Math.min(0.96, this.t / WIPE_IN_S) : Math.max(0, 0.96 * (1 - this.t / WIPE_OUT_S));
  }

  /**
   * Sweep across. `side`: whose colours; `over`: above everything, menus too (else it passes under the HUD);
   * `crest`: with the badge (a routine set-up goes without).
   */
  start(side: 0 | 1, over = false, crest = true): void {
    if (this.state === 'in' || this.state === 'hold') return;
    this.state = 'in';
    this.t = 0;
    this.wait = false;
    this.crest = crest;
    const root = this.root;
    if (!root || !this.host) return;
    if (this.dressed !== side) {
      this.dressed = side;
      const c = this.sides[side].color;
      const pale = bright(c) > 0.72;
      root.style.setProperty('--wa', pale ? 'var(--ink)' : 'var(--cream)');
      root.style.setProperty('--wb', cssHex(shade(c, pale ? 0.86 : 0.72)));
      root.style.setProperty('--wc', cssHex(c));
      this.crests.forEach((el, i) => { el.hidden = i !== side; });
    }
    if (over !== root.classList.contains('over')) root.classList.toggle('over', over);
    root.classList.toggle('plain', !crest);
    root.classList.add('on');
    this.draw();
  }

  /** What it is covering is about to open a menu: above everything from here. */
  raise(): void {
    this.root?.classList.add('over');
  }

  /**
   * The shot behind it has just changed: a menu it opened is there, whole, as the band clears it (no fade of its own
   * under it, nor one starting over as the band goes).
   */
  settle(): void {
    if (!this.host || !this.root?.classList.contains('over')) return;
    for (const el of this.host.querySelectorAll<HTMLElement>(':scope > .screen')) el.style.animation = 'none';
  }

  /** Once a frame. True on the one frame the shot behind it is to change. */
  update(dt: number): boolean {
    if (this.state === 'off' || dt <= 0) return false;
    this.t += Math.min(dt, 0.1);
    let swap = false;
    if (this.state === 'in' && this.t >= WIPE_IN_S) {
      this.state = 'hold';
      this.t = 0;
    } else if (this.state === 'hold') {
      // (One whole frame drawn covered comes first, on the layer and on the canvas both: the change is never seen.)
      if (this.t > 0 && !this.swapped) {
        this.swapped = swap = true;
        this.t = 0;
      } else if (this.t >= (this.wait ? WIPE_HOLD_MAX_S : WIPE_HOLD_S)) {
        this.state = 'out';
        this.t = 0;
      }
    } else if (this.state === 'out' && this.t >= WIPE_OUT_S) this.end();
    if (this.state !== 'hold') this.swapped = false;
    this.draw();
    return swap;
  }

  private swapped = false;

  /** Off at once (the match is over, or put away). */
  end(): void {
    this.state = 'off';
    this.t = 0;
    this.wait = this.swapped = false;
    this.root?.classList.remove('on');
  }

  private draw(): void {
    if (!this.band || !this.badge) return;
    // It comes on fast, all but stops as it covers, and leaves the way it was going.
    let x = 0;
    if (this.state === 'in') {
      const u = 1 - Math.min(1, this.t / WIPE_IN_S);
      x = -(u ** 1.5);
    } else if (this.state === 'out') x = Math.min(1, this.t / WIPE_OUT_S) ** 1.5;
    this.band.style.transform = `translate3d(${(x * 100 * this.dir).toFixed(2)}%,0,0)`;
    if (!this.crest) return;
    // The badge lags the band and lands in the middle, a size up, as it covers.
    const k = this.state === 'hold' ? 1 : 1 - Math.abs(x);
    this.badge.style.transform = `translate3d(${(x * 46 * this.dir).toFixed(2)}vw,0,0) scale(${(0.7 + 0.3 * k + (this.state === 'out' ? 0.18 * x : 0)).toFixed(3)})`;
  }

  dispose(): void {
    this.end();
    this.root?.remove();
  }
}
