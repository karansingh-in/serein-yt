// The cosy feed's local-only tab filter and copy. Pure so it can be tested without a DOM.

import { hasPhrase } from '../api/filters';
import type { Video } from '../api/filters';

export type LeisureTab = { id: string; label: string; match: string[] };

export const COZY_LINE = 'enjoyment time';
export const COZY_ENDING = 'Back to studies after this.';

/** One search answers every tab, so switching tabs never spends quota. */
export function leisureItems(items: Video[], tabId: string, tabs: LeisureTab[]): Video[] {
  const tab = tabs.find((item) => item.id === tabId);
  if (!tab) return [];
  if (tab.match.length === 0) return items;
  return items.filter((video) => tab.match.some((phrase) => hasPhrase(video.title, phrase)));
}
