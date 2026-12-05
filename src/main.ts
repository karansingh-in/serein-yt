import './styles.css';
import { blockedTitle, searchUnlocked, studyAllowed } from '../api/filters';
import type { Video } from '../api/filters';
import {
  app,
  canRefresh,
  clearProgress,
  fetchChannel,
  fetchSearch,
  fetchTopic,
  fetchVideo,
  isStale,
  markOpened,
  markProgress,
  markRefresh,
  markWatched,
  readCache,
  readHistory,
  readOpened,
  readSaved,
  readTheme,
  readMoments,
  addMoment,
  removeMoment,
  readRate,
  setRate,
  readWatchLater,
  isWatchLater,
  setTheme,
  toggleWatchLater,
  writeCache,
  writeSaved,
} from './api';
import {
  isFinished,
  normalizeRate,
  readProgress,
  resumeAt,
  skipTo,
  speedCommand,
} from './progress';
import { freeAllowed, freeSeconds, toggleFree } from './timer';
import type { ChannelState, ThemeChoice } from './api';
import * as views from './views';

const main = document.getElementById('main') as HTMLElement;
const bar = document.getElementById('bar') as HTMLElement;
const form = document.getElementById('search-form') as HTMLFormElement;
const input = document.getElementById('q') as HTMLInputElement;
const countdown = document.getElementById('countdown');
const themeToggle = document.getElementById('theme-toggle');
const freeButton = document.getElementById('free') as HTMLButtonElement | null;
const freeTime = document.getElementById('free-time');

/** The same rule the API uses, so a paused window hides every non-study row at once. */
function isRestricted(video: Video) {
  return !studyAllowed(video, app.channels ?? [], app.study ?? [], app.blocked ?? []);
}

const visible = (items: Video[]) => (freeAllowed() ? items : items.filter((v) => !isRestricted(v)));

/** Search follows the query: a study phrase or "one shot" unlocks it, blocked titles never. */
function visibleSearch(items: Video[], query: string) {
  if (freeAllowed()) return items;
  const unlocked = searchUnlocked(query, app.study ?? []);
  if (!unlocked) return visible(items);
  return items.filter((video) => !blockedTitle(video.title, app.blocked ?? []));
}

/** A short, local-only celebration when the daily window starts. */
function sparkle() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const host = document.createElement('div');
  host.className = 'sparkles';
  host.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.className = 'sparkles__label';
  label.textContent = 'enjoyment time';
  host.append(label);
  for (let index = 0; index < 12; index += 1) {
    const bit = document.createElement('i');
    if (index % 3 === 0) bit.className = 'is-heart';
    const angle = (index / 12) * Math.PI * 2;
    const distance = 90 + (index % 3) * 24;
    bit.style.setProperty('--x', `${Math.round(Math.cos(angle) * distance)}px`);
    bit.style.setProperty('--y', `${Math.round(Math.sin(angle) * distance + 36)}px`);
    bit.style.animationDelay = `${index * 20}ms`;
    host.append(bit);
  }
  document.body.append(host);
  window.setTimeout(() => host.remove(), 1300);
}

let freeWasRunning = freeAllowed();
let moodWasRunning = freeWasRunning;

function paintFree() {
  if (!freeButton || !freeTime) return;
  const running = freeAllowed();
  if (running) document.documentElement.dataset.mood = 'cozy';
  else delete document.documentElement.dataset.mood;
  const seconds = freeSeconds();
  const mm = String(Math.floor(seconds / 60)).padStart(2, '0');
  const ss = String(seconds % 60).padStart(2, '0');
  freeTime.textContent = `${mm}:${ss}`;
  freeButton.setAttribute('aria-pressed', String(running));
  freeButton.disabled = seconds === 0;
  const label = `${running ? 'Pause' : 'Start'} 40 minutes of unrestricted viewing`;
  freeButton.setAttribute('aria-label', label);
  freeButton.title = running ? 'Pause — the blocklist comes back' : label;
  if (running !== moodWasRunning) {
    moodWasRunning = running;
    // A window can end on its own; the feed must follow without a reload. Watch is left
    // alone so a timer tick cannot tear the player down.
    if (!location.pathname.startsWith('/watch/')) render();
  }
}

freeButton?.addEventListener('click', () => {
  const starting = !freeWasRunning;
  toggleFree();
  paintFree();
  freeWasRunning = freeAllowed();
  if (starting && freeWasRunning) sparkle();
  // paintFree repaints on the running/paused transition.
});

window.setInterval(paintFree, 1000);
window.addEventListener('storage', (event) => {
  if (event.key !== 'serein:free') return;
  paintFree();
  freeWasRunning = freeAllowed();
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) paintFree();
});

// iOS sets standalone; display-mode covers engines that use the manifest instead.
const installed =
  (navigator as Navigator & { standalone?: boolean }).standalone === true ||
  window.matchMedia('(display-mode: standalone)').matches;
const installButton = document.getElementById('install') as HTMLButtonElement | null;
if (!installed && installButton) installButton.hidden = false;

const installGuide = document.getElementById('install-guide');
const installShare = document.getElementById('install-share');
const installClose = document.getElementById('install-close');
const installStatus = document.getElementById('install-status');

function setGuide(open: boolean) {
  if (!installGuide || !installButton) return;
  installGuide.hidden = !open;
  installButton.setAttribute('aria-expanded', String(open));
  if (open) {
    // A previous fallback message must not look current on a fresh open.
    if (installStatus) {
      installStatus.textContent = '';
      installStatus.hidden = true;
    }
    installShare?.focus();
  } else installButton.focus();
}

installButton?.addEventListener('click', () => setGuide(installGuide?.hidden ?? false));
installClose?.addEventListener('click', () => setGuide(false));

installShare?.addEventListener('click', async () => {
  const url = location.origin + '/';
  const share = (
    navigator as Navigator & { share?: (data: { title: string; url: string }) => Promise<void> }
  ).share;
  if (share) {
    try {
      await share.call(navigator, { title: app.appName, url });
      return;
    } catch (error) {
      // Cancelling the sheet is not a failure worth a message.
      if (error instanceof DOMException && error.name === 'AbortError') return;
    }
  }
  const note = (text: string) => {
    if (!installStatus) return;
    installStatus.textContent = text;
    installStatus.hidden = false;
  };
  try {
    await navigator.clipboard.writeText(url);
    note(
      `Link copied. In Safari, tap Share, then Add to Home Screen to put ${app.appName} on your Home Screen.`,
    );
  } catch {
    note('Use the Share button in Safari, then tap Add to Home Screen.');
  }
});

function updateCountdown() {
  if (!countdown) return;
  const target = Date.parse(`${app.exam.date}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const days = Math.round((target - today.getTime()) / 86_400_000);
  countdown.hidden = days < 0;
  if (days < 0) return;
  countdown.innerHTML =
    days === 0
      ? `${app.exam.label} · <strong>today</strong>`
      : `${app.exam.label} · <strong>${days} days</strong>`;
}

function paintThemeToggle() {
  if (!themeToggle) return;
  const dark = document.documentElement.dataset.theme === 'dark';
  themeToggle.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}

themeToggle?.addEventListener('click', () => {
  const dark = document.documentElement.dataset.theme === 'dark';
  setTheme(dark ? 'light' : 'dark');
  paintThemeToggle();
});

const state: views.State = {
  store: new Map(),
  opened: readOpened(),
  fresh: false,
};

try {
  state.fresh = sessionStorage.getItem('serein:fresh') !== '1';
} catch {
  state.fresh = true;
}

let generation = 0;
// Videos seen from any source (topics, search, a channel) so a click always plays.
const known = new Map<string, Video>();
const channels = new Map<string, ChannelState>();
let webSearch: {
  key: string;
  items: Video[];
  loading: boolean;
  failed: false | 'quota' | 'other';
  reason?: 'not_study';
  fromSaved?: boolean;
} | null = null;

function remember(items: Video[]) {
  for (const video of items) known.set(video.id, video);
}

for (const id of [...app.topics.map((topic) => topic.id), 'leisure-all']) {
  const cached = readCache(id);
  // The old study gate answered the window feed with an empty list; never keep that.
  if (cached && !(id === 'leisure-all' && cached.items.length === 0)) {
    state.store.set(id, cached);
    remember(cached.items);
  }
}

function findVideo(id: string) {
  const direct = known.get(id);
  if (direct) return direct;
  for (const entry of state.store.values()) {
    const found = entry.items.find((video) => video.id === id);
    if (found) return found;
  }
  return undefined;
}

function localSearch(query: string) {
  const needle = query.toLowerCase();
  const seen = new Set<string>();
  return [...state.store.values()]
    .flatMap((entry) => entry.items)
    .filter((video) => {
      if (seen.has(video.id)) return false;
      const hit =
        video.title.toLowerCase().includes(needle) ||
        video.channel.toLowerCase().includes(needle);
      if (hit) seen.add(video.id);
      return hit;
    });
}

async function loadTopic(topicId: string, refresh = false) {
  try {
    const result = await fetchTopic(
      topicId,
      refresh,
      topicId === 'leisure-all' && freeAllowed(),
    );
    state.store.set(topicId, result);
    remember(result.items);
    // An empty window answer is not worth six hours of cache; ask again next visit.
    if (!(topicId === 'leisure-all' && result.items.length === 0)) writeCache(topicId, result);
  } catch {
    const previous = state.store.get(topicId);
    state.store.set(
      topicId,
      previous
        ? { ...previous, error: true }
        : { items: [], fetchedAt: Date.now(), source: 'api', error: true },
    );
  }
}

function consumeFresh() {
  if (!state.fresh) return;
  state.fresh = false;
  try {
    sessionStorage.setItem('serein:fresh', '1');
  } catch {
    // ignore
  }
}

function revealActiveTab() {
  const active = main.querySelector<HTMLElement>('.tab[aria-current="page"]');
  const tabs = active?.parentElement;
  if (!active || !tabs) return;
  // Seven topics do not fit on a phone; keep the current one in sight.
  const tab = active.getBoundingClientRect();
  const row = tabs.getBoundingClientRect();
  tabs.scrollLeft += tab.left - row.left - (row.width - tab.width) / 2;
}

async function renderHome(gen: number, activeId: string | null) {
  const cozy = freeAllowed();
  const leisureIds = (app.leisure?.tabs ?? []).map((tab) => tab.id);
  let tabId = cozy && activeId && !leisureIds.includes(activeId) ? null : activeId;
  if (!cozy && tabId && !app.topics.some((topic) => topic.id === tabId)) {
    // A leisure tab URL becomes meaningless when the window ends: fall back to All.
    tabId = null;
    window.history.replaceState(null, '', '/');
  }
  const ids = cozy ? ['leisure-all'] : tabId ? [tabId] : app.topics.map((topic) => topic.id);

  const paint = () => {
    if (gen !== generation) return;
    const safe = {
      ...state,
      store: new Map(
        [...state.store].map(([id, entry]) => [id, { ...entry, items: visible(entry.items) }]),
      ),
    };
    main.innerHTML = views.home(safe, tabId, readHistory(), cozy);
    if (main.querySelector('.grid')) consumeFresh();
    revealActiveTab();
  };

  paint();

  const stale = ids.filter((id) => {
    const entry = state.store.get(id);
    return !entry || isStale(entry);
  });
  if (stale.length === 0) return;

  await Promise.all(stale.map((id) => loadTopic(id)));
  paint();
}

async function renderWatch(gen: number, id: string) {
  const free = freeAllowed();
  let video = findVideo(id);
  if (video && !free && isRestricted(video)) video = undefined;
  let stored = false;
  if (!video) {
    const saved = readSaved('v:' + id);
    if (saved?.items[0] && (free || !isRestricted(saved.items[0]))) {
      video = saved.items[0];
      stored = true;
      remember([video]);
    }
  }
  const paint = (ready: boolean) => {
    main.innerHTML = views.watch(
      video ?? null,
      ready,
      video ? resumePoint(video.id) : undefined,
      video ? isWatchLater(video.id) : false,
      readRate(),
      readMoments(id),
    );
    if (video) attachPlayer(video.id);
  };

  // A known video already has its player in this first paint. Painting again would tear
  // the iframe down and mount a second one, which is what made opening a video feel slow.
  const known = Boolean(video);
  paint(false);

  if (!known) {
    // Deep link or reload: ask for this one video (1 unit) instead of every topic.
    try {
      const result = await fetchVideo(id, free);
      video = result.items[0] ?? undefined;
      if (video) {
        remember([video]);
        writeSaved('v:' + id, result);
      }
    } catch {
      video = undefined;
    }
    if (gen !== generation) return;
    paint(true);
  } else if (!stored) {
    // Keep it for the next reload. The watch screen never shows the source note.
    writeSaved('v:' + id, { items: [video!], fetchedAt: Date.now(), source: 'api' });
  }

  if (video) {
    markOpened(id);
    state.opened.add(id);
    markWatched(video);
  }
}

function renderSearch(gen: number, url: URL) {
  const query = (url.searchParams.get('q') ?? '').trim();
  const sort: views.SearchSort = url.searchParams.get('sort') === 'newest' ? 'newest' : 'relevance';
  const free = freeAllowed();
  const forced = url.searchParams.get('web') === '1';
  const key = `${sort}\n${query}\n${free ? 'free' : 'safe'}`;
  const local = query && !forced ? visibleSearch(localSearch(query), query) : [];
  const localOnly = local.length > 0;

  const paint = () => {
    if (gen !== generation) return;
    main.innerHTML = views.search(state, {
      query,
      sort,
      local,
      localOnly,
      forced,
      web:
        webSearch && webSearch.key === key && !localOnly
          ? { ...webSearch, items: visibleSearch(webSearch.items, query) }
          : null,
    });
  };

  if (localOnly) {
    webSearch = null;
  } else if (
    query &&
    (!webSearch || webSearch.key !== key || (forced && webSearch.fromSaved))
  ) {
    // `web=1` means the owner pressed Search online: never serve a saved answer.
    // v2: answers cached before the query-unlock rule are missing rows, so they are ignored.
    const saved = forced ? null : readSaved(`search:v2:${key}`);
    if (saved) {
      webSearch = {
        key,
        items: saved.items,
        loading: false,
        failed: false,
        reason: saved.reason,
        fromSaved: true,
      };
      remember(saved.items);
    } else {
      webSearch = { key, items: [], loading: true, failed: false, fromSaved: false };
      fetchSearch(query, sort, free)
        .then((result) => {
          if (webSearch?.key === key) {
            webSearch = {
              key,
              items: result.items,
              loading: false,
              failed: false,
              reason: result.reason,
              fromSaved: false,
            };
            remember(result.items);
            writeSaved(`search:v2:${key}`, result);
          }
        })
        .catch((error: unknown) => {
          if (webSearch?.key === key) {
            webSearch = {
              key,
              items: [],
              loading: false,
              failed:
                error instanceof Error && error.message === 'quota_exceeded' ? 'quota' : 'other',
            };
          }
        })
        .then(() => {
          if (gen === generation) paint();
        });
    }
  }

  paint();
}

async function renderChannel(gen: number, id: string) {
  const free = freeAllowed();
  const key = `channel:${id}\n${free ? 'free' : 'safe'}`;
  let cached = channels.get(key);
  if (!cached) {
    const saved = readSaved<ChannelState>(key);
    if (saved) {
      cached = saved;
      channels.set(key, saved);
      remember(visible(saved.items));
    }
  }
  main.innerHTML = views.channel(
    state,
    cached?.title ?? '',
    visible(cached?.items ?? []),
    !cached,
  );
  if (cached) return;

  try {
    const data = await fetchChannel(id, free);
    channels.set(key, data);
    writeSaved(key, data);
    remember(visible(data.items));
    if (gen !== generation) return;
    main.innerHTML = views.channel(state, data.title, visible(data.items), false);
  } catch {
    if (gen !== generation) return;
    main.innerHTML = `<div class="view page">
      <a class="back" href="/" data-link>Back</a>
      <div class="empty"><p>Couldn't open this channel.</p></div>
    </div>`;
  }
}

function setMaximized(on: boolean) {
  const watch = document.getElementById('watch');
  if (!watch) return;
  watch.classList.toggle('is-max', on);
  document.documentElement.classList.toggle('is-locked', on);
  const button = watch.querySelector<HTMLButtonElement>('[data-action="maximize"]');
  if (button) {
    button.setAttribute('aria-pressed', String(on));
    button.textContent = on ? 'Exit' : 'bda kro video';
    if (on) button.focus();
  }
}

const YT_ORIGIN = 'https://www.youtube-nocookie.com';
let activeChapter = -2;

let player: {
  id: string;
  frame: HTMLIFrameElement;
  savedAt: number;
  ready: boolean;
  pendingSeek?: number;
  pendingRate?: number;
  position?: number;
} | null = null;

/** Asks the embed to report its progress. It answers with infoDelivery messages. */
function attachPlayer(id: string) {
  const frame = document.querySelector<HTMLIFrameElement>('.stage iframe');
  player = frame ? { id, frame, savedAt: 0, ready: false, pendingRate: readRate() } : null;
  activeChapter = -2;
  if (!frame) return;
  const listen = () => {
    frame.contentWindow?.postMessage(
      JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }),
      YT_ORIGIN,
    );
  };
  frame.addEventListener('load', listen, { once: true });
  listen();
}

function postPlayer(payload: unknown) {
  player?.frame.contentWindow?.postMessage(JSON.stringify(payload), YT_ORIGIN);
}

/** Same widget channel as the listening handshake, with the official seekTo command. */
const seekCommand = (seconds: number) => ({
  event: 'command',
  id: 1,
  channel: 'widget',
  func: 'seekTo',
  args: [seconds, true],
});

/** Queued until the embed answers the handshake, so an early tap is not lost. */
function seekPlayer(seconds: number) {
  if (!player) return;
  if (player.ready) postPlayer(seekCommand(seconds));
  else player.pendingSeek = seconds;
}

function sendRate(rate: number) {
  if (!player) return;
  if (player.ready) postPlayer(speedCommand(rate));
  else player.pendingRate = rate;
}

function watchVideo() {
  const id = decodeURIComponent(location.pathname.slice('/watch/'.length));
  return findVideo(id) ?? readSaved('v:' + id)?.items[0];
}

/** One ten-second skip through the official widget channel, never through an overlay. */
function skipTen(direction: -1 | 1) {
  if (!player) return;
  const video = watchVideo();
  const at = skipTo(player.position ?? 0, direction, video?.durationSec);
  seekPlayer(at);
  player.position = at;
  paintActiveChapter(at);
}

/** Repaint only the pin list; the iframe must stay where it is. */
function repaintMoments(video: Video) {
  const host = document.getElementById('moments');
  if (host) host.innerHTML = views.momentRows(readMoments(video.id), video);
}

/** Highlight the chapter the player is in without repainting the iframe. */
function paintActiveChapter(seconds: number) {
  const buttons = document.querySelectorAll<HTMLElement>('.chapter');
  let active = -1;
  buttons.forEach((button, index) => {
    if (Number(button.dataset.seconds) <= seconds + 0.5) active = index;
  });
  // Progress arrives several times a second; only touch classes when the marker moves.
  if (active === activeChapter) return;
  activeChapter = active;
  buttons.forEach((button, index) => button.classList.toggle('is-active', index === active));
}

function resumePoint(id: string) {
  const entry = readHistory().find((item) => item.video.id === id);
  return entry?.position !== undefined && entry.duration !== undefined
    ? resumeAt(entry.position, entry.duration)
    : undefined;
}

window.addEventListener('message', (event) => {
  if (!player || event.origin !== YT_ORIGIN || event.source !== player.frame.contentWindow) return;
  let data: unknown;
  try {
    data = JSON.parse(String(event.data));
  } catch {
    return;
  }
  player.ready = true;
  if (player.pendingRate !== undefined) {
    const rate = player.pendingRate;
    player.pendingRate = undefined;
    postPlayer(speedCommand(rate));
  }
  if (player.pendingSeek !== undefined) {
    const at = player.pendingSeek;
    player.pendingSeek = undefined;
    postPlayer(seekCommand(at));
  }
  const progress = readProgress(data);
  if (progress) {
    player.position = progress.position;
    paintActiveChapter(progress.position);
  }
  // The player reports several times a second; storage does not need that.
  if (!progress || Date.now() - player.savedAt < 5000) return;
  player.savedAt = Date.now();
  if (isFinished(progress)) clearProgress(player.id);
  else markProgress(player.id, progress.position, progress.duration);
});

function render() {
  const gen = ++generation;
  player = null;
  document.documentElement.classList.remove('is-locked');
  updateCountdown();
  const url = new URL(location.href);
  const path = url.pathname;
  input.value = path === '/search' ? (url.searchParams.get('q') ?? '') : '';

  if (path === '/') {
    void renderHome(gen, url.searchParams.get('topic'));
    return;
  }

  if (path.startsWith('/watch/')) {
    void renderWatch(gen, decodeURIComponent(path.slice('/watch/'.length)));
    return;
  }

  if (path.startsWith('/channel/')) {
    void renderChannel(gen, decodeURIComponent(path.slice('/channel/'.length)));
    return;
  }

  if (path === '/search') {
    void renderSearch(gen, url);
    return;
  }

  if (path === '/community') {
    main.innerHTML = views.community(url.searchParams.get('topic'));
    revealActiveTab();
    return;
  }

  if (path === '/resources') {
    main.innerHTML = views.resources(url.searchParams.get('topic'));
    revealActiveTab();
    return;
  }

  if (path === '/saved') {
    main.innerHTML = views.saved(state, readWatchLater(), isRestricted);
    revealActiveTab();
    return;
  }

  if (path === '/history') {
    main.innerHTML = views.history(state, readHistory(), url.searchParams.get('topic'));
    revealActiveTab();
    return;
  }

  if (path === '/settings') {
    main.innerHTML = views.settings();
    return;
  }

  main.innerHTML = `<div class="view page"><div class="empty">
      <p>That page doesn't exist.</p>
      <a class="link" href="/" data-link>Back to your topics</a>
    </div></div>`;
}

function navigate(href: string, replace = false) {
  if (replace) history.replaceState(null, '', href);
  else history.pushState(null, '', href);
  render();
}

document.addEventListener('click', (event) => {
  const anchor = (event.target as HTMLElement).closest('a[data-link]') as HTMLAnchorElement | null;
  if (!anchor) return;
  if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate(anchor.getAttribute('href') ?? '/');
});

main.addEventListener('click', (event) => {
  const target = (event.target as HTMLElement).closest('[data-action]') as HTMLElement | null;
  if (!target) return;

  const action = target.dataset.action;

  if (action === 'save') {
    const id = decodeURIComponent(location.pathname.slice('/watch/'.length));
    const video = findVideo(id) ?? readSaved('v:' + id)?.items[0];
    if (!video) return;
    const nowSaved = toggleWatchLater(video);
    const label = nowSaved ? 'Saved — tap to remove' : 'areh kya mst video h, save kro isko';
    target.setAttribute('aria-pressed', String(nowSaved));
    target.setAttribute('aria-label', label);
    target.classList.toggle('is-saved', nowSaved);
    const text = target.querySelector('.watch__save-label');
    if (text) text.textContent = label;
    return;
  }

  if (action === 'pin') {
    const video = watchVideo();
    if (!video) return;
    const seconds = player?.position ?? resumePoint(video.id) ?? 0;
    addMoment(video.id, seconds);
    repaintMoments(video);
    return;
  }

  if (action === 'seek-moment') {
    const seconds = Number(target.dataset.seconds);
    if (Number.isFinite(seconds)) {
      seekPlayer(seconds);
      paintActiveChapter(seconds);
    }
    return;
  }

  if (action === 'unpin') {
    const video = watchVideo();
    const at = Number(target.dataset.at);
    if (!video || !Number.isFinite(at)) return;
    removeMoment(video.id, at);
    repaintMoments(video);
    return;
  }

  if (action === 'rate') {
    const rate = normalizeRate(target.dataset.rate);
    setRate(rate);
    sendRate(rate);
    document.querySelectorAll<HTMLElement>('.speed__btn').forEach((button) => {
      button.setAttribute('aria-pressed', String(Number(button.dataset.rate) === rate));
    });
    return;
  }

  if (action === 'skip') {
    const direction = Number(target.dataset.seconds);
    if (direction === -10) skipTen(-1);
    else if (direction === 10) skipTen(1);
    return;
  }

  if (action === 'theme') {
    setTheme(target.dataset.theme as ThemeChoice);
    main.innerHTML = views.settings();
    return;
  }

  if (action === 'chapter') {
    const seconds = Number(target.dataset.seconds);
    if (!Number.isFinite(seconds)) return;
    seekPlayer(seconds);
    paintActiveChapter(seconds);
    return;
  }

  if (action === 'maximize') {
    const watch = document.getElementById('watch');
    if (watch) setMaximized(!watch.classList.contains('is-max'));
    return;
  }

  if (action === 'expand') {
    const description = document.getElementById('description');
    if (!description) return;
    const clamped = description.classList.toggle('is-clamped');
    target.textContent = clamped ? 'More' : 'Less';
    target.setAttribute('aria-expanded', String(!clamped));
    return;
  }

  if (action === 'search-refresh') {
    const url = new URL(location.href);
    const query = (url.searchParams.get('q') ?? '').trim();
    if (!query) return;
    const sort: views.SearchSort = url.searchParams.get('sort') === 'newest' ? 'newest' : 'relevance';
    const free = freeAllowed();
    const key = `${sort}\n${query}\n${free ? 'free' : 'safe'}`;
    webSearch = { key, items: [], loading: true, failed: false };
    render();
    void fetchSearch(query, sort, free, true)
      .then((result) => {
        if (webSearch?.key !== key) return;
        webSearch = {
          key,
          items: result.items,
          loading: false,
          failed: false,
          reason: result.reason,
        };
        remember(result.items);
        writeSaved(`search:v2:${key}`, result);
        render();
      })
      .catch((error: unknown) => {
        if (webSearch?.key !== key) return;
        webSearch = {
          key,
          items: [],
          loading: false,
          failed:
            error instanceof Error && error.message === 'quota_exceeded' ? 'quota' : 'other',
        };
        render();
      });
    return;
  }

  const confirm = document.getElementById('refresh-confirm');

  if (action === 'refresh-all') {
    const url = new URL(location.href);
    const activeId = url.pathname === '/' ? url.searchParams.get('topic') : null;
    if (activeId) {
      if (!canRefresh(activeId)) return;
      markRefresh(activeId);
      target.setAttribute('aria-busy', 'true');
      void loadTopic(activeId, true).then(render);
      return;
    }
    if (confirm) {
      confirm.hidden = false;
      confirm.querySelector<HTMLElement>('[data-action="refresh-all-confirm"]')?.focus();
    }
    return;
  }

  if (action === 'refresh-all-cancel') {
    if (confirm) confirm.hidden = true;
    document.querySelector<HTMLElement>('[data-action="refresh-all"]')?.focus();
    return;
  }

  if (action === 'refresh-all-confirm') {
    if (confirm) confirm.hidden = true;
    const allowed = app.topics.map((topic) => topic.id).filter(canRefresh);
    const note = document.getElementById('feed-note');
    if (allowed.length === 0) {
      if (note) {
        note.hidden = false;
        note.textContent = 'Refreshed in the last hour. Try again later.';
      }
      return;
    }
    const button = document.querySelector<HTMLElement>('[data-action="refresh-all"]');
    button?.setAttribute('aria-busy', 'true');
    if (button) button.textContent = 'Refreshing…';
    allowed.forEach(markRefresh);
    void Promise.all(allowed.map((id) => loadTopic(id, true))).then(render);
    return;
  }

  if (action === 'refresh') {
    const topicId = target.dataset.topic;
    if (!topicId || !canRefresh(topicId)) return;
    markRefresh(topicId);
    target.setAttribute('aria-busy', 'true');
    void loadTopic(topicId, true).then(render);
  }
});

// Clicking the empty space around a maximized stage leaves it.
main.addEventListener('click', (event) => {
  const watch = document.querySelector<HTMLElement>('.watch.is-max');
  if (watch && event.target === watch) setMaximized(false);
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
    const tag = (event.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (!location.pathname.startsWith('/watch/')) return;
    event.preventDefault();
    skipTen(event.key === 'ArrowLeft' ? -1 : 1);
    return;
  }
  if (event.key !== 'Escape') return;
  if (installGuide && !installGuide.hidden) {
    setGuide(false);
    return;
  }
  const confirm = document.getElementById('refresh-confirm');
  if (confirm && !confirm.hidden) {
    confirm.hidden = true;
    document.querySelector<HTMLElement>('[data-action="refresh-all"]')?.focus();
    return;
  }
  if (document.querySelector('.watch.is-max')) setMaximized(false);
});

form.addEventListener('submit', (event) => {
  event.preventDefault();
  const query = input.value.trim();
  navigate(query ? `/search?q=${encodeURIComponent(query)}` : '/search');
});

window.addEventListener('popstate', render);
// Repainting the watch screen would tear the player down mid-video, so leave it alone.
const rerenderUnlessWatching = () => {
  if (!location.pathname.startsWith('/watch/')) render();
};
window.addEventListener('online', rerenderUnlessWatching);
window.addEventListener('offline', rerenderUnlessWatching);

const onScroll = () => bar.classList.toggle('is-stuck', window.scrollY > 0);
window.addEventListener('scroll', onScroll, { passive: true });

window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
  if (readTheme() === 'auto') {
    setTheme('auto');
    paintThemeToggle();
  }
});

document.title = app.appName;
const wordmark = document.querySelector('.wordmark__text');
if (wordmark) wordmark.textContent = app.appName;

paintThemeToggle();
paintFree();
onScroll();
render();

// Keeps the shell openable offline. Never caches /api/, so Refresh stays honest.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
