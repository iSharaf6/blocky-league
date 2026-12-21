import type { DecorStyle } from '../../meta/style';
import { stripeSafeKit } from '../../core/noStripeClash';
import type { Kit, PlayerDef } from '../../sim/types';
import { Stadium, type StadiumParts } from '../stadium';
import { StadiumDecor } from '../stadiumStyle';
import { sceneSky } from '../worlds';
import { trimColour } from '../unveilStage';
import type { StageLook } from '../sceneStage';
import type { TimeOfDay } from '../world';
import type * as THREE from 'three';

/** Your club, as every scene wants it: its people in what they wear, its crest, its ground as built. */
export interface SceneClub {
  name: string;
  short: string;
  /** The club's own strip (the fans wear it) and the one the team wears: premium kit, looks and squad skin on. */
  kit: Kit;
  strip: Kit;
  /** The eleven, then the bench; the captain (the best outfield man of the eleven). */
  squad: readonly PlayerDef[];
  captain: PlayerDef;
  crest: Int32Array;
  level: number;
  parts?: StadiumParts;
  decor: DecorStyle | null;
}

export interface GroundOptions {
  time: TimeOfDay;
  /** 0..1 of the seats taken. */
  crowd?: number;
  /** Put up the small main stand on a ground that has none, so there is somebody to play to. */
  stand?: boolean;
  parts?: StadiumParts;
  level?: number;
  /** At night: how far up the people and the stands are lit over a match's own dark (1: as in a match). */
  lit?: number;
}

/** Your home ground (render/stadium.ts) with its crowd in your colours, both ends yours, and the shop's dressing on. */
export class SceneGround {
  readonly stadium: Stadium;
  readonly trim: number;
  private readonly decor: StadiumDecor | null = null;

  constructor(scene: THREE.Object3D, cam: THREE.PerspectiveCamera, club: SceneClub, look: StageLook, o: GroundOptions) {
    const kit = stripeSafeKit(club.kit);
    const trim = (this.trim = trimColour(kit));
    const parts: StadiumParts | undefined = o.parts ?? club.parts;
    this.stadium = new Stadium({
      home: kit.shirt, away: kit.shirt, home2: trim, away2: trim, homeName: club.name, awayName: club.name, homeShort: club.short, awayShort: club.short,
      attendance: o.crowd ?? 1, crowdQuality: look.quality, bigMatch: false, level: o.level ?? Math.max(1, club.level),
      parts: parts && o.stand !== false && !parts.main ? { ...parts, main: 1 } : parts,
      crests: [club.crest, club.crest], seed: 11, preview: true,
    });
    this.stadium.setTimeOfDay(o.time);
    this.stadium.setScore(0, 0, '');
    scene.add(this.stadium.group);
    if (o.lit && o.time === 'night') {
      const m = this.stadium.decorAnchors().mats;
      m?.crowd.forEach((x) => x.color.multiplyScalar(o.lit!));
      m?.banners.forEach((x) => x.color.multiplyScalar(o.lit!));
      m?.stand.color.multiplyScalar(o.lit * 2);
    }
    if (club.decor) {
      try {
        this.decor = new StadiumDecor(this.stadium.decorAnchors(), club.decor, null, cam, sceneSky(scene));
        this.decor.setTimeOfDay(o.time);
      } catch {
        this.decor = null;
      }
    }
  }

  update(t: number, dt: number, hype: number): void {
    this.stadium.setHype(hype, hype, dt);
    this.stadium.update(dt, t);
    this.decor?.update(dt, t, false);
  }

  dispose(): void {
    this.decor?.dispose();
    this.stadium.group.removeFromParent();
    this.stadium.dispose();
  }
}
