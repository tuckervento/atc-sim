import { describe, expect, it } from 'vitest';
import { seededRng } from '../../voice/rng.ts';
import { createRadioFx, RADIO_FX_DEFAULT, softClipCurve, type RadioFxContext, type RadioFxSettings } from './radio-fx.ts';

// A real AudioContext fits the chain's interface (checked by the typecheck, never run).
export const fits = (ctx: AudioContext) => {
  const c: RadioFxContext<GainNode> = ctx;
  return createRadioFx(c, RADIO_FX_DEFAULT).inputFor('Gary') satisfies AudioNode;
};

type Event = [kind: 'set' | 'ramp' | 'cancel', value: number, time: number];

class FakeParam {
  readonly events: Event[] = [];
  value: number;
  constructor(value: number) {
    this.value = value;
  }
  setValueAtTime(value: number, time: number): void {
    this.events.push(['set', value, time]);
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.events.push(['ramp', value, time]);
  }
  cancelScheduledValues(time: number): void {
    this.events.push(['cancel', NaN, time]);
  }
}

class FakeNode {
  readonly outs: FakeNode[] = [];
  readonly kind: string;
  constructor(kind: string) {
    this.kind = kind;
  }
  connect(destination: FakeNode): void {
    this.outs.push(destination);
  }
}

class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
  constructor() {
    super('gain');
  }
}

class FakeBiquad extends FakeNode {
  type: BiquadFilterType = 'lowpass';
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
  readonly gain = new FakeParam(0);
  constructor() {
    super('biquad');
  }
}

class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
  constructor() {
    super('compressor');
  }
}

class FakeShaper extends FakeNode {
  curve: Float32Array<ArrayBuffer> | null = null;
  oversample: OverSampleType = 'none';
  constructor() {
    super('shaper');
  }
}

class FakeBuffer {
  readonly data: Float32Array<ArrayBuffer>;
  readonly length: number;
  readonly sampleRate: number;
  constructor(length: number, sampleRate: number) {
    this.length = length;
    this.sampleRate = sampleRate;
    this.data = new Float32Array(length);
  }
  get duration(): number {
    return this.length / this.sampleRate;
  }
  getChannelData(): Float32Array<ArrayBuffer> {
    return this.data;
  }
}

class FakeSource extends FakeNode {
  buffer: FakeBuffer | null = null;
  loop = false;
  startAt: number | undefined | null = null;
  constructor() {
    super('source');
  }
  start(when?: number): void {
    this.startAt = when;
  }
}

class FakeContext implements RadioFxContext<FakeGain> {
  currentTime = 0;
  readonly sampleRate = 48000;
  readonly destination = new FakeNode('destination');
  readonly nodes: FakeNode[] = [];
  private made<T extends FakeNode>(n: T): T {
    this.nodes.push(n);
    return n;
  }
  createGain(): FakeGain {
    return this.made(new FakeGain());
  }
  createBiquadFilter(): FakeBiquad {
    return this.made(new FakeBiquad());
  }
  createDynamicsCompressor(): FakeCompressor {
    return this.made(new FakeCompressor());
  }
  createWaveShaper(): FakeShaper {
    return this.made(new FakeShaper());
  }
  createBuffer(_channels: number, length: number, sampleRate: number): FakeBuffer {
    return new FakeBuffer(length, sampleRate);
  }
  createBufferSource(): FakeSource {
    return this.made(new FakeSource());
  }
}

/** The single path from `from` to the destination: each node's one output, in order. */
function chain(from: FakeNode): FakeNode[] {
  const path = [from];
  let n = from;
  while (n.kind !== 'destination') {
    expect(n.outs, `${describeNode(n)} has one output`).toHaveLength(1);
    n = n.outs[0] as FakeNode;
    path.push(n);
  }
  return path;
}

function describeNode(n: FakeNode): string {
  return n instanceof FakeBiquad ? `${n.type}` : n.kind;
}

const settings = (over: Partial<RadioFxSettings> = {}): RadioFxSettings => ({ ...RADIO_FX_DEFAULT, ...over });
const make = (s: RadioFxSettings = settings()) => {
  const ctx = new FakeContext();
  const fx = createRadioFx(ctx, s, { rng: seededRng(1) });
  return { ctx, fx };
};

describe('createRadioFx', () => {
  it('runs a voice through its trim, the band, the compressor and drive, then the post band to the destination', () => {
    const { ctx, fx } = make();
    const input = fx.inputFor('Gary');
    expect(chain(input).map(describeNode)).toEqual([
      'gain', // trim gain
      'peaking', // trim EQ
      'highpass',
      'lowpass',
      'peaking', // presence
      'compressor',
      'gain', // makeup
      'shaper', // drive
      'highpass', // post band
      'lowpass',
      'gain', // output
      'destination',
    ]);
    // Noise, click and tail join at the post band, after the drive.
    const postBand = chain(input)[8] as FakeNode;
    const intoPost = ctx.nodes.filter((n) => n.outs.includes(postBand));
    expect(intoPost.map(describeNode).sort()).toEqual(['gain', 'gain', 'gain', 'shaper']);
    const noise = ctx.nodes.find((n): n is FakeSource => n instanceof FakeSource && n.loop);
    expect(noise?.startAt).not.toBeNull();
    expect(noise && intoPost.includes(noise.outs[0] as FakeNode)).toBe(true);
  });

  it("gives each voice its own trim stage: a trimmed voice's values, unity for the rest, the same stage every time", () => {
    const { fx } = make(settings({ trims: { Gary: { gainDb: -3, eqHz: 2500, eqDb: 2 } } }));
    const gary = fx.inputFor('Gary');
    const garyEq = gary.outs[0] as FakeBiquad;
    expect(gary.gain.value).toBeCloseTo(10 ** (-3 / 20), 9);
    expect(garyEq.type).toBe('peaking');
    expect(garyEq.frequency.value).toBe(2500);
    expect(garyEq.gain.value).toBe(2);

    const daniel = fx.inputFor('Daniel');
    expect(daniel).not.toBe(gary);
    expect(daniel.gain.value).toBe(1);
    expect((daniel.outs[0] as FakeBiquad).gain.value).toBe(0);
    // Both feed the same bus.
    expect(daniel.outs[0]?.outs[0]).toBe(garyEq.outs[0]);

    expect(fx.inputFor('Gary')).toBe(gary);
  });

  it('keying opens the hiss with a click, and closing it fades the hiss with a squelch tail only when asked', () => {
    const s = settings({ noiseDb: -40, clickDb: -20, tailMs: 120, tailDb: -24 });
    const { ctx, fx } = make(s);
    const noise = ctx.nodes.find((n): n is FakeSource => n instanceof FakeSource && n.loop) as FakeSource;
    const gate = (noise.outs[0] as FakeGain).gain;
    const level = 10 ** (-40 / 20);
    const oneShots = () => ctx.nodes.filter((n): n is FakeSource => n instanceof FakeSource && !n.loop);

    expect(gate.value).toBe(0);
    fx.keyUp(5);
    expect(gate.events).toEqual([
      ['cancel', NaN, 5],
      ['set', 0, 5],
      ['ramp', level, 5.005],
    ]);
    const [click] = oneShots();
    expect(click?.startAt).toBe(5);
    expect(click?.buffer?.length).toBe(Math.round(0.004 * 48000));
    expect((click?.outs[0] as FakeGain).gain.value).toBeCloseTo(10 ** (-20 / 20), 9);

    gate.events.length = 0;
    fx.keyDown(7, { tail: true });
    expect(gate.events).toEqual([
      ['cancel', NaN, 7],
      ['set', level, 7],
      ['ramp', 0, 7.005],
    ]);
    const tail = oneShots()[1];
    expect(tail?.startAt).toBe(7);
    expect(tail?.buffer?.length).toBe(Math.round(0.12 * 48000));
    expect((tail?.outs[0] as FakeGain).gain.value).toBeCloseTo(10 ** (-24 / 20), 9);
    // The tail decays: its last samples are far quieter than its first.
    const data = tail?.buffer?.data as Float32Array;
    const rms = (a: Float32Array) => Math.sqrt(a.reduce((sum, x) => sum + x * x, 0) / a.length);
    expect(rms(data.subarray(-500))).toBeLessThan(rms(data.subarray(0, 500)) / 10);

    fx.keyUp(9);
    fx.keyDown(10, { tail: false });
    expect(oneShots()).toHaveLength(3); // the second click, no second tail
  });

  it('refuses to key up twice or key down while not keyed', () => {
    const { fx } = make();
    expect(() => fx.keyDown(1, { tail: true })).toThrow(/not keyed/);
    fx.keyUp(1);
    expect(() => fx.keyUp(2)).toThrow(/already keyed/);
  });

  it('update applies new settings at once: filters, compressor, output, existing trims, the open hiss and the next tail', () => {
    const { ctx, fx } = make(settings({ trims: { Gary: { gainDb: -3, eqHz: 2500, eqDb: 2 } } }));
    const gary = fx.inputFor('Gary');
    const daniel = fx.inputFor('Daniel');
    const noise = ctx.nodes.find((n): n is FakeSource => n instanceof FakeSource && n.loop) as FakeSource;
    const gate = (noise.outs[0] as FakeGain).gain;
    fx.keyUp(1);
    ctx.currentTime = 1.5;
    gate.events.length = 0;

    fx.update(settings({ highPassHz: 400, compRatio: 20, outputDb: -6, noiseDb: -30, tailMs: 60, trims: { Daniel: { gainDb: 2, eqHz: 1500, eqDb: -3 } } }));

    const highPasses = ctx.nodes.filter((n): n is FakeBiquad => n instanceof FakeBiquad && n.type === 'highpass');
    expect(highPasses.map((f) => f.frequency.value)).toEqual([400, 400]);
    expect(ctx.nodes.find((n): n is FakeCompressor => n instanceof FakeCompressor)?.ratio.value).toBe(20);
    const output = ctx.nodes.find((n) => n.outs.includes(ctx.destination)) as FakeGain;
    expect(output.gain.value).toBeCloseTo(10 ** (-6 / 20), 9);
    // Gary's trim is gone (unity); Daniel's is new, on the stage he already had.
    expect(gary.gain.value).toBe(1);
    expect((gary.outs[0] as FakeBiquad).gain.value).toBe(0);
    expect(daniel.gain.value).toBeCloseTo(10 ** (2 / 20), 9);
    expect((daniel.outs[0] as FakeBiquad).frequency.value).toBe(1500);
    expect((daniel.outs[0] as FakeBiquad).gain.value).toBe(-3);
    // Keyed: the hiss moves to its new level now.
    expect(gate.events).toEqual([
      ['cancel', NaN, 1.5],
      ['set', 10 ** (-30 / 20), 1.5],
    ]);

    fx.keyDown(2, { tail: true });
    const tails = ctx.nodes.filter((n): n is FakeSource => n instanceof FakeSource && !n.loop && n.startAt === 2);
    expect(tails[0]?.buffer?.length).toBe(Math.round(0.06 * 48000));
  });

  it('update while not keyed leaves the hiss shut, and refuses a bad band', () => {
    const { ctx, fx } = make();
    const noise = ctx.nodes.find((n): n is FakeSource => n instanceof FakeSource && n.loop) as FakeSource;
    const gate = (noise.outs[0] as FakeGain).gain;
    fx.update(settings({ noiseDb: -20 }));
    expect(gate.events).toEqual([]);
    expect(gate.value).toBe(0);
    expect(() => fx.update(settings({ highPassHz: 3000, lowPassHz: 300 }))).toThrow(/band/);
  });
});

describe('softClipCurve', () => {
  it('is the identity at drive 0', () => {
    const c = softClipCurve(0, 101);
    c.forEach((y, i) => expect(Math.abs(y - (-1 + (2 * i) / 100))).toBeLessThan(1e-3));
  });

  // Monotonic, not strictly: at high drive the outer samples round to exactly ±1 in Float32
  // (at drive 10, 252 of 1024 steps are flat), so strict increase is only asked of the middle half.
  it.each([0.5, 3, 10])('at drive %d: odd-symmetric, monotonic (strictly in the middle half), within [-1, 1], ending at ±1', (drive) => {
    const n = 1025;
    const c = softClipCurve(drive, n);
    for (let i = 0; i < n; i++) {
      const y = c[i] as number;
      expect(Math.abs(y)).toBeLessThanOrEqual(1 + 1e-6);
      expect(y + (c[n - 1 - i] as number)).toBeCloseTo(0, 6);
      if (i === 0) continue;
      const prev = c[i - 1] as number;
      if (i > n / 4 && i < (3 * n) / 4) expect(y).toBeGreaterThan(prev);
      else expect(y).toBeGreaterThanOrEqual(prev);
    }
    expect(c[0]).toBeCloseTo(-1, 6);
    expect(c[n - 1]).toBeCloseTo(1, 6);
    // It bends: the middle rises faster than a straight line.
    expect(c[(n - 1) / 2 + 64] as number).toBeGreaterThan(128 / (n - 1));
  });

  it('refuses a negative drive', () => {
    expect(() => softClipCurve(-1)).toThrow(/drive/);
  });
});
