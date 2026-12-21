/**
 * The hold over the game while a portal's ad is asked for or is up (main.ts adShield; platform/ads.ts onBusy / onWait).
 *
 * A transparent layer over everything the game draws: its screens (all under #ui, z-index 2) and the pitch's canvas,
 * which takes taps of its own (game/matchSession.ts). #ui going inert is not enough by itself: older Safari has no
 * `inert`, and the canvas is outside #ui. It sits just above #ui and no higher, so an ad an SDK draws inside this
 * page stays above it and keeps its own buttons.
 *
 * While an interstitial is awaited with nothing on screen (before a kick-off the menus are closed) the layer says
 * ONE MOMENT, but only once the wait has lasted AD_WAIT_LINE_MS: an ad that comes at once never flashes it. With the
 * line the whole frame goes dark (WAIT_DARK, the same shade as the scrim under a menu over a match: menus.css), edge
 * to edge, so the game is plainly on hold (CrazyGames' review: "make the whole screen dark").
 */

/** A wait shorter than this (ms) shows nothing. */
export const AD_WAIT_LINE_MS = 600;
/** The layer's shade while ONE MOMENT is up. */
export const WAIT_DARK = 'rgba(12, 12, 16, 0.68)';

const LAYER_CSS = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:3;display:flex;align-items:center;justify-content:center;'
  + 'background:transparent;transition:background-color 0.2s ease-out;pointer-events:auto;touch-action:none;cursor:default;';
const LINE_CSS = 'padding:9px 16px;font:400 16px/1 var(--round, sans-serif);letter-spacing:1px;white-space:nowrap;'
  + 'color:#fbfbf4;background:rgba(38,38,46,0.86);pointer-events:none;';
/** Everything a pointer can do to what lies under the layer. */
const HELD = ['pointerdown', 'pointerup', 'pointermove', 'mousedown', 'mouseup', 'click', 'dblclick', 'touchstart', 'touchmove', 'touchend', 'contextmenu', 'wheel'];

let layer: HTMLElement | null = null;
let line: HTMLElement | null = null;
let timer: ReturnType<typeof setTimeout> | undefined;

const hold = (e: Event): void => {
  e.stopPropagation();
  if (e.cancelable) e.preventDefault();
};

/** Put the layer up (true) or take it down (false: the line and its timer go with it, whatever state they were in). */
export function adHold(on: boolean): void {
  if (!on) {
    adWait(false);
    const el = layer;
    layer = null;
    try {
      el?.remove();
    } catch {
      /* already gone */
    }
    return;
  }
  if (layer) return;
  const el = document.createElement('div');
  el.className = 'ad-hold';
  el.style.cssText = LAYER_CSS;
  for (const t of HELD) el.addEventListener(t, hold, { passive: false });
  document.body.appendChild(el);
  layer = el;
}

/** An interstitial is awaited (true): ONE MOMENT after AD_WAIT_LINE_MS, if the layer is still up. false takes it away. */
export function adWait(on: boolean): void {
  clearTimeout(timer);
  timer = undefined;
  if (!on) {
    const el = line;
    line = null;
    if (layer) layer.style.backgroundColor = 'transparent';
    try {
      el?.remove();
    } catch {
      /* already gone */
    }
    return;
  }
  if (line) return;
  timer = setTimeout(() => {
    timer = undefined;
    if (!layer || line) return;
    const el = document.createElement('div');
    el.className = 'ad-hold-line';
    el.setAttribute('role', 'status');
    el.textContent = 'ONE MOMENT';
    el.style.cssText = LINE_CSS;
    layer.style.backgroundColor = WAIT_DARK;
    layer.appendChild(el);
    line = el;
  }, AD_WAIT_LINE_MS);
}

/** Is the layer up, and is its line showing (tests, and main.ts never needs to ask)? */
export function adHoldState(): { up: boolean; line: boolean; pending: boolean } {
  return { up: !!layer, line: !!line, pending: timer !== undefined };
}

// ------------------------------------------------------------------ the apps' ad breaks

/** How long the card is up before the ad (ms): long enough to read, short enough not to be a second wait. */
export const SPONSOR_MS = 1000;
const SPONSOR_CSS = 'position:fixed;inset:0;z-index:4;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;'
  + 'background:#2230d6;color:#fbfbf4;opacity:0;transition:opacity 0.22s ease-out;touch-action:none;';
let sponsor: HTMLElement | null = null;

/**
 * An ad break in the iPhone / iPad and Android apps, said as television says it (the owner: "just say an ad or word from
 * our sponsors then transition into ad directly, make it like a second"): the card fades in over the match, is read,
 * and the ad opens over it. It stays up behind the ad, so nothing of the game flashes between the two.
 */
export function sponsorUp(art = ''): Promise<void> {
  sponsorDown();
  const el = document.createElement('div');
  el.className = 'ad-sponsor';
  el.setAttribute('role', 'status');
  el.style.cssText = SPONSOR_CSS;
  el.innerHTML = `${art}<b style="font:700 22px/1.2 var(--px);letter-spacing:1px;text-align:center">A WORD FROM OUR SPONSORS</b>`
    + '<span style="font:400 16px/1 var(--round);opacity:.85">Back to the football in a moment</span>';
  for (const t of HELD) el.addEventListener(t, hold, { passive: false });
  document.body.appendChild(el);
  sponsor = el;
  void el.offsetWidth;
  el.style.opacity = '1';
  return new Promise((r) => setTimeout(r, SPONSOR_MS));
}

/** The break is over (or no ad came): the card fades away over the game. */
export function sponsorDown(): void {
  const el = sponsor;
  sponsor = null;
  if (!el) return;
  el.style.opacity = '0';
  el.style.pointerEvents = 'none';
  setTimeout(() => el.remove(), 260);
}
