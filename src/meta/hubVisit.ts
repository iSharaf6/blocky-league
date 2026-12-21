/**
 * WHAT MAY STOP YOU ON THE HUB (the owner is impatient, and after his third match deadline day, NEW: STAFF, a sponsor and
 * the sponsor's OK came one after the other): ONE thing a visit, the most useful first, and the rest wait for the next.
 *
 * - A VISIT runs from walking in (from the menu, or after a match) to walking out for either. Going into the squad or the
 *   market and coming back is the same visit.
 * - Its one interruption is a scene of its own, a new part of the ground opening, or an event card with an answer to give.
 * - News with nothing to answer (an objective done, a record, a legacy level) never stops anybody: it is one line at the
 *   top of the screen, and a feature or a part of the ground that has opened is a NEW on the tile it is about, until
 *   that tile is opened.
 *
 * Pure rules over the career as it is saved, no DOM: ui/career.ts and ui/glory.ts draw them.
 */
import { pendingEvent, type EventCard, type EventKind } from './events';
import { MATCHDAYS, type CareerState } from './career';
import type { StoryMoment } from './story';

/** One visit's one interruption. */
export class HubVisit {
  private used = false;

  /** Walked in from the menu, or back from a match. `used`: something is already on its way over it (a forfeit's scene). */
  begin(used = false): void {
    this.used = used;
  }

  /** May this one play? The first to ask gets it. */
  take(): boolean {
    if (this.used) return false;
    this.used = true;
    return true;
  }

  get free(): boolean {
    return !this.used;
  }
}

/** Most useful first: what changes your next match, then what you could lose, then a gift, then a pleasant afternoon. */
export const CARD_ORDER: readonly EventKind[] = [
  'injury', 'ultimatum', 'contract', 'bid', 'bench', 'clash', 'youth', 'sponsor', 'mentor', 'protest', 'festival', 'press', 'training', 'community',
];
/** A card that has waited this many matchdays goes first, whatever it is: nothing waits for ever. */
export const CARD_WAITS = 4;

const dayOf = (season: number, md: number): number => season * MATCHDAYS + md;

/** The card for this visit: the most useful of those waiting (the oldest of a kind), or one that has waited long enough. */
export function usefulCard(state: CareerState): EventCard | null {
  // (pendingEvent first: it throws out the cards that no longer mean anything.)
  if (!pendingEvent(state)) return null;
  const now = dayOf(state.season?.number ?? 0, state.season?.matchday ?? 0);
  const rank = (c: EventCard): number => {
    if (now - dayOf(c.season, c.md) >= CARD_WAITS) return -1;
    const i = CARD_ORDER.indexOf(c.kind);
    return i < 0 ? CARD_ORDER.length : i;
  };
  return state.events.queue.reduce((best, c) => (rank(c) < rank(best) ? c : best));
}

// ------------------------------------------------------------------ news with nothing to answer

/** The tiles on the hub a NEW can sit on. */
export type HubTile = 'squad' | 'train' | 'staff' | 'stadium';

/** What each feature that opens (meta/week.ts UNLOCKS, by its title) is about. SIM THIS MATCH is its own button beside PLAY. */
const TILE_OF: { readonly [title: string]: HubTile } = {
  'NEW: TEAM TALK': 'squad', 'NEW: ROTATE': 'squad', 'NEW: STAFF': 'staff', 'NEW: SCOUTS': 'staff', 'SCOUT REPORT': 'staff',
  'NEW: TRAINING FOCUS': 'train', 'NEW: MENTORS': 'train', 'LESSON LEARNED': 'train',
};

const NEW = 'new:';

/** Which tile a moment is about, if any. */
export function tileOf(m: StoryMoment): HubTile | null {
  return m.kind === 'build' ? 'stadium' : TILE_OF[m.title] ?? null;
}

export function isNew(state: CareerState, tile: HubTile): boolean {
  return state.events.last[NEW + tile] !== undefined;
}

/** Its tile has been opened: it is not new any more. True when there was a badge to take off. */
export function seenTile(state: CareerState, tile: string): boolean {
  if (state.events.last[NEW + tile] === undefined) return false;
  delete state.events.last[NEW + tile];
  return true;
}

/** Worth saying first. */
const LINE_ORDER: readonly StoryMoment['kind'][] = ['trophy', 'legacy', 'board', 'record', 'milestone', 'farewell', 'rival', 'build', 'academy'];
/** Lines a visit: two short ones are read, five are not. */
export const LINES_MAX = 2;

const fmt = (n: number): string => Math.round(n).toLocaleString('en-US');

/** The same news once: of several biggest wins of the season only the last is still the record. */
export function freshest(list: readonly StoryMoment[]): StoryMoment[] {
  const same = (m: StoryMoment): string => (m.kind === 'record' ? `${m.title}|${m.text.split(':')[0].replace(/^.* IS YOUR/, 'IS YOUR')}` : m.kind === 'legacy' ? 'legacy' : `${m.title}|${m.text}`);
  return list.filter((m, i) => !list.slice(i + 1).some((x) => same(x) === same(m)));
}

/** One moment as one line: "OBJECTIVE DONE: FINISH TOP 2 +200 COINS", "NEW STAFF: HIRE AN ASSISTANT COACH IN MY CLUB". */
export function lineOf(m: StoryMoment): string {
  return `${m.title.replace(/^NEW: /, 'NEW ')}: ${m.text}${m.coins ? ` +${fmt(m.coins)} COINS` : ''}`;
}

/**
 * Everything waiting to be told, told: a NEW on the tiles it is about, and the lines to show (the best LINES_MAX, the
 * coins of the objectives added into one). The queue is empty after it. `keep`: moments that still wait for a scene of
 * their own.
 */
export function tellNews(state: CareerState, keep: (m: StoryMoment) => boolean = () => false): string[] {
  const all = state.story.moments;
  if (!all.length) return [];
  state.story.moments = all.filter(keep);
  const told = freshest(all.filter((m) => !keep(m)));
  for (const m of all) {
    const tile = tileOf(m);
    if (tile) state.events.last[NEW + tile] = state.events.clock;
  }
  const done = told.filter((m) => m.title === 'OBJECTIVE DONE');
  const lines = told
    // (A card of its own says it better: meta/events.ts youthCard, and the hub's own NEW.)
    .filter((m) => m.title !== 'ACADEMY HERO' && (done.length < 2 || m.title !== 'OBJECTIVE DONE'))
    .map((m) => ({ m, text: lineOf(m) }));
  if (done.length > 1) lines.push({ m: done[0], text: `${done.length} OBJECTIVES DONE: +${fmt(done.reduce((n, m) => n + (m.coins ?? 0), 0))} COINS` });
  const rank = (m: StoryMoment): number => LINE_ORDER.indexOf(m.kind);
  return lines.sort((a, b) => rank(a.m) - rank(b.m)).slice(0, LINES_MAX).map((l) => l.text);
}
