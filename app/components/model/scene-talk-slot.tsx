import { useEffect, useEffectEvent, useState, type ReactNode } from 'react';

import type { TalkSession } from '#app/lib/ai/features/talk';
import { HAS_TALK } from '#app/lib/ai/in-build';
import { reportError } from '#app/lib/report-error';
import type { Scene } from '#app/lib/tutor/types';
import { useModelServices } from './services';
import { TalkRun } from './talk-run';

export interface SceneTalkSlotProps {
  scene: Scene;
  /** The written dialogue. It shows whenever the model may not or cannot play the partner. */
  children: ReactNode;
}

function SceneTalk({ scene, children }: SceneTalkSlotProps) {
  const { openTalk } = useModelServices();
  const [round, setRound] = useState(0);
  const [talk, setTalk] = useState<{ session: TalkSession; round: number } | null>(null);

  // A scene that is loaded again is a new object for the same talk, and must not end a running one.
  const open = useEffectEvent(() => openTalk(scene));

  useEffect(() => {
    let isCurrent = true;
    open()
      .then((session) => isCurrent && setTalk(session === null ? null : { session, round }))
      .catch((cause: Error) => reportError(cause, { operation: 'talk-open' }));
    return () => {
      isCurrent = false;
    };
  }, [round]);

  if (talk === null) return children;
  return (
    <TalkRun
      key={talk.round}
      scene={scene}
      session={talk.session}
      startsAtOnce={talk.round > 0}
      onAgain={() => setRound(round + 1)}
    >
      {children}
    </TalkRun>
  );
}

/** The place where the model may play the partner of a scene. */
export function SceneTalkSlot(props: SceneTalkSlotProps): ReactNode {
  if (!HAS_TALK) return props.children;
  return <SceneTalk key={props.scene.id} {...props} />;
}
