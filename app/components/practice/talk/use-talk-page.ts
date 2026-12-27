import { useEffect, useEffectEvent, useState } from 'react';

import { useTutorServices } from '#app/components/model/tutor-services';
import type { TutorDraft } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import { useTutorModel, type ModelOfTutor } from '../tutor/use-tutor-model';
import type { TalkAnchor } from './use-talk';

export interface OpenTalk {
  anchor: TalkAnchor;
  /** A second talk is a new one, also for React. */
  round: number;
  draft: TutorDraft | null;
}

export interface TalkPage extends ModelOfTutor {
  /** false: the page does not know yet whether a talk goes on here. */
  isRead: boolean;
  /** null: the start of the page. */
  talk: OpenTalk | null;
  start: (anchor: TalkAnchor) => void;
  /** Back to the start of the page. */
  leave: () => void;
}

/** What a page with a talk knows: the model, and the talk that was under way when the page was closed. */
export function useTalkPage(isHere: (anchor: TalkAnchor) => boolean): TalkPage {
  const { drafts } = useTutorServices();
  const { model, readAgain } = useTutorModel();
  const [isRead, setRead] = useState(false);
  const [talk, setTalk] = useState<OpenTalk | null>(null);

  const take = useEffectEvent((draft: TutorDraft | null) => {
    if (draft !== null && isHere(draft.anchor)) setTalk({ anchor: draft.anchor, round: 0, draft });
    setRead(true);
  });

  useEffect(() => {
    let isCurrent = true;
    drafts
      .read()
      .then((draft) => isCurrent && take(draft))
      .catch((cause: Error) => {
        reportError(cause, { operation: 'talk-draft' });
        // A talk that cannot be read is lost. A new one can still begin.
        if (isCurrent) take(null);
      });
    return () => {
      isCurrent = false;
    };
  }, [drafts]);

  return {
    model,
    readAgain,
    isRead,
    talk,
    start: (anchor) => setTalk((last) => ({ anchor, round: (last?.round ?? 0) + 1, draft: null })),
    leave: () => setTalk(null),
  };
}
