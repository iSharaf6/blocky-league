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
import { ParkSide, type ParkGap } from './park';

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
  /** 0..1 of the seats taken (on a park pitch: of the few dozen at the rail). */
  crowd?: number;
  /** On a park pitch: the scene has people of its own at the rail from one x to the other, in the first row or in both. */
  clear?: ParkGap;
  /** It is raining: umbrellas up at the rail. */
  wet?: boolean;
  parts?: StadiumParts;
  level?: number;
  /** At night: how far up the people and the stands are lit over a match's own dark (1: as in a match). */
  lit?: number;
}

/**
 * Your home ground (render/stadium.ts) exactly as you have built it, with its crowd in your colours, both ends yours, and
 * the shop's dressing on. Before the first stand goes up that is a park pitch: a rail, a tea hut, and the few dozen who
 * always come (park.ts), and never a stand you have not paid for.
 */
export class SceneGround {
  readonly stadium: Stadium;
  readonly trim: number;
  /** The people at the rail, on a park pitch (null: there is a stand behind that line). */
  readonly park: ParkSide | null = null;
  private readonly decor: StadiumDecor | null = null;

  constructor(scene: THREE.Object3D, cam: THREE.PerspectiveCamera, club: SceneClub, look: StageLook, o: GroundOptions) {
    const kit = stripeSafeKit(club.kit);
    const trim = (this.trim = trimColour(kit));
    const parts: StadiumParts | undefined = o.parts ?? club.parts;
    const level = o.level ?? club.level;
    const bare = parts ? !parts.main : level < 1;
    this.stadium = new Stadium({
      home: kit.shirt, away: kit.shirt, home2: trim, away2: trim, homeName: club.name, awayName: club.name, homeShort: club.short, awayShort: club.short,
      attendance: bare ? 0 : o.crowd ?? 1, crowdQuality: look.quality, bigMatch: false, level, parts,
      crests: [club.crest, club.crest], seed: 11, preview: true,
    });
    this.stadium.setTimeOfDay(o.time);
    this.stadium.setScore(0, 0, '');
    scene.add(this.stadium.group);
    if (bare) {
      this.park = new ParkSide(club, look, { night: o.time === 'night', crowd: o.crowd ?? 1, clear: o.clear, wet: o.wet });
      scene.add(this.park.group);
    }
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

  /** `hype` 0 standing about .. 1 jumping; `sad`: hands on heads (the park's; a stand has crowdMiss). */
  update(t: number, dt: number, hype: number, sad = 0): void {
    this.park?.at(t, hype, sad);
    this.stadium.setHype(hype, hype, dt);
    this.stadium.update(dt, t);
    this.decor?.update(dt, t, false);
  }

  /** In the picture, or not (a scene that cuts away indoors). */
  show(on: boolean): void {
    this.stadium.group.visible = on;
    if (this.park) this.park.group.visible = on;
  }

  dispose(): void {
    this.park?.dispose();
    this.decor?.dispose();
    this.stadium.group.removeFromParent();
    this.stadium.dispose();
  }
}
