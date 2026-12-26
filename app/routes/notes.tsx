import type { MetaFunction } from 'react-router';

import { NotesScreen } from '#app/components/notebook/notes-screen';
import { StoreGate } from '#app/components/notebook/store-gate';
import { documentTitle, metaLanguage } from '#app/i18n/meta-title';

export const meta: MetaFunction = ({ matches }) => [{ title: documentTitle(metaLanguage(matches), 'nav.notebook') }];

export default function NotesRoute() {
  return (
    <StoreGate current="notes">
      <NotesScreen />
    </StoreGate>
  );
}
