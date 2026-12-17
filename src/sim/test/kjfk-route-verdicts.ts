// Q's verdicts on KJFK's junction audit (runway-configs 1.2, 2026-12-16): which of its failures are
// accepted, and which the plan will fix. route-audit.test.ts fails on any failure not here, on one that
// fails another way than it did, and on an entry that works now, so a fix takes its entries off.
// Causes and evidence: investigations/junction-audit.md. Test data, not airport data.

import type { VerdictGroup } from './route-audit.ts';

export const KJFK_ROUTE_VERDICTS: VerdictGroup[] = [
  {
    // SA to B, holding short of R
    verdict: 'accept',
    say: 'SA hs B, then R:B hs R.',
    reason: "R meets B between SA's two branches, so the gentler branch joins B past R (1.5, Q).",
    turns: [
      {
        number: 48,
        title: 'SA to B (north-east) at B/SA',
        keys: {
          'SA>B|w162541294-n1744051798-n4057425333|w162535324-n1744051798-n45366012': 'asks',
        },
      },
    ],
    trips: [],
  },
  {
    // An earlier fillet or side branch takes the turn
    verdict: 'fix',
    task: '1.6',
    reason: "The junction is past the router's 60 m look-ahead. Look further, without breaking T1's NA; if no rule does both, back to Q.",
    turns: [
      {
        number: 5,
        title: 'A to NA (east) at A/NA',
        keys: {
          'A>NA|w1356437398-n8025529434-n4057452593|w403398896-n4057452593-n1743728095': 'refused',
        },
      },
      {
        number: 6,
        title: 'A to NA (west) at A/NA',
        keys: {
          'A>NA|w1356437398-n1743998365-n8025529434|w162535325-n1743998363-n1743998365': 'refused',
        },
      },
      {
        number: 13,
        title: 'B to G (north-west) at B/G',
        keys: {
          'B>G|w5786355-n4058789613-n45377378|w1356065550-n45377378-n1743805030': 'refused',
        },
      },
      {
        number: 14,
        title: 'B to G (south-east) at B/G',
        keys: {
          'B>G|w5786355-n4058789613-n45377378|w1356065550-n6965035940-n45377378': 'refused',
        },
      },
      {
        number: 20,
        title: 'C to C5 (north-east) at C/C5',
        keys: {
          'C>C5|w5823300-n5326590794-n45296340|w551554032-n5326590794-n8025529405': 'refused',
        },
      },
      {
        number: 21,
        title: 'C to C5 (south) at C/C5',
        keys: {
          'C>C5|w5823300-n5326590794-n45296340|w5784794-n8025529404-n45296340': 'refused',
        },
      },
      {
        number: 28,
        title: 'H to Z (north) at H/Z',
        keys: {
          'H>Z|w632238100-n4057398125-n10709945050|w162541297-n4057398125-n46547996': 'refused',
        },
      },
      {
        number: 30,
        title: 'J to B (west) at B/J',
        keys: {
          'J>B|w5786911-n45354745-n5969626570|w5786355-n45354745-n1743722042': 'long',
        },
      },
      {
        number: 60,
        title: 'YA to ZA (south) at YA/ZA',
        keys: {
          'YA>ZA|w162538627-n45353739-n4068921810|w5786361-n5326590640-n45353739': 'refused',
        },
      },
      {
        number: 61,
        title: 'Z to H (north-west) at H/Z',
        keys: {
          'Z>H|w162541291-n10709945044-n4057398125|w5786464-n45361442-n4057398125': 'refused',
        },
      },
      {
        number: 62,
        title: 'ZA to YA (south-east) at YA/ZA',
        keys: {
          'ZA>YA|w5786361-n45353739-n1744026553|w162538627-n6242188078-n45353739': 'refused',
        },
      },
    ],
    trips: [],
  },
  {
    // A to B across F
    verdict: 'accept',
    say: 'Name F: A F B, B F A.',
    reason: 'F lies between them, as every crossing taxiway does between A and B.',
    turns: [
      {
        number: 1,
        title: 'A to B (north) at A south-west of F',
        keys: {
          'A>B|w1356437398-n1743805030-n4058789627|w403530912-n4058789627-n9328972991|w403530912-n9328972991-n4058789628|w5786355-n45298965-n4058789628': 'refused',
        },
      },
      {
        number: 3,
        title: 'A to B (south) at A south-west of F',
        keys: {
          'A>B|w1356437398-n1743805030-n4058789627|w403530912-n4058789627-n9328972991|w403530912-n9328972991-n4058789628|w5786355-n4058789628-n45298966': 'refused',
        },
      },
      {
        number: 10,
        title: 'B to A (south-west) at B north of F',
        keys: {
          'B>A|w5786355-n45298965-n4058789628|w403530912-n9328972991-n4058789628|w403530912-n4058789627-n9328972991|w1356437398-n1743805030-n4058789627': 'refused',
          'B>A|w5786355-n4058789628-n45298966|w403530912-n9328972991-n4058789628|w403530912-n4058789627-n9328972991|w1356437398-n1743805030-n4058789627': 'refused',
        },
      },
    ],
    trips: [],
  },
  {
    // MB to A
    verdict: 'accept',
    say: 'MB R:A.',
    reason: 'Straight on wins when no side is said, and goes 6 km round. Since 1.3, R:A works from further back too.',
    turns: [
      {
        number: 31,
        title: 'MB to A (south-east) at A/MB/Q',
        keys: {
          'MB>A|w1356437397-n4057465074-n1743999301|w1356437398-n1743999301-n1743722044': 'side',
        },
      },
    ],
    trips: [],
  },
  {
    // B to F from the fillet
    verdict: 'accept',
    say: 'The same words, from anywhere but stopped at the fillet itself.',
    reason: 'The fillet bends 119°. An aircraft taxiing up to it is fine.',
    turns: [
      {
        number: 12,
        title: 'B to F (west) at B north of F',
        keys: {
          'B>F|w5786355-n4058789628-n45298966|w403530912-n9328972991-n4058789628|w5786477-n45355722-n9328972991': 'long',
        },
      },
    ],
    trips: [],
  },
  {
    // WW to B
    verdict: 'accept',
    say: 'Nothing shorter found: it goes 7 km round.',
    reason: 'It would take a 200 m look-ahead.',
    turns: [
      {
        number: 59,
        title: 'WW to B (north-west) at B/WW',
        keys: {
          'WW>B|w1011156078-n9328929528-n9328929544|w5786355-n45299585-n9328929528': 'long',
        },
      },
    ],
    trips: [],
  },
  {
    // Quebec's other stand lanes
    verdict: 'accept',
    say: 'Along Q: Q Q1 Q2, or Q Q2 Q1.',
    reason: "That goes through the pad by the nearest stand lane. Picking another lane, or joining partway, isn't worth a rule.",
    turns: [
      {
        number: 35,
        title: 'Q1 to Q2 (north-east) at Q1 north-east of Q',
        keys: {
          'Q1>Q2|x14-Q1-n5324436599-x14-qJ954|x14-q-n14158137954-x14-qJ954|w1556624936-n14158137955-n14158137954|w5786657-n14158137955-n14158118187': 'refused',
        },
      },
      {
        number: 36,
        title: 'Q1 to Q2 (north-east) at Q1 north-east of Q',
        keys: {
          'Q1>Q2|x14-Q1-x14-qJ954-x14-qJ952|x14-q-n14158137952-x14-qJ952|w1556624935-n14158137953-n14158137952|w5786657-n14158137953-n14158137945': 'refused',
          'Q1>Q2|x14-Q1-x14-qJ952-x14-qJ951|x14-q-n14158137952-x14-qJ952|w1556624935-n14158137953-n14158137952|w5786657-n14158137953-n14158137945': 'refused',
        },
      },
      {
        number: 37,
        title: 'Q1 to Q2 (south-east) at Q1 north-east of Q',
        keys: {
          'Q1>Q2|x14-Q1-x14-qJ952-x14-qJ951|x14-q-n14158137951-x14-qJ951|w1556624934-n14158137945-n14158137951|w5786657-n14158137945-n5969625825': 'refused',
          'Q1>Q2|x14-Q1-x14-qJ951-n14158137907|x14-q-n14158137951-x14-qJ951|w1556624934-n14158137945-n14158137951|w5786657-n14158137945-n5969625825': 'refused',
        },
      },
      {
        number: 38,
        title: 'Q1 to Q2 (south-west) at Q1 north-east of Q',
        keys: {
          'Q1>Q2|x14-Q1-x14-qJ954-x14-qJ952|x14-q-n14158137952-x14-qJ952|w1556624935-n14158137953-n14158137952|w5786657-n14158118187-n14158137953': 'refused',
          'Q1>Q2|x14-Q1-x14-qJ952-x14-qJ951|x14-q-n14158137952-x14-qJ952|w1556624935-n14158137953-n14158137952|w5786657-n14158118187-n14158137953': 'refused',
        },
      },
      {
        number: 39,
        title: 'Q1 to Q2 (south-west) at Q1 north-east of Q',
        keys: {
          'Q1>Q2|x14-Q1-x14-qJ952-x14-qJ951|x14-q-n14158137951-x14-qJ951|w1556624934-n14158137945-n14158137951|w5786657-n14158137953-n14158137945': 'refused',
          'Q1>Q2|x14-Q1-x14-qJ951-n14158137907|x14-q-n14158137951-x14-qJ951|w1556624934-n14158137945-n14158137951|w5786657-n14158137953-n14158137945': 'refused',
        },
      },
      {
        number: 41,
        title: 'Q2 to Q1 (north-east) at Q2 north-east of Q',
        keys: {
          'Q2>Q1|w5786657-n14158137953-n14158137945|w1556624934-n14158137945-n14158137951|x14-q-n14158137951-x14-qJ951|x14-Q1-x14-qJ951-n14158137907': 'refused',
          'Q2>Q1|w5786657-n14158137945-n5969625825|w1556624934-n14158137945-n14158137951|x14-q-n14158137951-x14-qJ951|x14-Q1-x14-qJ951-n14158137907': 'refused',
        },
      },
      {
        number: 42,
        title: 'Q2 to Q1 (north-east) at Q2 north-east of Q',
        keys: {
          'Q2>Q1|w5786657-n14158118187-n14158137953|w1556624935-n14158137953-n14158137952|x14-q-n14158137952-x14-qJ952|x14-Q1-x14-qJ952-x14-qJ951': 'refused',
          'Q2>Q1|w5786657-n14158137953-n14158137945|w1556624935-n14158137953-n14158137952|x14-q-n14158137952-x14-qJ952|x14-Q1-x14-qJ952-x14-qJ951': 'refused',
        },
      },
      {
        number: 43,
        title: 'Q2 to Q1 (south-west) at Q2 north-east of Q',
        keys: {
          'Q2>Q1|w5786657-n14158137953-n14158137945|w1556624934-n14158137945-n14158137951|x14-q-n14158137951-x14-qJ951|x14-Q1-x14-qJ952-x14-qJ951': 'refused',
        },
      },
      {
        number: 44,
        title: 'Q2 to Q1 (south-west) at Q2 north-east of Q',
        keys: {
          'Q2>Q1|w5786657-n14158118187-n14158137953|w1556624935-n14158137953-n14158137952|x14-q-n14158137952-x14-qJ952|x14-Q1-x14-qJ954-x14-qJ952': 'refused',
          'Q2>Q1|w5786657-n14158137953-n14158137945|w1556624935-n14158137953-n14158137952|x14-q-n14158137952-x14-qJ952|x14-Q1-x14-qJ954-x14-qJ952': 'refused',
        },
      },
      {
        number: 45,
        title: 'Q2 to Q1 (south-west) at Q2 north-east of Q',
        keys: {
          'Q2>Q1|w5786657-n14158137955-n14158118187|w1556624936-n14158137955-n14158137954|x14-q-n14158137954-x14-qJ954|x14-Q1-n5324436599-x14-qJ954': 'refused',
        },
      },
    ],
    trips: [],
  },
  {
    // Z's line across 31L, straight from a ramp
    verdict: 'accept',
    say: 'Two clearances: taxi pad ZULU via ... Z, then taxi 31L via Z.',
    reason: 'An aircraft has to turn round on the pad. Flown in the sim in the 31s and 4s: it takes off.',
    turns: [],
    trips: [
      { number: 64, title: 'any entrance (21) to line31L-Z', from: null, to: ['line31L-Z'], class: 'no-route' },
    ],
  },
  {
    // 31R exits C5, U2311 and U3
    verdict: 'accept',
    say: 'Round by C1 and U1.',
    reason: 'They leave an aircraft pointing away from the terminals, about 1 km further.',
    turns: [],
    trips: [
      { number: 65, title: 'x31R-C5 to T5 A4, T7 VV, T7 VA, T7 A1, T7 W, T8 TA', from: 'x31R-C5', to: ['T5 A4', 'T7 VV', 'T7 VA', 'T7 A1', 'T7 W', 'T8 TA'], class: 'long' },
      { number: 66, title: 'x31R-U2311 to T5 A4, T7 VV, T7 VA, T7 A1, T7 W, T8 TA', from: 'x31R-U2311', to: ['T5 A4', 'T7 VV', 'T7 VA', 'T7 A1', 'T7 W', 'T8 TA'], class: 'long' },
      { number: 67, title: 'x31R-U3 to T7 VV, T7 VA, T7 A1, T8 TA', from: 'x31R-U3', to: ['T7 VV', 'T7 VA', 'T7 A1', 'T8 TA'], class: 'long' },
    ],
  },
];
