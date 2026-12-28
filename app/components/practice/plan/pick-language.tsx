import { ChevronRight, Languages } from 'lucide-react';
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
      <h2 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
        {t('pickTitle')}
      </h2>
      <p className="mt-2 max-w-[46ch] text-lg text-muted-foreground">{t('pickBody')}</p>
      <ul className="mt-6 grid gap-3 sm:grid-cols-2">
        {LANGS.map((lang) => (
          <li key={lang}>
            <button
              type="button"
              onClick={() => choose(lang)}
              className="group flex min-h-16 w-full cursor-pointer items-center gap-3 rounded-xl border border-border-strong bg-surface-subtle px-4 text-left text-lg font-semibold shadow-xs outline-none hover:border-target hover:bg-target-subtle hover:text-target focus-visible:ring-[3px] focus-visible:ring-ring/50"
            >
              <Languages aria-hidden="true" className="size-5 shrink-0 text-target" />
              <span className="min-w-0 flex-1">{languageName(lang, i18n.language)}</span>
              <ChevronRight aria-hidden="true" className="size-4.5 shrink-0" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
