import { interleave } from '../api/filters';
import type { Video } from '../api/filters';
import { app, canRefresh, readTheme } from './api';
import { parseChapters } from './chapters';
import { COZY_ENDING, COZY_LINE, leisureItems } from './leisure';
import { RATES } from './progress';
import type { CommunityLink, HistoryEntry, Moment, TopicState } from './api';

export type State = {
  store: Map<string, TopicState>;
  opened: Set<string>;
  fresh: boolean;
};

const esc = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]!,
  );

export function minutes(seconds: number) {
  const total = Math.round(seconds / 60);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} hr` : `${hours} hr ${rest} min`;
}

/** Clock time for a position inside a video: 4:07 or 1:04:07. */
export function clock(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  const pad = (value: number) => String(value).padStart(2, '0');
  return hours ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
}

export function ago(iso: string) {
  const then = Date.parse(iso);
  if (Number.isNaN(then)) return '';
  const mins = Math.max(0, Math.round((Date.now() - then) / 60_000));
  if (mins < 60) return mins <= 1 ? 'just now' : `${mins} minutes ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24) return hours === 1 ? '1 hour ago' : `${hours} hours ago`;
  const days = Math.round(hours / 24);
  if (days < 7) return days === 1 ? '1 day ago' : `${days} days ago`;
  const weeks = Math.round(days / 7);
  if (weeks < 5) return weeks === 1 ? '1 week ago' : `${weeks} weeks ago`;
  const months = Math.round(days / 30);
  if (months < 12) return months <= 1 ? '1 month ago' : `${months} months ago`;
  const years = Math.round(days / 365);
  return years <= 1 ? '1 year ago' : `${years} years ago`;
}

const timeOf = (stamp: number) =>
  new Date(stamp).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });

const metaLine = (video: Video) =>
  [video.channel, minutes(video.durationSec), ago(video.publishedAt)].filter(Boolean).join(', ');

function card(video: Video, opened: Set<string>) {
  return `<a class="card${opened.has(video.id) ? ' is-seen' : ''}" href="/watch/${video.id}" data-link>
      <div class="thumb"><img src="${esc(video.thumbnail)}" alt="" width="640" height="360" loading="lazy" decoding="async"></div>
      <h3 class="card__title">${esc(video.title)}</h3>
      <p class="card__meta">${esc(metaLine(video))}</p>
    </a>`;
}

const skeletons = (count: number) =>
  Array.from(
    { length: count },
    () => `<div class="card card--skeleton" aria-hidden="true">
      <div class="thumb skeleton"></div>
      <div class="line skeleton"></div>
      <div class="line line--short skeleton"></div>
    </div>`,
  ).join('');

function tabs(
  activeId: string | null,
  href: (id: string | null) => string,
  section?: 'community' | 'resources' | 'history' | 'saved',
  cozy = false,
) {
  const leisure = app.leisure?.tabs ?? [];
  const items = cozy
    ? [{ id: null, label: 'All' }, ...leisure.filter((tab) => tab.id !== 'all')]
    : [{ id: null, label: 'All' }, ...app.topics.map((t) => ({ id: t.id, label: t.label }))];
  const link = (path: string, label: string, id: string) =>
    `<a class="tab" href="${path}" data-link${
      section === id ? ' aria-current="page"' : ''
    }>${label}</a>`;
  const secondary = cozy
    ? `${link('/saved', 'Saved', 'saved')}${link('/history', 'History', 'history')}`
    : `${link('/community', 'Community', 'community')}${link('/resources', 'Resources', 'resources')}${link('/saved', 'Saved', 'saved')}${link('/history', 'History', 'history')}`;
  return `<nav class="tabs" aria-label="Sections">${items
    .map(
      (item) => `<a class="tab" href="${href(item.id)}" data-link${
        !section && activeId === item.id ? ' aria-current="page"' : ''
      }>${esc(item.label)}</a>`,
    )
    .join('')}<span class="tab-sep" aria-hidden="true">|</span>${secondary}</nav>`;
}

function linkList(links: CommunityLink[], prefix = '') {
  return links
    .map(
      (link) => `<a class="community__link" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer">
        <span class="community__name">${esc(prefix + link.label)}</span>
        <span class="community__note">${esc(link.note)}</span>
      </a>`,
    )
    .join('');
}

function rowList(items: Video[], opened: Set<string>) {
  return items
    .map(
      (video) => `<a class="row${opened.has(video.id) ? ' is-seen' : ''}" href="/watch/${video.id}" data-link>
        <div class="thumb row__thumb"><img src="${esc(video.thumbnail)}" alt="" width="640" height="360" loading="lazy" decoding="async"></div>
        <div class="row__body">
          <h2 class="row__title">${esc(video.title)}</h2>
          <p class="card__meta">${esc(metaLine(video))}</p>
          <p class="row__desc">${esc(video.description)}</p>
        </div>
      </a>`,
    )
    .join('');
}

const dailyLine = (cozy = false) =>
  cozy ? COZY_LINE : '13 ghante pdh kr dikhaungi, aaj tum dekh lena';

const QUOTA_MESSAGE =
  'raat 12 bje ke baad se aur search kr skti ho, sorry agar tum yeh message dekh rhi pr free plan me limited searches rehte h, raat tk wait karlo, please. agar nhi ho payega toh mujhe msg kro mai youtube allow kr dunga, cutu';
const NOT_STUDY_MESSAGE =
  'Shram aati h? yeh pdhai ka time h na. enjoyment ke liye 40:00 ko on krlo';

function feedHead(title: string, sub: string, nav: string, action = '', line = '') {
  return `<header class="feed-head">
      <div class="feed-top">
        <div>
          <h1 class="feed-title">${esc(title)}</h1>
          <div class="feed-subrow">
            <p class="feed-sub">${esc(sub)}</p>
            ${line ? `<p class="feed-line">${esc(line)}</p>` : ''}
          </div>
        </div>
        ${action}
      </div>
      ${nav}
    </header>`;
}

export function home(
  state: State,
  activeId: string | null,
  history: HistoryEntry[],
  cozy = false,
) {
  const leisure = app.leisure?.tabs ?? [];
  const topics = cozy
    ? [{ id: 'leisure-all', label: 'All' }]
    : activeId
      ? app.topics.filter((t) => t.id === activeId)
      : app.topics;
  const known = topics.filter((topic) => state.store.has(topic.id));
  const loading = known.length < topics.length;

  const items = cozy
    ? leisureItems(state.store.get('leisure-all')?.items ?? [], activeId ?? 'all', leisure)
    : activeId
      ? (state.store.get(activeId)?.items ?? [])
      : interleave(
          topics.map((topic) => state.store.get(topic.id)?.items ?? []),
          app.limits.homeTotal,
        );

  const failed = topics.filter((topic) => state.store.get(topic.id)?.error);
  const fixtures = topics.some((topic) => state.store.get(topic.id)?.source === 'fixtures');
  const savedAt = failed
    .map((topic) => state.store.get(topic.id)!.fetchedAt)
    .sort((a, b) => b - a)[0];

  const notice = failed.length
    ? `<p class="note" role="status">Couldn't refresh. Showing what was saved at ${timeOf(savedAt)}.</p>`
    : '';
  const offline =
    !navigator.onLine && items.length
      ? `<p class="note" role="status">You're offline. Showing what was saved.</p>`
      : '';
  const sample = fixtures
    ? `<p class="note">Sample videos. Add an API key to see live results.</p>`
    : '';

  let body: string;
  if (items.length) {
    body = `<div class="grid"${state.fresh ? ' data-fresh' : ''}>${items
      .map((video) => card(video, state.opened))
      .join('')}</div>
      <p class="end">${cozy ? COZY_ENDING : "You're all caught up."}</p>`;
  } else if (loading) {
    body = `<div class="grid" aria-busy="true">${skeletons(6)}</div>`;
  } else if (failed.length) {
    body = `<div class="empty">
        <p class="empty__title">Couldn't load your topics</p>
        <p class="empty__note">The feed comes back as soon as the connection does.</p>
        <button class="link" type="button" data-action="refresh" data-topic="${failed[0].id}">Try again</button>
      </div>`;
  } else {
    body = `<div class="empty">
        <p class="empty__title">Nothing new yet</p>
        <p class="empty__note">New videos from your channels land here, newest first.</p>
        ${
          activeId && canRefresh(activeId)
            ? `<button class="link" type="button" data-action="refresh" data-topic="${activeId}">Refresh</button>`
            : ''
        }
      </div>`;
  }

  const label = activeId
    ? (cozy
        ? leisure.find((tab) => tab.id === activeId)?.label
        : app.topics.find((topic) => topic.id === activeId)?.label) ?? 'Latest'
    : 'Latest';

  const recent = activeId || cozy ? [] : history.slice(0, 3);
  const resume = recent.length
    ? `<section class="continue">
        <h2 class="section-label">Continue watching</h2>
        <div class="grid">${recent.map((entry) => card(entry.video, state.opened)).join('')}</div>
      </section>`
    : '';

  const refreshTopic = cozy ? 'leisure-all' : activeId;
  const refreshAction = refreshTopic
    ? `<button class="btn btn--small" type="button" data-action="refresh" data-topic="${refreshTopic}">Refresh</button>`
    : '<button class="btn btn--small" type="button" data-action="refresh-all">Refresh all</button>';

  return `<div class="view page">
      ${feedHead(
        label,
        items.length ? `${items.length} videos, newest first` : 'Newest videos from your channels',
        tabs(activeId, (id) => (id ? `/?topic=${id}` : '/'), undefined, cozy),
        refreshAction,
        dailyLine(cozy),
      )}
      <p class="note" id="feed-note" role="status" hidden></p>
      <div id="refresh-confirm" hidden>
        <p class="note">Refresh all six topics? It uses today's search limit.</p>
        <button class="btn btn--small" type="button" data-action="refresh-all-confirm">Refresh all</button>
        <button class="link" type="button" data-action="refresh-all-cancel">Cancel</button>
      </div>
      ${notice}${offline}${sample}
      ${resume}
      ${body}
    </div>`;
}

export function momentRows(pins: Moment[], video: Video) {
  const chapters = parseChapters(video.description, video.durationSec);
  return pins
    .map((pin) => {
      const chapter = chapters.reduce<typeof chapters[number] | undefined>(
        (found, item) => (item.seconds <= pin.seconds ? item : found),
        undefined,
      );
      return `<div class="moment">
          <button class="moment__seek" type="button" data-action="seek-moment" data-seconds="${pin.seconds}">
            <span class="moment__time">${clock(pin.seconds)}</span>
            ${chapter ? `<span class="moment__label">${esc(chapter.label)}</span>` : ''}
          </button>
          <button class="moment__remove" type="button" data-action="unpin" data-at="${pin.at}" aria-label="Remove pinned moment">Remove</button>
        </div>`;
    })
    .join('');
}

export function watch(
  video: Video | null,
  notFound: boolean,
  startAt?: number,
  saved = false,
  rate = 1,
  pins: Moment[] = [],
) {
  if (!video) {
    return `<div class="view page">
        <a class="back" href="/" data-link>Back</a>
        <div class="empty">
          <p class="empty__title">${notFound ? "This video can't play here" : 'Loading…'}</p>
          ${
            notFound
              ? '<p class="empty__note">It was removed, made private, or is blocked for this app.</p>'
              : ''
          }
        </div>
      </div>`;
  }

  const embed =
    `https://www.youtube-nocookie.com/embed/${encodeURIComponent(video.id)}` +
    `?rel=0&iv_load_policy=3&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}` +
    (startAt ? `&start=${startAt}` : '');
  const long = video.description.length > 220;
  const channel = video.channelId
    ? `<a class="watch__channel" href="/channel/${encodeURIComponent(video.channelId)}" data-link>${esc(video.channel)}</a>`
    : esc(video.channel);
  const rest = [minutes(video.durationSec), ago(video.publishedAt)].filter(Boolean).join(', ');
  const speed = `<div class="speed segmented" role="group" aria-label="Playback speed">
      ${RATES.map(
        (value) =>
          `<button type="button" class="speed__btn" data-action="rate" data-rate="${value}" aria-pressed="${value === rate}">${value}×</button>`,
      ).join('')}
    </div>`;
  const skip = `<div class="watch__skip" role="group" aria-label="Jump ten seconds">
      <button class="btn btn--small" type="button" data-action="skip" data-seconds="-10" aria-label="Back ten seconds">-10 s</button>
      <button class="btn btn--small" type="button" data-action="skip" data-seconds="10" aria-label="Forward ten seconds">+10 s</button>
    </div>`;
  const chapters = parseChapters(video.description, video.durationSec);
  const chapterRow = chapters.length
    ? `<div class="chapters" role="group" aria-label="Chapters">
        ${chapters
          .map(
            (chapter, index) => `<button class="chapter${index === 0 ? ' is-active' : ''}" type="button" data-action="chapter" data-seconds="${chapter.seconds}" style="--i:${index}">
              <span class="chapter__time">${clock(chapter.seconds)}</span>
              <span class="chapter__label">${esc(chapter.label)}</span>
            </button>`,
          )
          .join('')}
      </div>`
    : '';

  return `<div class="view watch" id="watch">
      <a class="back" href="/" data-link>Back</a>
      <div class="stage">
        <iframe
          src="${embed}"
          title="${esc(video.title)}"
          referrerpolicy="strict-origin-when-cross-origin"
          allow="autoplay; fullscreen; picture-in-picture"
          allowfullscreen></iframe>
      </div>
      ${skip}
      ${speed}
      ${chapterRow}
      <div class="moments" id="moments">${momentRows(pins, video)}</div>
      ${
        startAt
          ? `<p class="note watch__resume" role="status">Resuming at ${clock(startAt)}.</p>`
          : ''
      }
      <h1 class="watch__title">${esc(video.title)}</h1>
      <div class="watch__actions">
        <p class="watch__meta">${channel} <span aria-hidden="true">·</span> ${esc(rest)}</p>
        <div class="watch__buttons">
          <button
            class="watch__save${saved ? ' is-saved' : ''}"
            type="button"
            data-action="save"
            aria-pressed="${saved}"
            aria-label="${saved ? 'Saved — tap to remove' : 'areh kya mst video h, save kro isko'}"
          >
            <svg width="18" height="18" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 3.5h10v13l-5-3-5 3v-13Z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" />
            </svg>
            <span class="watch__save-label">${saved ? 'Saved — tap to remove' : 'areh kya mst video h, save kro isko'}</span>
          </button>
          <button class="watch__pin" type="button" data-action="pin" title="Pin the current moment">Pin this moment</button>
          <button class="btn" type="button" data-action="maximize" aria-pressed="false">bda kro video</button>
        </div>
      </div>
      <p class="watch__desc${long ? ' is-clamped' : ''}" id="description">${esc(video.description)}</p>
      ${long ? '<button class="link" type="button" data-action="expand" aria-expanded="false">More</button>' : ''}
    </div>`;
}

export function channel(state: State, title: string, items: Video[], loading: boolean) {
  const body = items.length
    ? `<div class="grid">${items.map((video) => card(video, state.opened)).join('')}</div>`
    : loading
      ? `<div class="grid" aria-busy="true">${skeletons(6)}</div>`
      : `<div class="empty">
          <p class="empty__title">Nothing here yet</p>
          <p class="empty__note">This channel has no videos that can play in the app.</p>
        </div>`;

  return `<div class="view page">
      <a class="back" href="/" data-link>Back</a>
      <h1 class="channel__title">${esc(title || 'Channel')}</h1>
      <p class="search__count">${items.length ? `${items.length} videos, newest first` : ''}</p>
      ${body}
    </div>`;
}

export function community(activeId: string | null) {
  return `<div class="view page">
      ${feedHead(
        'Community',
        'Places to ask questions and compare notes.',
        tabs(activeId, (id) => (id ? `/?topic=${id}` : '/'), 'community'),
      )}
      <div class="community">${linkList(app.community, 'r/')}</div>
    </div>`;
}

export function resources(activeId: string | null) {
  return `<div class="view page">
      ${feedHead(
        'Resources',
        'Books, papers and shared folders.',
        tabs(activeId, (id) => (id ? `/?topic=${id}` : '/'), 'resources'),
      )}
      <div class="community">${linkList(app.resources)}</div>
    </div>`;
}

export function history(state: State, entries: HistoryEntry[], activeId: string | null) {
  const items = entries.map((entry) => entry.video);
  const body = items.length
    ? `<div class="rows">${rowList(items, state.opened)}</div>`
    : `<div class="empty">
        <p class="empty__title">Nothing watched yet</p>
        <p class="empty__note">Videos you open show up here, newest first.</p>
      </div>`;

  return `<div class="view page">
      ${feedHead(
        'History',
        items.length ? `${items.length} videos, newest first` : 'Videos you opened',
        tabs(activeId, (id) => (id ? `/?topic=${id}` : '/'), 'history'),
      )}
      ${body}
    </div>`;
}

export function saved(state: State, items: Video[], blocked: (video: Video) => boolean) {
  const rows = items
    .map(
      (video, index) =>
        `<div class="saved__slot" style="--i:${index}">${
          blocked(video)
            ? `<div class="row is-blocked">
                <div class="thumb row__thumb"><img src="${esc(video.thumbnail)}" alt="" width="640" height="360" loading="lazy" decoding="async"></div>
                <div class="row__body">
                  <h2 class="row__title">${esc(video.title)}</h2>
                  <p class="card__meta">${esc(metaLine(video))}</p>
                  <p class="saved__note">Start the window to play it.</p>
                </div>
              </div>`
            : rowList([video], state.opened)
        }</div>`,
    )
    .join('');
  const body = items.length
    ? `<div class="rows">${rows}</div>`
    : `<div class="empty">
        <p class="empty__title">Nothing saved yet</p>
        <p class="empty__note">Use the bookmark on a lecture to keep it here for later.</p>
      </div>`;

  return `<div class="view page">
      ${feedHead(
        'Saved',
        items.length ? `${items.length} videos, newest first` : 'Videos you saved',
        tabs(null, (id) => (id ? `/?topic=${id}` : '/'), 'saved'),
      )}
      ${body}
    </div>`;
}

export type SearchSort = 'relevance' | 'newest';

export type SearchView = {
  query: string;
  sort: SearchSort;
  local: Video[];
  localOnly: boolean;
  forced: boolean;
  web: {
    items: Video[];
    loading: boolean;
    failed: false | 'quota' | 'other';
    reason?: 'not_study';
  } | null;
};

export function search(state: State, view: SearchView) {
  const rows = (items: Video[]) => rowList(items, state.opened);

  const skeletons = Array.from(
    { length: 4 },
    () => `<div class="row" aria-hidden="true">
      <div class="thumb row__thumb skeleton"></div>
      <div class="row__body"><div class="line skeleton"></div><div class="line line--short skeleton"></div></div>
    </div>`,
  ).join('');

  const web = view.web;
  const failedText =
    web?.failed === 'quota'
      ? QUOTA_MESSAGE
      : "Couldn't reach search. Check the connection and try again.";

  let count = '';
  let body: string;

  if (!view.query) {
    body = `<div class="empty">
        <p class="empty__title">Search anything</p>
        <p class="empty__note">Chapters, topics, channels. Results come straight from YouTube.</p>
      </div>`;
  } else if (view.localOnly) {
    count = `${view.local.length} ${view.local.length === 1 ? 'video' : 'videos'} from your topics`;
    body = `<div class="rows">${rows(view.local)}</div>`;
  } else if (!web || web.loading) {
    count = 'Searching…';
    body = `<div class="rows" aria-busy="true">${skeletons}</div>`;
  } else if (web.failed) {
    body = view.local.length
      ? `<p class="note" role="status">${failedText}</p>
        <p class="note">Showing what's saved on your topics.</p>
        <div class="rows">${rows(view.local)}</div>`
      : `<div class="empty"><p class="empty__title" role="status">Search is unavailable</p><p class="empty__note">${failedText}</p></div>`;
  } else if (web.items.length === 0) {
    body = `<div class="empty">
        <p class="empty__title">No study results for “${esc(view.query)}”</p>
        <p class="empty__note" role="status">${
          web.reason === 'not_study'
            ? NOT_STUDY_MESSAGE
            : 'Try a shorter phrase, like “gravitation” instead of the full chapter name.'
        }</p>
      </div>`;
  } else {
    count = `${web.items.length} ${web.items.length === 1 ? 'video' : 'videos'}`;
    body = `<div class="rows">${rows(web.items)}</div>`;
  }

  const sortControl = view.query
    ? `<div class="segmented" role="group" aria-label="Sort results">
        ${(
          [
            ['relevance', 'Relevance'],
            ['newest', 'Newest'],
          ] as [SearchSort, string][]
        )
          .map(
            ([id, label]) =>
              `<a class="seg" href="/search?q=${encodeURIComponent(view.query)}${
                id === 'newest' ? '&sort=newest' : ''
              }${view.forced ? '&web=1' : ''}" data-link${
                view.sort === id ? ' aria-current="page"' : ''
              }>${label}</a>`,
          )
          .join('')}
      </div>`
    : '';

  const searchActions = view.query
    ? `<div class="search__actions">${
        view.localOnly
          ? `<a class="link" data-link href="/search?q=${encodeURIComponent(view.query)}${
              view.sort === 'newest' ? '&sort=newest' : ''
            }&web=1">Search online</a>`
          : web && !web.loading && !web.failed
            ? '<button class="link" type="button" data-action="search-refresh">Refresh</button>'
            : ''
      }</div>`
    : '';

  return `<div class="view page">
      ${
        view.query
          ? `<div class="search-head">
        <h1 class="search__title">${esc(view.query)}</h1>
        ${sortControl}
        ${searchActions}
      </div>`
          : ''
      }
      ${count ? `<p class="search__count" role="status">${count}</p>` : ''}
      ${body}
    </div>`;
}

export function settings() {
  const choice = readTheme();
  const options: { id: 'light' | 'dark' | 'auto'; label: string }[] = [
    { id: 'light', label: 'Light' },
    { id: 'dark', label: 'Dark' },
    { id: 'auto', label: 'Auto' },
  ];

  return `<div class="view settings">
      <h1>Settings</h1>

      <section class="section">
        <h2>Appearance</h2>
        <div class="segmented" role="group" aria-label="Theme">
          ${options
            .map(
              (option) =>
                `<button type="button" data-action="theme" data-theme="${option.id}" aria-pressed="${
                  choice === option.id
                }">${option.label}</button>`,
            )
            .join('')}
        </div>
      </section>

      <section class="section">
        <h2>Your topics</h2>
        <ul class="plain-list">
          ${app.topics.map((topic) => `<li>${esc(topic.label)}</li>`).join('')}
        </ul>
        <p class="note">Topics are set by the owner.</p>
      </section>

      <section class="section">
        <h2>About</h2>
        <p>${esc(app.appName)}</p>
        <p class="note">Version 1.0</p>
      </section>
    </div>`;
}
