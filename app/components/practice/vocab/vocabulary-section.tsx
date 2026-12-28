/** Vocabulary: the words of the learner, and the word list by topic. */
import { useSearchParams } from 'react-router';

import type { LanguageContent } from '../content/language-content';
import type { LearnerSetup } from '../learner/learner-setup';
import { RuledLines } from '../ui/ruled';
import { StackCard } from './stack-card';
import { TopicPacks } from './topic-packs';
import { TopicWords } from './topic-words';
import { topicOf } from './topics';
import { useWordStack } from './use-word-stack';
import { RecentWords } from './word-list';

export function VocabularySection({ content, setup }: { content: LanguageContent; setup: LearnerSetup }) {
  const [search] = useSearchParams();
  const stack = useWordStack(content, setup);
  if (stack === null) return <RuledLines />;
  const { lang, concepts } = content;
  const topic = topicOf(search);
  if (topic !== null && concepts.length > 0)
    return <TopicWords key={topic} topic={topic} content={content} setup={setup} stack={stack} />;
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:gap-6">
      <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.9fr)] lg:gap-6">
        <StackCard stack={stack} lang={lang} canPractise={stack.own.length + concepts.length > 0} />
        <RecentWords stack={stack} lang={lang} />
      </div>
      <TopicPacks concepts={concepts} stack={stack} />
    </div>
  );
}
