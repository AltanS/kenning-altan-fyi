/** The select of the learned language. `learning-lang-switcher.tsx` loads it after the first text. */
import { useEffect, useRef } from 'react';

import { LangFace, NoLangFace, SWITCHER_BOX } from '#app/components/learning-lang-face';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '#app/components/ui/select';
import { isLang, type Lang } from '#app/lib/lang';

export interface LearningLangSelectProps {
  lang: Lang | null;
  /** False while the store has not answered. */
  isKnown: boolean;
  choices: readonly Lang[];
  labelId: string;
  /** Somebody tapped the place of the select before it was there. */
  defaultOpen: boolean;
  /** The keyboard stood on that place. */
  takesFocus: boolean;
  onChoose: (lang: Lang) => void;
}

export function LearningLangSelect({
  lang,
  isKnown,
  choices,
  labelId,
  defaultOpen,
  takesFocus,
  onChoose,
}: LearningLangSelectProps) {
  const trigger = useRef<HTMLButtonElement>(null);
  // An open list takes the focus by itself.
  const isFocusOwed = useRef(takesFocus && !defaultOpen);
  useEffect(() => {
    if (!isFocusOwed.current) return;
    isFocusOwed.current = false;
    trigger.current?.focus();
  }, []);
  return (
    <Select
      defaultOpen={defaultOpen}
      value={lang ?? ''}
      onValueChange={(value) => {
        if (isLang(value)) onChoose(value);
      }}
    >
      <SelectTrigger ref={trigger} aria-labelledby={labelId} className={SWITCHER_BOX}>
        <SelectValue placeholder={<NoLangFace isKnown={isKnown} />}>
          {lang !== null && <LangFace lang={lang} />}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="start" className="rounded-xl">
        {choices.map((choice) => (
          <SelectItem key={choice} value={choice} className="min-h-9 rounded-lg pointer-coarse:min-h-11">
            <LangFace lang={choice} />
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
