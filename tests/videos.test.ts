import { afterEach, describe, expect, it, vi } from 'vitest';
import handler from '../api/videos';

function fakeResponse() {
  const res = {
    statusCode: 0,
    headers: {} as Record<string, string>,
    body: '',
    setHeader(key: string, value: string) {
      res.headers[key.toLowerCase()] = value;
    },
    end(body: string) {
      res.body = body;
    },
  };
  return res;
}

const request = (query: Record<string, string>) => ({ method: 'GET', query });

const snippet = (title: string, channel = 'Physics Wallah') => ({
  title,
  channelTitle: channel,
  publishedAt: '2026-11-18T00:00:00Z',
  description: 'A lecture.',
  liveBroadcastContent: 'none',
  thumbnails: { high: { url: 'https://i.ytimg.com/vi/x/hq.jpg' } },
});

const search = {
  items: [
    { id: { videoId: 'keep' }, snippet: snippet("Physics lecture one: Newton's laws") },
    { id: { videoId: 'short' }, snippet: snippet('Physics in 45 seconds') },
    { id: { videoId: 'offtopic' }, snippet: snippet('Cooking pasta at home') },
    { id: { videoId: 'unembeddable' }, snippet: snippet('Physics matrix tricks') },
    { id: { videoId: 'wrongchannel' }, snippet: snippet('Physics lecture from elsewhere', 'Some Other Channel') },
    { id: { videoId: 'random' }, snippet: snippet('Cricket highlights', 'Sports TV') },
    { id: { videoId: 'blocked' }, snippet: snippet('Bigg Boss 18 grand finale') },
    { id: { videoId: 'blockedHindi' }, snippet: snippet('बिग बॉस आज का एपिसोड') },
    { id: { videoId: 'blockedHashtag' }, snippet: snippet('#BBMS8ViralCuts') },
    { id: { videoId: 'blockedDoubleG' }, snippet: snippet('Biggboss Malayalam troll video') },
  ],
};

const details = {
  items: [
    {
      id: 'keep',
      contentDetails: { duration: 'PT20M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: "Physics lecture one: Newton's laws", description: 'The full description, which is much longer than the truncated one.' },
    },
    {
      id: 'short',
      contentDetails: { duration: 'PT45S' },
      status: { embeddable: true, uploadStatus: 'processed' },
    },
    {
      id: 'offtopic',
      contentDetails: { duration: 'PT20M' },
      status: { embeddable: true, uploadStatus: 'processed' },
    },
    {
      id: 'unembeddable',
      contentDetails: { duration: 'PT20M' },
      status: { embeddable: false, uploadStatus: 'processed' },
    },
    {
      id: 'wrongchannel',
      contentDetails: { duration: 'PT20M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: 'Physics lecture from elsewhere', description: 'Elsewhere.' },
    },
    {
      id: 'random',
      contentDetails: { duration: 'PT20M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: 'Cricket highlights', description: 'A match recap.' },
    },
    {
      id: 'blocked',
      contentDetails: { duration: 'PT40M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: 'Bigg Boss 18 grand finale', description: 'Not for this app.' },
    },
    {
      id: 'blockedHindi',
      contentDetails: { duration: 'PT40M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: 'बिग बॉस आज का एपिसोड', description: 'Not for this app.' },
    },
    {
      id: 'blockedHashtag',
      contentDetails: { duration: 'PT40M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: '#BBMS8ViralCuts', description: 'Not for this app.' },
    },
    {
      id: 'blockedDoubleG',
      contentDetails: { duration: 'PT40M' },
      status: { embeddable: true, uploadStatus: 'processed' },
      snippet: { title: 'Biggboss Malayalam troll video', description: 'Not for this app.' },
    },
  ],
};

const originalKey = process.env.YT_KEY;

afterEach(() => {
  vi.unstubAllGlobals();
  if (originalKey === undefined) delete process.env.YT_KEY;
  else process.env.YT_KEY = originalKey;
});

describe('videos handler', () => {
  it('keeps only embeddable, long, on-topic videos', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const res = fakeResponse();
    await handler(request({ topic: 'physics' }) as never, res as never);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.source).toBe('api');
    expect(body.items.map((item: { id: string }) => item.id)).toEqual(['keep']);
    expect(body.items[0].durationSec).toBe(1200);
    expect(body.items[0].description).toContain('much longer');

    // The API path is /youtube/v3/search, not /youtube/v3/search.list.
    const urls = (globalThis.fetch as unknown as { mock: { calls: [URL][] } }).mock.calls.map(
      ([url]) => String(url),
    );
    expect(urls[0]).toContain('/youtube/v3/search?');
    expect(urls[1]).toContain('/youtube/v3/videos?');
  });

  it('reports an exhausted quota separately from a broken upstream', async () => {
    process.env.YT_KEY = 'test';
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({ ok: false, status: 429, text: async () => '{"error":{"code":429}}' })),
    );

    const res = fakeResponse();
    await handler(request({ topic: 'physics' }) as never, res as never);

    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.body).error).toBe('quota_exceeded');
    quiet.mockRestore();
  });

  it('searches YouTube as-is, without the topic filters', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const res = fakeResponse();
    await handler(request({ q: 'gravitation' }) as never, res as never);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    // A study query unlocks the gate: everything embeddable stays, blocked titles do not.
    expect(body.items.map((item: { id: string }) => item.id)).toEqual([
      'keep',
      'short',
      'offtopic',
      'wrongchannel',
      'random',
    ]);

    const url = String(
      (globalThis.fetch as unknown as { mock: { calls: [URL][] } }).mock.calls[0][0],
    );
    expect(url).toContain('q=gravitation');
    expect(url).not.toContain('videoCategoryId');
  });

  it('keeps non-study rows out of an ordinary query', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const res = fakeResponse();
    await handler(request({ q: 'cricketprobe' }) as never, res as never);

    const ids = JSON.parse(res.body).items.map((item: { id: string }) => item.id);
    expect(ids).not.toContain('random');
    expect(ids).toContain('keep');
  });

  it('unlocks a one-shot query but still drops blocked titles', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const res = fakeResponse();
    await handler(request({ q: 'one shot revision' }) as never, res as never);

    const ids = JSON.parse(res.body).items.map((item: { id: string }) => item.id);
    expect(ids).toContain('random');
    expect(ids).not.toContain('blocked');
    expect(ids).not.toContain('blockedHindi');
  });

  it('lifts the blocklist only when free=1 is sent', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const safe = fakeResponse();
    await handler(request({ q: 'gravitation' }) as never, safe as never);
    const safeIds = JSON.parse(safe.body).items.map((item: { id: string }) => item.id);
    expect(safeIds).not.toContain('blocked');
    expect(safeIds).not.toContain('blockedHindi');
    expect(safeIds).not.toContain('blockedHashtag');
    expect(safeIds).not.toContain('blockedDoubleG');

    const free = fakeResponse();
    await handler(request({ q: 'gravitation', free: '1' }) as never, free as never);
    const freeIds = JSON.parse(free.body).items.map((item: { id: string }) => item.id);
    expect(freeIds).toEqual(
      expect.arrayContaining(['blocked', 'blockedHindi', 'blockedHashtag', 'blockedDoubleG']),
    );
  });

  it('opens a blocked deep link only when free=1 is sent', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => ({
          items: details.items.filter((item) => String(url).includes(`id=${item.id}`)),
        }),
      })),
    );

    const safe = fakeResponse();
    await handler(request({ v: 'blocked' }) as never, safe as never);
    expect(safe.statusCode).toBe(404);

    const free = fakeResponse();
    await handler(request({ v: 'blocked', free: '1' }) as never, free as never);
    expect(free.statusCode).toBe(200);
    expect(JSON.parse(free.body).items[0].id).toBe('blocked');
  });

  it('opens a channel unfiltered, newest first', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => {
        const href = String(url);
        if (href.includes('/channels?')) {
          return {
            ok: true,
            json: async () => ({
              items: [
                {
                  snippet: { title: 'Physics Wallah' },
                  contentDetails: { relatedPlaylists: { uploads: 'UU1' } },
                },
              ],
            }),
          };
        }
        if (href.includes('/playlistItems?')) {
          return {
            ok: true,
            json: async () => ({
              items: [
                { contentDetails: { videoId: 'a' } },
                { contentDetails: { videoId: 'b' } },
              ],
            }),
          };
        }
        return {
          ok: true,
          json: async () => ({
            items: [
              {
                id: 'a',
                contentDetails: { duration: 'PT10M' },
                status: { embeddable: true },
                snippet: {
                  title: 'Any topic at all',
                  channelTitle: 'Physics Wallah',
                  channelId: 'UC1',
                  publishedAt: '2026-11-20T00:00:00Z',
                  description: 'Short.',
                  thumbnails: {},
                },
              },
              {
                id: 'b',
                contentDetails: { duration: 'PT10M' },
                status: { embeddable: false },
                snippet: { title: 'Cannot embed', channelTitle: 'Physics Wallah', channelId: 'UC1' },
              },
            ],
          }),
        };
      }),
    );

    const res = fakeResponse();
    await handler(request({ channel: 'UC1' }) as never, res as never);

    const body = JSON.parse(res.body);
    expect(body.title).toBe('Physics Wallah');
    expect(body.items.map((item: { id: string }) => item.id)).toEqual(['a']);
    expect(body.items[0].channelId).toBe('UC1');
  });

  it('serves fixtures when no key is set', async () => {
    delete process.env.YT_KEY;

    const res = fakeResponse();
    await handler(request({ topic: 'botany' }) as never, res as never);

    const body = JSON.parse(res.body);
    expect(body.source).toBe('fixtures');
    expect(body.items.length).toBeGreaterThan(0);
  });

  it('rejects an unknown topic', async () => {
    const res = fakeResponse();
    await handler(request({ topic: 'nope' }) as never, res as never);
    expect(res.statusCode).toBe(400);
  });

  it('serves one leisure search of at most 18 videos while the window is on', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const res = fakeResponse();
    await handler(request({ topic: 'leisure-all', free: '1' }) as never, res as never);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.items.length).toBeLessThanOrEqual(18);
    const first = (globalThis.fetch as unknown as { mock: { calls: [URL][] } }).mock.calls[0][0];
    expect(new URL(String(first)).searchParams.get('q')).toBe(
      'big boss bhabhi ji ghar par hai tmkoc indian politics',
    );
  });

  it('refuses the leisure feed outside the window', async () => {
    process.env.YT_KEY = 'test';
    const res = fakeResponse();
    await handler(request({ topic: 'leisure-all' }) as never, res as never);
    expect(res.statusCode).toBe(400);
  });

  it('keeps entertainment rows from any channel when the window is on', async () => {
    process.env.YT_KEY = 'test';
    const leisureSearch = {
      items: [
        { id: { videoId: 'fun1' }, snippet: snippet('Bigg Boss latest episode', 'Colors TV') },
        { id: { videoId: 'fun2' }, snippet: snippet('Taarak Mehta full episode', 'Sony SAB') },
      ],
    };
    const leisureDetails = {
      items: ['fun1', 'fun2'].map((id) => ({
        id,
        contentDetails: { duration: 'PT40M' },
        status: { embeddable: true, uploadStatus: 'processed' },
        snippet: {
          title: id === 'fun1' ? 'Bigg Boss latest episode' : 'Taarak Mehta full episode',
          channelTitle: id === 'fun1' ? 'Colors TV' : 'Sony SAB',
          description: 'Pure entertainment, no study terms.',
        },
      })),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? leisureSearch : leisureDetails),
      })),
    );

    const res = fakeResponse();
    await handler(request({ topic: 'leisure-all', free: '1' }) as never, res as never);

    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).items.map((item: { id: string }) => item.id)).toEqual([
      'fun1',
      'fun2',
    ]);
  });

  it('serves sample rows for the leisure feed when no key is set', async () => {
    delete process.env.YT_KEY;
    const res = fakeResponse();
    await handler(request({ topic: 'leisure-all', free: '1' }) as never, res as never);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.body).items.length).toBeGreaterThan(0);
  });

  it('asks the CDN to cache a normal read and not a refresh', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const cached = fakeResponse();
    await handler(request({ topic: 'physics' }) as never, cached as never);
    expect(cached.headers['cache-control']).toContain('s-maxage');

    const refreshed = fakeResponse();
    await handler(request({ topic: 'physics', refresh: '1' }) as never, refreshed as never);
    expect(refreshed.headers['cache-control']).toBe('no-store');
  });

  it('reports not_study when the gate rejected every result', async () => {
    process.env.YT_KEY = 'test';
    const allOffTopic = {
      items: [
        { id: { videoId: 'n1' }, snippet: snippet('Cricket highlights', 'Sports TV') },
        { id: { videoId: 'n2' }, snippet: snippet('Cooking pasta at home', 'Food Channel') },
      ],
    };
    const offTopicDetails = {
      items: ['n1', 'n2'].map((id) => ({
        id,
        contentDetails: { duration: 'PT20M' },
        status: { embeddable: true, uploadStatus: 'processed' },
        snippet: {
          title: id === 'n1' ? 'Cricket highlights' : 'Cooking pasta at home',
          channelTitle: id === 'n1' ? 'Sports TV' : 'Food Channel',
          description: 'Nothing to do with study.',
        },
      })),
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? allOffTopic : offTopicDetails),
      })),
    );

    const res = fakeResponse();
    await handler(request({ q: 'cricketprobe' }) as never, res as never);

    expect(res.statusCode).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.items).toEqual([]);
    expect(body.reason).toBe('not_study');
  });

  it('does not report not_study when a study result survives', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const res = fakeResponse();
    await handler(request({ q: 'cricketprobe' }) as never, res as never);

    const body = JSON.parse(res.body);
    expect(body.items.length).toBeGreaterThan(0);
    expect(body.reason).toBeUndefined();
  });

  it('caches a search for a day and never caches a search refresh', async () => {
    process.env.YT_KEY = 'test';
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: URL) => ({
        ok: true,
        json: async () => (String(url).includes('/youtube/v3/search?') ? search : details),
      })),
    );

    const cached = fakeResponse();
    await handler(request({ q: 'gravity' }) as never, cached as never);
    expect(cached.headers['cache-control']).toContain('s-maxage=86400');
    expect(cached.headers['cache-control']).toContain('stale-while-revalidate=604800');

    const refreshed = fakeResponse();
    await handler(request({ q: 'gravity', refresh: '1' }) as never, refreshed as never);
    expect(refreshed.headers['cache-control']).toBe('no-store');
  });
});
