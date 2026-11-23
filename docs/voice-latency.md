# Voice latency: one bounded try at the gap (Phase 2, task 2.10)

_Measured 2026-11-22 (UTC 2026-11-23 01:05–01:18) with `npm run voice-regression` (2.9).
The input is Phase 0's 34 recordings of Q, replayed at real-time pace through Nova-3 and the
interpreter. 33 lines are scored; line 34 has no command._

## The question

The interpreter is most of the loop. In Phase 0's live session the end-to-end median was 2.2 s,
and the interpreter took 1.58 s of it (`docs/spikes/voice-loop.md` § Findings). PRD §6.3's v1
target is a median of 2.0 s and a p95 of 3.0 s for the whole loop.

PLAN 2.10 allows one bounded try at the gap, in at most 4 regression runs:
- **terse output plus the syntax checklist** (Phase 0's lever, Findings §6), read by `parseTerse`
- **one faster current model**, if there is one

## Variants

| Variant | Model | Answer | Prompt | Reader |
|---|---|---|---|---|
| `json` (2.3; the game's until Q chose terse) | gpt-6-luna | strict JSON schema | `staticPrompt` | `readAnswer` |
| `terse` | gpt-6-luna | one line of the console's syntax, no schema | `terseStaticPrompt`: the spike's terse rules, then the names, then `TERSE_CHECKLIST` | `readTerse`: `parseTerse`, then `readAnswer`'s own checks |

**No faster model (Q, 2026-11-22).** Both accounts' model lists were checked on 2026-11-22
(OpenAI `GET /v1/models`, Anthropic Models API), along with third-party latency pages:
- **OpenAI:** nothing newer than gpt-6-luna (2026-09-14) sits in its tier. The newer models
  (`gpt-6.1-terra`, `gpt-6.2-sol`, `gpt-6.2-astra`) are larger. Aggregators put GPT-6 Astra's
  time to first token at 2.55 s.
- **Anthropic:** Claude Haiku 5.5 is unchanged since Phase 0, which measured it. With JSON it
  was about 140 ms faster than gpt-6-luna (1.10 s vs 1.24 s), and less accurate (89.9% vs
  97.0%). With terse it was slower than gpt-6-luna (1.21 s vs 0.76 s).
- Building it would have added the Anthropic SDK and a server interpreter for no likely gain.

## Results

| Run | Variant | Exact | Valid | Interpreter median / p95 | STT + interpreter median / p95 | Speech-to-text median / p95 | Spend |
|---|---|---|---|---|---|---|---|
| 2.9 (earlier the same day) | json | 84.8% (28/33) | 97.0% (32/33) | 1303 / 2217 ms | 1406 / 2291 ms | 93 / 134 ms | $0.0378 |
| 2.10 run 2 | json | 87.9% (29/33) | 97.0% (32/33) | 1348 / 2521 ms | 1437 / 2629 ms | 97 / 159 ms | $0.0382 |
| 2.10 run 1 | **terse** | 87.9% (29/33) | 100% (33/33) | **929 / 1499 ms** | 1030 / 1610 ms | 89 / 155 ms | $0.0363 |
| 2.10 run 3 | **terse** | 90.9% (30/33) | 97.0% (32/33) | **863 / 1328 ms** | 945 / 1417 ms | 92 / 129 ms | $0.0363 |

- **Faster:** terse saves about **0.42–0.48 s at the median** and **0.7–1.2 s at p95** of the
  interpreter, run for run. The four runs alternated json, terse, json, terse, within about an
  hour.
- **Accuracy:** 29–30 of 33 for terse against 28–29 for json, so no loss on this set.
  - Phase 0 found terse about 6 points less accurate on 68 live transcripts: 92.6% vs 98.5%.
  - 33 lines is a small set, and it's the test set, not new phrasing. Q's live run (2.11) is
    the check on wording the set doesn't have.

Per field (correct / lines where the expected command or the answer has the field):

| Run | Callsign | Types | Destination | Route | Turns | Hold-shorts | Crossings | Other |
|---|---|---|---|---|---|---|---|---|
| json (2.9) | 32/33 | 31/33 | 14/15 | 12/15 | 7/8 | 12/13 | 3/3 | 9/9 |
| json run 2 | 32/33 | 32/33 | 14/15 | 12/15 | 6/8 | 13/13 | 3/3 | 9/9 |
| terse run 1 | 33/33 | 32/33 | 14/15 | 13/15 | 8/8 | 13/13 | 2/3 | 9/9 |
| terse run 3 | 32/33 | 31/33 | 14/15 | 13/15 | 8/8 | 13/14 | 2/3 | 8/9 |

## Misses

| Line | Expected | json (2.9) | json run 2 | terse run 1 | terse run 3 |
|---|---|---|---|---|---|
| 02 | `JBU1123 taxi 31L via A KD hs B 31R` | invalid: text after the JSON | ok | ok | ok |
| 10 | `AAL142 taxi ramp T8 via KD R:B L:H hs A` | turns one taxiway early | same | ok | ok |
| 12 | `DAL4 hs 31R` | `neg hs 31R` ("actually") | ok | `neg hs 31R` | ok |
| 19 | `QTR701 cross 31R at KE, taxi 31L via K` | ok | ok | no `at KE` | no `at KE`, extra `hs 31R` |
| 20 | `AFR23 taxi pad via L:KD` | ok | invalid: the string `"null"` as the pad's name | ok | ok |
| 22 | `JBU615 release 1452, taxi pad via A KK` | `A K K` | `A K K` | `pad KILO via A K KZ` | invalid: `KK?` |
| 29 | `EIN104 neg via A J hs B` | `neg hs B` | `neg hs B` | `neg via B J hs B` | `neg via B J, hs B` |

- **Lines 22 and 29 miss in every run.**
  - 22's `KK` isn't a KJFK taxiway. Phase 0 missed it the same way.
  - 29 lost Phase 0's "what was issued" context (2.9's fixture, `dropped`).
- **Strict JSON doesn't stop invalid answers.** It allowed text after the object (02), and the
  string `"null"` where the schema allows a string (20).
- **Terse's invalid answers** carry a stray `?` (`KK?`; `hold?` on the unscored line 34). Either
  way the game answers "say again".
- **Terse fixed line 10's turns in both runs.** It lost line 19's `at KE` in both.

## Cost

At peak (450 transmissions an hour, Phase 0's assumption), the interpreter costs **$0.09/hr
with json** and **$0.07/hr with terse**. That's 4% or less of the loop's $1.79–2.59/hr, so it
doesn't decide anything.
- **How the interpreter's share was worked out:** each run's total, minus speech-to-text at
  list price (206.2 s × $0.0090/min = $0.0309), over 35 calls (34 lines plus the warm-up).
- **json:** $0.0069–0.0073, about $0.00020 a call.
- **terse:** $0.0054, about $0.00015 a call.
- **Spend for 2.10's three runs: $0.1108.**

## Decision: terse (Q, 2026-11-22)

Q played a session with each interpreter at KJFK seed 5 (`investigations/2.10-voice-play.md`),
and chose terse: "terse seems a little more consistent", "yeah, terse is good".

| Q's session | Understood | Interpreter median / p95 | Release to answer, median |
|---|---|---|---|
| json, 7 transmissions logged | 6 of 7 | 1.74 / 2.20 s | 12.97 s (pauses) |
| terse, 26 transmissions | 26 of 26 | 1.09 / 1.56 s | **1.73 s** |

- Terse's 1.73 s is the first end-to-end measurement with Q's microphone, and it's under the
  2.0 s v1 target. Both sessions' p95s are pauses: a reply waits for resume, and the wait counts.
- The accuracy comparison isn't fair. Q learned partway through to put a word between taxiway
  names, and the terse session had more simple calls. Latency is the fair comparison.
- What both sessions found isn't about the interpreter: the transcripts have no commas, "left"
  is heard as "lima", and the sim refuses some turns. Those are follow-ups in the investigation.

**As built:**
- The game reads transmissions with `terseStaticPrompt`, no schema, and `readTerse`.
- The json path stays in the code, behind `?interp=json` in the dev build and the regression
  tool's `--variant json`.

## Switching back

The dev build reads `?interp=`:
- no parameter, or `?interp=terse`: the default
- `?interp=json`: strict JSON
- anything else is refused with a message

The event log's first line says which interpreter is on, and each session log's transmission
rows record it (`voice-report` prints "Interpreter: …"). The Pages build has no voice, so the
switch isn't there.

## Punctuation (2.14, Q 2026-11-23)

Nova-3 now runs with `punctuate=true`, so a pause can come back as a comma (Q's play:
`investigations/2.10-voice-play.md`). One regression run of the terse interpreter, against
2.10's two terse runs without punctuation:

| | Terse, no punctuation (2 runs) | Terse, punctuation |
|---|---|---|
| Exact | 29, 30 of 33 | 28 of 33 |
| Valid | 33, 32 | 33 |
| Route taxiways | 13/15, 13/15 | **15/15** |
| Destination | 14/15, 14/15 | **15/15** |
| Speech-to-text median / p95 | 89 / 155, 92 / 129 ms | 113 / 157 ms |
| Interpreter median / p95 | 929 / 1499, 863 / 1328 ms | 976 / 2051 ms |
| Spend | $0.0363 each | $0.0364 |

- Commas came through in 21 of 34 transcripts.
- **The misses:**
  - 19 (drops `at KE`) and 29 (`neg via A J, hs B`) were missed by terse without punctuation too.
  - 10: no commas came back in "kilo delta right on Bravo left hotel", and the turns slid.
  - 22 and 23: the interpreter added an instruction from a pleasantry. "Sit tight" became
    `hold`, and "let me know when your gate opens up" became `monitor ramp`.
- **Q kept it:** route taxiways, the problem in Q's play, went from 13/15 to 15/15. 28 against
  29–30 is within a single run's spread, and the extra misses aren't commas.
- **Chrome check, KJFK seed 5** ($0.0320):
  - Sent: "Air Nippon seven niner five three, taxi to the ramp via Charlie One, Uniform One,
    Uniform, left on Alpha, right on Victor Alpha".
  - Heard: "Air Nippon. Seven niner five three Taxi to the ramp via Charlie one. Uniform one,
    uniform left on alpha, right on Victor alpha."
  - Read as `ANA7953 taxi ramp via C1 U1 L:A R:VA`: U was dropped, and the sim refused it.
  - The C1/U1 merge is gone, but U1 followed by U is a new problem, under investigation.

## A name before a turn (2.15, Q 2026-11-23)

After 2.14, Nova-3 still sometimes leaves out the comma before a turn. "…Uniform one, uniform
left on alpha…" was read as `C1 U1 L:A R:VA`, with U dropped. The terse prompt's ROUTE bullet
now says a taxiway named just before "left on" / "right on" is its own route item, with an
invented example ("via Sierra left on Mike, Quebec" is via S L:M Q).

| | 2.14 (punctuation) | 2.15 (punctuation and the rule) |
|---|---|---|
| Interpreter alone, the as-heard transcript, 3 calls | 0 of 3 | **3 of 3** |
| Regression, exact | 28 of 33 | **29 of 33** |
| Regression, turns | 7/8 (line 10's slid) | **8/8** |
| Route taxiways | 15/15 | 13/15 (22's unparseable answer, 29) |
| Speech-to-text / interpreter median | 113 / 976 ms | 123 / 966 ms |
| Spend | $0.0364 | $0.0361 + $0.0008 |

- **The misses:**
  - 19 (drops `at KE`) and 23 (`monitor ramp` from "let me know…") repeat.
  - 22's answer didn't parse (`hs?`).
  - 29 dropped `via A J` this time; the 2.14 run got it.
- None of them is a name before a turn.

