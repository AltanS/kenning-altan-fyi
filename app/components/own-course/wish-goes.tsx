/** Where the wish goes with these models, in one sentence. */
import { useTranslation } from 'react-i18next';

import { wishRouteOf } from '#app/lib/own-course/course-models';
import type { ConnectionView } from '#app/lib/ai/model/port';
import type { WhereKey } from '#app/lib/ai/tutor/contracts';
import type { MakerModels } from '#app/lib/own-course/run';
import { useList } from './use-format';

/** The sentences of the tutor. A wish goes the same ways as a question. */
const HOME_KEYS = {
  'where.on-device': 'tutor:where.on-device',
  'where.in-browser': 'tutor:where.in-browser',
  'where.on-computer': 'tutor:where.on-computer',
  'where.on-network': 'tutor:where.on-network',
  'where.to-address': 'tutor:where.to-address',
  'where.to-provider': 'tutor:where.to-provider',
} as const satisfies Record<WhereKey, string>;

export function WishGoes({ chosen, connections }: { chosen: MakerModels; connections: readonly ConnectionView[] }) {
  const { t } = useTranslation(['own', 'tutor']);
  const list = useList();
  const route = wishRouteOf(chosen, connections);
  if (route === null) return null;
  const name = list(route.names);
  return (
    <p className="mt-2.5 max-w-[60ch] text-xs text-muted-foreground">
      {route.way === 'away' ? t('wishGoes', { name }) : t(HOME_KEYS[route.key], { name })}
    </p>
  );
}
