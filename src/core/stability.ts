/**
 * Keeping the game alive (main.ts): one bad frame, a lost graphics context or an uncaught error must never freeze
 * Blocky League or cost the player his match.
 *
 * - ErrorLog: every error is logged, once per kind (where it happened and its message); repeats are counted, never
 *   dropped without a word.
 * - ErrorBudget: the frame loop skips a system that throws, for that frame only; this counts those errors, and once too
 *   many come too close together it says so once (main.ts saves, pauses and shows SOMETHING WENT WRONG).
 * - installGlobalErrorHandlers: window `error` and `unhandledrejection`, logged once per kind. (Nothing to keep alive
 *   there: an event handler that threw has already unwound, and the frame loop never sees it.)
 * - SaveWatch and saveBeforeAds: the save and the match are on disk before every ad (a portal's page, a webview the
 *   system may kill) and when the page is hidden, and an unchanged save is not written again for nothing.
 * - stabilityNotice and stabilityPanel: GRAPHICS RESTARTING, and the solid panels with RESUME and RELOAD.
 */

/** Frame errors inside FRAME_ERROR_WINDOW_MS that spend the budget: a system throwing every frame does in a fifth of a second, an odd one never. */
export const FRAME_ERROR_LIMIT = 12;
export const FRAME_ERROR_WINDOW_MS = 4000;
/** How long a lost graphics context is waited on before RELOAD is offered (ms). A restore that comes later still lands. */
export const CONTEXT_RESTORE_WAIT_MS = 6000;
/** Distinct kinds of error logged in a visit (outside dev): past this the rest are counted, not logged. */
export const ERROR_KINDS_MAX = 100;

/** One line for any thrown value (an Error, a string, a rejected promise's reason). */
export function messageOf(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === 'string') return err;
  try {
    return JSON.stringify(err) ?? String(err);
  } catch {
    return String(err);
  }
}

export type LogSink = (line: string, err: unknown) => void;

/** Logs each kind of error once (with its stack, through the sink); repeats are counted. */
export class ErrorLog {
  private readonly seen = new Map<string, number>();
  private full = false;
  /** Every error reported, logged or counted. */
  total = 0;

  constructor(
    private readonly sink: LogSink = (line, err) => console.error(line, err),
    /** Dev: every new kind is logged, however many there have been. */
    private readonly dev = false,
  ) {}

  /** Report `err`, thrown at `where`. true when it was logged (the first of its kind). */
  report(where: string, err: unknown): boolean {
    this.total++;
    const key = `${where} | ${messageOf(err)}`;
    const n = this.seen.get(key);
    if (n !== undefined) {
      this.seen.set(key, n + 1);
      return false;
    }
    if (!this.dev && this.seen.size >= ERROR_KINDS_MAX) {
      if (!this.full) {
        this.full = true;
        this.sink(`[stability] over ${ERROR_KINDS_MAX} kinds of error this visit: the rest are counted, not logged`, err);
      }
      return false;
    }
    this.seen.set(key, 1);
    this.sink(`[stability] ${where}`, err);
    return true;
  }

  /** How often each kind has come (dev: `__bl.stability.log.counts()`). */
  counts(): Record<string, number> {
    return Object.fromEntries(this.seen);
  }
}

/**
 * The frame loop's error budget: `record` each error as it is caught; it answers true once, the moment `limit` errors
 * have come inside `windowMs`, and stays spent (answering false) until `reset`.
 */
export class ErrorBudget {
  private readonly at: number[] = [];
  private spent = false;

  constructor(readonly limit = FRAME_ERROR_LIMIT, readonly windowMs = FRAME_ERROR_WINDOW_MS) {}

  record(now: number): boolean {
    if (this.spent) return false;
    this.at.push(now);
    while (this.at.length && now - this.at[0] > this.windowMs) this.at.shift();
    if (this.at.length < this.limit) return false;
    this.spent = true;
    return true;
  }

  get tripped(): boolean {
    return this.spent;
  }

  /** Errors inside the window as last measured. */
  get recent(): number {
    return this.at.length;
  }

  reset(): void {
    this.at.length = 0;
    this.spent = false;
  }
}

/** The save as last written, so a moment of risk writes it again only when something in it changed. */
export class SaveWatch {
  private last: string | null = null;

  constructor(private readonly print: () => string) {}

  /** The save was just written. */
  written(): void {
    this.last = this.print();
  }

  /** Has the save changed since it was last written (or never been written this visit)? */
  changed(): boolean {
    return this.last === null || this.print() !== this.last;
  }
}

/**
 * Every ad the methods named show is preceded by `save` (the ad object's own methods, replaced on that object, so
 * every caller anywhere goes through it). A save that throws is logged and the ad still goes ahead.
 */
export function saveBeforeAds<T extends object>(target: T, methods: readonly (keyof T & string)[], save: () => void, log?: ErrorLog): void {
  const host = target as unknown as Record<string, unknown>;
  for (const name of methods) {
    const show = host[name];
    if (typeof show !== 'function') continue;
    host[name] = (...args: unknown[]): unknown => {
      try {
        save();
      } catch (e) {
        log?.report(`save before ad ${name}`, e);
      }
      return (show as (...a: unknown[]) => unknown).apply(target, args);
    };
  }
}

/** Just what the handlers need of a window. */
export interface ErrorTarget {
  addEventListener(type: string, fn: (e: Event) => void): void;
  removeEventListener(type: string, fn: (e: Event) => void): void;
}

/** Log every uncaught error and unhandled rejection, once per kind. Returns the uninstall. */
export function installGlobalErrorHandlers(target: ErrorTarget, log: ErrorLog): () => void {
  const onError = (e: Event): void => {
    const ev = e as ErrorEvent;
    // (A cross-origin script's error, an ad SDK's say, comes with no error object: its message is all there is.)
    log.report(ev.filename ? `uncaught at ${ev.filename}:${ev.lineno}` : 'uncaught', ev.error ?? ev.message ?? 'unknown error');
  };
  const onRejection = (e: Event): void => {
    log.report('unhandled rejection', (e as PromiseRejectionEvent).reason);
  };
  target.addEventListener('error', onError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('error', onError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}

// ---------------------------------------------------------------------------------------------- what the player sees

/** Above the menus (#ui, 2) and the ad hold (3). Solid throughout: nothing of the frame shows through the words. */
const NOTICE_CSS = 'position:fixed;left:50%;top:max(10px, env(safe-area-inset-top));transform:translateX(-50%);z-index:5;'
  + 'padding:9px 16px 8px;font:400 16px/1 var(--round, sans-serif);letter-spacing:1px;white-space:nowrap;'
  + 'color:#fbfbf4;background:#26262e;border-top:3px solid #ffd23a;box-shadow:0 4px 0 #0e0e12;pointer-events:none;';
const SCRIM_CSS = 'position:fixed;top:0;left:0;right:0;bottom:0;z-index:5;display:flex;align-items:center;justify-content:center;'
  + 'background:rgba(12, 12, 16, 0.68);pointer-events:auto;touch-action:none;';
const PANEL_CSS = 'display:grid;gap:12px;justify-items:center;width:min(440px, calc(100vw - 32px));box-sizing:border-box;'
  + 'max-height:calc(100vh - 24px);padding:18px 20px 22px;background:#fbfbf4;border:4px solid #26262e;box-shadow:0 8px 0 #26262e;'
  + 'color:#26262e;text-align:center;';
const TITLE_CSS = 'font:400 clamp(20px, 3.4vw, 28px)/1.05 var(--round, sans-serif);letter-spacing:0.5px;';
const LINE_CSS = 'font:700 13px/1.2 var(--px, sans-serif);letter-spacing:1px;color:#3a3a46;';
const ROW_CSS = 'display:flex;gap:14px;justify-content:center;flex-wrap:wrap;margin-top:4px;';

let notice: HTMLElement | null = null;
let panel: HTMLElement | null = null;

/** The small notice at the top (GRAPHICS RESTARTING), or none (null). */
export function stabilityNotice(text: string | null): void {
  if (text === null) {
    notice?.remove();
    notice = null;
    return;
  }
  if (!notice) {
    notice = document.createElement('div');
    notice.className = 'stability-notice';
    notice.setAttribute('role', 'status');
    notice.style.cssText = NOTICE_CSS;
    document.body.appendChild(notice);
  }
  notice.textContent = text;
}

export interface PanelButton {
  label: string;
  /** The house button colour: go (green) or white. */
  kind: 'go' | 'white';
  act: () => void;
}

/** A solid panel over the game (SOMETHING WENT WRONG, GRAPHICS COULD NOT RESTART), or none (null). */
export function stabilityPanel(p: { title: string; line: string; buttons: PanelButton[] } | null): void {
  panel?.remove();
  panel = null;
  if (!p) return;
  const scrim = document.createElement('div');
  scrim.className = 'stability-panel';
  scrim.style.cssText = SCRIM_CSS;
  // (Nothing under it takes a tap: the pitch's own canvas listens for them.)
  for (const t of ['pointerdown', 'touchstart', 'mousedown', 'click']) scrim.addEventListener(t, (e) => e.stopPropagation());
  const box = document.createElement('div');
  box.style.cssText = PANEL_CSS;
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-label', p.title);
  const title = document.createElement('div');
  title.style.cssText = TITLE_CSS;
  title.textContent = p.title;
  const line = document.createElement('div');
  line.style.cssText = LINE_CSS;
  line.textContent = p.line;
  const row = document.createElement('div');
  row.style.cssText = ROW_CSS;
  for (const b of p.buttons) {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `btn btn-${b.kind}`;
    el.textContent = b.label;
    el.addEventListener('click', (e) => {
      e.stopPropagation();
      b.act();
    });
    row.appendChild(el);
  }
  box.append(title, line, row);
  scrim.appendChild(box);
  document.body.appendChild(scrim);
  panel = scrim;
  // (The keyboard's ENTER presses the first button.)
  (row.firstElementChild as HTMLElement | null)?.focus({ preventScroll: true });
}

/** Is a panel up (dev hooks and the frame loop)? */
export function stabilityPanelUp(): boolean {
  return panel !== null;
}
