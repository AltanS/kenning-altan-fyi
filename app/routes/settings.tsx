import type { MetaFunction } from 'react-router';

import { SettingsPage } from '#app/components/settings/settings-page';
import { useSectionLink } from '#app/hooks/use-section-link';
import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';

export const meta: MetaFunction = ({ matches }) => {
  const language = metaLanguage(matches);
  return [
    { title: documentTitle(language, 'settings.metaTitle') },
    { name: 'description', content: metaTitle(language, 'settings.metaDescription') },
  ];
};

export default function SettingsRoute() {
  useSectionLink();
  return <SettingsPage />;
}
