import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { freeAllowed, freeSeconds, readFree, toggleFree } from '../src/timer';

const store = new Map<string, string>();
const NOON = new Date(2026, 10, 29, 12, 0, 0);

beforeEach(() => {
  store.clear();
  vi.useFakeTimers();
  vi.setSystemTime(NOON);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: (index: number) => [...store.keys()][index] ?? null,
    get length() {
      return store.size;
    },
  });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const advance = (ms: number) => vi.setSystemTime(Date.now() + ms);
const state = () => JSON.parse(store.get('serein:free') ?? 'null');

describe('daily free window', () => {
  it('counts only watched minutes and keeps them across a reload', () => {
    expect(freeSeconds()).toBe(2400);
    expect(freeAllowed()).toBe(false);

    toggleFree();
    expect(freeAllowed()).toBe(true);
    advance(10 * 60_000);
    expect(freeSeconds()).toBe(1800);

    toggleFree();
    expect(freeAllowed()).toBe(false);
    expect(state().remaining).toBe(1800_000);
    expect(state().since).toBeNull();

    // Closing the browser, or opening a new tab hours later, reads the same value.
    advance(3 * 3_600_000);
    expect(freeSeconds()).toBe(1800);
    expect(freeAllowed()).toBe(false);
  });

  it('stops letting blocked content through when the 40 minutes run out', () => {
    toggleFree();
    advance(39 * 60_000);
    expect(freeAllowed()).toBe(true);
    advance(60_000);
    expect(freeSeconds()).toBe(0);
    expect(readFree().since).toBeNull();
    expect(freeAllowed()).toBe(false);

    // A used-up window cannot be restarted before the next day.
    toggleFree();
    expect(freeAllowed()).toBe(false);
  });

  it('refills at local midnight, even if the window was still running', () => {
    const yesterday = new Date(NOON);
    yesterday.setDate(yesterday.getDate() - 1);
    const day = `${yesterday.getFullYear()}-${String(yesterday.getMonth() + 1).padStart(2, '0')}-${String(
      yesterday.getDate(),
    ).padStart(2, '0')}`;
    store.set('serein:free', JSON.stringify({ day, remaining: 1800_000, since: Date.now() }));

    expect(freeSeconds()).toBe(2400);
    expect(freeAllowed()).toBe(false);
    expect(state().since).toBeNull();
  });

  it('ignores a corrupt saved value', () => {
    store.set('serein:free', '{not json');
    expect(freeSeconds()).toBe(2400);
  });
});
