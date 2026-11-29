import { describe, expect, it } from 'vitest';
import {
  channelAllowed,
  decodeEntities,
  dedupe,
  hasPhrase,
  interleave,
  matchesRules,
  parseISODuration,
  searchUnlocked,
  studyAllowed,
} from '../api/filters';

describe('parseISODuration', () => {
  it('reads hours, minutes and seconds', () => {
    expect(parseISODuration('PT1H2M3S')).toBe(3723);
    expect(parseISODuration('PT12M30S')).toBe(750);
    expect(parseISODuration('PT45S')).toBe(45);
  });

  it('returns 0 for anything it cannot read', () => {
    expect(parseISODuration('')).toBe(0);
    expect(parseISODuration('live')).toBe(0);
  });
});

describe('hasPhrase', () => {
  it('matches whole words only', () => {
    expect(hasPhrase('Introduction to Linear Algebra', 'linear algebra')).toBe(true);
    expect(hasPhrase('Matrixes and determinants', 'matrix')).toBe(false);
    expect(hasPhrase('Matrix multiplication', 'matrix')).toBe(true);
  });

  it('ignores case', () => {
    expect(hasPhrase('EIGENVALUE decomposition', 'eigenvalue')).toBe(true);
  });
});

describe('matchesRules', () => {
  const video = { title: 'Linear algebra lecture 1', channel: 'MIT OpenCourseWare' };

  it('keeps everything when include is empty', () => {
    expect(matchesRules(video, [], [])).toBe(true);
  });

  it('requires one include phrase', () => {
    expect(matchesRules(video, ['matrix', 'vector space'], [])).toBe(false);
    expect(matchesRules(video, ['linear algebra'], [])).toBe(true);
  });

  it('drops excluded phrases before checking include', () => {
    expect(matchesRules(video, ['linear algebra'], ['lecture'])).toBe(false);
  });

  it('does not let the channel name satisfy include', () => {
    const fromPhysicsChannel = { title: 'Organic chemistry lecture', channel: 'Physics Wallah' };
    expect(matchesRules(fromPhysicsChannel, ['physics'], [])).toBe(false);
    expect(matchesRules(fromPhysicsChannel, ['organic chemistry'], [])).toBe(true);
  });
});

describe('channelAllowed', () => {
  it('accepts the owner channels and their spin-offs', () => {
    expect(channelAllowed('Physics Wallah', ['Physics Wallah', 'PW', 'Unacademy'])).toBe(true);
    expect(channelAllowed('PW NEET', ['Physics Wallah', 'PW', 'Unacademy'])).toBe(true);
    expect(channelAllowed('Unacademy NEET', ['Physics Wallah', 'PW', 'Unacademy'])).toBe(true);
  });

  it('rejects everything else, including lookalikes', () => {
    expect(channelAllowed('JPWide', ['Physics Wallah', 'PW'])).toBe(false);
    expect(channelAllowed('MIT OpenCourseWare', ['Physics Wallah', 'PW'])).toBe(false);
    expect(channelAllowed('', ['PW'])).toBe(false);
  });

  it('allows everything when the list is empty', () => {
    expect(channelAllowed('Anyone', [])).toBe(true);
  });
});

describe('interleave', () => {
  it('takes one from each list per round and stops at the cap', () => {
    const a = ['a1', 'a2', 'a3'];
    const b = ['b1', 'b2'];
    expect(interleave([a, b], 10)).toEqual(['a1', 'b1', 'a2', 'b2', 'a3']);
    expect(interleave([a, b], 3)).toEqual(['a1', 'b1', 'a2']);
  });
});

describe('dedupe', () => {
  it('keeps the first of each id', () => {
    expect(dedupe([{ id: 'x' }, { id: 'y' }, { id: 'x' }])).toEqual([{ id: 'x' }, { id: 'y' }]);
  });
});

describe('decodeEntities', () => {
  it('turns the escapes the data API sends back into text', () => {
    expect(decodeEntities('Gil Strang&#39;s Final Lecture')).toBe("Gil Strang's Final Lecture");
    expect(decodeEntities('Math &amp; Physics &quot;101&quot;')).toBe('Math & Physics "101"');
    expect(decodeEntities('A &#x2014; B')).toBe('A — B');
  });

  it('leaves anything it does not recognise alone', () => {
    expect(decodeEntities('&unknown; & 5 < 6')).toBe('&unknown; & 5 < 6');
    expect(decodeEntities('')).toBe('');
  });
});

describe('studyAllowed', () => {
  const channels = ['Physics Wallah', 'PW', 'Unacademy'];
  const terms = ['neet', 'test series', 'physics'];
  const blocked = ['big boss', 'bigg boss', 'bb'];

  it('keeps allowlisted study channels', () => {
    expect(
      studyAllowed(
        { title: 'Something on PW', channel: 'PW NEET', description: '' },
        channels,
        terms,
        blocked,
      ),
    ).toBe(true);
  });

  it('rejects a blocked title even from an allowed channel', () => {
    expect(
      studyAllowed(
        { title: 'Bigg Boss special', channel: 'PW', description: '' },
        channels,
        terms,
        blocked,
      ),
    ).toBe(false);
  });

  it('lets a study title through from an unknown channel', () => {
    expect(
      studyAllowed(
        { title: 'NEET test series mock', channel: 'Someone', description: '' },
        channels,
        terms,
        blocked,
      ),
    ).toBe(true);
  });

  it('rejects unrelated titles from unknown channels', () => {
    expect(
      studyAllowed(
        { title: 'Cricket highlights', channel: 'Sports TV', description: '' },
        channels,
        terms,
        blocked,
      ),
    ).toBe(false);
  });

  it('allows everything when no lists are configured', () => {
    expect(
      studyAllowed({ title: 'Anything', channel: 'Anyone', description: '' }, [], [], []),
    ).toBe(true);
  });
});

describe('searchUnlocked', () => {
  const terms = ['neet', 'physics', 'test series', 'gravitation'];

  it('unlocks on a one-shot request in any spelling', () => {
    expect(searchUnlocked('one shot revision', terms)).toBe(true);
    expect(searchUnlocked('oneshot revision', terms)).toBe(true);
    expect(searchUnlocked('ONE-SHOT physics', terms)).toBe(true);
    expect(searchUnlocked('physics oneshot', terms)).toBe(true);
  });

  it('unlocks when the query names a study phrase', () => {
    expect(searchUnlocked('gravitation', terms)).toBe(true);
    expect(searchUnlocked('NEET test series', terms)).toBe(true);
  });

  it('stays locked for anything else, including an empty query', () => {
    expect(searchUnlocked('cricket highlights', terms)).toBe(false);
    expect(searchUnlocked('one direction concert', terms)).toBe(false);
    expect(searchUnlocked('', terms)).toBe(false);
  });
});
