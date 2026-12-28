/** Before a talk with a model: who plays the partner, how good it is, and the written dialogue as the other way. */
import { MessagesSquare } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { ModelLine, type ModelWho } from '#app/components/model/model-line';
import { QuietButton } from '#app/components/model/quiet-button';
import { Button } from '#app/components/ui/button';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';

export interface SceneStartProps {
  partner: string;
  /** The name of the language in the interface. */
  language: string;
  who: ModelWho;
  info: InfoLine;
  onStart: () => void;
  onWritten: () => void;
}

export function SceneStart({ partner, language, who, info, onStart, onWritten }: SceneStartProps) {
  const { t } = useTranslation(['tutor', 'explain']);
  return (
    <section>
      <h3 className="font-display text-2xl leading-tight font-semibold tracking-tight text-balance">
        {t('explain:talkTitle', { name: partner })}
      </h3>
      <p className="mt-2 max-w-[60ch] text-muted-foreground">
        {t('tutor:talk.with', { model: who.model })} {t('tutor:talk.startBody', { language })}
      </p>
      <ModelLine who={who} info={info} group="lines" />
      <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-1">
        <Button type="button" className="h-12 px-5 text-base max-sm:w-full" onClick={onStart}>
          <MessagesSquare aria-hidden="true" />
          {t('explain:talkStart')}
        </Button>
        <QuietButton onClick={onWritten}>{t('explain:talkWritten')}</QuietButton>
      </div>
    </section>
  );
}
