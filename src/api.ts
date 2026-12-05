import appConfig from '../config/app.json';
import type { Topic, Video } from '../api/filters';

export type Limits = {
  perTopic: number;
  homeTotal: number;
  searchResults: number;
  minDurationSec: number;
  cacheHours: number;
  searchCacheHours: number;
  savedSearches: number;
  manualRefreshMinutes: number;
};

export const app = appConfig as unknown as {
  appName: string;
  channels?: string[];
  blocked?: string[];
  study?: string[];
  leisure?: {
    query: string;
    tabs: { id: string; label: string; match: string[] }[];
  };
  topics: Topic[];
  community: CommunityLink[];
  resources: CommunityLink[];
  exam: { label: string; date: string };
  limits: Limits;
};

export type TopicState = {
  items: Video[];
  fetchedAt: number;
  source: 'api' | 'fixtures';
  error?: boolean;
  reason?: 'not_study';
};

export type ChannelState = TopicState & { title: string };

export type CommunityLink = { label: string; href: string; note: string };

export type HistoryEntry = {
  video: Video;
  watchedAt: number;
  /** Seconds in, when the player reported a position. */
  position?: number;
  duration?: number;
};

const CACHE = 'serein:v1:';
const OPENED = 'serein:opened';
const REFRESH = 'serein:refresh:';
const HISTORY = 'serein:history';
const WATCHLATER = 'serein:v1:watchlater';
const RATE = 'serein:rate';
const MOMENTS = CACHE + 'moments:';

export type Moment = { videoId: string; seconds: number; at: number };

export function readCache(topicId: string): TopicState | null {
  try {
    const raw = localStorage.getItem(CACHE + topicId);
    return raw ? (JSON.parse(raw) as TopicState) : null;
  } catch {
    return null;
  }
}

export function writeCache(topicId: string, state: TopicState) {
  try {
    localStorage.setItem(CACHE + topicId, JSON.stringify({ ...state, error: undefined }));
  } catch {
    // storage full or blocked; the in-memory copy still works for this visit
  }
}

export function isStale(state: TopicState, hours = app.limits.cacheHours) {
  return Date.now() - state.fetchedAt > hours * 3_600_000;
}

const SAVED = 'saved:';

/** Search, channel and single-video answers, kept so a reload costs no quota. */
export function readSaved<T extends TopicState = TopicState>(
  key: string,
  hours = app.limits.searchCacheHours,
): T | null {
  const state = readCache(SAVED + key);
  return state && !isStale(state, hours) ? (state as T) : null;
}

export function writeSaved(key: string, state: TopicState) {
  // Trim first, so a full store still has room for this answer.
  pruneSaved(app.limits.savedSearches - 1);
  writeCache(SAVED + key, state);
}

function pruneSaved(keep: number) {
  try {
    const prefix = CACHE + SAVED;
    const entries: { key: string; at: number }[] = [];
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (!key || !key.startsWith(prefix)) continue;
      const raw = localStorage.getItem(key);
      entries.push({ key, at: raw ? Number(JSON.parse(raw).fetchedAt) || 0 : 0 });
    }
    entries.sort((a, b) => b.at - a.at);
    for (const entry of entries.slice(keep)) localStorage.removeItem(entry.key);
  } catch {
    // storage blocked or full; the in-memory copy still works for this visit
  }
}

async function request(params: Record<string, string>): Promise<TopicState> {
  const query = new URLSearchParams(params).toString();
  const response = await fetch(`/api/videos?${query}`);
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `http_${response.status}`);
  }
  return (await response.json()) as TopicState;
}

export const fetchTopic = (topicId: string, refresh = false, free = false) => {
  const params: Record<string, string> = { topic: topicId };
  if (refresh) params.refresh = '1';
  if (free) params.free = '1';
  // `gate` is not read by the handler; it only keeps the empty answer the old study
  // gate returned for the window feed out of the CDN cache.
  if (topicId === 'leisure-all') params.gate = '2';
  return request(params);
};

export const fetchSearch = (
  text: string,
  sort: 'relevance' | 'newest' = 'relevance',
  free = false,
  refresh = false,
) => {
  // `gate` is not read by the handler; it only keeps answers fetched under the old study
  // gate out of the CDN cache for one hour after this rule changed. (`v` would be taken
  // as a single-video id.)
  const params: Record<string, string> = { q: text, gate: '2' };
  if (sort === 'newest') params.sort = sort;
  if (free) params.free = '1';
  if (refresh) params.refresh = '1';
  return request(params);
};

export const fetchChannel = (id: string, free = false) =>
  request(free ? { channel: id, free: '1' } : { channel: id }) as Promise<ChannelState>;

export const fetchVideo = (id: string, free = false) =>
  request(free ? { v: id, free: '1' } : { v: id });

export function readOpened(): Set<string> {
  try {
    return new Set<string>(JSON.parse(localStorage.getItem(OPENED) ?? '[]'));
  } catch {
    return new Set();
  }
}

export function markOpened(id: string) {
  const ids = [...readOpened(), id].slice(-500);
  try {
    localStorage.setItem(OPENED, JSON.stringify(ids));
  } catch {
    // ignore
  }
}

export function readRate(): number {
  try {
    const raw = localStorage.getItem(RATE);
    const rate = raw === null ? 1 : Number(raw);
    return [1, 1.25, 1.5].includes(rate) ? rate : 1;
  } catch {
    return 1;
  }
}

export function setRate(rate: number) {
  try {
    localStorage.setItem(RATE, String([1, 1.25, 1.5].includes(rate) ? rate : 1));
  } catch {
    // storage blocked or full; this visit still works
  }
}

/** Timestamp pins inside one lecture, no text, capped so storage stays small. */
export function readMoments(id: string): Moment[] {
  try {
    const raw = JSON.parse(localStorage.getItem(MOMENTS + id) ?? '[]');
    return Array.isArray(raw) ? (raw as Moment[]).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function addMoment(id: string, seconds: number) {
  const at = Date.now();
  const next = [{ videoId: id, seconds: Math.max(0, Math.floor(seconds)), at }, ...readMoments(id)];
  try {
    localStorage.setItem(MOMENTS + id, JSON.stringify(next.slice(0, 20)));
  } catch {
    // storage blocked or full
  }
  return at;
}

export function removeMoment(id: string, at: number) {
  try {
    const next = readMoments(id).filter((moment) => moment.at !== at);
    localStorage.setItem(MOMENTS + id, JSON.stringify(next));
  } catch {
    // storage blocked or full
  }
}

/** Videos the owner parked for later, newest first, independent of the daily window. */
export function readWatchLater(): Video[] {
  try {
    const raw = JSON.parse(localStorage.getItem(WATCHLATER) ?? '[]');
    return Array.isArray(raw) ? (raw as Video[]) : [];
  } catch {
    return [];
  }
}

export function isWatchLater(id: string) {
  return readWatchLater().some((video) => video.id === id);
}

/** Returns true when the video is now saved, false when it was removed. */
export function toggleWatchLater(video: Video) {
  const items = readWatchLater();
  const saved = items.some((item) => item.id === video.id);
  const next = saved
    ? items.filter((item) => item.id !== video.id)
    : [video, ...items].slice(0, 60);
  try {
    localStorage.setItem(WATCHLATER, JSON.stringify(next));
  } catch {
    // storage full or blocked; this visit still works
  }
  return !saved;
}

export function readHistory(): HistoryEntry[] {
  try {
    const raw = JSON.parse(localStorage.getItem(HISTORY) ?? '[]');
    return Array.isArray(raw) ? (raw as HistoryEntry[]) : [];
  } catch {
    return [];
  }
}

export function markWatched(video: Video) {
  try {
    const entries = readHistory();
    // Keep where the last session stopped; this call only moves the entry to the top.
    const previous = entries.find((entry) => entry.video.id === video.id);
    const rest = entries.filter((entry) => entry.video.id !== video.id);
    localStorage.setItem(
      HISTORY,
      JSON.stringify(
        [
          {
            video,
            watchedAt: Date.now(),
            position: previous?.position,
            duration: previous?.duration,
          },
          ...rest,
        ].slice(0, 60),
      ),
    );
  } catch {
    // storage full or blocked
  }
}

/** Remember how far playback got, so the next open can resume there. */
export function markProgress(id: string, position: number, duration: number) {
  try {
    const entries = readHistory();
    const entry = entries.find((item) => item.video.id === id);
    if (!entry) return;
    entry.position = Math.floor(position);
    entry.duration = Math.floor(duration);
    localStorage.setItem(HISTORY, JSON.stringify(entries));
  } catch {
    // storage full or blocked
  }
}

export function clearProgress(id: string) {
  try {
    const entries = readHistory();
    const entry = entries.find((item) => item.video.id === id);
    if (!entry || entry.position === undefined) return;
    delete entry.position;
    delete entry.duration;
    localStorage.setItem(HISTORY, JSON.stringify(entries));
  } catch {
    // storage full or blocked
  }
}

export function canRefresh(topicId: string) {
  try {
    const last = Number(localStorage.getItem(REFRESH + topicId) ?? 0);
    return Date.now() - last > app.limits.manualRefreshMinutes * 60_000;
  } catch {
    return true;
  }
}

export function markRefresh(topicId: string) {
  try {
    localStorage.setItem(REFRESH + topicId, String(Date.now()));
  } catch {
    // ignore
  }
}

export type ThemeChoice = 'light' | 'dark' | 'auto';

export function readTheme(): ThemeChoice {
  const value = document.documentElement.dataset.themeChoice;
  return value === 'dark' || value === 'light' ? value : 'auto';
}

export function setTheme(choice: ThemeChoice) {
  const dark =
    choice === 'dark' ||
    (choice === 'auto' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.themeChoice = choice;
  try {
    localStorage.setItem('serein:theme', choice);
  } catch {
    // ignore
  }
}
