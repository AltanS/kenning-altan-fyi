import type { ReactNode } from 'react';

import type { Scene } from '#app/lib/tutor/types';

export interface SceneTalkSlotProps {
  scene: Scene;
  /** The written dialogue. It shows whenever the model may not or cannot play the partner. */
  children: ReactNode;
}

/** The place where the model may play the partner of a scene. Shows the written dialogue until the AI hand fills it. */
export function SceneTalkSlot({ children }: SceneTalkSlotProps): ReactNode {
  return children;
}
