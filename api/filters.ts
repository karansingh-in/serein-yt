export type Topic = {
  id: string;
  label: string;
  query: string;
  include?: string[];
  exclude?: string[];
  categoryId?: string;
  duration?: 'any' | 'medium' | 'long';
  order?: 'relevance' | 'date';
  language?: string;
};

export type Video = {
  id: string;
  title: string;
  channel: string;
  channelId: string;
  durationSec: number;
  publishedAt: string;
  description: string;
  thumbnail: string;
};

const NAMED: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

/** The data API returns snippet text HTML-escaped (`Gil Strang&#39;s`). */
export function decodeEntities(text: string): string {
  return text.replace(/&(#[xX]?[0-9a-fA-F]+|[a-zA-Z]+);/g, (match, code: string) => {
    if (code[0] === '#') {
      const hex = code[1] === 'x' || code[1] === 'X';
      const n = parseInt(code.slice(hex ? 2 : 1), hex ? 16 : 10);
      return Number.isFinite(n) && n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : match;
    }
    return NAMED[code.toLowerCase()] ?? match;
  });
}

/** PT1H2M3S -> 3723. Anything unparseable is 0, which the duration filter drops. */
export function parseISODuration(iso: string): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(iso);
  if (!m) return 0;
  const [, d, h, mi, s] = m;
  return (
    Number(d ?? 0) * 86400 + Number(h ?? 0) * 3600 + Number(mi ?? 0) * 60 + Number(s ?? 0)
  );
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Whole-phrase, case-insensitive, unicode-aware. "matrix" does not match "matrixes". */
export function hasPhrase(haystack: string, phrase: string): boolean {
  if (!phrase) return false;
  const re = new RegExp(
    `(^|[^\\p{L}\\p{N}])${escape(phrase)}(?=$|[^\\p{L}\\p{N}])`,
    'iu',
  );
  return re.test(haystack);
}

/** A short marker like "bb" blocks any word that starts with it (#BBMS, BiggBoss). */
export function hasPrefix(haystack: string, prefix: string): boolean {
  if (!prefix) return false;
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escape(prefix)}`, 'iu').test(haystack);
}

export function matchesRules(
  video: Pick<Video, 'title' | 'channel'>,
  include: string[] = [],
  exclude: string[] = [],
): boolean {
  if (exclude.some((phrase) => hasPhrase(`${video.title}\n${video.channel}`, phrase))) return false;
  // Include is about the subject, so it only looks at the title: a channel called
  // "Physics Wallah" must not make every one of its videos count as physics.
  if (include.length === 0) return true;
  return include.some((phrase) => hasPhrase(video.title, phrase));
}

/** A channel is allowed when its name contains one of the entries as a whole word. */
export function channelAllowed(channel: string, allow: string[] = []): boolean {
  if (allow.length === 0) return true;
  return allow.some((entry) => hasPhrase(channel, entry));
}

/** The blocked-title rule on its own (reality-show noise, English and Hindi). */
export function blockedTitle(title: string, blocked: string[] = []): boolean {
  return blocked.some((phrase) =>
    phrase.length <= 2 ? hasPrefix(title, phrase) : hasPhrase(title, phrase),
  );
}

/**
 * The one content boundary: outside the unrestricted window a video must come from an
 * allowlisted study channel or mention a study phrase, and never carry a blocked title.
 */
export function studyAllowed(
  video: Pick<Video, 'title' | 'channel' | 'description'>,
  channels: string[] = [],
  study: string[] = [],
  blocked: string[] = [],
): boolean {
  const title = video.title ?? '';
  if (blockedTitle(title, blocked)) return false;
  if (channelAllowed(video.channel ?? '', channels)) return true;
  const text = `${title}\n${video.description ?? ''}`;
  return study.some((phrase) => hasPhrase(text, phrase));
}

/**
 * A typed search is an explicit request: if the query itself names a study phrase or
 * asks for a one-shot lecture, its results pass the study gate. The blocked list still
 * applies, so a one-shot query cannot surface reality-show noise.
 */
export function searchUnlocked(query: string, study: string[] = []): boolean {
  const text = query.trim();
  if (!text) return false;
  if (/\bone[\s-]*shot\b/i.test(text)) return true;
  return study.some((phrase) => hasPhrase(text, phrase));
}

export function dedupe<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
}

/** Round-robin so one topic cannot dominate the home feed. */
export function interleave<T>(lists: T[][], cap: number): T[] {
  const out: T[] = [];
  const longest = lists.reduce((n, list) => Math.max(n, list.length), 0);
  for (let i = 0; i < longest && out.length < cap; i++) {
    for (const list of lists) {
      if (out.length >= cap) break;
      if (i < list.length) out.push(list[i]);
    }
  }
  return out;
}
