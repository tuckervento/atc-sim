// Q's verdicts on KJFK's junction audit (runway-configs 1.2, 2026-12-16): which of its failures are
// accepted, and which the plan will fix. route-audit.test.ts fails on any failure not here, on one that
// fails another way than it did, and on an entry that works now, so a fix takes its entries off.
// Causes and evidence: investigations/junction-audit.md. Test data, not airport data.

import type { VerdictGroup } from './route-audit.ts';

export const KJFK_ROUTE_VERDICTS: VerdictGroup[] = [
  {
    // HB, C5 and C6 run straight on past where their names stop: name the links
    verdict: 'fix',
    task: '1.4',
    reason: "The link's name is missing. Once named, say it: A HB B, V C5 B, W C6.",
    turns: [
      {
        number: 2,
        title: 'A to B (north-east) at A/HB',
        keys: {
          'A>B|w1356437398-n4057398094-n4057398096|w403521117-n4057398094-n4057398092|w5786355-n45361440-n4057398092': 'refused',
        },
      },
      {
        number: 4,
        title: 'A to B (south-west) at A/HB',
        keys: {
          'A>B|w1356437398-n1743802427-n4057398094|w403521117-n4057398094-n4057398092|w5786355-n4057398092-n5969626565': 'long',
          'A>B|w1356437398-n4057398094-n4057398096|w403521117-n4057398094-n4057398092|w5786355-n4057398092-n5969626565': 'refused',
        },
      },
      {
        number: 9,
        title: 'B to A (north-east) at B south-east of A/HB',
        keys: {
          'B>A|w5786355-n45361440-n4057398092|w403521117-n4057398094-n4057398092|w1356437398-n4057398094-n4057398096': 'long',
          'B>A|w5786355-n4057398092-n5969626565|w403521117-n4057398094-n4057398092|w1356437398-n4057398094-n4057398096': 'refused',
        },
      },
      {
        number: 11,
        title: 'B to A (south-west) at B south-east of A/HB',
        keys: {
          'B>A|w5786355-n4057398092-n5969626565|w403521117-n4057398094-n4057398092|w1356437398-n1743802427-n4057398094': 'refused',
        },
      },
      {
        number: 15,
        title: 'B to HB (north-west) at B south-east of A/HB',
        keys: {
          'B>HB|w5786355-n4057398092-n5969626565|w403521117-n4057398094-n4057398092|w1353799846-n9317064941-n4057398094': 'refused',
        },
      },
      {
        number: 22,
        title: 'C6 to W (south-west) at C6 north-east of C',
        keys: {
          'C6>W|w5823361-n12777063349-n46558969|w448170248-n4452051911-n46558969|w448170248-n46568959-n4452051911|w5823908-n46568959-n46568719': 'refused',
          'C6>W|w5823361-n46558969-n46558977|w448170248-n4452051911-n46558969|w448170248-n46568959-n4452051911|w5823908-n46568959-n46568719': 'refused',
        },
      },
      {
        number: 29,
        title: 'HB to B (south-west) at A/HB',
        keys: {
          'HB>B|w1353799846-n9317064941-n4057398094|w403521117-n4057398094-n4057398092|w5786355-n4057398092-n5969626565': 'long',
        },
      },
      {
        number: 55,
        title: 'V to B (south-east) at V north-east of C5',
        keys: {
          'V>B|w632238146-n12782406403-n9328929558|w1380633255-n12782406403-n12782406401|w1380633255-n12782406401-n12782406400|w1380633255-n12782406400-n45299585|w5786355-n45299585-n9328929528': 'side',
        },
      },
      {
        number: 57,
        title: 'W to C6 (north-west) at W north-east of C',
        keys: {
          'W>C6|w5823908-n46568959-n46568719|w448170248-n46568959-n4452051911|w448170248-n4452051911-n46558969|w5823361-n12777063349-n46558969': 'refused',
        },
      },
      {
        number: 58,
        title: 'W to C6 (south-west) at W north-east of C',
        keys: {
          'W>C6|w5823908-n46568959-n46568719|w448170248-n46568959-n4452051911|w448170248-n4452051911-n46558969|w5823361-n46558969-n46558977': 'refused',
        },
      },
    ],
    trips: [],
  },
  {
    // A turn over 90° after the taxiway forks
    verdict: 'fix',
    task: '1.3',
    reason: 'After a fork the router takes no direct turn over 90°. Allow up to 120°.',
    turns: [
      {
        number: 23,
        title: 'D to A (south-east) at A/D',
        keys: {
          'D>A|w162539727-n45369035-n45369037|w1356437398-n45368787-n45369035': 'long',
        },
      },
      {
        number: 24,
        title: 'D to B (south-east) at B/D',
        keys: {
          'D>B|w162539730-n45369037-n8025529400|w5786355-n45369037-n45368790': 'long',
        },
      },
      {
        number: 25,
        title: 'DB to A (south) at A/DB',
        keys: {
          'DB>A|w5786554-n45302204-n45359555|w1356437398-n4058589573-n45302204': 'long',
        },
      },
      {
        number: 26,
        title: 'DB to B (south-east) at B/DB',
        keys: {
          'DB>B|w5786554-n45359555-n8025529399|w5786355-n45359555-n45298960': 'refused',
        },
      },
      {
        number: 27,
        title: 'DB to ZA (north-west) at DB/ZA',
        keys: {
          'DB>ZA|w5786554-n4068921818-n9328972974|w5786361-n9328972974-n9328972977': 'refused',
        },
      },
      {
        number: 32,
        title: 'MB to B (south-east) at B/MB/P',
        keys: {
          'MB>B|w5786235-n5969626551-n45349123|w5786355-n4057465067-n45349123': 'long',
        },
      },
      {
        number: 33,
        title: 'Q1 to Q (north) at Q/Q1',
        keys: {
          'Q1>Q|w1354939268-n5324436600-n457149836|w5786123-n5324436600-n45345572': 'refused',
        },
      },
      {
        number: 34,
        title: 'Q1 to Q (south-east) at Q/Q1',
        keys: {
          'Q1>Q|w1354939268-n5324436600-n457149836|w5786123-n45362248-n5324436600': 'long',
        },
      },
      {
        number: 40,
        title: 'Q2 to Q (north-west) at Q/Q2',
        keys: {
          'Q2>Q|w1354939267-n45362248-n457149740|w5786123-n45362248-n5324436600': 'refused',
        },
      },
      {
        number: 49,
        title: 'SA to S (north-west) at S/SA',
        keys: {
          'SA>S|w162541294-n2994349330-n9332675184|w1355659388-n9332675184-n45300031': 'refused',
        },
      },
      {
        number: 50,
        title: 'U to B (south-west) at B/U',
        keys: {
          'U>B|w5784731-n45294124-n9328929590|w5786355-n9328929601-n45294124': 'long',
        },
      },
      {
        number: 56,
        title: 'VA to A (south-east) at A/VA',
        keys: {
          'VA>A|w551554017-n6242188066-n5326590474|w1356437398-n2994352435-n5326590474': 'long',
        },
      },
    ],
    trips: [
      { number: 63, title: 'T7 VA to line31L, line31L-JA, line31L-JB, line31R', from: 'T7 VA', to: ['line31L', 'line31L-JA', 'line31L-JB', 'line31R'], class: 'long' },
    ],
  },
  {
    // The taxiway splits, and both halves reach the place named
    verdict: 'fix',
    task: '1.5',
    reason: 'The pilot asks which way, and no side settles it. Take the shorter half. #48 needs 1.3 too.',
    turns: [
      {
        number: 7,
        title: 'A to SA (north-west) at A/SA',
        keys: {
          'A>SA|w5847003-n45366528-n4057425340|w404061202-n4057425333-n4057425340': 'asks',
        },
      },
      {
        number: 8,
        title: 'A to SA (west) at A/SA',
        keys: {
          'A>SA|w5847003-n2994349330-n45300031|w162541294-n4057425333-n2994349330': 'asks',
        },
      },
      {
        number: 16,
        title: 'B to SA (east) at B/SA',
        keys: {
          'B>SA|w162535324-n45366573-n1744051798|w162541294-n1744051798-n4057425333': 'asks',
          'B>SA|w162535324-n1744051798-n45366012|w162541294-n1744051798-n4057425333': 'asks',
        },
      },
      {
        number: 17,
        title: 'B to SA (south-east) at B/R/SA',
        keys: {
          'B>SA|w162535324-n1744051798-n45366012|w404061202-n45366012-n4057425333': 'asks',
          'B>SA|w162535324-n45366012-n45365547|w404061202-n45366012-n4057425333': 'asks',
        },
      },
      {
        number: 18,
        title: 'B to U (south-east) at B south-west of V',
        keys: {
          'B>U|w5786355-n9328929600-n1744034740|w1011156080-n9328929590-n9328929600|w5784731-n9328929590-n9328929569': 'asks',
        },
      },
      {
        number: 19,
        title: 'B to U (south-east) at B/U',
        keys: {
          'B>U|w5786355-n9328929601-n45294124|w5784731-n45294124-n9328929590': 'asks',
          'B>U|w5786355-n45294124-n9328929600|w5784731-n45294124-n9328929590': 'asks',
        },
      },
      {
        number: 46,
        title: 'R to SA (south-east) at B/R/SA',
        keys: {
          'R>SA|w5786733-n45366404-n45366012|w404061202-n45366012-n4057425333': 'asks',
        },
      },
      {
        number: 47,
        title: 'S to SA (west) at S/SA',
        keys: {
          'S>SA|w1355659388-n5763789086-n9332675184|w162541294-n2994349330-n9332675184': 'asks',
          'S>SA|w1355659388-n9332675184-n45300031|w162541294-n2994349330-n9332675184': 'asks',
        },
      },
      {
        number: 48,
        title: 'SA to B (north-east) at B/SA',
        keys: {
          'SA>B|w162541294-n1744051798-n4057425333|w162535324-n1744051798-n45366012': 'asks',
        },
      },
      {
        number: 51,
        title: 'U1 to U (south) at U/U1',
        keys: {
          'U1>U|w1354563411-n45293435-n45294136|w5784731-n45294136-n8025529412': 'asks',
        },
      },
      {
        number: 52,
        title: 'U2 to U (south-east) at U/U2',
        keys: {
          'U2>U|w5784737-n45294530-n8025529413|w5784731-n45294530-n45294131': 'asks',
        },
      },
      {
        number: 53,
        title: 'U3 to U (south-east) at U/U3',
        keys: {
          'U3>U|w162498279-n45294131-n8025529414|w5784731-n45294131-n9328929621': 'asks',
        },
      },
      {
        number: 54,
        title: 'U3 to U (south-east) at U/U3',
        keys: {
          'U3>U|w1011156082-n9328929621-n8025529414|w5784731-n9328929621-n8025529415': 'asks',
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
    reason: 'Straight on wins when no side is said, and goes 6 km round. From further back, R:A works once 1.3 lands.',
    turns: [
      {
        number: 31,
        title: 'MB to A (south-east) at A/MB/Q',
        keys: {
          'MB>A|w1356437397-n4057465074-n1743999301|w1356437398-n1743999301-n1743722044': 'long',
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
