/**
 * THE TEAM TALK's choice: how the dressing room feels, which you see on their faces before you say anything, and
 * three ways to say it. Whichever you pick the talk does what it always did (meta/morale.ts teamTalk: everyone's morale
 * up, and a point on the pitch for the next match); the one that suits their mood is worth a little more morale.
 */
import type { CareerState } from '../../meta/career';
import { addMorale, squadMorale, MORALE_LOW, talkWait, teamTalk } from '../../meta/morale';
import { overall, type PlayerDef } from '../../sim/types';

export type TalkStyle = 'fire' | 'calm' | 'laugh';
export const TALK_STYLES: readonly TalkStyle[] = ['fire', 'calm', 'laugh'];
export const TALK_LABEL: { readonly [s in TalkStyle]: string } = { fire: 'FIRE THEM UP', calm: 'KEEP IT CALM', laugh: 'MAKE THEM LAUGH' };

/** Half asleep, shaking with nerves, or down in the dumps: as drawn on every face in the room. */
export type TalkMood = 'sleepy' | 'nervous' | 'sad';
/** What each needs to hear. */
export const SUITS: { readonly [m in TalkMood]: TalkStyle } = { sleepy: 'fire', nervous: 'calm', sad: 'laugh' };
/** Said after the talk, so the next one is easier to read. */
export const MOOD_WAS: { readonly [m in TalkMood]: string } = { sleepy: 'THEY WERE SLEEPY', nervous: 'THEY WERE NERVOUS', sad: 'THEY WERE SAD' };

/** The extra morale for the talk that suits them. */
export const TALK_SUITS_LIFT = 3;

const average = (squad: readonly PlayerDef[]): number => {
  const xi = squad.slice(0, 11);
  return xi.length ? xi.reduce((s, p) => s + overall(p), 0) / xi.length : 0;
};

/**
 * The room's mood, from what the club is going through: low morale (or two defeats on the run) and they are sad; a side
 * better than yours next, or a knockout tie, and they are nervous; else they have got a bit too comfortable.
 */
export function moodFor(at: { morale: number; form: readonly string[]; mine: number; theirs: number; knockout: boolean }): TalkMood {
  const [a, b] = [at.form[at.form.length - 1], at.form[at.form.length - 2]];
  if (at.morale <= MORALE_LOW + 8 || (a === 'L' && b === 'L')) return 'sad';
  if (at.knockout || at.theirs > at.mine + 1) return 'nervous';
  // (Won the last two: feet up. Anything in between goes by how the last one went.)
  if (a === 'W' || at.theirs < at.mine - 3) return 'sleepy';
  return a === 'L' ? 'sad' : at.theirs >= at.mine - 1 ? 'nervous' : 'sleepy';
}

/** The same, read off the career. `next`: the side you meet next and whether it is a knockout (null: nobody known). */
export function talkMood(state: CareerState, next: { squad: readonly PlayerDef[]; knockout: boolean } | null): TalkMood {
  const club = state.club;
  if (!club) return 'sleepy';
  const mine = average(club.squad);
  return moodFor({
    morale: squadMorale(club), form: state.story.form as readonly string[], mine,
    theirs: next ? average(next.squad) : mine - 2, knockout: !!next?.knockout,
  });
}

export interface TalkResult {
  style: TalkStyle;
  mood: TalkMood;
  suits: boolean;
  /** Morale the talk gave everyone, and the extra for reading the room (0 when it did not suit). */
  lift: number;
  extra: number;
}

/** Can it be given now (the button on the squad screen is off otherwise)? */
export function talkReady(state: CareerState): boolean {
  return !!state.club && talkWait(state) === 0 && !state.events.talk;
}

/** Give the talk. Null when it is not ready (nothing changes). */
export function giveTalk(state: CareerState, style: TalkStyle, mood: TalkMood): TalkResult | null {
  const lift = teamTalk(state);
  if (!lift || !state.club) return null;
  const suits = SUITS[mood] === style;
  if (suits) for (const p of state.club.squad) addMorale(p, TALK_SUITS_LIFT);
  return { style, mood, suits, lift, extra: suits ? TALK_SUITS_LIFT : 0 };
}
