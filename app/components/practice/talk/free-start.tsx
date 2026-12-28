/** Before a free talk: one field for the topic, four ideas, and what the test of this model says. */
import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ModelLine, PlaceLine, type ModelWho } from '#app/components/model/model-line';
import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import { cn } from '#app/lib/utils';

/** One line of a sheet of paper. A topic is no letter. */
const TOPIC_LENGTH = 120;

export interface FreeStartProps {
  /** The name of the language in the interface. */
  language: string;
  who: ModelWho;
  info: InfoLine;
  /** null: the learner left the choice to the model. */
  onStart: (topic: string | null) => void;
}

export function FreeStart({ language, who, info, onStart }: FreeStartProps) {
  const { t } = useTranslation(['tutor', 'explain']);
  const [topic, setTopic] = useState('');
  const id = useId();
  const ideas = [t('tutor:talk.topic1'), t('tutor:talk.topic2'), t('tutor:talk.topic3'), t('tutor:talk.topic4')];

  function start(event: FormEvent): void {
    event.preventDefault();
    onStart(topic.trim() || null);
  }

  return (
    <form onSubmit={start}>
      <p className="mt-3 max-w-[60ch] text-[1.0625rem]">{t('tutor:talk.startBody', { language })}</p>
      <ModelLine who={who} info={info} group="lines" />
      <div className="mt-6 border-t pt-4">
        <PlaceLine who={who} id={`${id}-place`} />
        <label htmlFor={id} className="mt-3 block text-sm font-semibold">
          {t('tutor:talk.topic')}
        </label>
        <Input
          id={id}
          value={topic}
          maxLength={TOPIC_LENGTH}
          aria-describedby={`${id}-place ${id}-hint`}
          onChange={(event) => setTopic(event.target.value)}
          className="mt-1.5 h-11"
        />
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-muted-foreground">
          {t('tutor:talk.topicHint')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {ideas.map((idea) => {
            const isOn = topic === idea;
            return (
              <button
                key={idea}
                type="button"
                aria-pressed={isOn}
                onClick={() => setTopic(isOn ? '' : idea)}
                className={cn(
                  'inline-flex min-h-11 cursor-pointer items-center rounded-full border px-3.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
                  isOn ? 'border-brand-ink bg-accent' : 'hover:border-brand-ink/40 hover:bg-primary/5',
                )}
              >
                {idea}
              </button>
            );
          })}
        </div>
      </div>
      <Button type="submit" className="mt-6 h-11 px-4">
        {t('explain:talkStart')}
      </Button>
    </form>
  );
}
