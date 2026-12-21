/**
 * REMINDERS (the phone apps, and only for a player who asked for them): at most three, on the phone itself, set as he
 * leaves and taken back the moment he returns. Children play this, so each one says what is there and nothing else: no
 * hurry, no loss, nobody missing him. Never at night, never two in a day, and after a week away they stop.
 */
import type { SaveData } from '../core/save';
import { comebackOf } from '../core/comebackState';
import { MOTD_REWARD, tomorrowOf } from './comeback';

export interface Reminder {
  id: number;
  at: Date;
  title: string;
  body: string;
}

/** After school and before dinner, on the phone's own clock. */
export const REMIND_HOUR = 17;
/** The ids used, so all of them can be taken back. */
export const REMINDER_IDS = [101, 102, 103] as const;

/** `day` of the save's calendar (YYYY-MM-DD, local) as `now` has it. */
const localDayOf = (d: Date): string => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

function inDays(now: Date, n: number): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + n, REMIND_HOUR, 0, 0);
}

/** What to remind him of if he does not come back: tomorrow, in three days and in a week. */
export function remindersFor(save: SaveData, now: Date): Reminder[] {
  const tm = tomorrowOf(save, localDayOf(now));
  const g = tm.gift;
  const parts = [`${g.coins} coins`, ...(g.gems ? [`${g.gems} gems`] : []), ...(g.tokens ? ['a Scout Ticket'] : [])];
  const last = parts.pop();
  const what = parts.length ? `${parts.join(', ')} and ${last}` : last!;
  return [
    { id: REMINDER_IDS[0], at: inDays(now, 1), title: 'Your daily gift is ready', body: `Day ${g.step} of 7: ${what}.` },
    { id: REMINDER_IDS[1], at: inDays(now, 3), title: 'Match of the Day', body: `There is a new one today. Win it for ${MOTD_REWARD.coins} coins and ${MOTD_REWARD.gems} gems.` },
    { id: REMINDER_IDS[2], at: inDays(now, 7), title: 'New weekly objectives', body: 'Three new ones for your club. Your gift kept its place too.' },
  ];
}

/**
 * Offer them? Once ever, straight after he takes a gift on a second day or later: he has just seen what tomorrow's
 * holds, and he came back by himself, so it is worth something to him. The answer is kept either way (Settings changes it).
 */
export function offerReminders(save: SaveData, day: string): boolean {
  const first = comebackOf(save).first;
  return save.settings.reminders === undefined && first !== '' && first < day;
}
