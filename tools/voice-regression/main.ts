// The voice regression tool (Phase 2 PLAN, 2.9; PRD §9.3):
//
//   npm run voice-regression -- --audio <dir> [--max-spend 0.25] [--variant json] [--dry-run]
//
// WHEN TO RUN IT: rarely. It makes paid calls. Agents run it only where a task's Acceptance names
// it, or when Q asks (PLAN Context, "The voice regression tool"). It's for re-measuring after a
// provider, prompt or interpreter change, not for every task.
//
// What it does: replays Phase 0's 34 recordings of Q at real-time pace, in 20 ms frames, through
// the game's speech-to-text (Deepgram Nova-3, a new session per line, with 2.3's vocabulary hints
// from airport data) and the interpreter (by default the game's: gpt-6-luna, 2.3's static prompt
// and live context, strict JSON, readAnswer), in-process, as tools/interp-check.ts does. Each
// line's situation comes from fixture.ts (Phase 0's, ported into 2.3's terms; what was dropped is
// listed there, per line). It prints each line's transcript and answer, exact match and
// per-field accuracy over the 33 scored lines (line 34 has no command), the median and p95 of
// speech-to-text (end of audio to final transcript), the interpreter and the two together, and
// what the run spent by the SpendMeter. Scored as Phase 0 scored it (src/voice/regression-score.ts).
//
// --audio: required for a real run. Phase 0's recordings are gitignored, so only the main
//   checkout has them, in spikes/voice-loop/test-set/audio/ (01.webm to 34.webm). Every file is
//   checked and decoded (ffmpeg) before anything paid.
// --max-spend: the SpendMeter's cap for the run, in dollars (default 0.25). About $0.04 for all 34.
// --variant: which interpreter to measure (variant.ts; 2.10 adds its variants there).
// --dry-run: builds every line's context and prints what would be sent, with no provider call
//   and no keys read. --audio is optional with it; given, the recordings are checked and decoded.
//
// Keys: DEEPGRAM_API_KEY and the variant's key (OPENAI_API_KEY) from the repo root's .env.local.
// While it runs, the voice server's keep-warm pings (src/server/warm.ts: unauthenticated GETs to
// OpenAI and ElevenLabs, no key sent) keep the interpreter's connection warm between lines.
//
// Here, not in src/, because it names an airport (KJFK), which the radio's and the server's code
// may not. Nothing here imports from spikes/: reading script.md in its test is reading data.

import { main } from './run.ts';

process.exit(await main(process.argv.slice(2), { log: (s) => console.log(s), error: (s) => console.error(s) }));
