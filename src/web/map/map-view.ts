// Mounts the map in a container: a canvas sized to it (sharp on high-DPI screens), pan by
// drag, zoom by wheel around the cursor. Redraws on the next animation frame after a change.

import type { Point } from '../../airport/types.ts';
import type { MapAircraft } from './aircraft.ts';
import { aircraftBlocks, drawMap, labelMeasurer, type MapDraft, type MapEntrance, type MapExit, type MapPath } from './draw.ts';
import { hitTest } from './hit.ts';
import { createLabelLayer } from './labels.ts';
import type { Scene } from './scene.ts';
import { fitView, panBy, screenToWorld, zoomAt, type Viewport } from './view.ts';

/** Space around the airport in the first view, px. */
const FIT_PADDING_PX = 40;
/** Zoom per wheel pixel: a typical 100 px notch is ×1.16. */
const WHEEL_ZOOM_PER_PX = 0.0015;

/** Pointer travel under this between press and release is a click, not a drag, px. */
const CLICK_SLOP_PX = 4;

export interface MapHandle {
  /** Replaces the aircraft drawn (main calls this on each frame they may have moved: game/frame.ts). */
  setAircraft(aircraft: MapAircraft[]): void;
  /** Highlights these aircraft, each in the color given, or none. */
  setSelected(colors: ReadonlyMap<string, string>): void;
  /** Highlights these gates (the selected arrival's, sim.ts gatesFor), or none. */
  setHighlightedGates(ids: readonly string[]): void;
  /** Highlights the selected arrival's ramp entrances (sim.ts entrancesFor), open or not, or none (P.7). */
  setHighlightedEntrances(entrances: readonly MapEntrance[]): void;
  /** Draws these committed arrivals' ways out (sim.ts committedExits). */
  setCommittedExits(exits: readonly MapExit[]): void;
  /** Draws each selected aircraft's path ahead (sim.ts trackAhead) in its color. */
  setSelectedPaths(paths: readonly MapPath[]): void;
  /** Draws the taxiway segments with an aircraft on them (sim.ts occupiedSegments). */
  setOccupiedSegments(lines: readonly Point[][]): void;
  /** Draws the route being drawn with the mouse (3A.2), or none. */
  setDraft(draft: MapDraft | null): void;
  /** Back to the whole-airport view. */
  fit(): void;
  getView(): Viewport;
}

export interface MapOptions {
  /**
   * A click (not a drag) on the map: the aircraft under it (hit.ts), or null for none; `shift` /
   * `alt` if Shift / Option was held; `world`, the point clicked (3A.2) and `view`, to size snaps.
   */
  onPick?: (callsign: string | null, click: { shift: boolean; alt: boolean; world: Point; view: Viewport }) => void;
  /** Whether a click on this aircraft's footprint or data block picks it, asked at the click; omitted, every one does (hit.ts `accept`). */
  pickable?: (callsign: string, on: 'footprint' | 'block') => boolean;
  /**
   * A right-click on the map (3A.2: it sends a route being drawn). True if it was used, which
   * keeps the browser's menu away; false leaves the menu as it is.
   */
  onSecondary?: () => boolean;
}

export function mountMap(container: HTMLElement, scene: Scene, initialAircraft: MapAircraft[], options: MapOptions = {}): MapHandle {
  const canvas = document.createElement('canvas');
  canvas.className = 'map-canvas';
  container.append(canvas);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('this browser gives no 2D canvas context');
  // Laid out once per view, not per frame: aircraft only hide the labels they cover (labels.ts).
  const labels = createLabelLayer(scene.labels, labelMeasurer(ctx));

  let aircraft = initialAircraft;
  let selected: ReadonlyMap<string, string> = new Map();
  let highlighted: ReadonlySet<string> = new Set();
  let exits: readonly MapExit[] = [];
  let paths: readonly MapPath[] = [];
  let occupied: readonly Point[][] = [];
  let entrances: readonly MapEntrance[] = [];
  let draft: MapDraft | null = null;
  let view: Viewport = fitView(scene.bounds, container.clientWidth, container.clientHeight, FIT_PADDING_PX);
  let fitted = true;
  let frame = 0;

  const redraw = () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawMap(ctx, scene, view, aircraft, labels, selected, highlighted, exits, paths, occupied, entrances, draft);
    });
  };

  const resize = () => {
    const w = container.clientWidth;
    const h = container.clientHeight;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    canvas.style.width = `${w}px`;
    canvas.style.height = `${h}px`;
    // Until the user moves the map, keep the whole airport in view; after, keep their center.
    view = fitted ? fitView(scene.bounds, w, h, FIT_PADDING_PX) : { ...view, widthPx: w, heightPx: h };
    redraw();
  };
  new ResizeObserver(resize).observe(container);
  // The browser may drop a canvas's contents (a GPU reset) and give it back blank. Paused, no frame
  // would draw it again.
  canvas.addEventListener('contextrestored', redraw);
  resize();

  canvas.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      const rect = canvas.getBoundingClientRect();
      // Line-mode wheels (some mice, Firefox) report lines, not pixels.
      const deltaPx = ev.deltaMode === WheelEvent.DOM_DELTA_LINE ? ev.deltaY * 16 : ev.deltaY;
      view = zoomAt(view, Math.exp(-deltaPx * WHEEL_ZOOM_PER_PX), [ev.clientX - rect.left, ev.clientY - rect.top]);
      fitted = false;
      redraw();
    },
    { passive: false },
  );

  // A press that moves less than CLICK_SLOP_PX before release is a click: it picks an aircraft.
  // Beyond that it's a drag, and pans (and picks nothing).
  let drag: { x: number; y: number; pointer: number; travelPx: number } | null = null;
  canvas.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0) return;
    drag = { x: ev.clientX, y: ev.clientY, pointer: ev.pointerId, travelPx: 0 };
    canvas.setPointerCapture(ev.pointerId);
    canvas.classList.add('dragging');
  });
  canvas.addEventListener('pointermove', (ev) => {
    if (!drag || ev.pointerId !== drag.pointer) return;
    view = panBy(view, ev.clientX - drag.x, ev.clientY - drag.y);
    drag.travelPx += Math.hypot(ev.clientX - drag.x, ev.clientY - drag.y);
    drag.x = ev.clientX;
    drag.y = ev.clientY;
    fitted = false;
    redraw();
  });
  const endDrag = (ev: PointerEvent, released: boolean) => {
    if (!drag || ev.pointerId !== drag.pointer) return;
    const click = released && drag.travelPx < CLICK_SLOP_PX;
    drag = null;
    canvas.classList.remove('dragging');
    if (click && options.onPick) {
      const rect = canvas.getBoundingClientRect();
      const blocks = aircraftBlocks(ctx, aircraft, view).map((b) => b.box);
      const screen: [number, number] = [ev.clientX - rect.left, ev.clientY - rect.top];
      options.onPick(hitTest(aircraft, view, screen, blocks, options.pickable), { shift: ev.shiftKey, alt: ev.altKey, world: screenToWorld(view, screen), view });
    }
  };
  canvas.addEventListener('contextmenu', (ev) => {
    if (options.onSecondary?.()) ev.preventDefault();
  });
  canvas.addEventListener('pointerup', (ev) => endDrag(ev, true));
  canvas.addEventListener('pointercancel', (ev) => endDrag(ev, false));

  return {
    setAircraft(next) {
      aircraft = next;
      redraw();
    },
    setSelected(colors) {
      selected = colors;
      redraw();
    },
    setHighlightedGates(ids) {
      highlighted = new Set(ids);
      redraw();
    },
    setHighlightedEntrances(next) {
      entrances = next;
      redraw();
    },
    setCommittedExits(next) {
      exits = next;
      redraw();
    },
    setSelectedPaths(next) {
      paths = next;
      redraw();
    },
    setOccupiedSegments(next) {
      occupied = next;
      redraw();
    },
    setDraft(next) {
      draft = next;
      redraw();
    },
    fit() {
      fitted = true;
      resize();
    },
    getView: () => view,
  };
}
