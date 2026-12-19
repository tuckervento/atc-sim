// The game's keys (PRD §5 controls; PLAN 1.13). Pure: a key press in, an action or nothing out.
// - R: request a runway crossing for the selected aircraft, all of them together (PRD §4.5; R since 3A.8, Q;
//   several: crossings 4).
// - T: call a tug for the selected aircraft (3A.8, PRD §8.7; Q picked T).
// - Space: push-to-talk (Phase 2 PLAN, 2.6): held to talk; the page handles its keyup. In the
//   console it types a space.
// - P: pause and resume.
// - Escape: deselect.
// - 1, 2, 4: set the speed to 1×, 2×, 4× (playtest P.17; Q: "i want to press 1 2 and 4 to
//   automatically make the game switch to those speeds"); 8 to 8× (3A.26).
// - A: the Auto speed on or off (3A.26; nothing where the page doesn't offer it).
// - Enter: back to the console (Q: "pressing enter should switch to the text box if it doesn't
//   have focus"). In the console, Enter applies the command; the console handles that itself.
// - H, C, M: hold position, continue, monitor the next facility, for the selected aircraft (3A.2).
// - L: show or hide the radio log (3A.7; Q picked L).
// - ?: show or hide the help screen (3A.15); Escape closes it while it's open.
// - While a route is being drawn on the map (3A.2): Enter sends it, Escape drops it, Backspace
//   undoes its last leg. Otherwise Enter and Escape are as above.

export type Hotkey =
  | 'push-to-talk'
  | 'request-crossing'
  | 'tow'
  | 'toggle-pause'
  | 'deselect'
  | 'focus-console'
  | 'speed-1'
  | 'speed-2'
  | 'speed-4'
  | 'speed-8'
  | 'toggle-auto'
  | 'hold-position'
  | 'continue'
  | 'monitor'
  | 'send-route'
  | 'cancel-route'
  | 'undo-leg'
  | 'toggle-radio-log'
  | 'toggle-help';

/** The parts of a KeyboardEvent this reads. */
export interface KeyPress {
  key: string;
  /** Focus is in a text input (the console): typing there is text, not hotkeys. */
  inTextField: boolean;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  /** Held down, auto-repeating. */
  repeat: boolean;
  /** A route is being drawn on the map (3A.2). */
  drawing: boolean;
  /** The help screen is open (3A.15): Escape closes it first, before it deselects or drops a route. */
  helpOpen: boolean;
}

export function hotkeyFor(press: KeyPress): Hotkey | null {
  if (press.inTextField || press.ctrl || press.meta || press.alt || press.repeat) return null;
  switch (press.key) {
    case ' ':
      return 'push-to-talk';
    case 'r':
    case 'R':
      return 'request-crossing';
    case 't':
    case 'T':
      return 'tow';
    case 'p':
    case 'P':
      return 'toggle-pause';
    case '?':
      return 'toggle-help';
    case 'Escape':
      if (press.helpOpen) return 'toggle-help';
      return press.drawing ? 'cancel-route' : 'deselect';
    case 'Enter':
      return press.drawing ? 'send-route' : 'focus-console';
    case 'Backspace':
      return press.drawing ? 'undo-leg' : null;
    case 'h':
    case 'H':
      return 'hold-position';
    case 'c':
    case 'C':
      return 'continue';
    case 'm':
    case 'M':
      return 'monitor';
    case 'l':
    case 'L':
      return 'toggle-radio-log';
    case '1':
      return 'speed-1';
    case '2':
      return 'speed-2';
    case '4':
      return 'speed-4';
    case '8':
      return 'speed-8';
    case 'a':
    case 'A':
      return 'toggle-auto';
    default:
      return null;
  }
}
