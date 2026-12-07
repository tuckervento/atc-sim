import { describe, expect, it } from 'vitest';
import type { RadioLine } from './lines.ts';
import { ANSWER_HOLD_MS, Radio, type Clip, type Clock } from './radio.ts';
import { readingMs, silentSink } from './silent-sink.ts';
import { voiceNamed } from './voices.ts';

/** A clock that moves only when told, running due timers in order (as radio.test.ts's). */
class FakeClock implements Clock {
  t = 0;
  private timers: Array<{ id: number; at: number; fn: () => void }> = [];
  private nextId = 1;
  now(): number {
    return this.t;
  }
  setTimer(fn: () => void, ms: number): number {
    const id = this.nextId++;
    this.timers.push({ id, at: this.t + ms, fn });
    return id;
  }
  clearTimer(id: unknown): void {
    this.timers = this.timers.filter((x) => x.id !== id);
  }
  advanceTo(t: number): void {
    for (;;) {
      const due = this.timers.filter((x) => x.at <= t).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      this.timers = this.timers.filter((x) => x !== due);
      this.t = due.at;
      due.fn();
    }
    this.t = t;
  }
}

const GARY = voiceNamed('Gary');
const line = (text: string): RadioLine => ({ speaker: 'pilot', callsign: 'DAL4', text });
const clip = (id: number, text: string): Clip => ({ id, line: line(text), voice: GARY });

describe('silentSink', () => {
  it('ends a clip after its reading time, and not before', () => {
    const clock = new FakeClock();
    const sink = silentSink(clock, () => 2000);
    let ended = 0;
    sink.load(clip(1, 'Ground, Delta four, ready.'));
    sink.play(1, () => ended++);
    clock.advanceTo(1999);
    expect(ended).toBe(0);
    clock.advanceTo(2000);
    expect(ended).toBe(1);
  });

  it('stop cancels the end; played again, it runs its full time from the new start', () => {
    const clock = new FakeClock();
    const sink = silentSink(clock, () => 2000);
    let ended = 0;
    sink.load(clip(1, 'Ground, Delta four, ready.'));
    sink.play(1, () => ended++);
    clock.advanceTo(1000);
    sink.stop(1);
    clock.advanceTo(5000);
    expect(ended).toBe(0);
    sink.play(1, () => ended++);
    clock.advanceTo(6999);
    expect(ended).toBe(0);
    clock.advanceTo(7000);
    expect(ended).toBe(1);
  });

  it('reads at READ_WORDS_PER_S, at least a second', () => {
    expect(readingMs(clip(1, 'one two three four five six'))).toBe(2000);
    expect(readingMs(clip(1, 'Roger'))).toBe(1000);
  });

  it('under a radio: a call airs, ends after its reading time, and the queued call airs after the hold', () => {
    const clock = new FakeClock();
    const radio = new Radio(silentSink(clock, () => 2000), clock);
    const aired: string[] = [];
    radio.onEvent((e) => aired.push(`${e.at} ${e.type} ${e.clip.line.text}`));
    radio.say(line('first'), GARY);
    radio.say(line('second'), GARY);
    clock.advanceTo(2000 + ANSWER_HOLD_MS);
    expect(aired).toEqual(['0 start first', '2000 end first', `${2000 + ANSWER_HOLD_MS} start second`]);
  });
});
