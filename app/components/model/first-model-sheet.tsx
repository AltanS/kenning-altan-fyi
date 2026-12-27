/**
 * "Who should answer your questions?" It opens at the tap on "Ask" when nobody has the role of the tutor.
 *
 * It gives nothing back. A download goes on without it (`ModelArrival`), and after a sign-in the page is a new one:
 * the text of the learner then waits in waiting-question.ts.
 */
import { useEffectEvent, useLayoutEffect, useState, type ComponentType } from 'react';

import type { AiServices } from '#app/components/settings/ai-services';
import { AiSheets } from '#app/components/settings/ai-sheets';
import { useAiDevice } from '#app/components/settings/use-ai-device';
import { useAiState, useModelLists } from '#app/components/settings/use-ai-state';
import { useAiValues } from '#app/components/settings/use-ai-values';
import { useSteps } from '#app/components/settings/use-steps';
import type { FirstModelSheetProps } from './tutor-services';

/** For TutorServices. Called once, outside of any component. */
export function createFirstModelSheet(ai: AiServices): ComponentType<FirstModelSheetProps> {
  return function FirstModelSheet({ isOpen, onClose }: FirstModelSheetProps) {
    // The sheet reads what the device can do, so a screen pays for that at the first tap and not before.
    const [wasOpened, setWasOpened] = useState(isOpen);
    if (isOpen && !wasOpened) setWasOpened(true);
    return wasOpened ? <Sheet ai={ai} isOpen={isOpen} onClose={onClose} /> : null;
  };
}

function Sheet({ ai, isOpen, onClose }: FirstModelSheetProps & { ai: AiServices }) {
  const state = useAiState(ai.connections);
  const device = useAiDevice(ai);
  const values = useAiValues();
  const lists = useModelLists(ai.connections);
  const steps = useSteps();
  // Each time it begins at the first step.
  const begin = useEffectEvent(() => steps.open({ at: 'first' }));
  useLayoutEffect(() => {
    if (isOpen) begin();
  }, [isOpen]);
  if (state === null || device === null || values === null) return null;
  return (
    <AiSheets
      ai={ai}
      state={state}
      device={device}
      values={values}
      lists={lists}
      steps={{ ...steps, isOpen, close: onClose }}
      hasQuestion
      onDisconnect={() => undefined}
    />
  );
}
