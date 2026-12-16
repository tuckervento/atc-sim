// Whether the event log follows its newest line (3A.25). It does until the player scrolls up, and
// again once they're back at the bottom. Being off the bottom alone doesn't stop it: the log's box
// shrinks when a card opens or the strips grow, which nobody scrolled (Q: "always drifting up").
// Pure: ui.ts measures the box and scrolls it.

/** The log's box as the page measures it (an element's own names). */
export interface LogScroll {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
}

/** Within this of the bottom counts as at it: scrollTop may be a fraction. */
const BOTTOM_PX = 4;

/** Whether the log follows now: `following`, as it did before; `lastTop`, its scrollTop when last looked at. */
export function follows(following: boolean, lastTop: number, now: LogScroll): boolean {
  if (now.scrollHeight - now.scrollTop - now.clientHeight <= BOTTOM_PX) return true;
  if (now.scrollTop < lastTop) return false;
  return following;
}
