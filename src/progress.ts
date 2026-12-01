// Reading the player's own progress reports. Pure so it can be tested without a browser.

export type Progress = { position: number; duration: number };

/** Below this many seconds in, starting at the beginning is what people want. */
const MIN_RESUME = 20;
/** Inside this many seconds of the end, the video counts as finished. */
const END_GAP = 30;

export function resumeAt(position: number, duration: number): number | undefined {
  if (!Number.isFinite(position) || !Number.isFinite(duration)) return undefined;
  if (duration <= 0 || position < MIN_RESUME) return undefined;
  if (duration - position <= END_GAP) return undefined;
  return Math.floor(position);
}

/** The player posts JSON like `{ event: "infoDelivery", info: { currentTime, duration } }`. */
export function readProgress(data: unknown): Progress | null {
  if (typeof data !== 'object' || data === null) return null;
  const info = (data as { info?: unknown }).info;
  if (typeof info !== 'object' || info === null) return null;
  const { currentTime, duration } = info as { currentTime?: unknown; duration?: unknown };
  if (typeof currentTime !== 'number' || typeof duration !== 'number') return null;
  if (!Number.isFinite(currentTime) || !Number.isFinite(duration) || duration <= 0) return null;
  return { position: currentTime, duration };
}

export function isFinished(progress: Progress): boolean {
  return progress.duration - progress.position <= END_GAP;
}

const SKIP = 10;

/** Where a ten-second skip lands, clamped so it never seeks past either end. */
export function skipTo(position: number, direction: -1 | 1, duration?: number): number {
  const from = Number.isFinite(position) ? position : 0;
  const at = from + direction * SKIP;
  if (direction < 0) return Math.max(0, at);
  const end = duration !== undefined && Number.isFinite(duration) && duration > 0
    ? Math.max(0, duration - 1)
    : undefined;
  return end === undefined ? at : Math.min(at, end);
}

export const RATES = [1, 1.25, 1.5] as const;

export function normalizeRate(value: unknown): number {
  const rate = typeof value === 'number' ? value : Number(value);
  return RATES.find((allowed) => allowed === rate) ?? 1;
}

/** Same widget channel as the listening handshake, with the official rate command. */
export const speedCommand = (rate: number) => ({
  event: 'command',
  id: 1,
  channel: 'widget',
  func: 'setPlaybackRate',
  args: [normalizeRate(rate)],
});
