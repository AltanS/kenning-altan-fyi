/** The words the learner met last, each with its meaning and where it stands. */
import { ArrowRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import type { Lang } from '#app/lib/lang';
import { TEXT_LINK } from '../plan/plan-card';
import { wordWithArticle } from '../session/written-line';
import { Target } from '../text/target-text';
import { Panel } from '../ui/panel';
import { WordPill } from './word-pill';
import type { StackWord, WordStack } from './word-stack';

const SHOWN = 6;

function WordRow({ word, lang }: { word: StackWord; lang: Lang }) {
  const { gloss } = word.meaning;
  return (
    <li className="flex items-center justify-between gap-3 rounded-xl border bg-surface-subtle px-4 py-3">
      <div className="min-w-0">
        <Target lang={lang} className="font-semibold text-target wrap-anywhere">
          {wordWithArticle(word)}
        </Target>
        {gloss !== null && (
          <p lang={gloss.lang} className="text-sm text-muted-foreground wrap-anywhere">
            {gloss.text}
          </p>
        )}
      </div>
      <WordPill state={word.state} />
    </li>
  );
}

export function RecentWords({ stack: { own, met }, lang }: { stack: WordStack; lang: Lang }) {
  const { t } = useTranslation(['practice', 'notebook']);
  const words = [...own, ...met].slice(0, SHOWN);
  return (
    <Panel title={t('vocab.recent')}>
      {words.length === 0 ?
        <p className="rounded-xl border bg-surface-subtle p-4 text-sm text-muted-foreground">{t('notebook:savedEmptyTitle')}</p>
      : <ul className="grid grid-cols-[minmax(0,1fr)] gap-2">
          {words.map((word) => (
            <WordRow key={word.itemKey} word={word} lang={lang} />
          ))}
        </ul>
      }
      <Link to="/saved" className={`${TEXT_LINK} mt-2 -mb-2 gap-1.5`}>
        {t('vocab.openSaved')}
        <ArrowRight aria-hidden="true" className="size-4" />
      </Link>
    </Panel>
  );
}
