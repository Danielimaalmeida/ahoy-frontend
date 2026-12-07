import { describe, expect, it } from 'vitest';
import {
  deployWindowMinutes,
  holdsSlot,
  isDailyEndTime,
  isSlotKey,
  mapText,
  mayChangeLease,
  minutesSince,
  readCheckUrls,
  readRepositoryKeys,
  shortCommit,
  standingChoosable,
  standingText,
  type StandingWords,
} from './slot-deploys';

const free: StandingWords = {
  kind: 'free',
  storyKey: null,
  state: null,
  endsAt: null,
  reason: null,
};

describe('slot deploys in words', () => {
  it('says how a slot stands, and only a free slot or the story’s own can be chosen', () => {
    expect(standingText(free)).toBe('Free');
    expect(
      standingText({ ...free, kind: 'this_story', state: 'deploying' })
    ).toBe('This story · deploying');
    expect(
      standingText({
        ...free,
        kind: 'other_story',
        storyKey: 'PROJ-118',
        state: 'queued',
      })
    ).toBe('PROJ-118 · queued');
    expect(
      standingText({
        ...free,
        kind: 'other_story',
        storyKey: 'PROJ-118',
        state: 'ready',
        endsAt: '2026-12-05T11:40:00.000Z',
      })
    ).toMatch(/^PROJ-118 until \d\d:\d\d$/);
    expect(
      standingText({
        ...free,
        kind: 'unusable',
        reason: 'no check URL for example-web',
      })
    ).toBe('Cannot be used: no check URL for example-web');
    expect(standingChoosable(free)).toBe(true);
    expect(standingChoosable({ ...free, kind: 'this_story' })).toBe(true);
    expect(standingChoosable({ ...free, kind: 'other_story' })).toBe(false);
    expect(standingChoosable({ ...free, kind: 'unusable' })).toBe(false);
  });

  it('knows which states hold a slot, shortens a commit and counts minutes', () => {
    expect(
      ['queued', 'deploying', 'ready'].every((s) => holdsSlot(s as 'ready'))
    ).toBe(true);
    expect(holdsSlot('failed')).toBe(false);
    expect(holdsSlot('released')).toBe(false);
    expect(shortCommit('3f2a9c1d0e7b4a5c')).toBe('3f2a9c1');
    expect(shortCommit(null)).toBe('—');
    expect(
      minutesSince('2026-12-05T10:31:00Z', new Date('2026-12-05T10:35:59Z'))
    ).toBe(4);
    expect(
      minutesSince('2026-12-05T10:31:00Z', new Date('2026-12-05T10:00:00Z'))
    ).toBe(0);
    expect(
      deployWindowMinutes('2026-12-05T10:31:05Z', '2026-12-05T10:51:05Z')
    ).toBe(20);
    expect(deployWindowMinutes(null, '2026-12-05T10:51:05Z')).toBeNull();
  });

  it('reads check URLs one per line, refusing a repeated key, a URL that is not https and too many', () => {
    expect(
      readCheckUrls(
        'example-api=https://slot-1.example.com/api/info\n\n example-web = https://slot-1.example.com/version.json '
      )
    ).toEqual({
      ok: true,
      map: {
        'example-api': 'https://slot-1.example.com/api/info',
        'example-web': 'https://slot-1.example.com/version.json',
      },
    });
    expect(
      readCheckUrls('a=https://x.example.com\na=https://y.example.com')
    ).toEqual({
      ok: false,
      error: 'Line 2: a is there twice.',
    });
    expect(readCheckUrls('a=http://x.example.com')).toEqual({
      ok: false,
      error: 'Line 1: the URL of a must start with https://.',
    });
    expect(readCheckUrls('not a key=https://x.example.com').ok).toBe(false);
    expect(
      readCheckUrls(
        'constructor=https://x.example.com\ntoString=https://y.example.com'
      ).ok
    ).toBe(true);
    const eleven = Array.from(
      { length: 11 },
      (_, i) => `r${i}=https://x.example.com/${i}`
    ).join('\n');
    expect(readCheckUrls(eleven)).toEqual({
      ok: false,
      error: 'At most 10 check URLs.',
    });
  });

  it('reads repository keys as owner/name=key and writes a map back in key order', () => {
    expect(readRepositoryKeys('example/web-app=example-web')).toEqual({
      ok: true,
      map: { 'example/web-app': 'example-web' },
    });
    expect(readRepositoryKeys('web-app=example-web').ok).toBe(false);
    expect(readRepositoryKeys('example/web-app=').ok).toBe(false);
    expect(mapText({ b: '2', a: '1' })).toBe('a=1\nb=2');
  });

  it('checks a slot key and a daily end time as the API does', () => {
    expect(isSlotKey('slot-2')).toBe(true);
    expect(isSlotKey('-slot')).toBe(false);
    expect(isSlotKey('slot 2')).toBe(false);
    expect(isDailyEndTime('19:00')).toBe(true);
    expect(isDailyEndTime('24:00')).toBe(false);
    expect(isDailyEndTime('7:00')).toBe(false);
  });
});

describe('mayChangeLease', () => {
  it('lets who asked, the story owner or an admin change a lease, and nobody else', () => {
    const person = (actor: string, admin = false) => ({ actor, admin });
    expect(mayChangeLease('q100', 'q200', person('q100'))).toBe(true);
    expect(mayChangeLease('q100', 'q200', person('q200'))).toBe(true);
    expect(mayChangeLease('q100', 'q200', person('q300', true))).toBe(true);
    expect(mayChangeLease('q100', 'q200', person('q300'))).toBe(false);
    expect(mayChangeLease('q100', null, person('q300'))).toBe(false);
  });

  it('leaves the answer to the API while the person is not known', () => {
    expect(mayChangeLease('q100', 'q200', null)).toBe(true);
  });
});
