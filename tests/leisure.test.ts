import { describe, expect, it } from 'vitest';
import app from '../config/app.json';
import type { Video } from '../api/filters';
import { COZY_ENDING, COZY_LINE, leisureItems, type LeisureTab } from '../src/leisure';

const video = (id: string, title: string): Video => ({
  id,
  title,
  channel: 'Sample',
  channelId: 'sample',
  durationSec: 3600,
  publishedAt: '2026-12-01T00:00:00Z',
  description: '',
  thumbnail: '',
});

const tabs: LeisureTab[] = [
  { id: 'all', label: 'All', match: [] },
  { id: 'big-boss', label: 'Big Boss', match: ['big boss', 'bigg boss'] },
  { id: 'tmkoc', label: 'TMKOC', match: ['taarak mehta', 'tmkoc'] },
];

const items = [
  video('a', 'Bigg Boss latest episode'),
  video('b', 'Taarak Mehta full episode'),
  video('c', 'A quiet interview'),
];

describe('leisureItems', () => {
  it('keeps every row on All', () => {
    expect(leisureItems(items, 'all', tabs)).toEqual(items);
  });

  it('keeps only matching titles on Big Boss', () => {
    expect(leisureItems(items, 'big-boss', tabs).map((item) => item.id)).toEqual(['a']);
  });

  it('matches TMKOC titles regardless of case', () => {
    expect(leisureItems(items, 'tmkoc', tabs).map((item) => item.id)).toEqual(['b']);
  });

  it('returns nothing for an unknown tab', () => {
    expect(leisureItems(items, 'politics', tabs)).toEqual([]);
  });
});

describe('the real leisure tabs', () => {
  it('keeps And TV "Bhabi Ji" episodes on the Bhabhi tab', () => {
    const realTabs = app.leisure.tabs as LeisureTab[];
    const rows = [video('d', 'Bhabi Ji Ghar Par Hai! | Full Ep. 2498 | And TV')];
    expect(leisureItems(rows, 'bhabhi', realTabs).map((item) => item.id)).toEqual(['d']);
  });
});

describe('cozy copy', () => {
  it('uses the owner’s exact words', () => {
    expect(COZY_LINE).toBe('enjoyment time');
    expect(COZY_ENDING).toBe('Back to studies after this.');
  });
});
