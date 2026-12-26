/**
 * catalogs.ts, the one list of translation catalogs.
 *
 * TWO READERS, ONE TABLE. `i18n.ts` feeds i18next from it and `meta-title.ts`
 * looks titles up in it. Each used to hold its own imports and its own list of
 * names, and a namespace registered in only one of them rendered a raw dotted
 * key into the document head with nothing to catch it.
 *
 * THE NAMES COME FROM THE SHELL CONTRACT, so a namespace the contract lists and
 * this file forgets is a compile error. `tests/unit/i18n-locales.test.ts` checks
 * the other half: every file on disk is registered here, under its own name and
 * its own language.
 *
 * Each namespace belongs to one screen or one group of screens, so a rewrite of
 * one screen's copy cannot reach another's. `common` is the copy every screen
 * shares. A component asks for its own by name, as `useTranslation('session')`.
 */
import { NAMESPACES as SHELL_NAMESPACES } from '../lib/shell/contract';
import type { LanguageCode } from './language-prefs';
import enCommon from '../locales/en/common.json';
import deCommon from '../locales/de/common.json';
import enLegal from '../locales/en/legal.json';
import deLegal from '../locales/de/legal.json';
import enTranslate from '../locales/en/translate.json';
import deTranslate from '../locales/de/translate.json';
import enWord from '../locales/en/word.json';
import deWord from '../locales/de/word.json';
import enStates from '../locales/en/states.json';
import deStates from '../locales/de/states.json';
import enPractice from '../locales/en/practice.json';
import dePractice from '../locales/de/practice.json';
import enSession from '../locales/en/session.json';
import deSession from '../locales/de/session.json';
import enCourse from '../locales/en/course.json';
import deCourse from '../locales/de/course.json';
import enTalk from '../locales/en/talk.json';
import deTalk from '../locales/de/talk.json';
import enExplain from '../locales/en/explain.json';
import deExplain from '../locales/de/explain.json';
import enNotebook from '../locales/en/notebook.json';
import deNotebook from '../locales/de/notebook.json';
import enSettings from '../locales/en/settings.json';
import deSettings from '../locales/de/settings.json';
import enWelcome from '../locales/en/welcome.json';
import deWelcome from '../locales/de/welcome.json';

/** A translation catalog: nested objects bottoming out in strings. */
export type Catalog = { readonly [key: string]: string | Catalog };

/**
 * Every registered namespace. `welcome` is not in the contract, because
 * `/welcome` becomes a redirect to `/`. It leaves this list when
 * `routes/welcome.tsx` leaves `app/routes.ts`.
 */
export const NAMESPACES = [...SHELL_NAMESPACES, 'welcome'] as const;

export type Namespace = (typeof NAMESPACES)[number];

/** The namespace a key without a prefix is looked up in. */
export const DEFAULT_NAMESPACE: Namespace = 'common';

/** Every shipped catalog, by language and then by namespace. */
export const CATALOGS = {
  en: {
    common: enCommon,
    legal: enLegal,
    translate: enTranslate,
    word: enWord,
    states: enStates,
    practice: enPractice,
    session: enSession,
    course: enCourse,
    talk: enTalk,
    explain: enExplain,
    notebook: enNotebook,
    settings: enSettings,
    welcome: enWelcome,
  },
  de: {
    common: deCommon,
    legal: deLegal,
    translate: deTranslate,
    word: deWord,
    states: deStates,
    practice: dePractice,
    session: deSession,
    course: deCourse,
    talk: deTalk,
    explain: deExplain,
    notebook: deNotebook,
    settings: deSettings,
    welcome: deWelcome,
  },
} satisfies Record<LanguageCode, Record<Namespace, Catalog>>;
