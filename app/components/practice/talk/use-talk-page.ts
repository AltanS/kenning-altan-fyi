import { useEffect, useEffectEvent, useState } from 'react';

import { useTutorServices } from '#app/components/model/tutor-services';
import { useLiveModel } from '#app/components/model/use-live-model';
import type { TutorDraft, TutorModel } from '#app/lib/ai/tutor/contracts';
import { reportError } from '#app/lib/report-error';
import type { TalkAnchor } from './use-talk';

export interface OpenTalk {
  anchor: TalkAnchor;
  /** A second talk is a new one, also for React. */
  round: number;
  draft: TutorDraft | null;
  /** Who began it plays it to the end, also when Settings names another model by now. */
  model: TutorModel;
}

export interface TalkPage {
  /** undefined while it is read, null when no model is set. */
  model: TutorModel | null | undefined;
  /** null: the start of the page. undefined: nobody knows yet whether a talk goes on here. */
  talk: OpenTalk | null | undefined;
  start: (anchor: TalkAnchor) => void;
  /** Back to the start of the page, because the model turned out to be gone. */
  leave: () => void;
}

/** What a page with a talk knows: the model, and the talk that was under way when the page was closed. */
export function useTalkPage(isHere: (anchor: TalkAnchor) => boolean): TalkPage {
  const { drafts } = useTutorServices();
  const live = useLiveModel();
  /** Settings still names it, and it did not open a talk. */
  const [gone, setGone] = useState<TutorModel | null>(null);
  const [draft, setDraft] = useState<TutorDraft | null | undefined>(undefined);
  const [begun, setBegun] = useState<OpenTalk | null>(null);
  const model = live === gone ? null : live;

  const take = useEffectEvent((found: TutorDraft | null) => {
    setDraft(found !== null && isHere(found.anchor) ? found : null);
  });

  useEffect(() => {
    let isCurrent = true;
    drafts
      .read()
      .then((found) => isCurrent && take(found))
      .catch((cause: Error) => {
        reportError(cause, { operation: 'talk-draft' });
        // A talk that cannot be read is lost. A new one can still begin.
        if (isCurrent) take(null);
      });
    return () => {
      isCurrent = false;
    };
  }, [drafts]);

  // A talk that was under way goes on by itself, as soon as its model is known.
  if (draft instanceof Object && model instanceof Object && begun === null) {
    setDraft(null);
    setBegun({ anchor: draft.anchor, round: 0, draft, model });
  }

  return {
    model,
    talk: draft === undefined ? undefined : begun,
    start: (anchor) => {
      if (model instanceof Object) setBegun((last) => ({ anchor, round: (last?.round ?? 0) + 1, draft: null, model }));
    },
    leave: () => {
      if (live !== undefined) setGone(live);
      setBegun(null);
    },
  };
}
