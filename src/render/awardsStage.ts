import * as THREE from 'three';
import { MARK_Z, PEDESTAL, STAGE_Y, awardMoment, awardShot, reviewShot, smooth, type AwardMoment, type Shot } from '../game/awardsNight';
import type { AwardKind } from '../meta/awards';
import { HALF_W, STRIDE } from '../sim/constants';
import type { Kit, PlayerDef } from '../sim/types';
import { CELEB, CHAR_H, Footballer, HAND_Y, PSTATE, type PoseInput } from './characters';
import { PITCH_Y, Stadium, type StadiumParts } from './stadium';
import { BoxBuilder } from './voxel';
import type { Quality } from './world';
import { drawOnce } from './warm';

/**
 * AWARDS NIGHT's stage (game/awardsNight.ts is the running order and where everyone is), in the club's own ground at
 * night: the stadium as they have built it (render/stadium.ts: its level, its parts, its banners, its crest on the big
 * screen), sold out with the home crowd in the club's colours (render/crowdFans.ts), the crest held up in cards for
 * the review and everyone up with their arms in the air when a trophy is lifted. A stage in front of the main stand
 * under two spotlights, the trophy on its pedestal, the winner in his own club's kit, confetti.
 *
 * Drawn with the game's own renderer as the world's full-screen overlay (World.overlay): the menu's pitch behind is
 * not drawn while it is up, so a frame costs about what a match frame does, on the one WebGL context. LOW graphics:
 * the crowd's own LOW, no shadows, fewer bits of confetti. Nothing is allocated per frame.
 *
 * No blue anywhere near red in bands (core/noStripeClash.ts): the stage is charcoal and gold.
 */

const GOLD = 0xf2c14b;
const GOLD_L = 0xffe08a;
const GOLD_D = 0xc8952c;
const SILVER = 0xd9dde4;
const SILVER_L = 0xf4f6fa;
const INK = 0x23232b;
const NIGHT = 0x0b0f1e;
/** The stage stands on the halfway line this far in front of the main stand's touchline (m): the stand fills the back. */
export const STAGE_Z = -(HALF_W - 5);

/** One trophy of each kind, its origin at the bottom of its plinth. */
function trophyGeometry(kind: AwardKind): THREE.BufferGeometry {
  const b = new BoxBuilder();
  b.box(0, 0.05, 0, 0.34, 0.1, 0.28, INK, { top: GOLD_D });
  b.box(0, 0.12, 0, 0.26, 0.04, 0.2, GOLD_D, { top: GOLD });
  switch (kind) {
    case 'boot': {
      // A golden boot on its side, toe to screen right: the sole, the studs, the upper, the collar.
      // (The sole 5 mm proud of the upper at the front and back: their faces never share a plane.)
      b.box(0.02, 0.17, 0, 0.42, 0.05, 0.16, GOLD_D);
      for (const x of [-0.13, -0.04, 0.08, 0.17]) b.box(x, 0.14, 0, 0.04, 0.03, 0.11, GOLD_D);
      b.box(-0.05, 0.25, 0, 0.28, 0.13, 0.15, GOLD, { top: GOLD_L });
      b.box(0.15, 0.225, 0, 0.16, 0.08, 0.14, GOLD, { top: GOLD_L });
      b.box(-0.12, 0.37, 0, 0.15, 0.14, 0.14, GOLD, { top: GOLD_L });
      b.box(0.02, 0.29, 0.08, 0.16, 0.02, 0.01, 0xfff6d8);
      break;
    }
    case 'glove': {
      // A golden keeper's glove, palm to the lens: the cuff, the palm, four fingers and the thumb.
      b.box(0, 0.2, 0, 0.22, 0.1, 0.12, GOLD_D, { top: GOLD });
      b.box(0, 0.36, 0, 0.26, 0.24, 0.1, GOLD, { top: GOLD_L });
      for (const [x, h] of [[-0.095, 0.15], [-0.03, 0.18], [0.035, 0.17], [0.098, 0.13]] as const) b.box(x, 0.48 + h / 2, 0, 0.058, h, 0.09, GOLD, { top: GOLD_L });
      b.box(-0.17, 0.4, 0.01, 0.07, 0.15, 0.08, GOLD, { top: GOLD_L });
      b.box(0, 0.33, 0.055, 0.16, 0.12, 0.01, GOLD_L);
      break;
    }
    case 'assists': {
      // The ball on its plinth: a column and a golden voxel ball, its patches a shade darker.
      b.box(0, 0.22, 0, 0.1, 0.16, 0.1, GOLD_D, { top: GOLD });
      b.box(0, 0.42, 0, 0.3, 0.22, 0.22, GOLD, { top: GOLD_L });
      b.box(0, 0.42, 0, 0.22, 0.3, 0.22, GOLD, { top: GOLD_L });
      b.box(0, 0.42, 0, 0.22, 0.22, 0.3, GOLD, { top: GOLD_L });
      b.box(0, 0.42, 0.152, 0.08, 0.08, 0.01, GOLD_D);
      b.box(-0.1, 0.5, 0.11, 0.06, 0.06, 0.01, GOLD_D);
      b.box(0.1, 0.35, 0.11, 0.06, 0.06, 0.01, GOLD_D);
      break;
    }
    case 'young':
    case 'pots': {
      // A cup with its handles (PLAYER OF THE SEASON's big and gold, YOUNG PLAYER's smaller and silver).
      const big = kind === 'pots';
      const c = big ? GOLD : SILVER;
      const l = big ? GOLD_L : SILVER_L;
      const s = big ? 1.25 : 1;
      b.box(0, 0.22 * s, 0, 0.1 * s, 0.18 * s, 0.1 * s, big ? GOLD_D : 0xa9aeb8, { top: c });
      b.box(0, 0.4 * s, 0, 0.32 * s, 0.2 * s, 0.28 * s, c, { top: l });
      b.box(0, 0.54 * s, 0, 0.38 * s, 0.1 * s, 0.32 * s, c, { top: l });
      for (const side of [-1, 1]) {
        b.box(side * 0.23 * s, 0.45 * s, 0, 0.06 * s, 0.2 * s, 0.06 * s, l);
        b.box(side * 0.2 * s, 0.55 * s, 0, 0.1 * s, 0.05 * s, 0.06 * s, l);
      }
      b.box(0, 0.4 * s, 0.145 * s, 0.12 * s, 0.1 * s, 0.01, big ? 0xfff6d8 : 0xff8a2a);
      break;
    }
  }
  return b.build();
}

export interface StageWinner {
  def: PlayerDef;
  kit: Kit;
  keeper: boolean;
}

/**
 * The ground for the night: everything the club has built, and a main stand behind the stage even before they have
 * built one (the small one, put up for the night): the crowd fills the back of every shot, never a fence and the trees.
 */
export function nightParts(parts: StadiumParts | undefined): StadiumParts {
  const p: StadiumParts = { ...(parts ?? {}) };
  if (!p.main) p.main = 1;
  return p;
}

export interface HomeGround {
  /** The club: its name and short name (the banners), its kit (the crowd's colours), its crest (the big screen). */
  name: string;
  short: string;
  kit: Kit;
  crest: Int32Array | null;
  /** The ground as built: its level and its parts (meta/ground.ts stadiumParts). */
  level: number;
  parts?: StadiumParts;
  seed: number;
}

export class AwardsStage {
  /** World.overlay: covers the whole frame (the menu's pitch is not drawn under it). */
  readonly full = true;
  /** Run before each draw with the frame's step (s): the show moves on once per frame drawn. */
  onFrame: ((dt: number) => void) | null = null;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.PerspectiveCamera(30, 16 / 9, 0.3, 900);
  private readonly stadium: Stadium;
  /** Everything of the ceremony's own, standing on the stage's spot (rig-local metres, the stage at the origin). */
  private readonly rig = new THREE.Group();
  private readonly mat = new THREE.MeshLambertMaterial({ vertexColors: true });
  private readonly goldMat = new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0x3a2800 });
  private readonly pool: THREE.MeshBasicMaterial;
  private readonly beamMat = new THREE.MeshBasicMaterial({
    color: 0xfff1c8, transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
  });
  private readonly confMat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly trophies = new Map<AwardKind, THREE.Mesh>();
  /** The trophies lined up on the table behind, for the review. */
  private readonly table = new THREE.Group();
  private readonly onStage = new THREE.Group();
  private readonly pedestal: THREE.Mesh;
  private trophy: THREE.Mesh | null = null;
  private winner: Footballer | null = null;
  private keeper = false;
  /** Every winner of the night, built (and his kit's shaders compiled) before the show: no hitch as an award starts. */
  private readonly cast = new Map<AwardKind, { fb: Footballer; w: StageWinner }>();
  private readonly pose: PoseInput = {
    state: PSTATE.move, stateT: 0, speed: 0, runPhase: 0, kickT: 0, kickLeg: 1, lean: 0, diveDir: 0, headerT: 0,
    celebrate: 0, y: 0, keeper: false, hasBall: false, look: 0, turn: 0, dt: 0,
  };
  private readonly m: AwardMoment = { x: 0, z: 0, yaw: 0, speed: 0, pose: -1, rise: 0, grab: 0, lifted: false };
  private readonly shot: Shot = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 30 };
  private readonly confetti: THREE.InstancedMesh;
  private readonly conf: Float32Array;
  private readonly confN: number;
  private confOn = false;
  private readonly tmp = new THREE.Object3D();
  private readonly v = new THREE.Vector3();
  private readonly v2 = new THREE.Vector3();
  private readonly size = new THREE.Vector2();
  private readonly color = new THREE.Color();
  private runPhase = 0;
  private last = -1;
  /** How loud the crowd is (0..1): up on their feet for each award, arms in the air at the lift. */
  private hype = 0.5;
  private flashT = 0;

  constructor(private readonly quality: Quality, home: HomeGround) {
    const low = quality === 'low';
    const s = this.scene;
    s.background = new THREE.Color(NIGHT);

    // The club's ground as they have built it, sold out, at night. Both ends are theirs tonight: the whole crowd wears
    // the club's colours, the banners over the main stand cheer the club, its crest is on the big screen. (No card
    // display: held up, the cards hide every face, and from the stage it reads as empty seats.)
    this.stadium = new Stadium({
      home: home.kit.shirt,
      away: home.kit.shirt,
      home2: home.kit.shirt2,
      away2: home.kit.shirt2,
      homeName: home.name,
      awayName: home.name,
      homeShort: home.short,
      awayShort: home.short,
      // Sold out: every seat the ground has (crowdFill reads this as the share of seats taken).
      attendance: 1,
      crowdQuality: quality,
      bigMatch: false,
      level: home.level,
      parts: nightParts(home.parts),
      crests: [home.crest, home.crest],
      seed: home.seed,
      preview: true,
    });
    this.stadium.setTimeOfDay('night');
    this.stadium.setScore(0, 0, '');
    s.add(this.stadium.group);

    // Night under the floodlights: a cool sky, the lamps on the stands, a warm key on the stage (its shadows on HIGH),
    // and the spotlights' pool on the mark.
    s.add(new THREE.HemisphereLight(0xaab6e6, 0x24361c, 1.15));
    const flood = new THREE.DirectionalLight(0xf2f6ff, 2.3);
    flood.position.set(10, 60, 70);
    flood.target.position.set(0, 0, -HALF_W);
    s.add(flood, flood.target);
    const key = new THREE.DirectionalLight(0xfff0d8, 1.9);
    key.position.set(2.5, 9 + PITCH_Y, STAGE_Z + 8);
    key.target.position.set(0, PITCH_Y + STAGE_Y, STAGE_Z);
    if (quality === 'high') {
      key.castShadow = true;
      key.shadow.mapSize.set(1024, 1024);
      const sc = key.shadow.camera;
      sc.left = sc.bottom = -6;
      sc.right = sc.top = 6;
      sc.near = 2;
      sc.far = 30;
    }
    s.add(key, key.target);
    const spot = new THREE.SpotLight(0xfff2d6, 2.2, 0, 0.32, 0.55, 0);
    spot.position.set(0, 12 + PITCH_Y, STAGE_Z + 6);
    spot.target.position.set(0, PITCH_Y + STAGE_Y, STAGE_Z);
    s.add(spot, spot.target);

    this.rig.position.set(0, PITCH_Y, STAGE_Z);
    s.add(this.rig);

    // The stage: charcoal with a gold lip, a cream walkway to the mark, the table for the review, the pedestal.
    const st = new BoxBuilder();
    st.box(0, STAGE_Y / 2, 0, 11, STAGE_Y, 3.4, INK, { top: 0x2e2e38 });
    st.box(0, STAGE_Y - 0.02, 1.72, 11, 0.05, 0.05, GOLD);
    st.box(0, STAGE_Y - 0.02, -1.72, 11, 0.05, 0.05, GOLD);
    st.box(0, STAGE_Y + 0.004, MARK_Z, 11, 0.008, 0.9, 0xe9e2cf);
    st.box(-1.5, STAGE_Y + 0.38, -1.05, 4.2, 0.08, 0.6, 0xe9e2cf, { top: 0xf4f1e4 });
    for (const x of [-3.45, 0.45]) st.box(x, STAGE_Y + 0.17, -1.05, 0.08, 0.34, 0.5, 0x3a3a46);
    this.rig.add(this.mesh(st));
    const ped = new BoxBuilder();
    ped.box(0, (PEDESTAL.top - STAGE_Y) / 2, 0, 0.44, PEDESTAL.top - STAGE_Y, 0.44, 0xe9e2cf, { top: GOLD });
    ped.box(0, 0.04, 0, 0.56, 0.08, 0.56, GOLD_D);
    this.pedestal = this.mesh(ped);
    this.pedestal.position.set(PEDESTAL.x, STAGE_Y, PEDESTAL.z);
    this.rig.add(this.pedestal);

    // The two spotlight beams, from high on the roofs down on to the mark, and the pool they make.
    for (const sx of [-1, 1]) {
      const from = new THREE.Vector3(sx * 7, 13, 5);
      const to = new THREE.Vector3(0, STAGE_Y, MARK_Z);
      const len = from.distanceTo(to);
      const g = this.geo(new THREE.CylinderGeometry(0.12, 1.25, len, 20, 1, true));
      g.translate(0, -len / 2, 0);
      const beam = new THREE.Mesh(g, this.beamMat);
      beam.position.copy(from);
      beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
      beam.renderOrder = 2;
      this.rig.add(beam);
    }
    this.pool = new THREE.MeshBasicMaterial({ color: 0x6a5a30, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false });
    const poolMesh = new THREE.Mesh(this.geo(new THREE.CircleGeometry(1.5, 32)), this.pool);
    poolMesh.rotation.x = -Math.PI / 2;
    poolMesh.position.set(0, STAGE_Y + 0.012, MARK_Z);
    poolMesh.renderOrder = 1;
    this.rig.add(poolMesh);

    // Confetti: thin cards in gold, cream and the winner's colours.
    this.confN = low ? 60 : quality === 'medium' ? 110 : 160;
    this.confetti = new THREE.InstancedMesh(this.geo(new THREE.BoxGeometry(0.09, 0.012, 0.06)), this.confMat, this.confN);
    this.confetti.frustumCulled = false;
    this.conf = new Float32Array(this.confN * 8);
    this.confetti.visible = false;
    this.rig.add(this.confetti, this.table, this.onStage);
  }

  private geo<T extends THREE.BufferGeometry>(g: T): T {
    this.geos.push(g);
    return g;
  }

  private mesh(b: BoxBuilder, mat: THREE.Material = this.mat): THREE.Mesh {
    const m = new THREE.Mesh(this.geo(b.build()), mat);
    m.receiveShadow = this.quality === 'high';
    return m;
  }

  private trophyOf(kind: AwardKind): THREE.Mesh {
    let t = this.trophies.get(kind);
    if (!t) {
      t = new THREE.Mesh(this.geo(trophyGeometry(kind)), this.goldMat);
      t.castShadow = this.quality === 'high';
      this.trophies.set(kind, t);
    }
    return t;
  }

  /**
   * The night's winners, all built now and, with the ground, drawn once (their programs linked, their meshes uploaded),
   * then hidden: a new award only shows what is ready, so the frame time stays flat through it.
   */
  prepare(winners: ReadonlyMap<AwardKind, StageWinner>, r: THREE.WebGLRenderer): void {
    for (const [kind, w] of winners) {
      if (this.cast.has(kind)) continue;
      const fb = new Footballer(w.def, w.kit, w.keeper);
      if (this.quality === 'high') fb.group.traverse((o) => (o.castShadow = true));
      fb.group.position.set(0, STAGE_Y, -1);
      this.onStage.add(fb.group);
      this.cast.set(kind, { fb, w });
      this.onStage.add(this.trophyOf(kind));
    }
    this.confetti.visible = true;
    this.cam.position.set(0, 2 + PITCH_Y, STAGE_Z + 10);
    this.cam.lookAt(0, PITCH_Y + 1, STAGE_Z);
    try {
      r.compile(this.scene, this.cam);
      drawOnce(r, this.scene, this.cam);
    } catch {
      // (A lost context: the runner hears of it and goes to the card.)
    }
    this.confetti.visible = false;
    for (const { fb } of this.cast.values()) fb.group.visible = false;
    for (const t of this.trophies.values()) this.onStage.remove(t);
  }

  /** The review: the stage empty, every trophy of the night lined up on the table, the crowd buzzing. */
  showReview(kinds: readonly AwardKind[]): void {
    this.clearWinner();
    this.table.clear();
    kinds.forEach((k, i) => {
      const t = this.trophyOf(k).clone();
      t.position.set(-3.1 + i * 0.8, STAGE_Y + 0.42, -1.05);
      t.scale.setScalar(1.15);
      this.table.add(t);
    });
    this.table.visible = true;
    this.pedestal.visible = false;
    this.confetti.visible = false;
    this.confOn = false;
    this.hype = 0.55;
  }

  /** An award: its trophy on the pedestal, its winner in the wings, the crowd on its feet. */
  showAward(kind: AwardKind, w: StageWinner): void {
    this.table.visible = false;
    this.pedestal.visible = true;
    this.clearWinner();
    this.trophy = this.trophyOf(kind);
    this.trophy.scale.setScalar(kind === 'pots' ? 1.3 : 1.55);
    this.onStage.add(this.trophy);
    this.keeper = w.keeper;
    let fb = this.cast.get(kind)?.fb;
    if (!fb) {
      fb = new Footballer(w.def, w.kit, w.keeper);
      if (this.quality === 'high') fb.group.traverse((o) => (o.castShadow = true));
      this.onStage.add(fb.group);
      this.cast.set(kind, { fb, w });
    }
    fb.group.visible = true;
    this.winner = fb;
    this.runPhase = 0;
    this.confetti.visible = false;
    this.confOn = false;
    this.hype = 0.6;
    // Gold, cream and his own colours.
    const cols = [GOLD, GOLD_L, 0xfbfbf4, w.kit.shirt, w.kit.shirt2, 0x46c36a];
    for (let i = 0; i < this.confN; i++) this.confetti.setColorAt(i, this.color.setHex(cols[i % cols.length]));
    if (this.confetti.instanceColor) this.confetti.instanceColor.needsUpdate = true;
  }

  private clearWinner(): void {
    if (this.winner) this.winner.group.visible = false;
    this.winner = null;
    if (this.trophy) this.onStage.remove(this.trophy);
    this.trophy = null;
  }

  private burst(): void {
    this.confOn = true;
    this.confetti.visible = true;
    const c = this.conf;
    for (let i = 0; i < this.confN; i++) {
      const o = i * 8;
      const r = (n: number) => ((Math.sin(i * 12.9898 + n * 78.233) * 43758.5453) % 1 + 1) % 1;
      c[o] = (r(1) - 0.5) * 7;
      c[o + 1] = 4.2 + r(2) * 3.2;
      c[o + 2] = MARK_Z + (r(3) - 0.5) * 3.4;
      c[o + 3] = (r(4) - 0.5) * 1.2;
      c[o + 4] = 0.8 + r(5) * 1.2;
      c[o + 5] = r(6) * 6.28;
      c[o + 6] = 2 + r(7) * 5;
      c[o + 7] = r(8) * 6.28;
    }
    // The roar: everyone up, arms in the air, the cameras going off all round the ground.
    this.hype = 1;
    this.stadium.flashBurst(40);
  }

  /**
   * Set the frame up. `beat`: 'review' or 'award', `k` through it, `time` the show's clock (s), `dt` the frame's step.
   * (The lens follows the frame's shape: World draws at its own size, read in draw.)
   */
  frame(beat: 'review' | 'award', k: number, time: number, dt: number): void {
    const wide = this.size.y > 0 ? this.size.x / this.size.y : 16 / 9;
    if (beat === 'review') reviewShot(k, this.shot);
    else {
      const m = awardMoment(k, this.m);
      this.poseWinner(m, time, dt);
      awardShot(k, m.x, wide, this.shot);
      if (m.lifted && !this.confOn) this.burst();
    }
    this.stepConfetti(dt);
    // The crowd: a roar at the lift (everyone up, arms in the air) that settles to a din.
    const st = this.stadium;
    if (this.hype > 0.75) this.hype = Math.max(0.75, this.hype - dt * 0.12);
    st.setHype(this.hype, this.hype, dt);
    this.flashT -= dt;
    if (this.flashT <= 0) {
      this.flashT = 0.35;
      st.flashBurst(this.hype > 0.8 ? 6 : 2);
    }
    st.update(dt, time);
    const sh = this.shot;
    const fov = wide < 1.3 ? sh.fov * 1.35 : sh.fov;
    if (this.cam.fov !== fov) {
      this.cam.fov = fov;
      this.cam.updateProjectionMatrix();
    }
    const o = this.rig.position;
    this.cam.position.set(sh.px + o.x, sh.py + o.y, sh.pz + o.z);
    this.cam.lookAt(sh.tx + o.x, sh.ty + o.y, sh.tz + o.z);
    this.pool.color.setHex(beat === 'award' ? 0x6a5a30 : 0x3a3220);
  }

  /** World.overlay: the show's step, then the picture, over the whole frame at the world's own size. */
  draw(r: THREE.WebGLRenderer): void {
    const now = performance.now();
    const dt = this.last < 0 ? 0 : Math.min(0.1, Math.max(0, (now - this.last) / 1000));
    this.last = now;
    r.getSize(this.size);
    if (this.size.x < 2 || this.size.y < 2) return;
    this.onFrame?.(dt);
    const aspect = this.size.x / this.size.y;
    if (Math.abs(this.cam.aspect - aspect) > 1e-3) {
      this.cam.aspect = aspect;
      this.cam.updateProjectionMatrix();
    }
    this.stadium.updateGlare(this.cam);
    r.setViewport(0, 0, this.size.x, this.size.y);
    r.render(this.scene, this.cam);
  }

  private poseWinner(m: AwardMoment, time: number, dt: number): void {
    const fb = this.winner;
    const t = this.trophy;
    if (!fb || !t) return;
    const g = fb.group;
    g.position.set(m.x, STAGE_Y, m.z);
    g.rotation.y = -Math.PI / 2 + m.yaw;
    const p = this.pose;
    p.dt = dt;
    p.keeper = this.keeper;
    p.y = 0;
    if (m.pose < 0) {
      this.runPhase = (this.runPhase + (m.speed * dt) / (STRIDE * 2)) % 1;
      p.state = PSTATE.move;
      p.speed = m.speed;
      p.runPhase = this.runPhase;
      p.stateT = time;
      p.kickT = 0;
      p.celebrate = 0;
    } else {
      p.state = PSTATE.celebrate;
      p.celebrate = CELEB.award;
      p.speed = 0;
      p.stateT = time;
      p.kickT = m.pose;
    }
    fb.pose(p, time);
    // His feet are on the stage (the pose may lift the group for a hop: keep it on the boards).
    g.position.y = Math.max(g.position.y, STAGE_Y);
    // The trophy: risen on its pedestal, then from there into his two hands (rig-local, like everything on the stage).
    const base = this.v.set(PEDESTAL.x, PEDESTAL.top - 0.25 * (1 - m.rise), PEDESTAL.z);
    let held = base;
    if (m.grab > 0) {
      this.rig.updateMatrixWorld(true);
      const r = fb.rig;
      const hl = this.rig.worldToLocal(r.armL.localToWorld(this.v2.set(0, HAND_Y, 0)));
      const hx = hl.x, hy = hl.y, hz = hl.z;
      const hr = this.rig.worldToLocal(r.armR.localToWorld(this.v2.set(0, HAND_Y, 0)));
      held = this.tmp.position.set((hx + hr.x) / 2, (hy + hr.y) / 2 - 0.1, (hz + hr.z) / 2);
      // Lifted: over his head, not in front of his face (the award pose's hands stop about his ears).
      const lift = m.pose < 0 ? 0 : smooth(0.45, 0.72, m.pose);
      held.y += lift * Math.max(0, STAGE_Y + CHAR_H * 0.98 - held.y);
      held.z += (m.z + 0.06 - held.z) * lift;
      held.lerpVectors(base, held, m.grab);
    }
    t.position.copy(held);
    const pop = m.rise < 1 ? 1 + Math.sin(m.rise * Math.PI) * 0.18 : 1;
    const sc = (this.trophy === this.trophies.get('pots') ? 1.3 : 1.55) * Math.max(0.001, smooth(0, 0.6, m.rise)) * pop;
    t.scale.setScalar(sc);
    t.rotation.y = m.grab > 0 ? Math.sin(time * 1.6) * 0.08 : (1 - m.rise) * 4 + Math.sin(time * 1.2) * 0.05;
  }

  private stepConfetti(dt: number): void {
    if (!this.confOn) return;
    const c = this.conf;
    const o3 = this.tmp;
    for (let i = 0; i < this.confN; i++) {
      const o = i * 8;
      // Falling slowly, swaying, spinning; back to the top when it reaches the grass.
      c[o + 5] += dt * 2.2;
      c[o] += (c[o + 3] + Math.sin(c[o + 5]) * 0.5) * dt;
      c[o + 1] -= c[o + 4] * dt;
      c[o + 7] += c[o + 6] * dt;
      if (c[o + 1] < 0.05) c[o + 1] = 6.5;
      o3.position.set(c[o], c[o + 1], c[o + 2]);
      o3.rotation.set(c[o + 7], c[o + 5], c[o + 7] * 0.6);
      o3.scale.setScalar(1);
      o3.updateMatrix();
      this.confetti.setMatrixAt(i, o3.matrix);
    }
    this.confetti.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.onFrame = null;
    this.clearWinner();
    for (const { fb } of this.cast.values()) fb.dispose();
    this.cast.clear();
    this.table.clear();
    this.stadium.group.removeFromParent();
    this.stadium.dispose();
    for (const g of this.geos) g.dispose();
    this.geos.length = 0;
    for (const m of [this.mat, this.goldMat, this.pool, this.beamMat, this.confMat]) m.dispose();
    this.scene.clear();
  }
}
