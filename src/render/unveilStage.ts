import * as THREE from 'three';
import { CREST_H, CREST_W, FONT_5X7, crestFor, crestPixels } from '../core/crest';
import { isBlueRedPair, stripeSafeKit, stripeSafeSecond } from '../core/noStripeClash';
import { UNVEIL_TALL, newBeat, plateText, unveilBeat, unveilLens, type UnveilLens } from '../game/signingUnveil';
import type { DecorStyle } from '../meta/style';
import { HALF_W } from '../sim/constants';
import type { Kit, PlayerDef } from '../sim/types';
import { Footballer, VU, type FootballerRig } from './characters';
import type { CrowdQuality } from './crowdFans';
import { PITCH_Y, Stadium, stadiumPreviewLights, type StadiumParts } from './stadium';
import { StadiumDecor } from './stadiumStyle';
import { drawOnce } from './warm';
import { sceneSky } from './worlds';

/**
 * The signing unveil's stage (game/signingUnveil.ts says when and where): the new man on the pitch in front of YOUR
 * main stand, in your kit, holding up your shirt (your colours and pattern, your crest on the chest, his number).
 *
 * The ground is the game's own (render/stadium.ts, render/crowdFans.ts), built as your home matches build it: your
 * stands as you have built them, packed with your fans in your colours (every end is the home end today), their
 * banners cheering your name, the card display holding up your crest as he lifts the shirt, phones flashing all round
 * the stand, and the shop's stadium style on top (render/stadiumStyle.ts). The press's flashes go off in front of him.
 *
 * Its own scene, drawn into the game's own renderer over the whole frame (World.overlay, like render/sideStage.ts):
 * no second WebGL context, so a lost context is the game's own (ui/signingUnveil.ts ends the unveil on it). The crowd
 * is as detailed as the graphics setting makes it in a match (fewer, simpler fans on LOW), and no shadow maps.
 */

const INK = 0x26262e;
const CREAM = 0xfbfbf4;

const lum = (hex: number): number => (((hex >> 16) & 255) * 0.299 + ((hex >> 8) & 255) * 0.587 + (hex & 255) * 0.114) / 255;
const shade = (hex: number, f: number): number => {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return (ch((hex >> 16) & 255) << 16) | (ch((hex >> 8) & 255) << 8) | ch(hex & 255);
};
const near = (a: number, b: number): boolean =>
  Math.hypot(((a >> 16) & 255) - ((b >> 16) & 255), ((a >> 8) & 255) - ((b >> 8) & 255), (a & 255) - (b & 255)) < 60;
const css = (hex: number): string => `#${(hex & 0xffffff).toString(16).padStart(6, '0')}`;

/** The club's second colour for anything drawn in bands (never blue and red: core/noStripeClash.ts), set off the first. */
export function trimColour(kit: Pick<Kit, 'shirt' | 'shirt2'>): number {
  const second = stripeSafeSecond(kit.shirt, kit.shirt2);
  if (!near(second, kit.shirt)) return second;
  return lum(kit.shirt) > 0.6 ? INK : CREAM;
}

// ------------------------------------------------------------------ the shirt he holds up

/** The shirt in texels: 26 wide, 21 tall. Its shoulders (where his hands hold it) are at SEAM_L and SEAM_R. */
export const SHIRT_W = 26;
export const SHIRT_H = 21;
export const SEAM_L = 5.5;
export const SEAM_R = 20.5;
/** Canvas pixels per texel (the crest is drawn at two pixels a crest cell). */
const S = 12;

/** What a texel of the shirt is: 0 none, 1 body, 2 sleeve, 3 trim (collar and cuffs). */
export function shirtCell(x: number, y: number): 0 | 1 | 2 | 3 {
  if (x < 0 || y < 0 || x >= SHIRT_W || y >= SHIRT_H) return 0;
  // (Symmetric: work on the left half.)
  const m = x < SHIRT_W / 2 ? x : SHIRT_W - 1 - x;
  // The neck: an opening ringed by the collar.
  if ((y === 0 && m >= 10) || (y === 1 && m >= 11)) return 0;
  if ((y === 0 && m >= 8) || (y === 1 && m >= 9) || (y === 2 && m >= 10)) return 3;
  // The body, its shoulders sloping in at the top.
  if (m >= 4) return y === 0 && m < 6 ? 0 : 1;
  // The sleeve hangs from the shoulder, widening to its cuff.
  if (y >= 1 && y <= 9 && m >= Math.max(0, 4 - y)) return y >= 8 ? 3 : 2;
  return 0;
}

function shirtColour(kit: Kit, trim: number, cell: number, x: number, y: number): number {
  if (cell === 3) return trim;
  const a = kit.shirt;
  const b = trim;
  switch (kit.pattern) {
    case 'stripes': return cell === 1 && ((x - 4) >> 1) % 2 === 1 ? b : a;
    case 'hoops': return Math.floor((y + 1) / 3) % 2 === 1 ? b : a;
    case 'halves': return x < SHIRT_W / 2 ? a : b;
    case 'sash': return cell === 1 && Math.abs(x - (5 + y * 0.78)) < 2.1 ? b : a;
    case 'sleeves': return cell === 2 ? b : a;
    default: return a;
  }
}

/**
 * Paint the shirt: the club's colours in its pattern (a blue and red stripe is a sash: stripeSafeKit), the crest on
 * the left chest (the viewer's right), his number big on the front, a hem and the folds shaded so it reads as cloth.
 */
export function paintShirt(ctx: CanvasRenderingContext2D, kitIn: Kit, number: number, crest: Int32Array): void {
  const kit = stripeSafeKit(kitIn);
  const trim = trimColour(kit);
  ctx.clearRect(0, 0, SHIRT_W * S, SHIRT_H * S);
  for (let y = 0; y < SHIRT_H; y++) {
    for (let x = 0; x < SHIRT_W; x++) {
      const cell = shirtCell(x, y);
      if (!cell) continue;
      let c = shirtColour(kit, trim, cell, x, y);
      // (A hem along the bottom, the folds under the arms and down the flanks a shade darker, a lit shoulder line.)
      if (y === SHIRT_H - 1 || (cell === 1 && (x === 4 || x === SHIRT_W - 5) && y > 9)) c = shade(c, 0.84);
      else if (cell !== 3 && y <= 1) c = shade(c, 1.08);
      ctx.fillStyle = css(c);
      ctx.fillRect(x * S, y * S, S, S);
    }
  }
  // The crest, on the left breast.
  const cx0 = Math.round(14.9 * S);
  const cy0 = Math.round(3.1 * S);
  const k = 2;
  for (let y = 0; y < CREST_H; y++) {
    for (let x = 0; x < CREST_W; x++) {
      const c = crest[y * CREST_W + x];
      if (c < 0) continue;
      ctx.fillStyle = css(c);
      ctx.fillRect(cx0 + x * k, cy0 + y * k, k, k);
    }
  }
  // His number on the front, in the crest's pixel capitals, edged so it reads on any pattern.
  const digits = String(Math.max(0, Math.round(number)) % 100).split('');
  const w = digits.length * 6 - 1;
  const nx0 = Math.round(SHIRT_W / 2 - w / 2);
  const ny0 = 10;
  const body = kit.pattern === 'plain' || kit.pattern === 'sleeves' ? kit.shirt : trim;
  const fill = lum(kit.shirt) > 0.6 && lum(body) > 0.6 ? INK : CREAM;
  const edge = fill === INK ? CREAM : INK;
  const glyphs = digits.map((d) => FONT_5X7[d] ?? FONT_5X7['0']);
  const at = (draw: (px: number, py: number) => void) => glyphs.forEach((g, i) => {
    for (let gy = 0; gy < 7; gy++) for (let gx = 0; gx < 5; gx++) if (g[gy][gx] === '#') draw((nx0 + i * 6 + gx) * S, (ny0 + gy) * S);
  });
  const e = Math.round(S * 0.22);
  ctx.fillStyle = css(edge);
  at((px, py) => ctx.fillRect(px - e, py - e, S + 2 * e, S + 2 * e));
  ctx.fillStyle = css(fill);
  at((px, py) => ctx.fillRect(px, py, S, S));
}

/** A soft round flash for the camera flashes. */
function flashTexture(): THREE.CanvasTexture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d')!;
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.22, 'rgba(255,255,250,0.95)');
  r.addColorStop(0.5, 'rgba(220,235,255,0.35)');
  r.addColorStop(1, 'rgba(200,220,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  // (A thin star across it: a flash, not a lamp.)
  g.fillStyle = 'rgba(255,255,255,0.8)';
  g.fillRect(4, 31, 56, 2);
  g.fillRect(31, 4, 2, 56);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ------------------------------------------------------------------ the stage

/** Where he stands: on the halfway line, a few metres in from the far touchline, the main stand behind him. */
export const UNVEIL_SPOT = { x: 0, z: -(HALF_W - 3.2) } as const;
/** Your fans' banner, draped over the far side's boards (render/stadium.ts BOARD_Z) beside him: width and height (m). */
const DRAPE_W = 2.7;
const DRAPE_H = 0.82;

/**
 * The banner's cheer: WE LOVE <SHORT>, one of the family-friendly cheers the stadium's own banners use (render/stadium.ts)
 * and short enough to read beside him. The main stand's banners say the rest.
 */
export function drapeText(club: Pick<UnveilClub, 'name' | 'short'>): string {
  const short = plateText(club.short || club.name.split(' ')[0] || '').slice(0, 6) || 'HOME';
  return `WE LOVE ${short}`;
}

/** The fans' banner: your crest and a cheer for your club. */
function paintDrape(kit: Kit, trim: number, crest: Int32Array, text: string): HTMLCanvasElement {
  const W = 640, H = 120;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d')!;
  g.fillStyle = css(kit.shirt);
  g.fillRect(0, 0, W, H);
  g.fillStyle = css(trim);
  g.fillRect(0, 0, W, 9);
  g.fillRect(0, H - 9, W, 9);
  const k = 3;
  for (let y = 0; y < CREST_H; y++) for (let x = 0; x < CREST_W; x++) {
    const c = crest[y * CREST_W + x];
    if (c < 0) continue;
    g.fillStyle = css(c);
    g.fillRect(16 + x * k, 15 + y * k, k, k);
  }
  const left = 16 + CREST_W * k + 14;
  let size = 54;
  g.font = `700 ${size}px "Silkscreen", "Lilita One", sans-serif`;
  let w = g.measureText(text).width;
  if (w > W - left - 18) {
    size = Math.floor(size * ((W - left - 18) / w));
    g.font = `700 ${size}px "Silkscreen", "Lilita One", sans-serif`;
    w = g.measureText(text).width;
  }
  g.fillStyle = css(lum(kit.shirt) > 0.6 ? INK : CREAM);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(text, left + (W - left - 18) / 2, H / 2 + 3);
  return cv;
}

/** Your home ground as it is: its parts and level (meta/ground.ts), the shop's dressing (meta/style.ts decorOf). */
export interface UnveilHome {
  level: number;
  parts?: StadiumParts;
  decor?: DecorStyle | null;
  /** The crowd's detail (fewer, simpler fans on LOW: render/crowdFans.ts), as in a match. */
  quality?: CrowdQuality;
}

/**
 * The ground the unveil is staged in: yours as built, or, before there is a main stand to stand in front of (a park
 * pitch), the small main stand of level 1 put up for the day, so there is always a crowd behind him.
 */
export function unveilGround(home: UnveilHome): { level: number; parts?: StadiumParts } {
  const level = Math.max(1, Math.min(5, Math.round(home.level)));
  if (home.parts && (home.parts.main ?? 0) > 0) return { level, parts: home.parts };
  return { level: home.parts ? 1 : level };
}

interface Flash {
  sprite: THREE.Sprite;
  next: number;
  size: number;
}

export interface UnveilClub {
  name: string;
  short: string;
  kit: Kit;
}

export class UnveilStage {
  /** The whole frame is this picture (World.overlay): nothing of the menu's pitch is drawn under it. */
  readonly full = true;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(30, 2, 0.1, 400);
  /** The press flashes light him from the front for a moment. */
  private readonly flashLight = new THREE.DirectionalLight(0xffffff, 0);
  private readonly free: { dispose(): void }[] = [];
  /** Your home ground, its crowd in your colours (render/stadium.ts, render/crowdFans.ts), and its dressing. */
  private readonly stadium: Stadium;
  private readonly decor: StadiumDecor | null = null;
  /** Him, his shadow and the press, at his spot on the pitch. */
  private readonly root = new THREE.Group();
  private readonly player: Footballer;
  private readonly rig: FootballerRig;
  private readonly shirtPivot = new THREE.Group();
  private readonly shirt: THREE.Mesh;
  private readonly shirtW: number;
  private readonly shirtH: number;
  private readonly flashes: Flash[] = [];
  private readonly beat = newBeat();
  private readonly lens: UnveilLens = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 30 };
  private readonly size = new THREE.Vector2();
  private readonly handL = new THREE.Vector3();
  private readonly handR = new THREE.Vector3();
  private readonly handTip = new THREE.Vector3();
  private flashGlow = 0;
  private lastT = 0;
  private seed = 7;
  /** The stand's phone flashes: a burst as the shirt goes up and another for the wave. */
  private bursts = 0;
  /** Seconds into the unveil: the runner sets it every frame (ui/signingUnveil.ts). */
  t = 0;

  /** `calm`: fewer flashes and no light popping on him (reduced motion, or LOW graphics). */
  constructor(def: PlayerDef, club: UnveilClub, home: UnveilHome, private readonly calm = false) {
    const kit = stripeSafeKit(club.kit);
    const trim = trimColour(kit);
    const crest = crestPixels(crestFor(club.name, club.short, club.kit), club.short, club.name);
    const s = this.scene;
    s.background = new THREE.Color(0x8ecbf2);
    for (const l of stadiumPreviewLights()) s.add(l);
    this.flashLight.position.set(0.5, 1.4, 6);
    s.add(this.flashLight);

    // ---- your ground, packed with your fans: every end is the home end today, in your colours, crest and name
    const ground = unveilGround(home);
    // (The crowd's newer options, short names, second colours and no card display, go in as a spread: a stadium
    // that doesn't know them yet builds as it always has.)
    const crowd = {
      homeShort: club.short,
      awayShort: club.short,
      home2: trim,
      away2: trim,
      // (No card display: it would hide the fans, and it takes the place of the main stand's banner cheering your name.)
      bigMatch: false,
    };
    this.stadium = new Stadium({
      home: kit.shirt,
      away: kit.shirt,
      homeName: club.name,
      awayName: club.name,
      attendance: 1,
      crowdQuality: home.quality ?? 'high',
      level: ground.level,
      parts: ground.parts,
      crests: [crest, crest],
      seed: 11,
      preview: true,
      ...crowd,
    });
    this.stadium.setTimeOfDay('day');
    this.stadium.setScore(0, 0, '');
    s.add(this.stadium.group);
    // The shop's stadium style, as at your home matches (render/stadiumStyle.ts): seats, flags, tifo, nets, mascot.
    if (home.decor) {
      try {
        // (A WORLD of the shop's, render/worlds.ts, has its own sky here too.)
        this.decor = new StadiumDecor(this.stadium.decorAnchors(), home.decor, null, this.cam, sceneSky(s));
        this.decor.setTimeOfDay('day');
      } catch {
        this.decor = null;
      }
    }
    // Your fans' banner over the boards beside him: your crest and a cheer for your club.
    const drapeTex = new THREE.CanvasTexture(paintDrape(kit, trim, crest, drapeText(club)));
    drapeTex.colorSpace = THREE.SRGBColorSpace;
    const drapeMat = new THREE.MeshLambertMaterial({ map: drapeTex });
    const drapeGeo = new THREE.PlaneGeometry(DRAPE_W, DRAPE_H);
    const drape = new THREE.Mesh(drapeGeo, drapeMat);
    drape.position.set(UNVEIL_SPOT.x + 2.5, PITCH_Y + 0.62, -(HALF_W + 3.2) + 0.2);
    s.add(drape);
    this.free.push(drapeTex, drapeMat, drapeGeo);
    this.root.position.set(UNVEIL_SPOT.x, PITCH_Y, UNVEIL_SPOT.z);
    s.add(this.root);

    // ---- him, and the shirt
    this.player = new Footballer(def, kit, false);
    this.rig = this.player.rig;
    this.root.add(this.player.group);
    const blobGeo = new THREE.CircleGeometry(0.5, 24);
    const blobMat = new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22, depthWrite: false });
    const blob = new THREE.Mesh(blobGeo, blobMat);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.012;
    this.root.add(blob);
    this.free.push(blobGeo, blobMat);

    const cv = document.createElement('canvas');
    cv.width = SHIRT_W * S;
    cv.height = SHIRT_H * S;
    paintShirt(cv.getContext('2d')!, kit, def.number, crest);
    const shirtTex = new THREE.CanvasTexture(cv);
    shirtTex.colorSpace = THREE.SRGBColorSpace;
    shirtTex.magFilter = THREE.NearestFilter;
    shirtTex.minFilter = THREE.LinearFilter;
    shirtTex.generateMipmaps = false;
    const shirtMat = new THREE.MeshLambertMaterial({ map: shirtTex, alphaTest: 0.5, side: THREE.DoubleSide });
    // Sized so its shoulders are where his hands are when he holds it up (measured on the rig, in his own units).
    this.beatAt(0.9);
    this.hands();
    const span = this.handL.distanceTo(this.handR);
    this.shirtW = (span / (SEAM_R - SEAM_L)) * SHIRT_W;
    this.shirtH = (this.shirtW * SHIRT_H) / SHIRT_W;
    const shirtGeo = new THREE.PlaneGeometry(this.shirtW, this.shirtH);
    this.shirt = new THREE.Mesh(shirtGeo, shirtMat);
    this.shirtPivot.add(this.shirt);
    this.player.group.add(this.shirtPivot);
    this.free.push(shirtTex, shirtMat, shirtGeo);

    // ---- the press in front of him (the stand's phones are the stadium's own flashes)
    const flashTex = flashTexture();
    const flashMat = new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
    this.free.push(flashTex, flashMat);
    for (let i = 0; i < (calm ? 3 : 6); i++) {
      const sprite = new THREE.Sprite(flashMat);
      sprite.visible = false;
      this.root.add(sprite);
      this.flashes.push({ sprite, next: 0.15 + this.rand() * 1.2, size: 0 });
    }
    this.t = 0;
    this.pose(0, 0);
  }

  private rand(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return (this.seed - 1) / 2147483646;
  }

  /** His arms (and lean, head) as at `t`. */
  private beatAt(t: number): void {
    const p = unveilBeat(t, this.beat);
    const r = this.rig;
    r.body.rotation.set(0, 0, p.lean);
    r.torso.rotation.set(0, 0, 0);
    r.head.rotation.set(0, p.headYaw, -p.lean * 0.6);
    r.armL.rotation.set(p.alx, p.aly, p.alz);
    r.armR.rotation.set(p.arx, p.ary, p.arz);
    r.legL.rotation.set(0.04, 0, 0);
    r.legR.rotation.set(-0.04, 0, 0);
  }

  /** Where his two hands are now, in his own (unscaled, unturned) frame: the tips of the arms. */
  private hands(): void {
    const g = this.player.group;
    for (const [arm, out] of [[this.rig.armL, this.handL], [this.rig.armR, this.handR]] as const) {
      const geo = (arm as THREE.Mesh).geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      this.handTip.set((bb.min.x + bb.max.x) / 2, bb.min.y + VU * 0.8, (bb.min.z + bb.max.z) / 2);
      out.copy(this.handTip);
      // (Its own matrix and every parent's, from the angles just set.)
      arm.updateWorldMatrix(true, false);
      arm.localToWorld(out);
      g.worldToLocal(out);
    }
  }

  /** Everything at time `t` (s), `dt` since the last frame. */
  private pose(t: number, dt: number): void {
    const g = this.player.group;
    const aspect = this.size.y > 0 ? this.size.x / this.size.y : 2;
    unveilLens(t, aspect, this.lens);
    // He faces the lens.
    g.position.set(0, 0, 0);
    g.rotation.set(0, -Math.PI / 2 + Math.atan2(this.lens.px, this.lens.pz), 0);
    this.beatAt(t);
    this.hands();
    const p = this.beat;
    // The shirt: held at both shoulders up in front of him, then swinging to hang from his left hand as the right
    // one lets go to wave. Its plane faces the lens (his +x), its own x to his left (the viewer's right).
    const pv = this.shirtPivot;
    const h = this.shirtH;
    const seamOff = ((SEAM_R - SEAM_L) / 2 / SHIRT_W) * this.shirtW;
    const grip = p.grip;
    pv.position.set(
      // (Just behind his fingers, and never inside his chest: the torso's front is 2.5 voxels out.)
      Math.max(VU * 3.1, (1 - grip) * Math.min(this.handL.x, this.handR.x) + grip * this.handL.x - VU * 0.4),
      (1 - grip) * (this.handL.y + this.handR.y) / 2 + grip * this.handL.y + VU * 0.9,
      (1 - grip) * (this.handL.z + this.handR.z) / 2 + grip * this.handL.z,
    );
    pv.rotation.set(0, Math.PI / 2, grip * Math.atan2(seamOff, h * 0.5) * 0.8);
    this.shirt.position.set(-seamOff * grip, -h / 2 + (h * 0.5) / SHIRT_H, 0);
    // Your crowd: on their feet clapping from the start, roaring as the shirt goes up, phones flashing all round the
    // stand. (No card display: the cards would hide their faces.)
    const st = this.stadium;
    const roar = 0.55 + 0.45 * p.raise;
    st.setHype(roar, roar, dt);
    if (dt > 0) {
      const due = p.raise >= 1 ? 1 : 0;
      if (this.bursts < due) {
        this.bursts = due;
        st.flashBurst(this.calm ? 40 : 110);
      }
      if (this.bursts < 2 && p.wave > 0.5) {
        this.bursts = 2;
        st.flashBurst(this.calm ? 30 : 80);
      }
    }
    st.update(dt, t);
    this.decor?.update(dt, t, false);
    // The press.
    this.flashGlow = Math.max(0, this.flashGlow - dt * 9);
    for (const fl of this.flashes) {
      if (t >= fl.next && fl.size <= 0) {
        fl.size = 1;
        this.placeFlash(fl);
        fl.next = t + 0.35 + this.rand() * 0.9;
        if (!this.calm) this.flashGlow = 1;
      }
      if (fl.size > 0) {
        fl.size -= dt / 0.13;
        const k = Math.max(0, fl.size);
        fl.sprite.scale.setScalar(0.42 * (0.4 + 0.6 * k));
        fl.sprite.visible = k > 0;
      } else fl.sprite.visible = false;
    }
    this.flashLight.intensity = this.flashGlow * 1.5;
  }

  private placeFlash(fl: Flash): void {
    // In front of him at camera height, either side of him, just inside the frame.
    const side = this.rand() < 0.5 ? -1 : 1;
    fl.sprite.position.set(side * (1.7 + this.rand() * 0.9), 0.9 + this.rand() * 0.8, 1.2 + this.rand() * 1.1);
  }

  /** Compile its shaders now (before it is shown), so the first frames of the scene don't stall. */
  warm(r: THREE.WebGLRenderer): void {
    try {
      r.getSize(this.size);
      this.pose(0, 0);
      r.compile(this.scene, this.cam);
      drawOnce(r, this.scene, this.cam);
    } catch {
      // (A lost context: the runner sees it and the scene doesn't play.)
    }
  }

  /** Move on to `t` (s). */
  update(t: number): void {
    const dt = Math.max(0, Math.min(0.1, t - this.lastT));
    this.lastT = t;
    this.t = t;
    this.pose(t, dt);
  }

  // ---------------------------------------------------------------- World.overlay

  draw(r: THREE.WebGLRenderer): void {
    r.getSize(this.size);
    if (this.size.x < 2 || this.size.y < 2) return;
    this.update(this.t);
    const l = this.lens;
    const aspect = this.size.x / this.size.y;
    if (Math.abs(this.cam.aspect - aspect) > 1e-3 || this.cam.fov !== l.fov) {
      this.cam.aspect = aspect;
      this.cam.fov = l.fov;
      this.cam.updateProjectionMatrix();
    }
    const o = this.root.position;
    this.cam.position.set(o.x + l.px, o.y + l.py, o.z + l.pz);
    this.cam.lookAt(o.x + l.tx, o.y + l.ty, o.z + l.tz);
    r.setViewport(0, 0, this.size.x, this.size.y);
    r.render(this.scene, this.cam);
  }

  /** The tallest he gets (m): a check that the lens keeps him in. */
  static readonly TALL = UNVEIL_TALL;

  dispose(): void {
    this.decor?.dispose();
    this.stadium.dispose();
    this.player.dispose();
    for (const f of this.free) f.dispose();
    this.free.length = 0;
    this.scene.clear();
  }
}

/** For the tests: the shirt never stripes blue and red, whatever kit it is painted in. */
export function shirtStripesBlueRed(kit: Kit): boolean {
  const k = stripeSafeKit(kit);
  return (k.pattern === 'stripes' || k.pattern === 'hoops') && isBlueRedPair(k.shirt, trimColour(k));
}
