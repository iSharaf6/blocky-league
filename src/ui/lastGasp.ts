import { LAST_GASP_TITLE, type LastGaspKind } from '../game/lastGasp';
import './lastGasp.css';

/** A screen rectangle (CSS px). */
interface Box {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Clear space kept round the banner (px), and the lowest its bottom may reach (share of the height: the ball, the scorer). */
const GAP = 6;
const LOW = 0.46;
/** Font steps tried, biggest first, until a clear spot is found. */
const SCALES = [1, 0.86, 0.74, 0.62] as const;

/**
 * LAST GASP! on screen (game/lastGasp.ts has the rules; game/matchSession.ts calls it):
 *
 * - The banner: a solid ink slab with LAST GASP! (or LATE EQUALISER!) slammed onto it, in gold for the player's goal
 *   and in cream on red for the other side's. It is placed in the top half of the picture where no other HUD piece is
 *   (the score bug and the GOAL! plate under it, the pause and camera buttons, a corner picture, the ticker), centred
 *   if it can be, a size smaller if it must, and looked at again while it is up in case the plate grows under it.
 * - The TENSION pulse: the clock chip itself breathes red in the final minute while it's within a goal (no size
 *   change, so it never reaches over the play, the player or the ball).
 */
export class LastGaspUi {
  private readonly el: HTMLDivElement;
  private readonly title: HTMLElement;
  private t = 0;
  private placeT = 0;
  private tense = false;

  constructor(private readonly root: HTMLElement, private readonly reduce: boolean) {
    this.el = document.createElement('div');
    this.el.className = 'lg-banner';
    this.el.setAttribute('role', 'status');
    this.el.setAttribute('aria-live', 'assertive');
    this.el.innerHTML = '<b class="lg-title"></b>';
    this.title = this.el.querySelector('.lg-title')!;
    root.appendChild(this.el);
  }

  get showing(): boolean {
    return this.t > 0;
  }

  /** Seconds it has been up (real time). */
  get age(): number {
    return this.t > 0 ? this.upFor - this.t : 0;
  }
  private upFor = 0;

  /** The goal went in: up for `seconds`, in the scorers' colours (`ours`: the player's side, or nobody's). */
  show(kind: LastGaspKind, ours: boolean, seconds: number): void {
    this.title.textContent = LAST_GASP_TITLE[kind];
    this.el.className = `lg-banner on ${ours ? 'ours' : 'theirs'}${this.reduce ? ' still' : ''}`;
    this.t = this.upFor = seconds;
    this.place();
    this.placeT = 0.25;
  }

  hide(): void {
    if (this.t <= 0 && !this.el.classList.contains('on')) return;
    this.t = 0;
    this.el.classList.remove('on');
  }

  /** Every frame (real time; 0 while paused): the banner's timer and its spot, and the clock chip's pulse. */
  frame(dt: number, tense: boolean): void {
    if (this.t > 0) {
      this.t -= dt;
      if (this.t <= 0) this.hide();
      else if ((this.placeT -= dt) <= 0) {
        // (The GOAL! plate's callouts pop in under it after the goal: step aside if one now reaches the banner.)
        this.placeT = 0.25;
        if (this.blocked()) this.place();
      }
    }
    if (tense !== this.tense) {
      this.tense = tense;
      const clock = this.root.querySelector<HTMLElement>('.scorebug .sb-clock');
      clock?.classList.toggle('lg-tense', tense);
      clock?.classList.toggle('lg-still', tense && this.reduce);
    }
  }

  /** Everything else on the HUD that the banner must keep clear of (visible, and not a full-screen layer). */
  private obstacles(): Box[] {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const out: Box[] = [];
    // What is actually drawn counts: a piece that paints (a plate, a chip, words) is kept clear of whole; an empty
    // holder (the quick sub's slot with its card away, a full-screen layer) only by what shows inside it.
    const add = (e: Element, depth: number): void => {
      if (!visible(e)) return;
      const r = e.getBoundingClientRect();
      const sized = r.width > 1 && r.height > 1;
      if (sized && (r.right <= 0 || r.bottom <= 0 || r.left >= W || r.top >= H)) return;
      if (sized && r.width * r.height <= W * H * 0.4 && (depth >= 4 || paints(e))) {
        out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
        return;
      }
      if (depth < 6) for (const c of Array.from(e.children)) add(c, depth + 1);
    };
    for (const c of Array.from(this.root.children)) if (c !== this.el) add(c, 0);
    // The ticker's row is kept clear even while it is away: a goal's line comes in a beat after the goal.
    const cm = this.root.querySelector('.hud-cm');
    if (cm?.textContent?.trim()) {
      const r = cm.getBoundingClientRect();
      if (r.width > 1 && r.height > 1) out.push({ l: r.left, t: r.top, r: r.right, b: r.bottom });
    }
    return out;
  }

  /** The banner's laid-out box (not its slam-in scale). */
  private box(): Box {
    const rr = this.root.getBoundingClientRect();
    const l = rr.left + this.el.offsetLeft;
    const t = rr.top + this.el.offsetTop;
    return { l, t, r: l + this.el.offsetWidth, b: t + this.el.offsetHeight };
  }

  private blocked(): boolean {
    const me = this.box();
    return this.obstacles().some((o) => hits(me, o));
  }

  /**
   * The clear spot nearest the top centre (a step off centre costs half a step down), at the biggest size that has
   * one; none at all (a tiny screen full of HUD): the banner stays down rather than cover anything.
   */
  private place(): void {
    const el = this.el;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const obs = this.obstacles();
    const top0 = Math.max(8, safeTop());
    for (const k of SCALES) {
      el.style.setProperty('--lg-k', String(k));
      el.classList.remove('nowhere');
      const w = el.offsetWidth;
      const h = el.offsetHeight;
      if (!(w > 0 && h > 0) || w > W - 16) continue;
      const cx = (W - w) / 2;
      let best: { x: number; y: number; cost: number } | null = null;
      for (let y = top0; y + h <= H * LOW; y += 4) {
        for (let dx = 0; dx <= cx - 8; dx += 8) {
          for (const x of dx ? [cx - dx, cx + dx] : [cx]) {
            const cost = y + dx * 0.5;
            if (best && cost >= best.cost) continue;
            const me = { l: x, t: y, r: x + w, b: y + h };
            if (!obs.some((o) => hits(me, o))) best = { x, y, cost };
          }
        }
      }
      if (best) {
        // (Placed in the HUD's own box, which the screen rectangles are measured from.)
        const rr = this.root.getBoundingClientRect();
        el.style.left = `${Math.round(best.x - rr.left)}px`;
        el.style.top = `${Math.round(best.y - rr.top)}px`;
        el.classList.remove('nowhere');
        return;
      }
    }
    el.classList.add('nowhere');
  }

  dispose(): void {
    this.root.querySelector('.scorebug .sb-clock')?.classList.remove('lg-tense', 'lg-still');
    this.el.remove();
  }
}

function hits(a: Box, o: Box): boolean {
  return a.l < o.r + GAP && a.r > o.l - GAP && a.t < o.b + GAP && a.b > o.t - GAP;
}

function visible(e: Element): boolean {
  const cs = getComputedStyle(e);
  // (Something switched on and still fading in counts already.)
  return cs.display !== 'none' && cs.visibility !== 'hidden' && (Number(cs.opacity) >= 0.2 || e.classList.contains('on'));
}

/** It draws something itself: a fill, a border, a picture, or words of its own. */
function paints(e: Element): boolean {
  const tag = e.tagName.toLowerCase();
  if (tag === 'img' || tag === 'svg' || tag === 'canvas') return true;
  const cs = getComputedStyle(e);
  if (cs.backgroundImage !== 'none' || parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0) return true;
  const bg = cs.backgroundColor;
  if (bg && bg !== 'transparent' && !/rgba\([^)]*,\s*0\)$/.test(bg)) return true;
  for (const n of Array.from(e.childNodes)) if (n.nodeType === 3 && n.textContent?.trim()) return true;
  return false;
}

function safeTop(): number {
  const v = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--sa-top'));
  return Number.isFinite(v) ? v : 0;
}
