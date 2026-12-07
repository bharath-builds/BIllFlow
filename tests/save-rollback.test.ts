import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSeedData } from '../src/data/seed';
import { fillDemoShop, getState, startDemoShop, submitText } from '../src/state/store';

/** B6: a save the phone cannot store is rolled back and said out loud; nothing looks saved. */
describe('failed save is rolled back', () => {
  afterEach(() => vi.restoreAllMocks());

  it('a cash bill that cannot be stored leaves the bill open and says so', () => {
    startDemoShop({ ...createSeedData(Date.now()).settings, lang: 'hi' });
    fillDemoShop();
    submitText('daal 2 kilo 180', 'text');
    expect(getState().data.draft.items).toHaveLength(1);
    const billsBefore = getState().data.bills.length;

    // Storage full: every real write fails (the availability probe still works, so the app keeps using localStorage).
    const real = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k === '__billflow_probe__') return real.call(this, k, v);
      throw new DOMException('full', 'QuotaExceededError');
    });
    const r = submitText('cash', 'text');
    expect(r?.tone).toBe('error');
    expect(r?.mutated).toBe(false);
    expect(getState().data.bills.length).toBe(billsBefore);
    expect(getState().data.draft.items).toHaveLength(1);
    expect(getState().lastReceipt).toBeNull();
    expect(getState().toast?.tone).toBe('error');

    // Space freed: the same command now saves.
    vi.restoreAllMocks();
    submitText('cash', 'text');
    expect(getState().data.bills.length).toBe(billsBefore + 1);
    expect(getState().data.draft.items).toHaveLength(0);
  });
});
