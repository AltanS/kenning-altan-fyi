/**
 * The way out when the app's own files do not arrive.
 *
 * TWO CASES. A phone loads the document, and the line breaks before the scripts
 * are there. Or a page of the last build asks for a file that a deploy has taken
 * away. A page that the server writes would still show its text. The app document
 * shows an empty frame, and an installed app has no reload button.
 *
 * WHAT IT DOES. It loads the page again by itself, ONCE PER BUILD. When that did
 * not help, it says so in one sentence with a button, and from then on only the
 * reader loads the page.
 *
 * IT CANNOT LOOP. The builds it has reloaded for are kept as a LIST for as long as
 * the tab lives, so a page that flips between two builds during a deploy stops as
 * well. A browser that blocks storage keeps no list, so there the page never
 * reloads by itself.
 *
 * IT DOES NOT RELOAD INTO NOTHING. Without a line the reload would end on the
 * error page of the browser. So it asks the server for an answer first, unless a
 * service worker holds this page: that one answers without a line.
 *
 * IT IS TEXT for the head script, because it has to listen before the first
 * script of the app is asked for, and it must work when none of them arrives. For
 * the same reason its sentence is here and not in the locale files.
 */
import type { LanguageCode } from '#app/i18n/language-prefs';
import { API_PATHS } from './contract';

/** In `sessionStorage`: the builds for which this tab has loaded itself again, as a JSON list. */
const RELOADED_FOR_KEY = 'kenning.reloaded-for';

/** The element with the sentence. */
const NOTICE_ID = 'start-failed';

/** How often it asks whether the server is back, while the sentence is on the screen, and the wait between. */
const ASKING = { times: 5, everyMs: 3000 };

const COPY = {
  en: { sentence: 'Some files of this page did not arrive.', button: 'Load again' },
  de: { sentence: 'Einige Dateien dieser Seite sind nicht angekommen.', button: 'Neu laden' },
} satisfies Record<LanguageCode, { sentence: string; button: string }>;

declare global {
  interface Window {
    /** Set by `markAppStarted`, read by the script below. */
    __appStarted?: boolean;
    /** Set by the script below, only in the app document. */
    __startFailed?: () => void;
  }
}

/** Runs inside the head script, only in the app document. `version` and `chosen` are the script's own. */
export const START_RESCUE = `
  var copy = ${JSON.stringify(COPY)}[chosen];
  var hasFailed = false;
  function reloadedFor() {
    try {
      var list = JSON.parse(sessionStorage.getItem('${RELOADED_FOR_KEY}') || '[]');
      return Array.isArray(list) ? list : [];
    } catch (e) { return null; }
  }
  function reloadOnce() {
    var list = reloadedFor();
    if (window.__appStarted || !list || list.indexOf(version) !== -1) return;
    try { sessionStorage.setItem('${RELOADED_FOR_KEY}', JSON.stringify(list.concat(version))); } catch (e) { return; }
    location.reload();
  }
  function showNotice() {
    if (window.__appStarted || document.getElementById('${NOTICE_ID}')) return;
    if (!document.body) { document.addEventListener('DOMContentLoaded', showNotice); return; }
    var box = document.createElement('div');
    box.id = '${NOTICE_ID}';
    box.setAttribute('role', 'alert');
    box.style.cssText = 'position:fixed;inset:0;z-index:60;display:flex;flex-direction:column;align-items:center;' +
      'justify-content:center;gap:16px;padding:24px;text-align:center;font:16px/1.5 system-ui,sans-serif;' +
      // The style sheet may be missing too.
      'background:var(--color-background,Canvas);color:var(--color-foreground,CanvasText)';
    var sentence = document.createElement('p');
    sentence.textContent = copy.sentence;
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = copy.button;
    button.style.cssText = 'min-height:44px;padding:0 20px;border:1px solid currentColor;background:none;color:inherit;font:inherit;cursor:pointer';
    button.addEventListener('click', function () { location.reload(); });
    box.appendChild(sentence);
    box.appendChild(button);
    document.body.appendChild(box);
  }
  function askServer(timesLeft) {
    if (window.__appStarted) return;
    fetch('${API_PATHS.build}', { cache: 'no-store' }).then(function (answer) {
      if (!answer.ok) throw new Error();
      reloadOnce();
    }).catch(function () {
      showNotice();
      if (timesLeft > 1) setTimeout(function () { askServer(timesLeft - 1); }, ${ASKING.everyMs});
    });
  }
  function onFailure() {
    if (hasFailed || window.__appStarted) return;
    hasFailed = true;
    var list = reloadedFor();
    if (!list || list.indexOf(version) !== -1) { showNotice(); return; }
    var worker = navigator.serviceWorker;
    if (worker && worker.controller) { reloadOnce(); return; }
    askServer(${ASKING.times});
  }
  window.addEventListener('error', function (event) {
    if (event.target && event.target.tagName === 'SCRIPT') onFailure();
  }, true);
  window.addEventListener('unhandledrejection', onFailure);
  window.__startFailed = onFailure;
`;

/**
 * A file that the entry waits for did not arrive. The entry says it, because the
 * browsers do not agree on how a failed wait at the top of a module is reported.
 */
export function reportFailedStart(): void {
  window.__startFailed?.();
}

/** Called once the first screen of the app is there. From then on a failed file is that screen's own business. */
export function markAppStarted(): void {
  window.__appStarted = true;
  document.getElementById(NOTICE_ID)?.remove();
}
