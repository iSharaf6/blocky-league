import { afterEach, describe, expect, it } from 'vitest';
import { CQ_BOXES, cqVars, installCqFallback, needsCqFallback } from '../src/ui/cqFallback';

/**
 * A player on an older device (no container query units: iOS 15 Safari, Chrome before 105) saw only the bench on
 * SQUAD: the pitch's size was a custom property built from cqh, invalid there, so it collapsed to nothing. Every rule
 * sized in container units needs a fallback those browsers can use: an earlier plain declaration of the same property
 * in the same rule, or a declaration under `@supports not (height: 1cqh)` (fed by src/ui/cqFallback.ts).
 */

// (Node's fs the way the other tests reach it: tsconfig has no node types. Paths are from the repo root.)
declare const process: {
  getBuiltinModule(id: 'node:fs'): {
    readFileSync(path: string, enc: 'utf8'): string;
    readdirSync(path: string): string[];
    statSync(path: string): { isDirectory(): boolean };
  };
};
const { readFileSync, readdirSync, statSync } = process.getBuiltinModule('node:fs');
const join = (...parts: string[]) => parts.join('/');

const CQ_UNIT = /\d(?:\.\d+)?cq(?:w|h|i|b|min|max)\b/;
const NO_CQ = /@supports\s+not\s*\(\s*height\s*:\s*1cqh\s*\)/;

interface Decl {
  prop: string;
  value: string;
  block: number;
  order: number;
  preludes: string[];
}

/** A small CSS walker: every declaration with its block, its order in the block and the at-rules around it. */
function declarations(css: string): Decl[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const out: Decl[] = [];
  const stack: { prelude: string; id: number }[] = [];
  let buf = '';
  let nextId = 1;
  const orders = new Map<number, number>();
  const flush = () => {
    const d = buf.trim();
    buf = '';
    const colon = d.indexOf(':');
    if (!stack.length || colon <= 0) return;
    const block = stack[stack.length - 1].id;
    const order = orders.get(block) ?? 0;
    orders.set(block, order + 1);
    out.push({ prop: d.slice(0, colon).trim(), value: d.slice(colon + 1).trim(), block, order, preludes: stack.map((s) => s.prelude) });
  };
  for (const ch of text) {
    if (ch === '{') {
      stack.push({ prelude: buf.trim(), id: nextId++ });
      buf = '';
    } else if (ch === '}') {
      flush();
      stack.pop();
    } else if (ch === ';') {
      flush();
    } else {
      buf += ch;
    }
  }
  return out;
}

function cssFiles(dir: string): string[] {
  const files: string[] = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) files.push(...cssFiles(p));
    else if (name.endsWith('.css')) files.push(p);
  }
  return files;
}

describe('container query units have a fallback for older browsers', () => {
  const files = cssFiles('src');

  it('finds the stylesheets', () => {
    expect(files.length).toBeGreaterThan(5);
  });

  it('every cq-sized declaration has a plain or @supports-not fallback', () => {
    const missing: string[] = [];
    for (const file of files) {
      const decls = declarations(readFileSync(file, 'utf8'));
      const fallbackProps = new Set(decls.filter((d) => d.preludes.some((p) => NO_CQ.test(p))).map((d) => d.prop));
      for (const d of decls) {
        if (!CQ_UNIT.test(d.value) || d.preludes.some((p) => NO_CQ.test(p))) continue;
        const earlierPlain = decls.some((e) => e.block === d.block && e.order < d.order && e.prop === d.prop && !CQ_UNIT.test(e.value));
        if (earlierPlain || fallbackProps.has(d.prop)) continue;
        missing.push(`${file}: ${d.prop}: ${d.value}`);
      }
    }
    expect(missing).toEqual([]);
  });

  it('the SQUAD pitch size is re-declared from the measured box', () => {
    const decls = declarations(readFileSync('src/ui/squad.css', 'utf8'));
    const fb = decls.filter((d) => d.preludes.some((p) => NO_CQ.test(p)));
    expect(fb.find((d) => d.prop === '--pw')?.value).toContain('var(--qh)');
    expect(fb.find((d) => d.prop === '--ph')?.value).toContain('var(--qh)');
    // The box that feeds them is one the script watches.
    expect(CQ_BOXES.split(',').map((s) => s.trim())).toContain('.sq-body');
  });
});

describe('cqFallback', () => {
  const g = globalThis as Record<string, unknown>;
  const saved = { window: g.window, CSS: g.CSS, ResizeObserver: g.ResizeObserver, MutationObserver: g.MutationObserver };
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete g[k];
      else g[k] = v;
    }
  });

  it('writes one percent of the content box, like cqw and cqh', () => {
    expect(cqVars(950, 551)).toEqual({ qw: '9.5px', qh: '5.51px' });
    expect(cqVars(-3, 0)).toEqual({ qw: '0px', qh: '0px' });
  });

  it('does nothing where container queries work (or outside a browser)', () => {
    expect(needsCqFallback()).toBe(false);
    g.window = {};
    g.CSS = { supports: () => true };
    expect(needsCqFallback()).toBe(false);
  });

  it('measures the pitch box on a browser without container query units', () => {
    g.window = {};
    g.CSS = { supports: (_p: string, v: string) => v !== '1cqh' };
    let resize: ((entries: { target: unknown; contentRect: { width: number; height: number } }[]) => void) | null = null;
    const observed: unknown[] = [];
    g.ResizeObserver = class {
      constructor(cb: typeof resize) {
        resize = cb;
      }
      observe(el: unknown) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    };
    g.MutationObserver = class {
      observe() {}
      disconnect() {}
    };
    const props = new Map<string, string>();
    const body = { isConnected: true, matches: (s: string) => s === CQ_BOXES, querySelectorAll: () => [], style: { setProperty: (k: string, v: string) => props.set(k, v) } };
    const root = { matches: () => false, querySelectorAll: () => [body] };
    expect(needsCqFallback()).toBe(true);
    const stop = installCqFallback(root as unknown as HTMLElement);
    expect(observed).toEqual([body]);
    resize!([{ target: body, contentRect: { width: 950, height: 551 } }]);
    expect(props.get('--qw')).toBe('9.5px');
    expect(props.get('--qh')).toBe('5.51px');
    stop();
  });
});
