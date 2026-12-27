/** What stands under the field while the learner speaks, and after it. */
import { useTranslation } from 'react-i18next';

import { Button } from '#app/components/ui/button';
import type { Speak } from './use-speak';

export function SpeakNote({ speak, language }: { speak: Pick<Speak, 'state' | 'getFile'>; language: string }) {
  const { t } = useTranslation('tutor');
  switch (speak.state) {
    case 'quiet':
      return null;
    case 'offered':
      return (
        <div className="mt-3">
          <p className="max-w-[60ch] text-sm">{t('talk.speakGet', { language })}</p>
          <Button type="button" variant="outline" className="mt-2 h-11 px-4" onClick={speak.getFile}>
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
