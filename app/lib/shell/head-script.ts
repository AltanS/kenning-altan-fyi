/**
 * The one script that runs before anything is painted.
 *
 * It is the same text in both kinds of document, and it knows which one it is in
 * by the attribute `data-server-lang` on `<html>`.
 *
 * WHAT IT DOES
 *
 *   THEME. Sets the class `dark` and the tag `theme-color` from the stored choice.
 *   The tag is entirely SCRIPT-OWNED and never rendered in JSX. React re-creates
 *   a rendered `<meta>` during hydration, after this script has run, and leaves a
 *   white band above a dark installed app. So the script finds or creates the one
 *   tag itself, and never sets `media` on it: the theme of the app decides, not
 *   the one of the system. The two colours are `--background` of `app.css`.
 *
 *   LANGUAGE. The app document is one file for everybody, so it has no language
 *   until this script picks one: the cookie, then the copy in `localStorage` (a
 *   browser may drop the cookie after a week), then what the browser asks for. A
 *   server document is already in a language, so there the script changes nothing
 *   on the page. In both, a first visit writes the choice down, so the next page
 *   from the server and the mails agree with the app. No page is ever reloaded.
 *
 *   INSTALL. Chromium fires `beforeinstallprompt` about 760 ms after the page has
 *   loaded, which on a slow phone is before React listens. The script keeps the
 *   event on `window` for `use-install-prompt.ts`. `preventDefault` keeps the
 *   browser's own bar away, and `appinstalled` drops an event that is used up.
 *
 *   ZOD. It compiles a schema with `new Function` where it can, and finds out by
 *   trying. The policy forbids that, so every page would report a violation. The
 *   switch must be set before the first schema is made, and the order of the built
 *   files does not promise that to any module. Zod keeps its settings on this
 *   global, and a test holds the name.
 *
 *   TEXTS. In the app document only. The language is known here and nowhere
 *   earlier, so this is the first place that can ask for the file with the texts.
 *   That file is small and needs no other, so it runs long before the app does,
 *   and the script writes its words into the places that the static frame keeps
 *   for them (`components/app-frame.tsx`). The name of the file is a fact of the
 *   build, and `scripts/document-facts.ts` writes it in. A server page and the dev
 *   server keep the placeholder, and there the texts come with React.
 *
 *   START. In the app document only. It marks `<html>` with what the frame must
 *   know about the address: `data-start` on "/", with `first` on a device that was
 *   never here, and `data-tabs="none"` on a full page without the tab bar.
 *
 *   RESCUE. In the app document only: a start that fails loads the page again,
 *   once. See `start-rescue.ts`.
 *
 * EVERY PART SURVIVES A BROWSER THAT BLOCKS STORAGE. Reading `localStorage` can
 * throw there, and a thrown error in the first part would lose the other two.
 *
 * The page's policy allows it by its hash in the shell and by the nonce in a
 * server page. A change here changes the shell, and with it the service worker.
 */
import { LANGUAGE_COOKIE, SUPPORTED_LANGUAGES, DEFAULT_LANGUAGE, type LanguageCode } from '#app/i18n/language-prefs';
import { STORAGE_KEYS } from './contract';
import { START_ATTRIBUTE } from './start-attribute';
import { START_RESCUE } from './start-rescue';

/** What the static app document knows about its own build. */
export interface DocumentFacts {
  /** Names the set of scripts. It is not the stamp: that one covers the document, and these facts are in it. */
  version: string;
  /** The file with the texts of the app, per language. */
  texts: Record<LanguageCode, string>;
}

/** In the script once, in quotes. The build writes `DocumentFacts` in its place. */
export const DOCUMENT_FACTS_PLACEHOLDER = "'__DOCUMENT_FACTS__'";

export const HEAD_SCRIPT = `(function () {
  var root = document.documentElement;
  function stored(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }

  function getStoredTheme() {
    return stored(${JSON.stringify(STORAGE_KEYS.theme)}) || 'system';
  }
  function applyTheme() {
    var theme = getStoredTheme();
    var isDark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    root.classList.toggle('dark', isDark);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.setAttribute('name', 'theme-color');
      document.head.appendChild(meta);
    }
    meta.setAttribute('content', isDark ? '#0a0a0a' : '#ffffff');
  }
  applyTheme();
  window.__applyTheme = applyTheme;
  window.__getStoredTheme = getStoredTheme;

  var languages = ${JSON.stringify(SUPPORTED_LANGUAGES)};
  function known(value) { return languages.indexOf(value) === -1 ? null : value; }
  function fromBrowser() {
    var tags = navigator.languages || [navigator.language || ''];
    for (var i = 0; i < tags.length; i++) {
      var primary = known(String(tags[i]).toLowerCase().split('-')[0]);
      if (primary) return primary;
    }
    return ${JSON.stringify(DEFAULT_LANGUAGE)};
  }
  var served = root.getAttribute('data-server-lang');
  var cookie = /(?:^|;\\s*)${LANGUAGE_COOKIE}=([^;]*)/.exec(document.cookie);
  var chosen = known(cookie && cookie[1]);
  var isFirstVisit = false;
  if (!chosen) {
    chosen = known(stored(${JSON.stringify(STORAGE_KEYS.uiLanguage)}));
    // The last build wrote no language down before somebody chose one, but it asked every device this.
    isFirstVisit = !chosen && !stored(${JSON.stringify(STORAGE_KEYS.persistAsked)});
    chosen = chosen || served || fromBrowser();
    document.cookie = '${LANGUAGE_COOKIE}=' + chosen + '; path=/; max-age=31536000; SameSite=Lax';
    try { localStorage.setItem(${JSON.stringify(STORAGE_KEYS.uiLanguage)}, chosen); } catch (e) {}
  }
  if (!served) {
    root.lang = chosen;
    var facts = ${DOCUMENT_FACTS_PLACEHOLDER};
    markStart(location.pathname);
    // The app asks for the same file again, and the rescue below hears of it when that fails.
    if (facts.texts) import(facts.texts[chosen]).then(writeTexts, function () {});
    rescueStart(facts.version || '');
  }
  function markStart(path) {
    if (path === '/') root.setAttribute('${START_ATTRIBUTE}', isFirstVisit ? 'first' : 'again');
    if (path === '/practice/session' || path.indexOf('/practice/talk/') === 0) root.setAttribute('data-tabs', 'none');
  }
  function writeTexts(file) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', function () { writeTexts(file); });
      return;
    }
    var places = document.querySelectorAll('[data-copy]');
    for (var i = 0; i < places.length; i++) {
      var keys = places[i].getAttribute('data-copy').split('.');
      var text = file.default;
      for (var k = 0; k < keys.length; k++) text = text && text[keys[k]];
      if (text) places[i].textContent = text;
    }
  }
  function rescueStart(version) {${START_RESCUE}}

  window.__zod_globalConfig = { jitless: true };

  window.__installPromptEvent = null;
  window.addEventListener('beforeinstallprompt', function (event) {
    event.preventDefault();
    window.__installPromptEvent = event;
  });
  window.addEventListener('appinstalled', function () { window.__installPromptEvent = null; });
})();`;
