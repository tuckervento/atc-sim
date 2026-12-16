import { describe, expect, it } from 'vitest';
import { follows, type LogScroll } from './log-follow.ts';

/** A log of 400 px of lines in a 200 px box, at the bottom: scrolled 200. */
const AT_BOTTOM: LogScroll = { scrollTop: 200, clientHeight: 200, scrollHeight: 400 };

describe('follows (3A.25: the event log stays at the bottom until the player scrolls up)', () => {
  it('keeps following when the box shrinks under it (a card opens, the strips grow)', () => {
    expect(follows(true, 200, { ...AT_BOTTOM, clientHeight: 60 })).toBe(true);
  });

  it('stops when the player scrolls up', () => {
    expect(follows(true, 200, { ...AT_BOTTOM, scrollTop: 150 })).toBe(false);
  });

  it('keeps following when the box grows and the browser lowers scrollTop to fit', () => {
    expect(follows(true, 200, { scrollTop: 100, clientHeight: 300, scrollHeight: 400 })).toBe(true);
  });

  it('follows again once the player is back at the bottom', () => {
    expect(follows(false, 150, AT_BOTTOM)).toBe(true);
  });

  it('stays stopped while the player is above the bottom, whatever else changes', () => {
    expect(follows(false, 100, { ...AT_BOTTOM, scrollTop: 150 })).toBe(false); // scrolled part way back
    expect(follows(false, 100, { scrollTop: 100, clientHeight: 60, scrollHeight: 400 })).toBe(false); // a card opened
    expect(follows(false, 100, { scrollTop: 100, clientHeight: 200, scrollHeight: 460 })).toBe(false); // new lines
  });
});
