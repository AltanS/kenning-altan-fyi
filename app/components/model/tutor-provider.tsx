import { useEffect, useSyncExternalStore, type ReactNode } from 'react';

import { late } from '#app/components/late';
import { loadLate } from '#app/lib/shell/late-part';
import { lateTutor } from './late-tutor';
import { TutorServicesContext } from './tutor-services';

const loadAi = loadLate(async () => (await import('./start-ai')).startAi());

const { read, subscribe, start } = lateTutor({ load: loadAi, FirstModelSheet: late(async () => (await loadAi()).FirstModelSheet) });

/**
 * Hands the tutor to every screen of the app. Its code comes after the first text, also where nobody asks the tutor:
 * Settings and the course maker get their models from the same start.
 */
export function TutorProvider({ children }: { children: ReactNode }) {
  const services = useSyncExternalStore(subscribe, read, read);
  useEffect(start, []);
  return <TutorServicesContext value={services}>{children}</TutorServicesContext>;
}
