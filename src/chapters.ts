// Timestamps creators put in a video description, e.g. "12:34 Mechanism".
// The API already returns that text; nothing extra is fetched or scraped.

export type Chapter = { seconds: number; label: string };

/** Anchored so prose like "see 2:30 for the answer" is not mistaken for a chapter. */
const LINE = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{2})\s*[-–—:]?\s*(.+?)\s*$/;
const MAX = 30;

export function parseChapters(description: string, durationSec = 0): Chapter[] {
  const chapters: Chapter[] = [];
  const seen = new Set<number>();

  for (const line of description.split(/\r?\n/)) {
    const match = LINE.exec(line);
    if (!match) continue;
    const [, h, m, s, label] = match;
    const mins = Number(m);
    const secs = Number(s);
    if (mins > 59 || secs > 59) continue;

    const seconds = Number(h ?? 0) * 3600 + mins * 60 + secs;
    if (seen.has(seconds) || (durationSec > 0 && seconds >= durationSec)) continue;
    if (!label.trim()) continue;

    seen.add(seconds);
    chapters.push({ seconds, label: label.trim() });
  }

  chapters.sort((a, b) => a.seconds - b.seconds);
  // One timestamp on its own is usually a link in prose, not a chapter list.
  return chapters.length >= 2 ? chapters.slice(0, MAX) : [];
}
