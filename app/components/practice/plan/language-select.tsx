import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { LANGS, type Lang } from '#app/lib/lang';
import { reportError } from '#app/lib/report-error';
import { useStore } from '#app/lib/store/use-live';
import type { LearnerSetup } from '../learner/learner-setup';
import { chooseLanguage } from '../learner/profile-writes';
import { languageName } from '../text/language-name';

/** "You are learning Turkish". The choice is kept in the profile and holds on every device. */
export function LanguageSelect({ setup }: { setup: LearnerSetup }) {
  const { t, i18n } = useTranslation('practice');
  const store = useStore();
  const labelId = useId();

  const choose = (value: string): void => {
    const lang: Lang | undefined = LANGS.find((candidate) => candidate === value);
    if (lang === undefined) return;
    chooseLanguage(store, { lang, explainIn: setup.explainIn }).catch((error) =>
      reportError(error, { operation: 'choose-language' }),
    );
  };

  return (
    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-sm">
      <span id={labelId}>{t('learning')}</span>
      <Select value={setup.lang ?? ''} onValueChange={choose}>
        <SelectTrigger aria-labelledby={labelId} className="min-w-36 bg-background data-[size=default]:h-11">
          <SelectValue placeholder={t('pickLanguage')} />
        </SelectTrigger>
        <SelectContent>
          {LANGS.map((lang) => (
            <SelectItem key={lang} value={lang} className="min-h-11">
              {languageName(lang, i18n.language)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
