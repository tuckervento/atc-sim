// Renders an airport as a self-contained, zoomable map sheet for answering data questions:
// `npm run render-airport -- <ID>` → dist/maps/<ID>.html (dist/ is gitignored).
//
// It draws the loaded airport (data/airports/<ID>.json plus <ID>.overrides.json, merged by
// src/airport/load.ts): runways, taxiways and ramp lanes with their names, closed segments,
// hold lines with their ids and protected runways, gates, aprons and buildings, and anything
// curated (ramp handoffs, exits, pads, departure lines). Node and edge ids show on hover, and
// the search box finds any id or name. Validation issues are listed and highlight their items.
//
// If data/airports/raw/<ID>.overpass.json exists, it also overlays OSM context the format
// can't hold yet (non-movement boundary marks, stands that aren't gates, OSM hold refs), by
// re-running the importer's convert step on that file. It's a debug view, not task 1.7's map.

import { AirportLoadError } from '../src/airport/load.ts';
import { readAirport, writeSheet, type AirportFiles } from './airport-import/sheet.ts';

function main(args: string[]): number {
  const id = args[0];
  if (args.length !== 1 || id === undefined || !/^[A-Za-z0-9_-]+$/.test(id)) {
    console.error('usage: npm run render-airport -- <ID>   (e.g. KJFK, TEST)');
    return 2;
  }
  let source: AirportFiles | null;
  try {
    source = readAirport(id);
  } catch (e) {
    if (!(e instanceof AirportLoadError)) throw e;
    console.error(`${id} could not be loaded:`);
    for (const issue of e.issues) console.error(`  - ${issue}`);
    return 1;
  }
  if (source === null) {
    console.error(`no airport file data/airports/${id}.json`);
    return 2;
  }
  const { airport } = source;
  const sheet = writeSheet(id, id, source);
  console.log(`wrote ${sheet.path} (${(sheet.bytes / 1e6).toFixed(2)} MB)`);
  console.log(`  ${airport.nodes.length} nodes, ${airport.edges.length} edges, ${airport.holdShorts.length} hold-shorts, ${airport.gates.length} gates; ${sheet.validation.errors.length} error(s), ${sheet.validation.warnings.length} warning(s)${sheet.context ? '; OSM context overlay on' : ''}`);
  return 0;
}

process.exitCode = main(process.argv.slice(2));
