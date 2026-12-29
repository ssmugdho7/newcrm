/**
 * Keeps the connection to the server open while somebody is working.
 *
 * Bluehost closes a connection after five quiet seconds, and opening one costs more than half a second: about as much as
 * everything else a click waits for. So while the person is there, a file of two letters is fetched whenever nearly four
 * seconds went by without an answer. No program runs on the server for it.
 */
const quietFor = 3_800;
/** Nothing moved, typed or touched for this long: the person is reading, or away. */
const awayAfter = 60_000;

let answered = 0;
let there = 0;
let timer: ReturnType<typeof setTimeout> | undefined;

function plan(wait: number) {
  clearTimeout(timer);
  timer = setTimeout(knock, wait);
}

function knock() {
  if (document.hidden || !window.navigator.onLine || Date.now() - there > awayAfter) return;
  const quiet = Date.now() - answered;
  if (quiet < quietFor - 100) return plan(quietFor - quiet);
  answered = Date.now();
  // The same kind of request as those to the API, or the browser would open a connection of its own for it.
  fetch("/frontend/ping.txt", { cache: "no-store", credentials: "same-origin" }).then((answer) => answer.text()).then(() => plan(quietFor), () => plan(quietFor * 4));
}

export function stayConnected() {
  if ((window.navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return;
  // Every answer counts, whichever part of the CRM asked for it. What came out of the browser's own memory does not.
  new PerformanceObserver((list) => {
    if (!(list.getEntries() as PerformanceResourceTiming[]).some(({ name, transferSize }) => transferSize > 0 && name.startsWith(location.origin))) return;
    answered = Date.now();
    plan(quietFor);
  }).observe({ type: "resource" });
  const seen = () => {
    const now = Date.now();
    if (now - there < 500 || !document.cookie.includes("smart_choice_signed_in=")) return;
    there = now;
    // Back after a break: the connection is opened now, before the first click.
    if (now - answered > quietFor) knock();
  };
  for (const event of ["pointermove", "pointerdown", "keydown", "touchstart", "wheel", "focus"]) addEventListener(event, seen, { passive: true, capture: true });
  document.addEventListener("visibilitychange", seen);
  seen();
}
