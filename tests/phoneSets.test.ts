import { describe, expect, it } from 'vitest';
import { SQUAD_SKIN_IDS, defaultSave } from '../src/core/save';
import { BUNDLES, PHONE_PARTS, PHONE_SETS, buyItem, forThisBuild, shopItem, shopItems, soldHere } from '../src/meta/shop';
import { CATALOGUE } from '../src/platform/iap';
import { REMIND_HOUR, offerReminders, remindersFor } from '../src/meta/reminders';
import { comebackOf } from '../src/core/comebackState';

describe("the phone apps' own sets", () => {
  it('list exactly the parts their sets are made of', () => {
    const parts = BUNDLES.filter((b) => PHONE_SETS.includes(b.id)).flatMap((b) => b.parts.map((p) => `${p.cat}:${p.id}`));
    // (And the squad skins of the three sets a portal sells without them.)
    const squads = SQUAD_SKIN_IDS.map((id) => `look:${id}`);
    expect([...new Set([...parts, ...squads])].sort()).toEqual([...PHONE_PARTS].sort());
    expect(PHONE_PARTS).toHaveLength(28);
    for (const id of PHONE_SETS) expect(CATALOGUE.some((e) => e.set === id), id).toBe(true);
  });

  it('are neither sold nor listed on a portal, whose shop is whole without them', () => {
    const portal = soldHere(shopItems(), true);
    expect(portal.length).toBe(shopItems().length - PHONE_PARTS.length);
    expect(portal.some((it) => PHONE_PARTS.includes(`${it.cat}:${it.id}`))).toBe(false);
    // (Its sets are the six looks they always were.)
    for (const b of forThisBuild(BUNDLES, true)) expect(b.parts, b.id).toHaveLength(6);
    for (const b of forThisBuild(BUNDLES, true)) for (const p of b.parts) expect(portal.some((it) => it.cat === p.cat && it.id === p.id)).toBe(true);
  });

  it('can be had with coins from playing, part by part: nobody has to pay for one', () => {
    const save = defaultSave();
    for (const key of PHONE_PARTS) {
      const [cat, id] = key.split(':') as [Parameters<typeof shopItem>[0], string];
      const it = shopItem(cat, id)!;
      expect(it.price, key).toBeGreaterThan(0);
      save.coins = it.price;
      expect(buyItem(save, cat, id).ok, key).toBe(true);
    }
  });
});

describe('reminders on the phone', () => {
  const now = new Date(2026, 11, 21, 22, 40);

  it('are three at most, days apart, in the afternoon, and never for today', () => {
    const list = remindersFor(defaultSave(), now);
    expect(list.map((r) => Math.round((r.at.getTime() - new Date(2026, 11, 21, REMIND_HOUR).getTime()) / 864e5))).toEqual([1, 3, 7]);
    for (const r of list) expect(r.at.getHours()).toBe(REMIND_HOUR);
    expect(new Set(list.map((r) => r.id)).size).toBe(3);
  });

  it('say what is there, with no hurry and no guilt (children read them)', () => {
    for (const r of remindersFor(defaultSave(), now)) {
      expect(`${r.title} ${r.body}`).not.toMatch(/miss|hurry|last chance|don't|lose|only|!|\u2014|\u00b7/i);
      expect(r.body).not.toMatch(/undefined|NaN|\b0 /);
    }
  });

  it('are offered once, never on the first day', () => {
    const save = defaultSave();
    expect(offerReminders(save, '2026-12-21')).toBe(false);
    comebackOf(save).first = '2026-12-21';
    expect(offerReminders(save, '2026-12-21')).toBe(false);
    expect(offerReminders(save, '2026-12-22')).toBe(true);
    save.settings.reminders = false;
    expect(offerReminders(save, '2026-12-23')).toBe(false);
  });
});
