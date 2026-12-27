import { useTranslation } from 'react-i18next';

import { languageName } from '#app/components/practice/text/language-name';
import { noteDay, type NoteHead } from './notes-model';

/** "Talk, German, 26 December". */
export function NoteKind({ head, at }: { head: NoteHead; at: number }) {
  const { t, i18n } = useTranslation(['notebook', 'tutor']);
  const { kindKey, talkLang } = head;
  const parts = [t(kindKey), ...(talkLang === null ? [] : [languageName(talkLang, i18n.language)]), noteDay(at, i18n.language)];
  return parts.join(', ');
}
