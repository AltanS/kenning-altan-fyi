/** The last row of the talks. Without a model it says what it needs, and the tap leads to one. */
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useNavigate } from 'react-router';

import { useTutorServices } from '#app/components/model/tutor-services';
import { useLiveModel } from '#app/components/model/use-live-model';
import { reportError } from '#app/lib/report-error';
import { ROW, ROW_NOTE, ROW_TITLE, RowLink } from '../ui/row-link';

const FREE_TALK_PATH = '/practice/talk/free';

export function FreeTalkRow() {
  const { t } = useTranslation('tutor');
  const { tutor, FirstModelSheet } = useTutorServices();
  const model = useLiveModel();
  const navigate = useNavigate();
  const [isOpen, setOpen] = useState(false);

  async function closed(): Promise<void> {
    setOpen(false);
    if ((await tutor.model()) !== null) await navigate(FREE_TALK_PATH);
  }

  return (
    <>
      {model === null ?
        <button type="button" className={ROW} onClick={() => setOpen(true)}>
          <span className={ROW_TITLE}>{t('talk.free')}</span>
          <ChevronRight aria-hidden="true" className="row-span-2 size-4 text-muted-foreground" />
          <span className={ROW_NOTE}>{t('talk.freeNeeds')}</span>
        </button>
      : <RowLink to={FREE_TALK_PATH} title={t('talk.free')}>
          {t('talk.freeBody')}
        </RowLink>
      }
      <FirstModelSheet
        isOpen={isOpen}
        onClose={() => {
          closed().catch((cause: Error) => reportError(cause, { operation: 'tutor-model' }));
        }}
      />
    </>
  );
}
