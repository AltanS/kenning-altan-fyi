/** Where the wish goes with these models, in one sentence. */
import { useTranslation } from 'react-i18next';

import { wishRouteOf } from '#app/lib/own-course/course-models';
import type { ConnectionView } from '#app/lib/ai/model/port';
import type { MakerModels } from '#app/lib/own-course/run';
import { useList } from './use-format';

export function WishGoes({ chosen, connections }: { chosen: MakerModels; connections: readonly ConnectionView[] }) {
  const { t } = useTranslation(['own', 'tutor']);
  const list = useList();
  const route = wishRouteOf(chosen, connections);
  if (route === null) return null;
  const name = list(route.names);
  return (
    <p className="mt-3 max-w-[60ch] text-xs text-muted-foreground">
      {route.way === 'away' ? t('wishGoes', { name }) : t(`tutor:${route.key}`, { name })}
    </p>
  );
}
