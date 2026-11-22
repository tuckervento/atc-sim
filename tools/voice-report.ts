// The run report for a voice session log (Phase 2 PLAN, 2.7):
//
//   npm run voice-report -- voice-logs/session-<time>.jsonl
//
// Prints median and p95 per stage and end to end against PRD §6.3's targets, transmission and
// radio-line counts, and the spend and its $/hr against PRD §11's caps. The voice server writes
// one log per connection (src/server/main.ts, --log-dir). Reading a log costs nothing.

import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { readLog, voiceReport } from '../src/server/voice-report.ts';

const file = process.argv[2];
if (file === undefined || process.argv.length > 3) {
  console.error('usage: npm run voice-report -- <session log .jsonl>');
  process.exit(2);
}
console.log(voiceReport(readLog(readFileSync(file, 'utf8')), basename(file)));
