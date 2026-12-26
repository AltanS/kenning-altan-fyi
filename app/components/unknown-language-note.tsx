import { Languages } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { NoteBox } from '#app/components/page/note-box';

/** For a text in a language Kenning does not have. It stands where the answer would. */
export function UnknownLanguageNote() {
  const { t } = useTranslation('states');
  return <NoteBox icon={Languages} title={t('unknownLanguageTitle')} body={t('unknownLanguageBody')} isWarning />;
}
