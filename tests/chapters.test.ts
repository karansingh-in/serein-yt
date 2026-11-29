import { describe, expect, it } from 'vitest';
import { parseChapters } from '../src/chapters';

describe('chapters from a description', () => {
  it('reads the usual timestamp lines in order', () => {
    const chapters = parseChapters(
      'Lecture notes.\n\n0:00 Introduction\n12:34 Free-body diagrams\n1:02:03 Worked example',
    );
    expect(chapters).toEqual([
      { seconds: 0, label: 'Introduction' },
      { seconds: 754, label: 'Free-body diagrams' },
      { seconds: 3723, label: 'Worked example' },
    ]);
  });

  it('accepts dashes and colons after the time', () => {
    const chapters = parseChapters('00:00 - Intro\n02:05 — The setup\n03:10: Questions');
    expect(chapters.map((chapter) => chapter.label)).toEqual(['Intro', 'The setup', 'Questions']);
  });

  it('does not treat prose or stray numbers as chapters', () => {
    expect(parseChapters('See 2:30 for the answer.\nA 3:45 clip was mentioned.')).toEqual([]);
    expect(parseChapters('0:00 Intro\n9:99 Bad minutes\n0:70 Bad seconds')).toEqual([]);
  });

  it('drops times past the end and duplicate markers', () => {
    const description = '0:00 Start\n0:00 Again\n30:00 Near the end\n45:00 Too late';
    expect(parseChapters(description, 2400)).toEqual([
      { seconds: 0, label: 'Start' },
      { seconds: 1800, label: 'Near the end' },
    ]);
  });

  it('caps a long list', () => {
    const lines = Array.from({ length: 40 }, (_, i) => `${i}:00 Section ${i}`);
    expect(parseChapters(lines.join('\n'))).toHaveLength(30);
  });
});
