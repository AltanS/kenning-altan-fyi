/** The first card of Vocabulary: how many words there are, how many wait, and the one button. */
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Lang } from '#app/lib/lang';
import { LanguagePill } from '../plan/language-pill';
import { LookUpButton } from '../plan/look-up-button';
import { Stats } from '../plan/stats';
import { VOCAB_SESSION_PATH } from '../session/request';
import { FOCAL_PANEL } from '../ui/panel';
import { countStack, type WordStack } from './word-stack';

export interface StackCardProps {
  stack: WordStack;
  lang: Lang;
  /** False when the learner has no word and the word list is not on this device. */
  canPractise: boolean;
}

export function StackCard({ stack, lang, canPractise }: StackCardProps) {
  const { t } = useTranslation(['practice', 'notebook']);
  const { saved, due, practised } = countStack(stack);
  const body = stack.own.length === 0 ? 'vocab.bodyEmpty' : 'vocab.body';
  return (
    <section className={FOCAL_PANEL}>
      <LanguagePill lang={lang} />
      <h2 className="mt-3.5 font-display text-[1.75rem] leading-tight font-semibold tracking-tight text-balance sm:text-4xl">
        {t('vocab.title')}
      </h2>
      <p className="mt-2 max-w-[46ch] text-lg text-muted-foreground">
        {t(canPractise ? body : 'notebook:savedEmptyTitle')}
      </p>
      <Stats
        stats={[
          { label: t('vocab.saved', { count: saved }), value: saved },
          { label: t('vocab.due', { count: due }), value: due },
          { label: t('vocab.inPractice', { count: practised }), value: practised },
        ]}
      />
      <div className="mt-6 flex flex-wrap items-center gap-2.5">
        {canPractise && (
          <Button asChild className="h-12 px-5 text-base max-sm:w-full">
            <Link to={VOCAB_SESSION_PATH}>
              {t('vocab.practise')}
              <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
        )}
        <LookUpButton isMain={!canPractise} />
      </div>
    </section>
  );
}
