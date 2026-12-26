import type { MetaFunction } from 'react-router';

import { DevicePageServices } from '#app/components/page/device-page-services';
import { TranslateScreen } from '#app/components/page/translate-screen';
import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';
import type { TitleHandle } from '#app/lib/route-title';

export const meta: MetaFunction = ({ matches }) => {
  const language = metaLanguage(matches);
  return [
    { title: documentTitle(language, 'nav.translate') },
    { name: 'description', content: metaTitle(language, 'search.metaDescription') },
  ];
};

export const handle = { titleKey: 'nav.translate' } satisfies TitleHandle;

/** No loader and no action: the text a reader types is answered on their device. */
export default function TranslateRoute() {
  return (
    <DevicePageServices>
      <TranslateScreen />
    </DevicePageServices>
  );
}
