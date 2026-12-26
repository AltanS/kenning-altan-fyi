/**
 * TRANSITION. The app's first screen until the translate screen has no server
 * loader any more. Then that screen becomes the index route and this file goes.
 *
 * It sends the reader on to the old screen, which is a server page. What was
 * typed stays in the FRAGMENT of the address, so it reaches no server and no log.
 * The old screen does not read the fragment, so it opens empty.
 *
 * `replace`, so the back button does not come through here again.
 */
import { useEffect } from 'react';
import type { MetaFunction } from 'react-router';

import { documentTitle, metaLanguage } from '#app/i18n/meta-title';

export const meta: MetaFunction = ({ matches }) => [{ title: documentTitle(metaLanguage(matches), 'nav.translate') }];

export default function HomeStandIn() {
  useEffect(() => {
    window.location.replace(`/translate${window.location.hash}`);
  }, []);
  return null;
}
