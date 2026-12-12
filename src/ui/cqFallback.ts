/**
 * Container query units on browsers without them (iOS 15 Safari, Chrome before 105, older Android web views).
 *
 * A few layouts size themselves from their own box with `cqw` / `cqh`: the SQUAD and in-match TACTICS pitch
 * (`.sq-body`), the kit and crest previews (`.ck-art`) and the STADIUM views (`.sd-body`). On a browser without
 * container queries a custom property built from those units is invalid at computed-value time, so `width:
 * var(--pw)` fell back to auto and the pitch, whose shirts are all absolutely placed, collapsed to nothing: only the
 * bench and reserves showed (a player's report, 19 November 2026: "it won't show the team, it just shows bench and
 * reserves, but it shows on another device").
 *
 * There, this watches those boxes and writes one percent of each one's content box as `--qw` and `--qh` (px). The
 * CSS under `@supports not (height: 1cqh)` reads `calc(100 * var(--qh))` where the real rule reads `100cqh`, so the
 * layout comes out the same. Browsers with container queries return at once and nothing changes.
 */

/** The boxes whose children are sized in container units. */
export const CQ_BOXES = '.sq-body, .ck-art, .sd-body';

/** The values written for a content box (one percent of each side, as `cqw` / `cqh` would be). */
export function cqVars(width: number, height: number): { qw: string; qh: string } {
  const pct = (v: number) => `${Math.max(0, Math.round(v * 100) / 10000)}px`;
  return { qw: pct(width), qh: pct(height) };
}

/** True when the browser has no container query units (the fallback is needed). */
export function needsCqFallback(): boolean {
  if (typeof window === 'undefined' || typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return false;
  return !CSS.supports('height', '1cqh');
}

/**
 * Keep `--qw` / `--qh` up to date on every container-unit box under `root`, now and as screens open. Returns the
 * cleanup. A no-op where container queries work, or where ResizeObserver is missing too (nothing to measure with).
 */
export function installCqFallback(root: HTMLElement): () => void {
  if (!needsCqFallback() || typeof ResizeObserver === 'undefined' || typeof MutationObserver === 'undefined') return () => {};
  const watched = new WeakSet<Element>();
  const ro = new ResizeObserver((entries) => {
    for (const e of entries) {
      const el = e.target as HTMLElement;
      // (A closed screen's box is gone: stop holding it.)
      if (!el.isConnected) {
        ro.unobserve(el);
        watched.delete(el);
        continue;
      }
      const v = cqVars(e.contentRect.width, e.contentRect.height);
      el.style.setProperty('--qw', v.qw);
      el.style.setProperty('--qh', v.qh);
    }
  });
  const watch = (node: Element) => {
    const found: Element[] = node.matches(CQ_BOXES) ? [node] : [];
    node.querySelectorAll(CQ_BOXES).forEach((el) => found.push(el));
    for (const el of found) {
      if (watched.has(el)) continue;
      watched.add(el);
      ro.observe(el);
    }
  };
  watch(root);
  const mo = new MutationObserver((records) => {
    for (const r of records) r.addedNodes.forEach((n) => n instanceof Element && watch(n));
  });
  mo.observe(root, { childList: true, subtree: true });
  return () => {
    mo.disconnect();
    ro.disconnect();
  };
}
