import { afterEach, describe, expect, it, vi } from 'vitest';

/** A plugin as Capacitor hands it out: a proxy that answers to any name, `then` included, and never settles for that one. */
const calls: [string, unknown][] = [];
let granted = 'granted';
vi.mock('@capacitor/local-notifications', () => ({
  LocalNotifications: new Proxy({}, {
    get: (_t, name: string) => (arg: unknown) => {
      calls.push([name, arg]);
      if (name === 'then') return Promise.reject(new Error('"LocalNotifications.then()" is not implemented on ios'));
      return Promise.resolve(name === 'requestPermissions' ? { display: granted } : undefined);
    },
  }),
}));
import { remindersFor } from '../src/meta/reminders';
import { defaultSave } from '../src/core/save';
import { allowReminders, clearReminders, setReminders } from '../src/platform/reminders';

const soon = <T>(p: Promise<T>) => Promise.race([p.then((v) => v ?? 'done'), new Promise((r) => setTimeout(() => r('HUNG'), 500))]);

describe('reminders through the real plugin', () => {
  afterEach(() => { calls.length = 0; granted = 'granted'; });

  it('reach the phone: three set in place of the old ones, and all taken back', async () => {
    const list = remindersFor(defaultSave(), new Date(2026, 11, 21, 12));
    expect(await soon(setReminders(list))).toBe('done');
    expect(calls.map((c) => c[0])).toEqual(['cancel', 'schedule']);
    const sent = (calls[1][1] as { notifications: { id: number; title: string; schedule: { at: Date } }[] }).notifications;
    expect(sent.map((n) => [n.id, n.title, n.schedule.at])).toEqual(list.map((r) => [r.id, r.title, r.at]));
    calls.length = 0;
    expect(await soon(clearReminders())).toBe('done');
    expect(calls.map((c) => c[0])).toEqual(['cancel', 'removeAllDeliveredNotifications']);
  });

  it('are on only when the phone itself says yes', async () => {
    expect(await soon(allowReminders())).toBe(true);
    granted = 'denied';
    expect(await soon(allowReminders())).toBe(false);
  });
});
