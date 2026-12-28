/** What the answer has to say: the word or the sentence in the language of the learner, in a quiet box above the answer. */
import type { ReactNode } from 'react';
import { Info, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { ShownGloss } from '../../learner/learner-setup';
import { languageName } from '../../text/language-name';
import { GuessMark } from '../../ui/guess-mark';
import { Pill } from '../../ui/pill';
import type { WordView } from '../task';
import { cueInSentence } from './cue-in-sentence';

export function PromptBlock({
  label,
  icon = Info,
  children,
}: {
  label: string;
  icon?: LucideIcon;
  children: ReactNode;
}) {
  return (
    <div className="mt-4 rounded-xl border bg-surface-subtle p-4">
      <Pill tone="neutral" icon={icon} className="border-border-strong bg-card">
        {label}
      </Pill>
      {children}
    </div>
  );
}

/** "Meaning (English)". */
export function useMeaningLabel(gloss: ShownGloss | null): string {
  const { t, i18n } = useTranslation('session');
  return gloss === null ? t('meaning') : t('meaningIn', { language: languageName(gloss.lang, i18n.language) });
}

/** A whole sentence to say in the learned language. */
export function SentencePrompt({ gloss }: { gloss: ShownGloss | null }) {
  const label = useMeaningLabel(gloss);
  if (gloss === null) return null;
  return (
    <PromptBlock label={label}>
      <p lang={gloss.lang} className="mt-2.5 text-xl leading-snug font-semibold tracking-tight wrap-anywhere">
        {gloss.text}
      </p>
    </PromptBlock>
  );
}

/** What the sentence with the blank says. The asked meaning is marked, so that a word with many meanings has one. */
function SentenceMeaning({ gloss, meaning }: { gloss: ShownGloss; meaning: ShownGloss | null }) {
  const parts =
    meaning === null || meaning.lang !== gloss.lang ?
      null
    : cueInSentence({ sentence: gloss.text, meaning: meaning.text });
  return (
    <p lang={gloss.lang} className="mt-1.5 text-base text-muted-foreground">
      {parts === null ?
        gloss.text
      : <>
          {parts.before}
          <b className="font-semibold text-foreground underline decoration-dotted decoration-2 underline-offset-4">
            {parts.cue}
          </b>
          {parts.after}
        </>
      }
    </p>
  );
}

export interface WordPromptProps {
  word: Pick<WordView, 'gloss' | 'hint' | 'isMachineGuess'>;
  /** The sentence the word is asked in, in the language of the learner. */
  sentence: ShownGloss | null;
  children?: ReactNode;
}

/** One word to write, large, and under it the sentence that it belongs to. */
export function WordPrompt({ word: { gloss, hint, isMachineGuess }, sentence, children }: WordPromptProps) {
  const label = useMeaningLabel(gloss);
  return (
    <PromptBlock label={label}>
      {gloss !== null && (
        <p lang={gloss.lang} className="mt-2 text-3xl leading-tight font-bold tracking-tight wrap-anywhere">
          {gloss.text}
        </p>
      )}
      {hint !== null && <p className="mt-0.5 text-sm text-muted-foreground">{hint}</p>}
      {isMachineGuess && (
        <p className="mt-1.5">
          <GuessMark />
        </p>
      )}
      {children}
      {sentence !== null && <SentenceMeaning gloss={sentence} meaning={gloss} />}
    </PromptBlock>
  );
}
