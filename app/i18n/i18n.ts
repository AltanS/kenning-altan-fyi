/**
 * i18n.ts, the shared i18next singleton.
 *
 * ON THE SERVER it holds both languages from the start, and each render works on
 * a clone with its own language (`I18nProvider.tsx`).
 *
 * IN THE BROWSER the table is empty here, because the build exchanges
 * `catalogs.ts` for `catalogs.browser.ts`. `entry.client.tsx` awaits
 * `load-language.ts` before the first render, which adds the copy of the one
 * language this page is in. So no component ever waits for copy, and offline the
 * copy is one more file of the build that the service worker keeps.
 *
 * NOTHING IS DETECTED HERE. The document already says its language, and a second
 * source could only disagree with the page that is on the screen.
 *
 * A component asks for a namespace by name, as `useTranslation('legal')`, and
 * gets `common` otherwise.
 */
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import { CATALOGS, DEFAULT_NAMESPACE, NAMESPACES } from './catalogs';
import { DEFAULT_LANGUAGE, SUPPORTED_LANGUAGES } from './language-prefs';

void i18next.use(initReactI18next).init({
  resources: CATALOGS,
  lng: DEFAULT_LANGUAGE,
  fallbackLng: DEFAULT_LANGUAGE,
  supportedLngs: [...SUPPORTED_LANGUAGES],
  defaultNS: DEFAULT_NAMESPACE,
  ns: [...NAMESPACES],
  interpolation: {
    // React escapes for us.
    escapeValue: false,
  },
  react: {
    // Nothing loads after the first render (see the module doc), so there is
    // never a suspending moment to fall back from.
    useSuspense: false,
  },
});

export default i18next;
