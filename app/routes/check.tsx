import type { MetaFunction } from 'react-router';

import { CheckScreen } from '#app/components/check/check-screen';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';
import type { TitleHandle } from '#app/lib/route-title';

export const handle = { titleKey: 'check:title' } satisfies TitleHandle;

export const meta: MetaFunction = ({ matches }) => [{ title: documentTitle(metaLanguage(matches), 'check:title') }];

export default function CheckRoute() {
  return <CheckScreen />;
}
