/** Daily window in which the blocklist is lifted. Wall-clock based, so it survives reloads. */
const KEY = 'serein:free';
export const FREE_MS = 40 * 60_000;

export type FreeState = {
  /** Local calendar day, so the window resets at local midnight. */
  day: string;
  /** Milliseconds left when the clock was last paused (or the anchor was set). */
  remaining: number;
  /** Timestamp the current run started, or null while paused. */
  since: number | null;
};

const today = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
    now.getDate(),
  ).padStart(2, '0')}`;
};

const blank = (): FreeState => ({ day: today(), remaining: FREE_MS, since: null });

function save(state: FreeState) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // storage blocked or full; this visit still works from memory
  }
}

/**
 * Settles the daily reset and an expired run. While running, `remaining` is derived
 * from the anchor but not rewritten, so a tick costs no storage write.
 */
export function readFree(): FreeState {
  let state: FreeState;
  try {
    const parsed = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    state =
      parsed && typeof parsed.day === 'string' && typeof parsed.remaining === 'number'
        ? {
            day: parsed.day,
            remaining: parsed.remaining,
            since: typeof parsed.since === 'number' ? parsed.since : null,
          }
        : blank();
  } catch {
    return blank();
  }

  if (state.day !== today()) {
    const reset = blank();
    save(reset);
    return reset;
  }

  if (state.since !== null) {
    const left = Math.max(0, state.remaining - (Date.now() - state.since));
    if (left === 0) {
      state = { day: state.day, remaining: 0, since: null };
      save(state);
    } else {
      state = { ...state, remaining: left };
    }
  }
  return state;
}

export const freeAllowed = () => {
  const state = readFree();
  return state.since !== null && state.remaining > 0;
};

export const freeSeconds = () => Math.ceil(readFree().remaining / 1000);

/** One button: start when paused, pause when running. An empty window cannot start. */
export function toggleFree(): FreeState {
  const state = readFree();
  if (state.since !== null) state.since = null;
  else if (state.remaining > 0) state.since = Date.now();
  save(state);
  return state;
}
