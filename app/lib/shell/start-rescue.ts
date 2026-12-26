/**
 * The way out when the app's own files do not arrive.
 *
 * THE CASE. A phone loads the document, and the line breaks before the scripts
 * are there. A page that the server writes would still show its text. The app
 * document shows an empty frame, for ever, and an installed app has no reload
 * button. So the page loads itself again. By then the service worker has the
 * files, or its own offline answer, or the line is back.
 *
 * IT IS TEXT for the head script, because it has to listen before the first
 * script of the app is asked for, and it must work when none of them arrives.
 *
 * IT CANNOT BECOME A FAST LOOP. The waits grow, the count lives as long as the
 * tab, and a page where the app has started never reloads. A browser that blocks
 * storage has no count, so it always waits the longest.
 */

/** In `sessionStorage`: how many starts in a row have failed in this tab. */
const FAILED_STARTS_KEY = 'kenning.failed-starts';

/** The wait before the next try, by the number of failed starts before it. The last one repeats. */
const WAITS_MS = [1000, 3000, 10_000];

declare global {
  interface Window {
    /** Set by `markAppStarted`, read by the script below. */
    __appStarted?: boolean;
  }
}

/** Runs inside the head script, only in the app document. */
export const START_RESCUE = `
  var waits = ${JSON.stringify(WAITS_MS)};
  var isRescuePlanned = false;
  function failedStarts() {
    try { return Number(sessionStorage.getItem('${FAILED_STARTS_KEY}')) || 0; } catch (e) { return waits.length; }
  }
  function planRescue() {
    if (isRescuePlanned || window.__appStarted) return;
    isRescuePlanned = true;
    var failed = failedStarts();
    setTimeout(function () {
      if (window.__appStarted) return;
      try { sessionStorage.setItem('${FAILED_STARTS_KEY}', String(failed + 1)); } catch (e) {}
      location.reload();
    }, waits[Math.min(failed, waits.length - 1)]);
  }
  window.addEventListener('error', function (event) {
    if (event.target && event.target.tagName === 'SCRIPT') planRescue();
  }, true);
  window.addEventListener('unhandledrejection', planRescue);
`;

/** Called once the first screen of the app is there. From then on a failed file is that screen's own business. */
export function markAppStarted(): void {
  window.__appStarted = true;
  try {
    window.sessionStorage.removeItem(FAILED_STARTS_KEY);
  } catch {
    // Storage is blocked. Then nothing was counted either.
  }
}
