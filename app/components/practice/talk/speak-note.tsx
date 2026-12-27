/** What stands under the field while the learner speaks, and after it. */
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { SpeakState } from './use-speak';

export interface SpeakNoteProps {
  state: SpeakState;
  language: string;
  onGetFile: () => void;
}

export function SpeakNote({ state, language, onGetFile }: SpeakNoteProps) {
  const { t } = useTranslation('tutor');
  switch (state) {
    case 'quiet':
      return null;
    case 'offered':
      return (
        <div className="mt-3">
          <p className="max-w-[60ch] text-sm">{t('talk.speakGet', { language })}</p>
          <Button type="button" variant="outline" className="mt-2 h-11 px-4" onClick={onGetFile}>
            {t('talk.speakGetAction')}
          </Button>
        </div>
      );
    case 'getting':
      return t('talk.speakGetting');
    case 'not-got':
      return t('talk.speakGetFailed');
    case 'listening':
      return t('talk.listening');
    case 'heard':
      return t('talk.speakRead');
    case 'nothing':
      return t('talk.speakNothing');
    case 'denied':
      return t('talk.speakDenied');
  }
}
