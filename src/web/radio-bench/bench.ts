// The radio bench (radio-fx PLAN, R.2): every in-game voice's recorded clips, played dry or through
// the radio chain (src/web/game/radio-fx.ts), with a slider for every setting. Q tunes here until
// the six voices sound like one frequency, then copies the settings out (R.3).
//
// Open it on the dev server: npm run dev, then /radio-bench.html. The clips are tts-bench.ts's,
// in spikes/voice-loop/samples/ (gitignored): Vite's default fs.allow is the repo root, so it
// serves them with no config. A wet play keys the chain up at the clip's start and down when it
// ends, as the game will (R.4).

import { VOICES } from '../../voice/voices.ts';
import { createRadioFx, RADIO_FX_DEFAULT, type RadioFxContext, type RadioFxSettings } from '../game/radio-fx.ts';
import { BENCH_LINES, benchClips, type BenchClip } from './clips.ts';
import { SLIDERS, TRIM_SLIDERS, UNITY_TRIM, withTrim, type NumericSetting } from './controls.ts';
import { parseWav } from './wav.ts';

type Mode = 'dry' | 'wet';

/** Silence between clips when one line plays in every voice, s. */
const GAP_S = 0.6;
/** Scheduling lead for a play's start, s. */
const LEAD_S = 0.05;

declare global {
  interface Window {
    /** Dev only: the bench's state and controls, for checks from the console. */
    atcBench?: {
      clips: readonly BenchClip[];
      missing: readonly string[];
      readonly settings: RadioFxSettings;
      play(voice: string, line: string, mode: Mode): void;
      playLine(line: string, mode: Mode): void;
      stop(): void;
      /** The bench output's peak right now, 0–1. */
      peak(): number;
      /** Every node the chain created, in order. */
      nodes: readonly AudioNode[];
      setSetting(key: NumericSetting, value: number): void;
    };
  }
}

// --- DOM helpers ---------------------------------------------------------------------------

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, children: Array<Node | string> = []): HTMLElementTagNameMap[K] {
  const e = Object.assign(document.createElement(tag), props);
  for (const c of children) e.append(c);
  return e;
}

const app = document.getElementById('app');
if (app === null) throw new Error('radio bench: no #app');

const dbfs = (x: number) => (x <= 0 ? '−∞' : (20 * Math.log10(x)).toFixed(1));
const fmt = (v: number, step: number) => (step < 0.01 ? v.toFixed(3) : step < 1 ? v.toFixed(step < 0.1 ? 2 : 1) : String(v));

// --- Audio ---------------------------------------------------------------------------------

const ctx = new AudioContext();
const startAudio = () => {
  if (ctx.state === 'suspended') void ctx.resume();
};
window.addEventListener('pointerdown', startAudio);
window.addEventListener('keydown', startAudio);

const master = ctx.createGain();
const analyser = ctx.createAnalyser();
analyser.fftSize = 2048;
master.connect(analyser);
analyser.connect(ctx.destination);
const frame = new Float32Array(analyser.fftSize);

/** The chain's own nodes, recorded for checks; its one-shot sources aren't (they'd pile up). */
const nodes: AudioNode[] = [];
const rec = <T extends AudioNode>(n: T): T => {
  nodes.push(n);
  return n;
};
const fxContext: RadioFxContext<GainNode, AudioBuffer> = {
  get currentTime() {
    return ctx.currentTime;
  },
  sampleRate: ctx.sampleRate,
  destination: master,
  createGain: () => rec(ctx.createGain()),
  createBiquadFilter: () => rec(ctx.createBiquadFilter()),
  createDynamicsCompressor: () => rec(ctx.createDynamicsCompressor()),
  createWaveShaper: () => rec(ctx.createWaveShaper()),
  createBuffer: (channels, length, rate) => ctx.createBuffer(channels, length, rate),
  createBufferSource: () => ctx.createBufferSource(),
};

let settings: RadioFxSettings = RADIO_FX_DEFAULT;
const fx = createRadioFx(fxContext, settings);

function peakNow(): number {
  analyser.getFloatTimeDomainData(frame);
  let peak = 0;
  for (const x of frame) peak = Math.max(peak, Math.abs(x));
  return peak;
}

// --- Clips ---------------------------------------------------------------------------------

const urls = import.meta.glob<string>('../../../spikes/voice-loop/samples/*/*/*.wav', { query: '?url', import: 'default' });
const { clips, missing } = benchClips(Object.keys(urls));
const clipKey = (voice: string, line: string) => `${voice} ${line}`;
const buffers = new Map<string, AudioBuffer>();

async function loadClip(c: BenchClip): Promise<void> {
  const load = urls[c.path];
  if (load === undefined) throw new Error(`radio bench: no loader for ${c.path}`);
  const res = await fetch(await load());
  if (!res.ok) throw new Error(`radio bench: ${c.path}: HTTP ${res.status}`);
  const wav = parseWav(new Uint8Array(await res.arrayBuffer()));
  const buffer = ctx.createBuffer(1, wav.samples.length, wav.sampleRate);
  buffer.copyToChannel(wav.samples, 0);
  buffers.set(clipKey(c.voice.name, c.line), buffer);
}

// --- Playing -------------------------------------------------------------------------------

let mode: Mode = 'wet';
/** Bumped by stop(), so a stopped sequence's callbacks do nothing. */
let run = 0;
let current: { src: AudioBufferSourceNode; wet: boolean; voice: string; peak: number; sumSq: number; n: number; button: HTMLElement | undefined } | null = null;
const playButtons = new Map<string, HTMLButtonElement>();
const levelCells = new Map<string, HTMLElement>();

function stop(): void {
  run++;
  const c = current;
  if (c === null) return;
  current = null;
  c.src.onended = null;
  c.src.stop();
  c.button?.classList.remove('playing');
  if (c.wet) fx.keyDown(ctx.currentTime, { tail: false });
}

function playQueue(items: readonly BenchClip[], m: Mode): void {
  stop();
  startAudio();
  const token = run;
  const next = (i: number, at: number) => {
    const clip = items[i];
    if (token !== run || clip === undefined) return;
    const buffer = buffers.get(clipKey(clip.voice.name, clip.line));
    if (buffer === undefined) throw new Error(`radio bench: ${clip.voice.name} ${clip.line} isn't loaded`);
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const wet = m === 'wet';
    src.connect(wet ? fx.inputFor(clip.voice.name) : master);
    if (wet) fx.keyUp(at);
    src.start(at);
    const button = playButtons.get(clipKey(clip.voice.name, clip.line));
    button?.classList.add('playing');
    const playing = { src, wet, voice: clip.voice.name, peak: 0, sumSq: 0, n: 0, button };
    current = playing;
    src.onended = () => {
      if (token !== run) return;
      current = null;
      button?.classList.remove('playing');
      if (wet) fx.keyDown(ctx.currentTime, { tail: true });
      const cell = levelCells.get(playing.voice);
      if (cell !== undefined && playing.n > 0) {
        const clipped = playing.peak >= 1;
        cell.textContent = `${wet ? 'radio' : 'dry'} ${clip.line}: peak ${dbfs(playing.peak)} · RMS ${dbfs(Math.sqrt(playing.sumSq / playing.n))} dBFS${clipped ? ' — CLIPPING' : ''}`;
        cell.className = clipped ? 'level error' : 'level dim';
      }
      next(i + 1, ctx.currentTime + GAP_S);
    };
  };
  next(0, ctx.currentTime + LEAD_S);
}

const clipFor = (voice: string, line: string): BenchClip => {
  const c = clips.find((x) => x.voice.name === voice && x.line === line);
  if (c === undefined) throw new Error(`radio bench: no clip for ${voice} ${line}`);
  return c;
};
const play = (voice: string, line: string, m: Mode) => playQueue([clipFor(voice, line)], m);
const playLine = (line: string, m: Mode) => playQueue(clips.filter((c) => c.line === line), m);

// --- Settings ------------------------------------------------------------------------------

const json = el('pre');
const sliderInputs = new Map<string, { input: HTMLInputElement; value: HTMLElement; step: number }>();

function applySettings(next: RadioFxSettings): void {
  fx.update(next);
  settings = next;
  json.textContent = JSON.stringify(settings, null, 2);
}

function showSlider(id: string, v: number): void {
  const s = sliderInputs.get(id);
  if (s === undefined) throw new Error(`radio bench: no slider ${id}`);
  s.input.value = String(v);
  s.value.textContent = fmt(v, s.step);
}

function setSetting(key: NumericSetting, value: number): void {
  applySettings({ ...settings, [key]: value });
  showSlider(key, value);
}

function setTrim(voice: string, key: keyof typeof UNITY_TRIM, value: number): void {
  const trim = { ...(settings.trims[voice] ?? UNITY_TRIM), [key]: value };
  applySettings(withTrim(settings, voice, trim));
  showSlider(`${voice}.${key}`, value);
}

function resetAll(): void {
  applySettings(RADIO_FX_DEFAULT);
  for (const s of SLIDERS) showSlider(s.key, RADIO_FX_DEFAULT[s.key]);
  for (const v of VOICES) for (const t of TRIM_SLIDERS) showSlider(`${v.name}.${t.key}`, (RADIO_FX_DEFAULT.trims[v.name] ?? UNITY_TRIM)[t.key]);
}

function slider(id: string, s: { min: number; max: number; step: number; unit: string }, initial: number, onInput: (v: number) => void): [HTMLInputElement, HTMLElement] {
  const input = el('input', { type: 'range', min: String(s.min), max: String(s.max), step: String(s.step), value: String(initial) });
  const value = el('span', { className: 'dim', textContent: fmt(initial, s.step) });
  input.addEventListener('input', () => onInput(Number(input.value)));
  sliderInputs.set(id, { input, value, step: s.step });
  return [input, value];
}

// --- Page ----------------------------------------------------------------------------------

function render(loadError: string | null): void {
  const status =
    loadError !== null
      ? el('p', { className: 'error', textContent: loadError })
      : missing.length > 0
        ? el('p', { className: 'error' }, [
            `${clips.length} of ${clips.length + missing.length} clips found. Missing from spikes/voice-loop/samples/: ${missing.join(', ')}. `,
            'Copy them from the main checkout, or generate them with spikes/voice-loop/tts-bench.ts (radio-fx STATUS, R.2).',
          ])
        : el('p', { className: 'dim', textContent: `${clips.length} clips: ${VOICES.length} voices × lines ${BENCH_LINES.join(', ')}, each at its in-game speed.` });

  const modeRadio = (m: Mode, label: string) => {
    const input = el('input', { type: 'radio', name: 'mode', checked: mode === m });
    input.addEventListener('change', () => {
      mode = m;
    });
    return el('label', {}, [input, ` ${label}`]);
  };
  const meterFill = el('div');
  const meterText = el('span', { className: 'level dim' });

  const head = el('tr', {}, [el('th', { textContent: 'Voice' }), ...BENCH_LINES.map((n) => el('th', {}, [el('button', { textContent: `▶ all ${n}`, onclick: () => playLine(n, mode) })])), el('th', { textContent: 'Last play' }), el('th', { textContent: 'Trim' })]);
  const rows = VOICES.map((v) => {
    const cells = BENCH_LINES.map((n) => {
      const has = clips.some((c) => c.voice.name === v.name && c.line === n);
      const b = el('button', { textContent: `▶ ${n}`, disabled: !has, onclick: () => play(v.name, n, mode) });
      playButtons.set(clipKey(v.name, n), b);
      return el('td', {}, [b]);
    });
    const level = el('td', { className: 'level dim', textContent: '—' });
    levelCells.set(v.name, level);
    const trim = el('div', { className: 'trim' });
    for (const t of TRIM_SLIDERS) {
      const [input, value] = slider(`${v.name}.${t.key}`, t, (settings.trims[v.name] ?? UNITY_TRIM)[t.key], (x) => setTrim(v.name, t.key, x));
      trim.append(el('span', { className: 'dim', textContent: `${t.label}${t.unit ? ` (${t.unit})` : ''}` }), input, value);
    }
    return el('tr', {}, [el('td', {}, [el('strong', { textContent: v.name }), el('div', { className: 'dim', textContent: `${v.provider} ×${v.speed}` })]), ...cells, level, el('td', {}, [trim])]);
  });

  const sliders = el('div', { className: 'sliders' });
  for (const s of SLIDERS) {
    const [input, value] = slider(s.key, s, settings[s.key], (x) => setSetting(s.key, x));
    sliders.append(el('span', { textContent: `${s.label}${s.unit ? ` (${s.unit})` : ''}` }), input, value);
  }

  const copyNote = el('span', { className: 'dim' });
  const copy = el('button', {
    textContent: 'Copy settings',
    onclick: () => {
      navigator.clipboard.writeText(json.textContent ?? '').then(
        () => (copyNote.textContent = 'Copied.'),
        (e: unknown) => (copyNote.textContent = `Clipboard refused (${e instanceof Error ? e.message : String(e)}); copy the text below.`),
      );
    },
  });

  app?.replaceChildren(
    el('h1', { textContent: 'Radio bench' }),
    el('p', { className: 'dim', textContent: 'Every in-game voice, dry or through the radio chain. Tune until they sound like one frequency, then copy the settings (radio-fx PLAN, R.3).' }),
    status,
    el('div', { className: 'bar' }, [modeRadio('dry', 'Dry'), modeRadio('wet', 'Radio'), el('button', { textContent: '■ Stop', onclick: stop }), el('div', { className: 'meter' }, [meterFill]), meterText]),
    el('table', {}, [head, ...rows]),
    el('h2', { textContent: 'Chain' }),
    sliders,
    el('div', { className: 'bar' }, [el('button', { textContent: 'Reset to default', onclick: resetAll }), copy, copyNote]),
    json,
  );
  json.textContent = JSON.stringify(settings, null, 2);

  const tick = () => {
    const p = peakNow();
    // Over 0 dBFS the speakers clip it; the analyser sees the signal before that, so it can say so.
    const clipped = p >= 1;
    meterFill.style.width = `${Math.min(1, p) * 100}%`;
    meterFill.style.background = clipped ? 'var(--error)' : '';
    meterText.textContent = `peak ${dbfs(p)} dBFS${clipped ? ' — clipping' : ''}`;
    meterText.className = clipped ? 'level error' : 'level dim';
    if (current !== null) {
      current.peak = Math.max(current.peak, p);
      let sq = 0;
      for (const x of frame) sq += x * x;
      current.sumSq += sq / frame.length;
      current.n++;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

window.atcBench = {
  clips,
  missing,
  get settings() {
    return settings;
  },
  play,
  playLine,
  stop,
  peak: peakNow,
  nodes,
  setSetting,
};

Promise.all(clips.map(loadClip)).then(
  () => render(null),
  (e: unknown) => {
    render(`Loading the clips failed: ${e instanceof Error ? e.message : String(e)}`);
    throw e;
  },
);
