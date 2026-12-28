/** Every word of one topic, with its meaning and a sentence, and the way into a session with them. */
import { Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { Button } from '#app/components/ui/button';
import type { Concept, TopicId } from '#app/lib/dictionary/contracts';
import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { sectionPath } from '../plan/sections';
import { topicSessionPath } from '../session/request';
import { wordWithArticle } from '../session/written-line';
import { topicText } from '../text/reason-text';
import { Target } from '../text/target-text';
import { PageTitle } from '../ui/page-title';
import { FOCAL_PANEL, PANEL } from '../ui/panel';
import { Pill } from '../ui/pill';
import { TOPIC_ICONS } from './topics';
import { WordPill } from './word-pill';
import type { StackWord, WordStack } from './word-stack';

interface ConceptRowProps {
  concept: Concept;
  /** null when the learner put the word away. */
  word: StackWord | null;
  lang: Lang;
  glossLang: Lang;
}

function ConceptRow({ concept, word, lang, glossLang }: ConceptRowProps) {
  const { t } = useTranslation('word');
  const { lemma, article = null } = concept.words[lang];
  const hint = concept.hint?.[glossLang] ?? null;
  return (
    <li className={cn(PANEL, 'min-w-0')}>
      <div className="flex items-start justify-between gap-3">
        <Target lang={lang} className="min-w-0 text-lg leading-snug font-bold text-target wrap-anywhere">
          {wordWithArticle({ article, lemma })}
        </Target>
        {word === null && <Pill tone="neutral">{t('leftOut')}</Pill>}
        {word !== null && word.state !== 'new' && <WordPill state={word.state} />}
      </div>
      <p lang={glossLang} className="font-semibold wrap-anywhere">
        {concept.words[glossLang].lemma}
        {hint !== null && <span className="font-normal text-muted-foreground"> ({hint})</span>}
      </p>
      <p className="mt-2 text-sm">
        <Target lang={lang} className="wrap-anywhere">
          {concept.example[lang]}
        </Target>
      </p>
      <p lang={glossLang} className="text-sm text-muted-foreground wrap-anywhere">
        {concept.example[glossLang]}
      </p>
    </li>
  );
}

export interface TopicWordsProps {
  topic: TopicId;
  content: LanguageContent;
  setup: Pick<LearnerSetup, 'glossLang'>;
  stack: WordStack;
}

export function TopicWords({ topic, content, setup: { glossLang }, stack }: TopicWordsProps) {
  const { t } = useTranslation('practice');
  const Icon = TOPIC_ICONS[topic];
  const rows = content.concepts
    .filter((concept) => concept.topic === topic)
    .map((concept) => ({ concept, word: stack.ofConcept(concept) }));
  const practised = rows.filter(({ word }) => word !== null && word.state !== 'new').length;
  return (
    <>
      <PageTitle backTo={sectionPath('vocabulary')} backLabel={t('vocab.allTopics')}>
        {t('vocab.topics')}
      </PageTitle>
      <section className={cn(FOCAL_PANEL, 'mt-3 flex flex-wrap items-center justify-between gap-5')}>
        <div className="flex min-w-0 items-center gap-4">
          <span className="grid size-12 shrink-0 place-items-center rounded-xl border border-target-border bg-target-subtle text-target">
            <Icon aria-hidden="true" className="size-6" />
          </span>
          <div className="min-w-0">
            <h3 className="font-display text-[1.75rem] leading-tight font-semibold tracking-tight first-letter:uppercase sm:text-4xl">
              {topicText(topic, t)}
            </h3>
            <p className="mt-1 text-muted-foreground tabular-nums">
              {t('words', { count: rows.length })}
              {practised > 0 && `, ${t('vocab.practisedCount', { n: practised })}`}
            </p>
          </div>
        </div>
        {rows.some(({ word }) => word !== null) && (
          <Button asChild className="h-12 px-5 text-base max-sm:w-full">
            <Link to={topicSessionPath(topic)}>
              <Play aria-hidden="true" />
              {t('vocab.practiseTopic')}
            </Link>
          </Button>
        )}
      </section>
      <ul className="mt-4 grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 lg:mt-6 xl:grid-cols-3">
        {rows.map(({ concept, word }) => (
          <ConceptRow key={concept.id} concept={concept} word={word} lang={content.lang} glossLang={glossLang} />
        ))}
      </ul>
    </>
  );
}
