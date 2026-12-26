import type { MetaFunction } from 'react-router';

import { SettingsScreen } from '#app/components/settings/settings-screen';
import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';

export const meta: MetaFunction = ({ matches }) => {
  const language = metaLanguage(matches);
  return [
    { title: documentTitle(language, 'settings.metaTitle') },
    { name: 'description', content: metaTitle(language, 'settings.metaDescription') },
  ];
};

export default function SettingsRoute() {
  // The pack downloader of app/lib/packs replaces this null.
  return <SettingsScreen packs={null} />;
}
