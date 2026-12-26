import { ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { LANGS } from '#app/lib/lang';
import type { LearnerSetup } from '../learner/learner-setup';
import { useChooseLanguage } from '../learner/use-choose-language';
import { languageName } from '../text/language-name';

/** Before a language is chosen there is one question, and each answer is one tap. */
export function PickLanguage({ setup }: { setup: LearnerSetup }) {
  const { t, i18n } = useTranslation('practice');
  const choose = useChooseLanguage(setup.explainIn);
  return (
    <section>
      <h2 className="font-display text-[1.375rem] leading-snug font-semibold tracking-tight">{t('pickTitle')}</h2>
      <p className="mt-2 max-w-[46ch] text-muted-foreground">{t('pickBody')}</p>
      <ul className="mt-5 border-t">
        {LANGS.map((lang) => (
          <li key={lang} className="border-b">
            <button
              type="button"
              onClick={() => choose(lang)}
              className="group flex min-h-13 w-full items-center justify-between rounded-sm text-left font-semibold outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <span className="underline-offset-4 group-hover:underline">{languageName(lang, i18n.language)}</span>
              <ChevronRight aria-hidden="true" className="size-4" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
