import { Lightbulb } from 'lucide-react';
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

/** Marks a kept document as what a model wrote. The line beside it says which kind it is. */
export function ModelSign() {
  return (
    <span className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-dotted border-hint-border bg-hint-subtle text-hint" aria-hidden="true">
      <Lightbulb className="size-3" />
    </span>
  );
}
