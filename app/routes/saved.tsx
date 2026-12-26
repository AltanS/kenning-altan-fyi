import type { MetaFunction } from 'react-router';

import { SavedScreen } from '#app/components/notebook/saved-screen';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';

export const meta: MetaFunction = ({ matches }) => [{ title: documentTitle(metaLanguage(matches), 'nav.notebook') }];

export default function SavedRoute() {
  return <SavedScreen />;
}
