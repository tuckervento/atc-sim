# The first transmission of a session is slow: how much, and why

2026-12-19, for review-fixes 2.2. PLAN (from the 2026-12-17 review, item 29) put it down to a cold prompt cache, about 1.5 s
against 0.85 s. Read from the voice logs there were; nothing was run or paid for.

## Facts

Every `interpret` request row in `voice-logs/*.jsonl` (2026-11-22 to 2026-12-15): 418 requests, 18 sessions with at least one.
Cached or not is read from the cost: the two are far apart, $0.00034 and up for a prompt not cached, $0.00015 and under for one that was. The gap
is the time since the session's `interpret` before it. Medians:

| Request | n | Whole request | Provider's own time | The rest |
|---|---|---|---|---|
| First of a session, not cached | 13 | 1334 ms | 1022 ms | 259 ms |
| First of a session, already cached | 5 | 1256 ms | 1020 ms | 236 ms |
| Later, gap under 10 s | 41 | 913 ms | 724 ms | 131 ms |
| Later, gap 10–30 s | 220 | 904 ms | 760 ms | 106 ms |
| Later, gap 30–60 s | 73 | 1018 ms | 784 ms | 150 ms |
| Later, gap 1–2 min | 34 | 1011 ms | 908 ms | 119 ms |
| Later, gap 2–4 min | 18 | 995 ms | 794 ms | 184 ms |
| Later, gap 4–30 min, all cached | 13 | 1367 ms | 848 ms | 512 ms |
| Later, not cached (gap 57 min) | 1 | 1598 ms | 869 ms | 729 ms |

- **The cache lasts between 24 and 57 minutes:** still there after a 1,416 s gap, gone after 3,433 s. The provider's price for it
  is for 30 minutes (`src/server/spend.ts`).
- **Every session's first answer came 14 to 193 s after the page connected.**
- None of the first requests opened a new connection: the server's ping keeps one open (`src/server/warm.ts`).

## What it suggests

- **Not mainly the cache.** First requests are about as slow with the prompt cached as without: 78 ms apart, on 13 and 5
  samples.
- **Mainly being the first real request in a while.** Requests after a gap of over 4 minutes are as slow, with the prompt cached
  and the connection open. Why isn't known. The pings don't prevent it.

So a real request at the start, with the real prompt, should help for either reason, if the player speaks within about 4 minutes.
That is `Transmitter.prime` (`src/web/game/transmit.ts`). Expected: the first transmission's interpreter time goes from about 1.3 s to about
1.0 s. **Not measured yet.**

## To check after the next voice session

In the session's log, the first `request` row with `"service":"interpret"` is now the priming request, with no `transmission` row. The player's
first transmission is the second. Compare its `timings.ms` with the table: near 1.0 s and it worked, near 1.3 s and it didn't. One session
proves little, as single requests vary by half a second; look at several.

## Open

- A transmission after more than 4 quiet minutes is slow too: 14 of the 400 later ones. Priming again after a quiet spell would cover them, at a
  fraction of a cent each. Left out by PLAN.
