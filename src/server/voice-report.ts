// The run report (Phase 2 PLAN, 2.7) for one session log (src/voice/session-log.ts), printed by
// tools/voice-report.ts. Medians and p95s are nearest rank, as Phase 0's were. Where each number
// comes from:
// - speech-to-text, the interpreter and the voices' first byte: the server's request rows (every
//   successful request, so the voices include pilots' own calls, not just answers)
// - end to end: the browser's transmission rows, release to the answer's first sample out (§6.3)
// - spend: what the meter charged each request; the server's warm-up isn't in any session. A line
//   replayed from audio already heard (2.12) sent no request, so it's counted among the airings
//   and nowhere else: no spend, no voice first byte
// - $/hr: over the log's wall time, first row to last, pause included

import type { LogRow, RequestRow } from '../voice/session-log.ts';

/** PRD §6.3: the 2.0 s budget's stages [Proposal], and the end-to-end targets [Q]. */
const TARGET_MS = { stt: 300, interpreter: 1500, voice: 200, endToEnd: 2000, endToEndP95: 3000 };
/** PRD §11 [Q]. */
const SOFT_CAP_USD_PER_HR = 5;
const HARD_CAP_USD_PER_HR = 10;

/** One row per line of a JSONL session log. Throws naming the line that isn't a row. */
export function readLog(text: string): LogRow[] {
  const rows: LogRow[] = [];
  text.split('\n').forEach((line, i) => {
    if (line.trim() === '') return;
    let row: unknown;
    try {
      row = JSON.parse(line);
    } catch {
      throw new Error(`session log: line ${i + 1} is not JSON`);
    }
    if (row === null || typeof row !== 'object' || typeof (row as { kind?: unknown }).kind !== 'string') throw new Error(`session log: line ${i + 1} has no kind`);
    rows.push(row as LogRow);
  });
  return rows;
}

/** Nearest rank: the ceil(p·n)-th smallest. */
function rank(values: readonly number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(p * sorted.length) - 1)] ?? null;
}

const seconds = (ms: number | null) => (ms === null ? '—' : `${(ms / 1000).toFixed(2)} s`);
const verdict = (ms: number | null, target: number) => (ms === null ? 'no data' : ms <= target ? 'ok' : 'over');
const usd = (x: number) => `$${x.toFixed(4)}`;

export function voiceReport(rows: readonly LogRow[], name: string): string {
  const out: string[] = [`Session log: ${name}`];
  if (rows.length === 0) return [...out, 'No rows.'].join('\n');

  const times = rows.map((r) => Date.parse(r.at));
  const first = rows[times.indexOf(Math.min(...times))]?.at;
  const last = rows[times.indexOf(Math.max(...times))]?.at;
  const spanMs = Math.max(...times) - Math.min(...times);
  out.push(`${(spanMs / 60_000).toFixed(1)} min, ${first} to ${last} (wall time, pause included)`, '');

  const transmissions = rows.filter((r) => r.kind === 'transmission');
  const understood = transmissions.filter((t) => t.command !== null).length;
  const answered = transmissions.filter((t) => t.readback !== null);
  const timed = answered.filter((t) => t.endToEndMs !== null).length;
  out.push(
    `Transmissions: ${transmissions.length}. Understood ${understood}, not understood ${transmissions.length - understood}. ` +
      `Answered on the air ${answered.length} (timed ${timed}, audio never played ${answered.length - timed}), no reply ${transmissions.length - answered.length}.`,
  );
  // Which interpreter read them (2.10's `?interp=`). Logs from before 2.10 have no mark: json's.
  const byInterp = new Map<string, number>();
  for (const t of transmissions) byInterp.set(t.interp ?? 'json', (byInterp.get(t.interp ?? 'json') ?? 0) + 1);
  const modes = [...byInterp].sort(([a], [b]) => a.localeCompare(b)).map(([mode, n]) => `${mode} (${n} transmission${n === 1 ? '' : 's'})`);
  if (modes.length > 0) out.push(`Interpreter: ${modes.join(', ')}.`);
  const lines = rows.filter((r) => r.kind === 'line');
  const pilot = lines.filter((l) => l.speaker === 'pilot').length;
  const cut = lines.filter((l) => l.cut !== null).length;
  // Logs from before 2.12 have no mark on their lines, and replayed none.
  const replayed = lines.filter((l) => l.replayed === true).length;
  out.push(`Radio airings: ${lines.length} (pilot ${pilot}, tower ${lines.length - pilot}), ${cut} cut by pause, ${replayed} replayed from audio already heard.`, '');

  const requests = rows.filter((r): r is RequestRow & { at: string } => r.kind === 'request');
  const ok = requests.filter((r) => 'timings' in r);
  const sttMs = ok.flatMap((r) => (r.service === 'stt' && 'timings' in r ? [r.timings.finalMs] : []));
  const interpMs = ok.flatMap((r) => (r.service === 'interpret' && 'timings' in r ? [r.timings.ms] : []));
  const voiceMs = ok.flatMap((r) => (r.service === 'speak' && 'timings' in r ? [r.timings.firstByteMs] : []));
  const e2eMs = transmissions.flatMap((t) => (t.endToEndMs === null ? [] : [t.endToEndMs]));

  const stage = (label: string, values: number[], target: string) => `${label.padEnd(18)}${String(values.length).padStart(3)}${seconds(rank(values, 0.5)).padStart(9)}${seconds(rank(values, 0.95)).padStart(9)}  ${target}`;
  const e2eMedian = rank(e2eMs, 0.5);
  const e2eP95 = rank(e2eMs, 0.95);
  out.push(
    'Latency (nearest rank; targets PRD §6.3)',
    `${'stage'.padEnd(18)}${'n'.padStart(3)}${'median'.padStart(9)}${'p95'.padStart(9)}  target`,
    stage('speech-to-text', sttMs, `median ≤ ${TARGET_MS.stt / 1000} s: ${verdict(rank(sttMs, 0.5), TARGET_MS.stt)}`),
    stage('interpreter', interpMs, `median ≤ ${TARGET_MS.interpreter / 1000} s: ${verdict(rank(interpMs, 0.5), TARGET_MS.interpreter)}`),
    stage('voice first byte', voiceMs, `median ≤ ${TARGET_MS.voice / 1000} s: ${verdict(rank(voiceMs, 0.5), TARGET_MS.voice)}`),
    stage(
      'end to end',
      e2eMs,
      `median ≤ ${(TARGET_MS.endToEnd / 1000).toFixed(1)} s: ${verdict(e2eMedian, TARGET_MS.endToEnd)}; p95 ≤ ${(TARGET_MS.endToEndP95 / 1000).toFixed(1)} s: ${verdict(e2eP95, TARGET_MS.endToEndP95)}`,
    ),
    '',
  );

  const spent = (service: RequestRow['service']) => ok.reduce((sum, r) => sum + (r.service === service && 'timings' in r ? r.timings.usd : 0), 0);
  const [stt, interp, voices] = [spent('stt'), spent('interpret'), spent('speak')];
  const total = stt + interp + voices;
  out.push(
    `Spend (estimated at list prices): ${usd(total)} over ${requests.length} requests, ${requests.length - ok.length} failed`,
    `  speech-to-text ${usd(stt)}, interpreter ${usd(interp)}, voices ${usd(voices)}`,
  );
  if (spanMs <= 0) out.push('  no rate: the log spans no time');
  else {
    const perHr = total / (spanMs / 3_600_000);
    const caps =
      perHr <= SOFT_CAP_USD_PER_HR
        ? `under the $${SOFT_CAP_USD_PER_HR}/hr soft cap (hard cap $${HARD_CAP_USD_PER_HR}/hr)`
        : perHr <= HARD_CAP_USD_PER_HR
          ? `over the $${SOFT_CAP_USD_PER_HR}/hr soft cap, under the $${HARD_CAP_USD_PER_HR}/hr hard cap`
          : `OVER the $${HARD_CAP_USD_PER_HR}/hr hard cap`;
    out.push(`  $${perHr.toFixed(3)}/hr of wall time: ${caps}`);
  }
  return out.join('\n');
}
