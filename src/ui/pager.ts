/**
 * PAGES instead of long scrolling (docs/UX.md section 11). Any list becomes a row of screens you flick through: as many
 * tiles as fit are on screen whole, the rest are one swipe, arrow or dot away, and nothing is ever cut in half.
 *
 *   <div class="pgr" data-key="shop:kits" style="--pg-w:104px;--pg-h:120px"> ...items... </div>
 *
 * - `--pg-w` and `--pg-h` are the smallest a tile may be, in layout px; the box is filled with as many as fit and they
 *   share out what is left, so a page is always full. (`--pg-gap`, 8px unless said. `--pg-cols` / `--pg-rows` fix a number.)
 * - An item may ask for more room: `data-pg-w="2"` columns ("all" for the whole row), `data-pg-h="2"` rows.
 * - `data-pg-sec="NEW SETS"` names the part of the list an item belongs to: a new name starts a new page, and the bar
 *   under the pages says it. An item with `data-pg-new` starts a page too.
 * - The page is remembered by `data-key` while the game is open. A key seen for the first time opens on `.sel` or
 *   `[data-pg-here]`, wherever that is.
 * - Found by itself: put the markup in #ui and it is a pager before the next frame. No call needed, on any re-render.
 * - Swipe or drag (mouse too), the wheel, the arrows, a tap on a dot, an arrow key or a D-pad off the edge of a page
 *   (stepInPages), a controller's shoulders, or focus moving to a tile on another page. The bar takes a strip under the tiles only when there is more than one page.
 */
import { sfx } from '../audio/sfx';
import { layoutScale } from './fitBox';
import './pager.css';

export interface PageItem { w?: number; h?: number; sec?: string | null; fresh?: boolean }
export interface PageSpot { page: number; row: number; col: number; w: number; h: number }

/** Where each item goes: rows filled left to right, a page at a time, order kept. Every item gets a place. */
export function pageSpots(items: readonly PageItem[], cols: number, rows: number): PageSpot[] {
  const C = Math.max(1, Math.floor(cols));
  const R = Math.max(1, Math.floor(rows));
  const out: PageSpot[] = [];
  let page = 0;
  let used = new Uint8Array(C * R);
  let empty = true;
  let from = 0;
  let sec: string | null | undefined;
  const next = (): void => {
    page++;
    used = new Uint8Array(C * R);
    empty = true;
    from = 0;
  };
  items.forEach((it, n) => {
    const w = Math.min(C, Math.max(1, it.w ?? 1));
    const h = Math.min(R, Math.max(1, it.h ?? 1));
    if (!empty && (it.fresh || (n > 0 && (it.sec ?? null) !== (sec ?? null)))) next();
    sec = it.sec;
    for (let tries = 0; tries < 2; tries++) {
      // (Never back before the last one placed: what comes later in the list is later on the page.)
      for (let at = from; at < C * R; at++) {
        const row = Math.floor(at / C);
        const col = at % C;
        if (col + w > C || row + h > R) continue;
        let free = true;
        for (let y = 0; y < h && free; y++) for (let x = 0; x < w; x++) if (used[(row + y) * C + col + x]) { free = false; break; }
        if (!free) continue;
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) used[(row + y) * C + col + x] = 1;
        out.push({ page, row, col, w, h });
        empty = false;
        from = at;
        return;
      }
      next();
    }
  });
  return out;
}

/** How many of at least `min` px, `gap` apart, fit in `room` (one at the least). */
export const howMany = (room: number, min: number, gap: number): number => Math.max(1, Math.floor((room + gap + 0.5) / (Math.max(1, min) + gap)));

/** Up to this many pages show as dots; more show as a number. */
const DOTS_MAX = 7;
const BAR_H = 30;
const SLOP = 7;
/** A flick this fast (px a ms) turns the page however short it was; else past this share of the width. */
const FLICK = 0.35;
const TURN_AT = 0.22;

interface Pager {
  box: HTMLElement;
  track: HTMLDivElement;
  bar: HTMLDivElement;
  items: HTMLElement[];
  page: number;
  pages: number;
  /** The first page of each named part, in order. */
  secs: { name: string; page: number }[];
  step: number;
  key: string;
  sized: string;
}

const at = new Map<string, number>();
const live = new Map<HTMLElement, Pager>();

const num = (cs: CSSStyleDeclaration, name: string, or: number): number => {
  const v = parseFloat(cs.getPropertyValue(name));
  return Number.isFinite(v) ? v : or;
};

function mount(box: HTMLElement): void {
  const items = [...box.children] as HTMLElement[];
  const track = document.createElement('div');
  track.className = 'pgr-track';
  track.append(...items);
  const bar = document.createElement('div');
  bar.className = 'pgr-bar no-dragscroll';
  box.append(track, bar);
  const key = box.dataset.key ?? '';
  const p: Pager = { box, track, bar, items, page: 0, pages: 1, secs: [], step: 0, key, sized: '' };
  live.set(box, p);
  sizes?.observe(box);
  layout(p, true);
}

function layout(p: Pager, first = false): void {
  const cs = getComputedStyle(p.box);
  const W = p.box.clientWidth - parseFloat(cs.paddingLeft || '0') - parseFloat(cs.paddingRight || '0');
  const H = p.box.clientHeight - parseFloat(cs.paddingTop || '0') - parseFloat(cs.paddingBottom || '0');
  if (W < 20 || H < 20) return;
  const gap = num(cs, '--pg-gap', 8);
  const minW = num(cs, '--pg-w', 100);
  const minH = num(cs, '--pg-h', 100);
  const cols = num(cs, '--pg-cols', 0) || howMany(W, minW, gap);
  const want = p.items.map((el): PageItem => ({
    w: el.dataset.pgW === 'all' ? cols : Number(el.dataset.pgW) || 1, h: Number(el.dataset.pgH) || 1,
    sec: el.dataset.pgSec ?? null, fresh: el.dataset.pgNew !== undefined,
  }));
  const fit = (room: number): { rows: number; spots: PageSpot[]; pages: number } => {
    const rows = num(cs, '--pg-rows', 0) || howMany(room, minH, gap);
    const spots = pageSpots(want, cols, rows);
    return { rows, spots, pages: spots.length ? spots[spots.length - 1].page + 1 : 1 };
  };
  let f = fit(H);
  const many = f.pages > 1;
  if (many) f = fit(H - BAR_H);
  const room = many ? H - BAR_H : H;
  const cw = (W - gap * (cols - 1)) / cols;
  const ch = (room - gap * (f.rows - 1)) / f.rows;
  p.pages = f.pages;
  p.step = W + gap;
  p.track.style.cssText = `height:${room}px;grid-template-rows:repeat(${f.rows},${ch}px);grid-template-columns:repeat(${cols * f.pages},${cw}px);gap:${gap}px`;
  p.secs = [];
  p.items.forEach((el, i) => {
    const s = f.spots[i];
    el.style.gridColumn = `${s.page * cols + s.col + 1} / span ${s.w}`;
    el.style.gridRow = `${s.row + 1} / span ${s.h}`;
    el.dataset.pgAt = String(s.page);
    const name = want[i].sec;
    if (name && p.secs[p.secs.length - 1]?.name !== name) p.secs.push({ name, page: s.page });
  });
  if (first) {
    const here = p.items.find((el) => el.matches('[data-pg-here]')) ?? p.items.find((el) => el.matches('.sel'));
    p.page = at.get(p.key) ?? Number(here?.dataset.pgAt ?? 0);
  }
  p.box.classList.toggle('many', many);
  go(p, p.page, false);
  p.sized = `${Math.round(W)}x${Math.round(H)}`;
}

function go(p: Pager, page: number, glide = true): void {
  p.page = Math.max(0, Math.min(p.pages - 1, page));
  if (p.key) at.set(p.key, p.page);
  p.track.classList.toggle('glide', glide);
  p.track.style.transform = `translate3d(${-p.page * p.step}px,0,0)`;
  // (What is on another page is out of a controller's and a screen reader's way, not just out of sight.)
  for (const el of p.items) el.classList.toggle('pg-off', Number(el.dataset.pgAt) !== p.page);
  drawBar(p);
}

function drawBar(p: Pager): void {
  if (p.pages < 2) {
    p.bar.textContent = '';
    return;
  }
  let sec = '';
  for (const s of p.secs) if (s.page <= p.page) sec = s.name;
  const mid = p.pages <= DOTS_MAX
    ? Array.from({ length: p.pages }, (_, i) => `<button class="pgr-dot ${i === p.page ? 'on' : ''}" data-pg-go="${i}" tabindex="-1" aria-label="Page ${i + 1} of ${p.pages}"></button>`).join('')
    : `<b class="pgr-num">${p.page + 1} OF ${p.pages}</b>`;
  const html = `<button class="pgr-arrow prev" data-pg-go="${p.page - 1}" ${p.page ? '' : 'disabled'} aria-label="Previous page"></button>
    ${p.secs.length > 1 && sec ? `<span class="pgr-sec"></span>` : ''}<span class="pgr-mid">${mid}</span>
    <button class="pgr-arrow next" data-pg-go="${p.page + 1}" ${p.page < p.pages - 1 ? '' : 'disabled'} aria-label="Next page"></button>`;
  const held = p.bar.contains(document.activeElement) ? (document.activeElement as HTMLElement).className : '';
  p.bar.innerHTML = html;
  const s = p.bar.querySelector('.pgr-sec');
  if (s) s.textContent = sec;
  // (A controller resting on an arrow stays on it as the pages go by.)
  if (held) p.bar.querySelector<HTMLElement>(held.includes('prev') ? '.prev:not(:disabled), .next' : '.next:not(:disabled), .prev')?.focus({ preventScroll: true });
}

const pagerOf = (el: Element | null | undefined): Pager | undefined => {
  const box = el?.closest<HTMLElement>('.pgr');
  if (!box) return undefined;
  // (A list drawn this very moment, before the observer has seen it: a screen that redraws and then shows its pick.)
  if (!live.has(box) && box.isConnected && !box.querySelector(':scope > .pgr-track')) mount(box);
  return live.get(box);
};

/** Turn to the page `el` is on. False when it isn't in a pager. */
export function showInPages(el: Element | null | undefined, glide = true): boolean {
  const p = pagerOf(el);
  const item = p?.items.find((x) => x === el || x.contains(el!));
  if (!p || !item) return false;
  const to = Number(item.dataset.pgAt);
  if (to !== p.page) go(p, to, glide);
  return true;
}

/** The pager under `root` with this key: turn it to `page`. */
export function turnTo(key: string, page: number): void {
  at.set(key, page);
  for (const p of live.values()) if (p.key === key) go(p, page);
}

/** Forget where a list was (its contents changed: a new filter, a new squad). */
export function forgetPage(key: string): void {
  at.delete(key);
}

/** One page on (1) or back (-1) in the pager on screen that holds `el`, else the biggest one: a controller's shoulder buttons. */
export function flipPage(dir: 1 | -1, el?: Element | null): boolean {
  const p = pagerOf(el) ?? [...live.values()].filter((x) => x.box.isConnected && x.pages > 1 && x.box.offsetParent).sort((a, b) => b.box.clientWidth * b.box.clientHeight - a.box.clientWidth * a.box.clientHeight)[0];
  if (!p || p.pages < 2 || p.page + dir < 0 || p.page + dir >= p.pages) return false;
  go(p, p.page + dir);
  return true;
}

type Way = 'left' | 'right' | 'up' | 'down';
const PRESS = 'button:not([disabled]), [role="button"], a[href]';
/** What can be pressed on the page in sight. */
const onPage = (p: Pager): HTMLElement[] =>
  p.items.filter((x) => Number(x.dataset.pgAt) === p.page).flatMap((x) => (x.matches(PRESS) ? [x] : [...x.querySelectorAll<HTMLElement>(PRESS)]));

/**
 * One step from `el`, a button on a page, the way an arrow key or a D-pad points: the next button on the page, or, off
 * its left or right edge, the page turns and the nearest one on the new page takes over. null: nothing that way (the
 * first or last page, the top or bottom row), so the caller goes on to whatever is beside the list.
 */
export function stepInPages(el: Element | null | undefined, way: Way): HTMLElement | null {
  const p = pagerOf(el);
  if (!p || !el || el.closest('.pgr-bar')) return null;
  const mid = (x: Element): { x: number; y: number; h: number } => {
    const r = x.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height };
  };
  const from = mid(el);
  const flat = way === 'left' || way === 'right';
  const sign = way === 'right' || way === 'down' ? 1 : -1;
  let best: HTMLElement | null = null;
  let score = Infinity;
  for (const x of onPage(p)) {
    if (x === el) continue;
    const c = mid(x);
    const along = (flat ? c.x - from.x : c.y - from.y) * sign;
    const across = Math.abs(flat ? c.y - from.y : c.x - from.x);
    // (Left and right keep to the row: the end of a row is the page's edge.)
    if (along <= 2 || (flat && across > (from.h + c.h) / 4)) continue;
    if (along + across * 2 < score) [best, score] = [x, along + across * 2];
  }
  if (best || !flat || p.page + sign < 0 || p.page + sign >= p.pages) return best;
  go(p, p.page + sign);
  // (The new page's near edge, on the row he was on. Its places are told apart while it is still gliding in.)
  for (const x of onPage(p)) {
    const c = mid(x);
    const s = Math.abs(c.y - from.y) * 4 + c.x * sign;
    if (!best || s < score) [best, score] = [x, s];
  }
  return best;
}

let sizes: ResizeObserver | null = null;

/** Once, on #ui: finds every pager as it appears and works it. */
export function installPagers(ui: HTMLElement): () => void {
  // (No page to watch: the tests' stand-in for one.)
  if (typeof MutationObserver === 'undefined') return () => {};
  sizes = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver((es) => {
    for (const e of es) {
      const p = live.get(e.target as HTMLElement);
      if (p) layout(p, !p.sized);
    }
  });
  const find = (): void => {
    for (const [box] of live) if (!box.isConnected) { live.delete(box); sizes?.unobserve(box); }
    ui.querySelectorAll<HTMLElement>('.pgr').forEach((box) => { if (!live.has(box)) mount(box); });
  };
  const seen = new MutationObserver((ms) => {
    if (ms.some((m) => m.addedNodes.length || m.removedNodes.length)) find();
  });
  seen.observe(ui, { childList: true, subtree: true });
  find();

  let st: { p: Pager; id: number; x0: number; y0: number; k: number; dx: number; on: boolean; t: number; vx: number; px: number } | null = null;
  let swallow = 0;
  const down = (e: PointerEvent): void => {
    if (st || !e.isPrimary || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const t = e.target as Element;
    if (t.closest('[data-drag], input, textarea, select, .pgr-bar')) return;
    const p = pagerOf(t);
    if (!p || p.pages < 2) return;
    st = { p, id: e.pointerId, x0: e.clientX, y0: e.clientY, k: layoutScale(p.box) || 1, dx: 0, on: false, t: e.timeStamp, vx: 0, px: e.clientX };
  };
  const move = (e: PointerEvent): void => {
    if (!st || e.pointerId !== st.id) return;
    const dx = e.clientX - st.x0;
    if (!st.on) {
      if (Math.abs(e.clientY - st.y0) > SLOP && Math.abs(e.clientY - st.y0) > Math.abs(dx)) { st = null; return; }
      if (Math.abs(dx) < SLOP) return;
      st.on = true;
      st.p.track.classList.remove('glide');
    }
    const dt = e.timeStamp - st.t;
    if (dt > 0) st.vx = st.vx * 0.4 + ((e.clientX - st.px) / dt) * 0.6;
    st.t = e.timeStamp;
    st.px = e.clientX;
    const p = st.p;
    const end = (p.page === 0 && dx > 0) || (p.page === p.pages - 1 && dx < 0);
    st.dx = (dx / st.k) * (end ? 0.25 : 1);
    p.track.style.transform = `translate3d(${-p.page * p.step + st.dx}px,0,0)`;
    e.preventDefault();
  };
  const up = (e: PointerEvent): void => {
    if (!st || e.pointerId !== st.id) return;
    const { p, on, dx, vx } = st;
    st = null;
    if (!on) return;
    swallow = performance.now() + 350;
    const still = e.type === 'pointercancel';
    const turn = still ? 0 : Math.abs(vx) > FLICK && Math.sign(vx) === Math.sign(dx) ? -Math.sign(dx) : Math.abs(dx) > p.step * TURN_AT ? -Math.sign(dx) : 0;
    const was = p.page;
    go(p, p.page + turn);
    if (p.page !== was) sfx.click();
  };
  const click = (e: MouseEvent): void => {
    if (performance.now() < swallow) {
      swallow = 0;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    const b = (e.target as Element).closest<HTMLButtonElement>('[data-pg-go]');
    const p = pagerOf(b);
    if (!b || !p || b.disabled) return;
    e.stopPropagation();
    const was = p.page;
    go(p, Number(b.dataset.pgGo));
    if (p.page !== was) sfx.click();
  };
  let wheelAt = 0;
  const wheel = (e: WheelEvent): void => {
    const p = pagerOf(e.target as Element);
    const d = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (!p || p.pages < 2 || Math.abs(d) < 8) return;
    e.preventDefault();
    if (e.timeStamp - wheelAt < 260) return;
    wheelAt = e.timeStamp;
    go(p, p.page + Math.sign(d));
  };
  // PAGE UP and PAGE DOWN on a keyboard (never while typing; core/input.ts holds every loose key, so held is not taken).
  const key = (e: KeyboardEvent): void => {
    if ((e.key !== 'PageDown' && e.key !== 'PageUp') || (e.target as Element).matches?.('input, textarea, select')) return;
    if (!flipPage(e.key === 'PageDown' ? 1 : -1, document.activeElement)) return;
    e.preventDefault();
    sfx.click();
  };
  // The arrow keys walk the tiles and turn the page at its edge. From nothing focused, they start at the picked tile.
  const WAYS: { readonly [k: string]: Way | undefined } = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' };
  const arrows = (e: KeyboardEvent): void => {
    const way = WAYS[e.key];
    if (!way || e.ctrlKey || e.metaKey || e.altKey) return;
    const loose = e.currentTarget === window;
    // (Inside #ui a screen with arrows of its own has already said so; loose keys are held by core/input.ts either way.)
    if (loose ? e.target !== document.body : e.defaultPrevented || (e.target as Element).matches('input, textarea, select')) return;
    const p = loose ? [...live.values()].filter((x) => x.box.isConnected && x.box.offsetParent).pop() : pagerOf(e.target as Element);
    if (!p || ui.inert) return;
    const to = loose ? onPage(p).find((x) => x.matches('.sel, .on')) ?? onPage(p)[0] : stepInPages(e.target as Element, way);
    if (!to) return;
    e.preventDefault();
    to.focus({ preventScroll: true });
  };
  const focus = (e: FocusEvent): void => {
    if (!(e.target as Element).closest?.('.pgr-bar')) showInPages(e.target as Element);
  };
  ui.addEventListener('pointerdown', down);
  window.addEventListener('pointermove', move, { passive: false });
  window.addEventListener('pointerup', up);
  window.addEventListener('pointercancel', up);
  ui.addEventListener('click', click, true);
  ui.addEventListener('wheel', wheel, { passive: false });
  // (An engine without `overflow: clip` scrolls the box to a focused tile: its place is the pages', never a scroll.)
  const still = (e: Event): void => {
    const box = e.target as HTMLElement;
    if (live.has(box)) box.scrollLeft = box.scrollTop = 0;
  };
  ui.addEventListener('scroll', still, true);
  ui.addEventListener('focusin', focus);
  window.addEventListener('keydown', key);
  ui.addEventListener('keydown', arrows);
  window.addEventListener('keydown', arrows);
  return () => {
    seen.disconnect();
    sizes?.disconnect();
    live.clear();
    ui.removeEventListener('pointerdown', down);
    window.removeEventListener('pointermove', move);
    window.removeEventListener('pointerup', up);
    window.removeEventListener('pointercancel', up);
    ui.removeEventListener('click', click, true);
    ui.removeEventListener('wheel', wheel);
    ui.removeEventListener('focusin', focus);
    ui.removeEventListener('scroll', still, true);
    window.removeEventListener('keydown', key);
    ui.removeEventListener('keydown', arrows);
    window.removeEventListener('keydown', arrows);
  };
}
