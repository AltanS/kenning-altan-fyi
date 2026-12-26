import type { MetaFunction } from 'react-router';

import { StoreGate } from '#app/components/notebook/store-gate';
import { DevicePageServices } from '#app/components/page/device-page-services';
import { HistoryScreen } from '#app/components/page/history-screen';
import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';
import type { TitleHandle } from '#app/lib/route-title';

export const meta: MetaFunction = ({ matches }) => {
  const language = metaLanguage(matches);
  return [
    { title: documentTitle(language, 'nav.notebook') },
    { name: 'description', content: metaTitle(language, 'history.metaDescription') },
  ];
};

export const handle = { titleKey: 'nav.notebook' } satisfies TitleHandle;

/** No loader and no action: what was looked up is read from this device. */
export default function HistoryRoute() {
  return (
    <DevicePageServices>
      <StoreGate current="byDay">
        <HistoryScreen />
      </StoreGate>
    </DevicePageServices>
  );
}
