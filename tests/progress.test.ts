import { describe, expect, it } from 'vitest';
import {
  isFinished,
  normalizeRate,
  readProgress,
  resumeAt,
  skipTo,
  speedCommand,
} from '../src/progress';

describe('skipTo', () => {
  it('moves ten seconds either way from the reported position', () => {
    expect(skipTo(35, -1)).toBe(25);
    expect(skipTo(35, 1)).toBe(45);
  });

  it('clamps at the start and one second before the end', () => {
    expect(skipTo(3, -1)).toBe(0);
    expect(skipTo(3598, 1, 3600)).toBe(3599);
  });

  it('starts from zero when the player has not reported a position', () => {
    expect(skipTo(Number.NaN, -1)).toBe(0);
    expect(skipTo(Number.NaN, 1)).toBe(10);
  });
});

describe('playback rate', () => {
  it('sends the official setPlaybackRate command on the widget channel', () => {
    expect(speedCommand(1.25)).toEqual({
      event: 'command',
      id: 1,
      channel: 'widget',
      func: 'setPlaybackRate',
      args: [1.25],
    });
  });

  it('accepts only 1, 1.25 and 1.5', () => {
    expect(normalizeRate('1.5')).toBe(1.5);
    expect(normalizeRate(1.25)).toBe(1.25);
    expect(normalizeRate(2)).toBe(1);
    expect(normalizeRate(null)).toBe(1);
  });
});

describe('resumeAt', () => {
  it('resumes a lecture that was left in the middle', () => {
    expect(resumeAt(1234.7, 3600)).toBe(1234);
  });

  it('starts at the beginning when barely started', () => {
    expect(resumeAt(5, 3600)).toBeUndefined();
    expect(resumeAt(20, 3600)).toBe(20);
  });

  it('does not resume a finished video', () => {
    expect(resumeAt(3590, 3600)).toBeUndefined();
    expect(resumeAt(3600, 3600)).toBeUndefined();
  });

  it('ignores nonsense', () => {
    expect(resumeAt(Number.NaN, 3600)).toBeUndefined();
    expect(resumeAt(600, 0)).toBeUndefined();
    expect(resumeAt(600, Number.POSITIVE_INFINITY)).toBeUndefined();
  });
});

describe('readProgress', () => {
  it('reads the player payload', () => {
    expect(
      readProgress({ event: 'infoDelivery', info: { currentTime: 12.5, duration: 600 } }),
    ).toEqual({ position: 12.5, duration: 600 });
  });

  it('ignores anything without a usable time', () => {
    expect(readProgress(null)).toBeNull();
    expect(readProgress('hello')).toBeNull();
    expect(readProgress({ event: 'onReady' })).toBeNull();
    expect(readProgress({ info: { currentTime: 3 } })).toBeNull();
    expect(readProgress({ info: { currentTime: '3', duration: 600 } })).toBeNull();
    expect(readProgress({ info: { currentTime: 3, duration: 0 } })).toBeNull();
  });
});

describe('isFinished', () => {
  it('counts the last half minute as done', () => {
    expect(isFinished({ position: 3570, duration: 3600 })).toBe(true);
    expect(isFinished({ position: 3500, duration: 3600 })).toBe(false);
  });
});
