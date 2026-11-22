import { describe, expect, it } from 'vitest';

/** What the worklet posts to the page. */
type Posted = { type: 'chunk'; pcm: ArrayBuffer } | { type: 'stopped' };

interface Processor {
  port: { onmessage: ((e: { data: unknown }) => void) | null; postMessage(m: Posted, transfer?: unknown[]): void };
  process(inputs: Float32Array[][]): boolean;
}

/** Loads capture-worklet.js with the AudioWorkletGlobalScope's two globals stubbed, and makes one processor. */
async function processor(): Promise<{ node: Processor; posted: Posted[] }> {
  const posted: Posted[] = [];
  let registered: (new () => Processor) | null = null;
  const scope = globalThis as Record<string, unknown>;
  scope.AudioWorkletProcessor = class {
    port = { onmessage: null, postMessage: (m: Posted) => posted.push(m) };
  };
  scope.registerProcessor = (name: string, ctor: new () => Processor) => {
    if (name === 'capture') registered = ctor;
  };
  // A path in a variable: the file is plain JavaScript, loaded here as the browser loads it.
  const path = './capture-worklet.js';
  await import(/* @vite-ignore */ path);
  if (registered === null) throw new Error("capture-worklet.js didn't register 'capture'");
  return { node: new (registered as new () => Processor)(), posted };
}

const samples = (n: number, value: number) => [new Float32Array(n).fill(value)];

describe('the capture worklet', () => {
  it('packs the mic into 320-sample PCM16 frames while on, pads the last to a full frame at stop, then says stopped', async () => {
    const { node, posted } = await processor();
    node.process([samples(128, 0.5)]);
    expect(posted).toEqual([]);
    node.port.onmessage?.({ data: 'start' });
    node.process([samples(400, 0.5)]);
    node.port.onmessage?.({ data: 'stop' });
    node.process([samples(400, 0.5)]);
    expect(posted.map((p) => p.type)).toEqual(['chunk', 'chunk', 'stopped']);
    const [full, padded] = posted.flatMap((p) => (p.type === 'chunk' ? [new Int16Array(p.pcm)] : []));
    expect(full?.length).toBe(320);
    expect(new Set(full)).toEqual(new Set([Math.trunc(0.5 * 0x7fff)]));
    expect(padded?.length).toBe(320);
    expect(padded?.slice(0, 80).every((x) => x === Math.trunc(0.5 * 0x7fff))).toBe(true);
    expect(padded?.slice(80).every((x) => x === 0)).toBe(true);
  });
});
