import type { Lang } from '#app/lib/lang';

export interface SentenceNotesSlotProps {
  sentence: string;
  lang: Lang;
  translation: string;
  translationLang: Lang;
  /** The page entry the sentence belongs to, so a kept note can point back to it. */
  entryId: string;
}

/** "Explain this sentence": matched parts and new examples. Renders nothing until the AI hand fills it. */
export function SentenceNotesSlot(_props: SentenceNotesSlotProps): null {
  return null;
}
