/**
 * Runs the signing unveil (game/signingUnveil.ts has the timing and words, render/unveilStage.ts the 3D): the stage is
 * drawn by the game's own renderer over the whole frame (World.overlay), the game's canvas lifted over the menus while
 * it plays, and the plate (WELCOME 11 OKAFOR, his OVR, position and fee or card, SIGNED FOR <CLUB>) on a layer of its
 * own above that. A tap anywhere, SPACE, ENTER or ESC skips it; it ends by itself after UNVEIL_S.
 *
 * Fire and forget: the signing has already happened and its own screen has already said so underneath, so when the
 * scene can't run (no renderer yet, a lost graphics context, another unveil up, the stage failing to build) nothing
 * plays and the old flow is exactly as it was. It plays at most once per signing (UnveilGate).
 */
import { sfx } from '../audio/sfx';
import { PLATE_AT_S, UNVEIL_S, UnveilGate, unveilDecision, unveilPlate, type UnveilSigning } from '../game/signingUnveil';
import type { SaveData } from '../core/save';
import { groundLevel, stadiumParts, type GroundState } from '../meta/ground';
import { decorOf, type DecorStyle } from '../meta/style';
import { buzz } from '../platform/haptics';
import { UnveilStage, type UnveilClub } from '../render/unveilStage';
import type { World } from '../render/world';
import { crestSvg } from './crest';
import './unveil.css';

let world: World | null = null;
const gate = new UnveilGate();
let current: { finish(): void } | null = null;
/** Dev only (`__unveil.hold(t)`): the scene held at `t` seconds for a screenshot; null runs it live. */
let devHold: number | null = null;

/** main.ts hands over the game's World once it is made (the stage draws with its renderer). */
export function setUnveilWorld(w: World | null): void {
  world = w;
}

/** An unveil is on screen now. */
export function unveilActive(): boolean {
  return current !== null;
}

const escHtml = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Shrink a line's font until it fits its box (a long surname on a phone strip), never under `min` px. */
function fitLine(el: HTMLElement, min: number): void {
  let px = parseFloat(getComputedStyle(el).fontSize) || 0;
  for (let i = 0; i < 24 && px > min && el.scrollWidth > el.clientWidth + 0.5; i++) {
    px = Math.max(min, px - 1.5);
    el.style.fontSize = `${px}px`;
  }
}

/** Where it is staged: your ground as built (meta/ground.ts) and the shop's stadium style you have on. */
export interface UnveilWhere {
  ground?: GroundState;
  decor?: DecorStyle | null;
}

/** Your home for the unveil, from the save and the career: the ground as built and the dressing, as a home match has. */
export function unveilWhere(save: SaveData, club: UnveilClub, ground: GroundState | undefined): UnveilWhere {
  let decor: DecorStyle | null = null;
  try {
    decor = decorOf(save, club.kit, club.short, club.name);
  } catch {
    decor = null;
  }
  return { ground, decor };
}

/**
 * Unveil a signing (several at once: the best of them). `club`: your club as it is now (its kit and crest are the
 * ones on show); `where`: your ground and its dressing (unveilWhere). True when the scene started; false when it
 * didn't (and the flow carries on as before).
 */
export function unveilSignings(club: UnveilClub, list: readonly UnveilSigning[], where: UnveilWhere = {}, onDone?: () => void): boolean {
  const w = world;
  let lost = true;
  try {
    lost = !w || w.renderer.getContext().isContextLost();
  } catch {
    lost = true;
  }
  // (Every one of them counts as unveiled from here: one scene a signing, even when only the best is shown.)
  const { pick } = unveilDecision(gate, club.name, list, { renderer: !!w, lost, busy: current !== null });
  if (!pick || !w) return false;
  const r = w.renderer;
  const reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stage: UnveilStage;
  try {
    const g = where.ground;
    const home = { level: g ? groundLevel(g) : 1, parts: g ? stadiumParts(g) : undefined, decor: where.decor ?? null, quality: w.quality };
    stage = new UnveilStage(pick.player, club, home, reduced || w.quality === 'low');
  } catch {
    return false;
  }
  const plate = unveilPlate(pick, club.name);
  const touch = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches;
  const layer = document.createElement('div');
  layer.className = 'su-layer';
  layer.setAttribute('role', 'dialog');
  layer.setAttribute('aria-modal', 'true');
  layer.setAttribute('aria-label', plate.line);
  layer.innerHTML = `<div class="su-plate">
      <b class="su-welcome">${plate.welcome}</b>
      <div class="su-name"><b class="su-num">${escHtml(plate.number)}</b><b class="su-sur">${escHtml(plate.name)}</b></div>
      <div class="su-chips">${plate.chips.map((c, i) => `<span class="su-chip su-c${i}">${escHtml(c)}</span>`).join('')}</div>
      <div class="su-club">${crestSvg(club.name, club.short, club.kit, 3)}<b>${escHtml(plate.club)}</b></div>
    </div>
    <span class="su-skip">${touch ? 'TAP TO SKIP' : 'PRESS SPACE TO SKIP'}</span>`;
  const canvas = w.canvas;
  const prevZ = canvas.style.zIndex;
  const prevOverlay = w.overlay;
  const prevFocus = document.activeElement as HTMLElement | null;
  let done = false;
  let raf = 0;
  // (The clock starts on the first frame it is drawn: a slow first frame never eats the start of the scene.)
  let t0 = -1;

  const finish = () => {
    if (done) return;
    done = true;
    current = null;
    cancelAnimationFrame(raf);
    clearTimeout(cap);
    window.removeEventListener('keydown', onKey, true);
    window.removeEventListener('keyup', onKeyUp, true);
    w.surface.removeEventListener('webglcontextlost', finish);
    if (w.overlay === stage) w.overlay = prevOverlay;
    canvas.style.zIndex = prevZ;
    layer.remove();
    try {
      stage.dispose();
    } catch {
      // (Nothing left to free that matters: the overlay is already off.)
    }
    if (prevFocus && prevFocus.isConnected) prevFocus.focus({ preventScroll: true });
    onDone?.();
  };
  const SKIP = new Set(['Space', 'Enter', 'NumpadEnter', 'Escape']);
  // (A modal: no key reaches the screen under it while it is up; the skip keys end it.)
  const onKey = (e: KeyboardEvent) => {
    e.stopImmediatePropagation();
    e.preventDefault();
    if (SKIP.has(e.code) && !e.repeat) finish();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    e.stopImmediatePropagation();
  };
  const tick = (now: number) => {
    if (done) return;
    if (t0 < 0) t0 = now;
    const t = devHold ?? (now - t0) / 1000;
    stage.update(t);
    // The plate comes in on the scene's own clock.
    if (t >= PLATE_AT_S) layer.classList.add('plate-in');
    if (devHold === null && t >= UNVEIL_S) {
      finish();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  // (No frames in a hidden tab: it still ends on time.)
  const cap = window.setTimeout(() => {
    if (devHold === null) finish();
  }, UNVEIL_S * 1000 + 600);

  current = { finish };
  if (import.meta.env.DEV) (window as unknown as { __unveilStage: unknown }).__unveilStage = stage;
  layer.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    finish();
  });
  layer.addEventListener('click', (e) => e.stopPropagation());
  window.addEventListener('keydown', onKey, true);
  window.addEventListener('keyup', onKeyUp, true);
  w.surface.addEventListener('webglcontextlost', finish);
  prevFocus?.blur?.();
  stage.warm(r);
  document.body.appendChild(layer);
  for (const el of layer.querySelectorAll<HTMLElement>('.su-name, .su-club b')) fitLine(el, 12);
  canvas.style.zIndex = '3';
  w.overlay = stage;
  raf = requestAnimationFrame(tick);
  // The crowd for him, and a pulse in the hand.
  sfx.cheer(0.75);
  sfx.applause(0.85);
  buzz('success');
  return true;
}

/** Skip the unveil on screen now, if there is one. */
export function skipUnveil(): void {
  current?.finish();
}

if (import.meta.env.DEV && typeof window !== 'undefined') {
  /** Dev (`__unveil` in the console): play one now for any club and player, see if one is up, skip it. */
  (window as unknown as { __unveil: unknown }).__unveil = {
    play: (club: UnveilClub, list: UnveilSigning[], where?: UnveilWhere) => unveilSignings(club, list, where),
    get active() {
      return unveilActive();
    },
    skip: skipUnveil,
    hold(t: number | null) {
      devHold = t;
    },
  };
}
