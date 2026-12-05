import { describe, expect, it } from 'vitest';
import type { AudioSink, Clip } from '../../voice/radio.ts';
import { voiceNamed } from '../../voice/voices.ts';
import { withRadioFx } from './radio-fx-sink.ts';

/** One log for the inner sink and the chain, so order shows. */
function rig() {
  const log: string[] = [];
  let t = 1;
  const endeds = new Map<number, () => void>();
  const inner: AudioSink = {
    load: (clip) => log.push(`load ${clip.id}`),
    play: (id, ended) => {
      log.push(`play ${id}`);
      endeds.set(id, ended);
    },
    stop: (id) => log.push(`stop ${id}`),
    release: (id) => log.push(`release ${id}`),
  };
  const fx = {
    keyUp: (at: number) => log.push(`keyUp ${at}`),
    keyDown: (at: number, { tail }: { tail: boolean }) => log.push(`keyDown ${at}${tail ? ' tail' : ''}`),
  };
  const sink = withRadioFx(inner, fx, () => t);
  return {
    log,
    sink,
    setTime: (x: number) => {
      t = x;
    },
    /** The inner sink finishes playing `id`. */
    finish: (id: number) => (endeds.get(id) as () => void)(),
  };
}

const clip = (id: number): Clip => ({ id, line: { speaker: 'pilot', callsign: 'DAL4', text: 'Hold position, Delta four.' }, voice: voiceNamed('Gary') });

describe('withRadioFx', () => {
  it('keys up at play, then keys down with a tail and ends, in one go, when the line ends', () => {
    const { log, sink, setTime, finish } = rig();
    sink.load(clip(1));
    sink.play(1, () => log.push('ended 1'));
    expect(log).toEqual(['load 1', 'keyUp 1', 'play 1']);
    setTime(4);
    finish(1);
    expect(log.slice(3)).toEqual(['keyDown 4 tail', 'ended 1']);
    sink.release(1);
    expect(log.at(-1)).toBe('release 1');
  });

  it('keys up again for the next line once the last has ended', () => {
    const { log, sink, finish } = rig();
    sink.play(1, () => {});
    finish(1);
    sink.play(2, () => {});
    expect(log).toEqual(['keyUp 1', 'play 1', 'keyDown 1 tail', 'keyUp 1', 'play 2']);
  });

  it('a stop of the line on the air keys down without a tail and never ends it', () => {
    const { log, sink, setTime } = rig();
    let ended = 0;
    sink.play(1, () => ended++);
    setTime(2);
    sink.stop(1);
    expect(log).toEqual(['keyUp 1', 'play 1', 'keyDown 2', 'stop 1']);
    expect(ended).toBe(0);
    // Unkeyed now: it can play again (resume after pause).
    sink.play(1, () => ended++);
    expect(log.slice(4)).toEqual(['keyUp 2', 'play 1']);
  });

  it("a stop or release of a line that isn't on the air passes through without keying", () => {
    const { log, sink } = rig();
    sink.play(1, () => {});
    sink.stop(2);
    sink.release(3);
    expect(log).toEqual(['keyUp 1', 'play 1', 'stop 2', 'release 3']);
  });

  it('releasing the line on the air keys down without a tail first, since it will never end', () => {
    const { log, sink, setTime } = rig();
    sink.play(1, () => {});
    setTime(3);
    sink.release(1);
    expect(log).toEqual(['keyUp 1', 'play 1', 'keyDown 3', 'release 1']);
    sink.play(2, () => {});
    expect(log.slice(4)).toEqual(['keyUp 3', 'play 2']);
  });

  it('refuses a second line while one is on the air', () => {
    const { sink } = rig();
    sink.play(1, () => {});
    expect(() => sink.play(2, () => {})).toThrow(/clip 1 is on the air/);
  });
});
