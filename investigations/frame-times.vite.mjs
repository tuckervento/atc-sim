// Measures what an animation frame costs in the real app (review-fixes 1.6, and 1.7's repeat).
// Figures and how they were taken: frame-times.md.
//
//   npx vite --config investigations/frame-times.vite.mjs --port 5199
//   open http://localhost:5199/?airport=KJFK&config=31s&level=peak&seed=1&warm=900
//   in the page's console: await __frames.record(60)
//
// Only the served copy is instrumented: each function in TIMED is renamed and called through a
// timer, and every animation frame is timed whole. `?warm=<s>` plays that many game seconds with no
// commands before the first frame, so ground is busy from the start, at the same tick every time.
// Times are per frame, 0 for a frame that didn't call the function. They're the script's time only:
// the GPU's share of drawing shows in `interval`, the time between frames, if it shows at all.

import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const repo = fileURLToPath(new URL('..', import.meta.url));

const TIMED = {
  'src/web/game/session.ts': ['advance', 'drawnAircraft'],
  'src/web/map/draw.ts': ['drawMap'],
  'src/sim/sim.ts': ['committedExits'],
  'src/sim/paths.ts': ['occupiedSegments', 'trackAhead'],
  'src/web/main.ts': ['refreshStatus', 'refreshStrips', 'refreshCards', 'highlightGates'],
};

/** Runs in the page before any of the app's code. */
function install(names) {
  const warmS = Number(new URLSearchParams(location.search).get('warm') ?? 900);
  if (!(warmS >= 0)) throw new Error(`?warm= needs seconds, got ${warmS}`);
  let session = null;
  let bucket = null; // the frame being timed
  let stamp = null;
  let frames = null; // the recording, while one runs

  const time = (name, fn, args) => {
    // Not while paused (a hidden page starts paused): no tick would ever run.
    if (name === 'advance' && session === null && !args[0].controls.paused) {
      session = args[0];
      const until = session.sim.world.tick + warmS * 10;
      while (session.sim.world.tick < until) fn(session, 0.1);
    }
    const from = performance.now();
    try {
      return fn(...args);
    } finally {
      if (bucket !== null) {
        bucket.times[name] += performance.now() - from;
        bucket.calls[name] += 1;
      }
    }
  };

  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (callback) =>
    raf((now) => {
      // Every callback of one frame gets the same timestamp: the app's frame and the map's redraw.
      if (now !== stamp) {
        if (frames !== null && bucket !== null) frames.push(bucket);
        bucket = { interval: stamp === null ? 0 : now - stamp, frame: 0, times: Object.fromEntries(names.map((n) => [n, 0])), calls: Object.fromEntries(names.map((n) => [n, 0])) };
        stamp = now;
      }
      const from = performance.now();
      try {
        callback(now);
      } finally {
        bucket.frame += performance.now() - from;
      }
    });

  const spread = (values) => {
    const sorted = [...values].sort((a, b) => a - b);
    const at = (q) => Number(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))].toFixed(3));
    return { median: at(0.5), p95: at(0.95), max: at(1) };
  };

  const record = async (seconds) => {
    if (session === null) throw new Error('the game has not run a frame yet (is the page paused?)');
    const state = () => ({ tick: session.sim.world.tick, aircraft: session.current.length, onGround: session.sim.world.aircraft.filter((a) => a.controller === 'ground').length });
    const start = state();
    bucket = null;
    frames = [];
    await new Promise((done) => setTimeout(done, seconds * 1000));
    const taken = frames;
    frames = null;
    const canvas = document.querySelector('.map-canvas');
    return {
      start,
      end: state(),
      speed: session.controls.speed,
      paused: session.controls.paused,
      canvas: [canvas.width, canvas.height, devicePixelRatio],
      fineTimer: crossOriginIsolated,
      frames: taken.length,
      interval: spread(taken.map((f) => f.interval)),
      frame: spread(taken.map((f) => f.frame)),
      rest: spread(taken.map((f) => f.frame - names.reduce((sum, n) => sum + f.times[n], 0))),
      ...Object.fromEntries(names.map((n) => [n, { ...spread(taken.map((f) => f.times[n])), calls: taken.reduce((sum, f) => sum + f.calls[n], 0) }])),
    };
  };
  window.__frames = { time, record, get session() { return session; } };
}

const timers = {
  name: 'frame-times',
  enforce: 'pre',
  transform(code, id) {
    const path = id.split('?')[0].replace(repo, '');
    const names = TIMED[path];
    if (names === undefined) return null;
    let out = code;
    for (const name of names) {
      const declaration = new RegExp(`^( *(?:export )?)function ${name}\\(`, 'm');
      if (!declaration.test(out)) throw new Error(`frame-times: no function ${name} in ${path}`);
      out = out.replace(declaration, (_, before) => `${before}function ${name}(...args) { return globalThis.__frames.time('${name}', ${name}__timed, args); }\nfunction ${name}__timed(`);
    }
    return { code: out, map: null };
  },
  transformIndexHtml: () => [{ tag: 'script', injectTo: 'head-prepend', children: `(${install})(${JSON.stringify(Object.values(TIMED).flat())});` }],
};

export default defineConfig({
  root: `${repo}src/web`,
  base: './',
  // Its own cache, so it and `npm run dev` don't share transformed files.
  cacheDir: `${repo}node_modules/.vite-frame-times`,
  // Cross-origin isolation gives the page a 5 µs clock; without it performance.now() steps by 100 µs.
  server: { headers: { 'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Embedder-Policy': 'require-corp' } },
  plugins: [timers],
});
