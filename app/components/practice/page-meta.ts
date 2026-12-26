/** The tab title and the description of the Practice pages, in the language of the document. */
import type { MetaFunction } from 'react-router';

import { documentTitle, metaLanguage, metaTitle } from '#app/i18n/meta-title';

export interface PageMetaKeys {
  title: string;
  description: string;
}

export function pageMeta({ title, description }: PageMetaKeys): MetaFunction {
  return ({ matches }) => {
    const language = metaLanguage(matches);
    return [
      { title: documentTitle(language, title) },
      { name: 'description', content: metaTitle(language, description) },
    ];
  };
}
