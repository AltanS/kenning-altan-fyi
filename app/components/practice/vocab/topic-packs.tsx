/** The word list by topic: how much there is of each, and how much of it was practised. */
import { Check, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import type { TopicId } from '#app/lib/dictionary/contracts';
import type { LanguageContent } from '../content/language-content';
import { topicPath } from '../plan/sections';
import { topicText } from '../text/reason-text';
import { Panel } from '../ui/panel';
import { TOPIC_ICONS, TOPICS } from './topics';
import type { WordStack } from './word-stack';

export interface TopicCount {
  topic: TopicId;
  words: number;
  practised: number;
}

/** A topic without a word is left out. */
export function topicCounts(concepts: LanguageContent['concepts'], stack: WordStack): TopicCount[] {
  return TOPICS.flatMap((topic) => {
    const words = concepts.filter((concept) => concept.topic === topic);
    const practised = words.filter((concept) => (stack.ofConcept(concept)?.state ?? 'new') !== 'new');
    return words.length === 0 ? [] : [{ topic, words: words.length, practised: practised.length }];
  });
}

function TopicCard({ topic, words, practised }: TopicCount) {
  const { t } = useTranslation('practice');
  const Icon = TOPIC_ICONS[topic];
  return (
    <Link
      to={topicPath(topic)}
      className="group flex h-full items-center gap-3 rounded-xl border bg-surface-subtle p-4 outline-none hover:border-target focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-target-border bg-target-subtle text-target">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-semibold underline-offset-4 group-hover:underline first-letter:uppercase">
          {topicText(topic, t)}
        </span>
        <span className="flex flex-wrap items-center gap-x-2.5 text-sm text-muted-foreground tabular-nums">
          {t('words', { count: words })}
          {practised > 0 && (
            <span className="inline-flex items-center gap-1 text-success">
              <Check aria-hidden="true" className="size-3.5" />
              {t('vocab.practisedCount', { n: practised })}
            </span>
          )}
        </span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
    </Link>
  );
}

export function TopicPacks({ concepts, stack }: { concepts: LanguageContent['concepts']; stack: WordStack }) {
  const { t } = useTranslation('practice');
  const topics = topicCounts(concepts, stack);
  return (
    <Panel
      title={t('vocab.topics')}
      badge={
        concepts.length > 0 && (
          <span className="text-xs font-semibold text-muted-foreground tabular-nums">
            {t('words', { count: concepts.length })}
          </span>
        )
      }
    >
      {topics.length === 0 ?
        <p className="rounded-xl border bg-surface-subtle p-4 text-sm text-muted-foreground">{t('vocab.noList')}</p>
      : <ul className="grid grid-cols-[minmax(0,1fr)] gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {topics.map((count) => (
            <li key={count.topic} className="min-w-0">
              <TopicCard {...count} />
            </li>
          ))}
        </ul>
      }
    </Panel>
  );
}
