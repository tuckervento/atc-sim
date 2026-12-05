// The radio's sound (radio-fx PLAN, R.1): one chain every voice plays through, so Cartesia's
// and ElevenLabs' voices sound like one frequency rather than different rooms (Q, 2026-12-05).
//
//   inputFor(voice) → trim gain → trim EQ        (one pair per voice; unity unless trimmed)
//     → high-pass → low-pass → presence → compressor → makeup → drive
//     → post high-pass → post low-pass → output → destination
//   noise (looping, gated by keyUp/keyDown), key click, squelch tail → post high-pass
//
// The band limits and the compressor do most of the work of hiding the providers' differences;
// the noise, click and tail join after the drive, so the compressor doesn't pump the hiss and
// each level is exactly its setting, still band-limited by the post band.
//
// Nothing here knows about clips or the Radio: R.4 wraps the sink so play keys up and the end
// of a line keys down. The bench (R.2) drives it by hand.

import type { Rng } from '../../voice/rng.ts';

/** A per-voice correction, for a voice the shared chain leaves standing out ([Q], 2026-12-05). */
export interface VoiceTrim {
  gainDb: number;
  /** A peaking EQ band's centre, Hz, and its boost (negative: cut). */
  eqHz: number;
  eqDb: number;
}

export interface RadioFxSettings {
  highPassHz: number;
  lowPassHz: number;
  presenceHz: number;
  presenceDb: number;
  presenceQ: number;
  compThresholdDb: number;
  compKneeDb: number;
  compRatio: number;
  compAttackS: number;
  compReleaseS: number;
  /**
   * Gain into the drive, on top of the compressor's own automatic makeup (the Web Audio spec
   * builds one in; measured on the bench, R.2: 26 dB of reduction still left peaks at 0.67).
   */
  makeupDb: number;
  /**
   * Soft-clip drive: 0 is linear, but only within ±1. A WaveShaperNode maps [-1, 1] and clamps
   * anything beyond, so a signal pushed past ±1 hard-clips at any drive (bench, R.2).
   */
  drive: number;
  /** The hiss while keyed, dBFS. */
  noiseDb: number;
  clickDb: number;
  tailMs: number;
  tailDb: number;
  outputDb: number;
  /** By voice name (voices.ts). A voice not here is untrimmed. */
  trims: Readonly<Record<string, VoiceTrim>>;
}

/**
 * Q's settings, tuned by ear on the bench (radio-fx R.3, 2026-12-05): "it's a go, this is a great
 * start and the engine will support what we need". Retune on the bench (/radio-bench.html) and
 * paste its "Copy settings" JSON here.
 * Makeup stays 0 dB and output −6 dB for headroom: the post band overshoots the drive's output
 * (×1.4–2.5 measured on the bench, R.2), and +12 dB makeup with −3 dB output peaked at +5 dBFS.
 */
export const RADIO_FX_DEFAULT: RadioFxSettings = {
  highPassHz: 500,
  lowPassHz: 2000,
  presenceHz: 1800,
  presenceDb: 4,
  presenceQ: 1,
  compThresholdDb: -29,
  compKneeDb: 8,
  compRatio: 12,
  compAttackS: 0.003,
  compReleaseS: 0.15,
  makeupDb: 0,
  drive: 3,
  noiseDb: -35,
  clickDb: -19,
  tailMs: 120,
  tailDb: -24,
  outputDb: -6,
  trims: {
    Derrick: { gainDb: -1, eqHz: 3300, eqDb: -3 },
    Sebastian: { gainDb: -2, eqHz: 2600, eqDb: -6.5 },
    Gary: { gainDb: -2.5, eqHz: 2300, eqDb: -8 },
    Rob: { gainDb: -2, eqHz: 1100, eqDb: -6 },
    Russell: { gainDb: 0, eqHz: 2750, eqDb: -6 },
    Daniel: { gainDb: 0, eqHz: 1500, eqDb: -4.5 },
  },
};

/** The gate's fade in and out, s: short enough to sound like a key, long enough not to click itself. */
export const GATE_RAMP_S = 0.005;
/** The key click's length, s. */
const CLICK_S = 0.004;
/** The noise loop's length, s: long enough that its repeat isn't heard. */
const NOISE_LOOP_S = 2;
/** Samples in the drive's curve. */
const CURVE_SAMPLES = 1024;
/** The trim EQ's width. */
const TRIM_Q = 1;

// The parts of the Web Audio API the chain uses, so tests can pass a fake (radio-audio.ts's way).

export interface AudioParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  cancelScheduledValues(time: number): unknown;
}

export interface NodeLike {
  connect(destination: NodeLike): unknown;
}

export interface GainLike extends NodeLike {
  readonly gain: AudioParamLike;
}

export interface BiquadLike extends NodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
  readonly gain: AudioParamLike;
}

export interface CompressorLike extends NodeLike {
  readonly threshold: AudioParamLike;
  readonly knee: AudioParamLike;
  readonly ratio: AudioParamLike;
  readonly attack: AudioParamLike;
  readonly release: AudioParamLike;
}

export interface ShaperLike extends NodeLike {
  curve: Float32Array<ArrayBuffer> | null;
}

export interface BufferLike {
  readonly length: number;
  getChannelData(channel: number): Float32Array;
}

export interface SourceLike<B extends BufferLike = BufferLike> extends NodeLike {
  buffer: B | null;
  loop: boolean;
  start(when?: number): void;
}

/** `G` is the context's own gain node, so a real context's `inputFor` is an AudioNode. */
export interface RadioFxContext<G extends GainLike = GainLike, B extends BufferLike = BufferLike> {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly destination: NodeLike;
  createGain(): G;
  createBiquadFilter(): BiquadLike;
  createDynamicsCompressor(): CompressorLike;
  createWaveShaper(): ShaperLike;
  createBuffer(channels: number, length: number, sampleRate: number): B;
  createBufferSource(): SourceLike<B>;
}

export interface RadioFx<G extends GainLike = GainLike> {
  /** Where a clip in `voiceName`'s voice connects: that voice's trim stage, made on first use. */
  inputFor(voiceName: string): G;
  /** The transmission starts at context time `at`: the hiss opens and the key clicks. */
  keyUp(at: number): void;
  /** It ends at `at`: the hiss closes, with a squelch tail if `tail`. */
  keyDown(at: number, options: { tail: boolean }): void;
  /** New settings, applied at once (the bench's sliders). */
  update(settings: RadioFxSettings): void;
}

export const dbToGain = (db: number): number => 10 ** (db / 20);

/**
 * The drive's transfer curve over [-1, 1]: tanh(k·x)/tanh(k), so ±1 still maps to ±1 and the
 * output never clips harder than the input; drive 0 is the identity.
 */
export function softClipCurve(drive: number, samples: number = CURVE_SAMPLES): Float32Array<ArrayBuffer> {
  if (!(drive >= 0)) throw new Error(`radio fx: drive must be 0 or more, got ${drive}`);
  if (!(samples >= 2)) throw new Error(`radio fx: a curve needs 2 samples or more, got ${samples}`);
  const curve = new Float32Array(samples);
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = -1 + (2 * i) / (samples - 1);
    curve[i] = drive === 0 ? x : Math.tanh(drive * x) / norm;
  }
  return curve;
}

function check(s: RadioFxSettings): void {
  if (!(s.highPassHz > 0 && s.lowPassHz > s.highPassHz)) throw new Error(`radio fx: the band must have 0 < highPassHz < lowPassHz, got ${s.highPassHz}-${s.lowPassHz} Hz`);
  if (!(s.tailMs >= 0)) throw new Error(`radio fx: tailMs must be 0 or more, got ${s.tailMs}`);
}

/** White noise in [-1, 1), faded by `envelope(t)` over the buffer (t from 0 to 1). */
function noiseInto(buffer: BufferLike, rng: Rng, envelope: (t: number) => number = () => 1): void {
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = (rng() * 2 - 1) * envelope(i / data.length);
}

/** A noise burst decaying to about 1% by its end: the key click and the squelch tail. */
const decay = (t: number) => Math.exp(-5 * t);

function biquad(ctx: RadioFxContext, type: BiquadFilterType): BiquadLike {
  const f = ctx.createBiquadFilter();
  f.type = type;
  return f;
}

export function createRadioFx<G extends GainLike, B extends BufferLike>(ctx: RadioFxContext<G, B>, initial: RadioFxSettings, options: { rng?: Rng } = {}): RadioFx<G> {
  check(initial);
  const rng = options.rng ?? Math.random;

  const highPass = biquad(ctx, 'highpass');
  const lowPass = biquad(ctx, 'lowpass');
  const presence = biquad(ctx, 'peaking');
  const comp = ctx.createDynamicsCompressor();
  const makeup = ctx.createGain();
  const drive = ctx.createWaveShaper();
  const postHighPass = biquad(ctx, 'highpass');
  const postLowPass = biquad(ctx, 'lowpass');
  const output = ctx.createGain();
  highPass.connect(lowPass);
  lowPass.connect(presence);
  presence.connect(comp);
  comp.connect(makeup);
  makeup.connect(drive);
  drive.connect(postHighPass);
  postHighPass.connect(postLowPass);
  postLowPass.connect(output);
  output.connect(ctx.destination);

  const noiseGate = ctx.createGain();
  noiseGate.gain.value = 0;
  noiseGate.connect(postHighPass);
  const clickGain = ctx.createGain();
  clickGain.connect(postHighPass);
  const tailGain = ctx.createGain();
  tailGain.connect(postHighPass);

  const noiseBuffer = ctx.createBuffer(1, Math.round(NOISE_LOOP_S * ctx.sampleRate), ctx.sampleRate);
  noiseInto(noiseBuffer, rng);
  const noise = ctx.createBufferSource();
  noise.buffer = noiseBuffer;
  noise.loop = true;
  noise.connect(noiseGate);
  noise.start(0);

  /** A decaying burst `seconds` long, or null for none (a buffer can't be empty). */
  const burst = (seconds: number): B | null => {
    const length = Math.round(seconds * ctx.sampleRate);
    if (length === 0) return null;
    const b = ctx.createBuffer(1, length, ctx.sampleRate);
    noiseInto(b, rng, decay);
    return b;
  };
  const clickBuffer = burst(CLICK_S) as B;
  let tailBuffer = burst(initial.tailMs / 1000);
  const fire = (buffer: B, into: GainLike, at: number) => {
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.connect(into);
    src.start(at);
  };
  let keyed = false;

  let s = initial;
  const voices = new Map<string, { gain: G; eq: BiquadLike }>();

  /** A voice's trim from the settings, or unity (0 dB, flat) when it has none. */
  const trim = (voiceName: string, stage: { gain: G; eq: BiquadLike }) => {
    const t = s.trims[voiceName];
    stage.gain.gain.value = dbToGain(t?.gainDb ?? 0);
    stage.eq.gain.value = t?.eqDb ?? 0;
    if (t !== undefined) stage.eq.frequency.value = t.eqHz;
  };

  const apply = () => {
    highPass.frequency.value = s.highPassHz;
    postHighPass.frequency.value = s.highPassHz;
    lowPass.frequency.value = s.lowPassHz;
    postLowPass.frequency.value = s.lowPassHz;
    presence.frequency.value = s.presenceHz;
    presence.gain.value = s.presenceDb;
    presence.Q.value = s.presenceQ;
    comp.threshold.value = s.compThresholdDb;
    comp.knee.value = s.compKneeDb;
    comp.ratio.value = s.compRatio;
    comp.attack.value = s.compAttackS;
    comp.release.value = s.compReleaseS;
    makeup.gain.value = dbToGain(s.makeupDb);
    drive.curve = softClipCurve(s.drive);
    clickGain.gain.value = dbToGain(s.clickDb);
    tailGain.gain.value = dbToGain(s.tailDb);
    output.gain.value = dbToGain(s.outputDb);
  };
  apply();

  return {
    inputFor(voiceName) {
      const existing = voices.get(voiceName);
      if (existing !== undefined) return existing.gain;
      const stage = { gain: ctx.createGain(), eq: biquad(ctx, 'peaking') };
      stage.eq.Q.value = TRIM_Q;
      trim(voiceName, stage);
      stage.gain.connect(stage.eq);
      stage.eq.connect(highPass);
      voices.set(voiceName, stage);
      return stage.gain;
    },
    keyUp(at) {
      if (keyed) throw new Error(`radio fx: keyUp at ${at} while already keyed`);
      keyed = true;
      const g = noiseGate.gain;
      g.cancelScheduledValues(at);
      g.setValueAtTime(0, at);
      g.linearRampToValueAtTime(dbToGain(s.noiseDb), at + GATE_RAMP_S);
      fire(clickBuffer, clickGain, at);
    },
    keyDown(at, { tail }) {
      if (!keyed) throw new Error(`radio fx: keyDown at ${at} while not keyed`);
      keyed = false;
      const g = noiseGate.gain;
      g.cancelScheduledValues(at);
      g.setValueAtTime(dbToGain(s.noiseDb), at);
      g.linearRampToValueAtTime(0, at + GATE_RAMP_S);
      if (tail && tailBuffer !== null) fire(tailBuffer, tailGain, at);
    },
    update(next) {
      check(next);
      const tailChanged = next.tailMs !== s.tailMs;
      s = next;
      apply();
      for (const [name, stage] of voices) trim(name, stage);
      if (tailChanged) tailBuffer = burst(s.tailMs / 1000);
      if (keyed) {
        const g = noiseGate.gain;
        g.cancelScheduledValues(ctx.currentTime);
        g.setValueAtTime(dbToGain(s.noiseDb), ctx.currentTime);
      }
    },
  };
}
