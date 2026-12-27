/** The English copy of every app screen. One chunk: the browser loads this file or the other language's, never both. */
import common from '../../locales/en/common.json';
import translate from '../../locales/en/translate.json';
import word from '../../locales/en/word.json';
import states from '../../locales/en/states.json';
import practice from '../../locales/en/practice.json';
import session from '../../locales/en/session.json';
import course from '../../locales/en/course.json';
import talk from '../../locales/en/talk.json';
import explain from '../../locales/en/explain.json';
import notebook from '../../locales/en/notebook.json';
import settings from '../../locales/en/settings.json';
import check from '../../locales/en/check.json';
import own from '../../locales/en/own.json';
import shared from '../../locales/en/shared.json';
import ai from '../../locales/en/ai.json';
import tutor from '../../locales/en/tutor.json';
import type { AppCatalogs } from '../namespaces';

export default { common, translate, word, states, practice, session, course, talk, explain, notebook, settings, check, own, shared, ai, tutor } satisfies AppCatalogs;
