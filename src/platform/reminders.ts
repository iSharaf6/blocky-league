/**
 * The phone's own notifications for meta/reminders.ts: nothing leaves the phone and no server is involved. The apps only
 * (a portal build folds every caller away, main.ts APP).
 */
import type { Reminder } from '../meta/reminders';
import { REMINDER_IDS } from '../meta/reminders';

// (In a box: a plugin answers to `then` like a promise, so one handed out of an async function by itself is waited on for ever.)
const load = async () => ({ n: (await import('@capacitor/local-notifications')).LocalNotifications });
const ids = { notifications: REMINDER_IDS.map((id) => ({ id })) };

/** The system's own question, asked only after the player said yes to ours. False: he said no there, or it can't. */
export async function allowReminders(): Promise<boolean> {
  try {
    const { n } = await load();
    return (await n.requestPermissions()).display === 'granted';
  } catch {
    return false;
  }
}

/** Put these in place of whatever was set. */
export async function setReminders(list: readonly Reminder[]): Promise<void> {
  try {
    const { n } = await load();
    await n.cancel(ids);
    await n.schedule({
      notifications: list.map((r) => ({ id: r.id, title: r.title, body: r.body, schedule: { at: r.at, allowWhileIdle: false }, smallIcon: 'ic_stat_ball', iconColor: '#35B34A' })),
    });
  } catch {
    /* (Not allowed, or an older shell: none are set.) */
  }
}

/** He is here: nothing left to remind him of, and none left lying on the lock screen. */
export async function clearReminders(): Promise<void> {
  try {
    const { n } = await load();
    await n.cancel(ids);
    await n.removeAllDeliveredNotifications();
  } catch {
    /* (Nothing was set.) */
  }
}
