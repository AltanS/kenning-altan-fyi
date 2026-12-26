import type { MetaFunction } from 'react-router';

import { SavedScreen } from '#app/components/notebook/saved-screen';
import { DevicePageServices } from '#app/components/page/device-page-services';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';

export const meta: MetaFunction = ({ matches }) => [{ title: documentTitle(metaLanguage(matches), 'nav.notebook') }];

export default function SavedRoute() {
  return (
    <DevicePageServices>
      <SavedScreen />
    </DevicePageServices>
  );
}
