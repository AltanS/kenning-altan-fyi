/** What every move builder takes and gives. A builder is pure: the facts come in, the prompt comes out. */
import type { ChatMessage } from '#app/lib/ai/contracts';
import type { AskStyle } from '#app/lib/ai/tutor/ask-table';
import type { TutorLevel } from '#app/lib/ai/tutor/contracts';
import type { ExplainLang, Lang } from '#app/lib/lang';

export const LANGUAGE_NAMES = { en: 'English', de: 'German', tr: 'Turkish', es: 'Spanish' } as const satisfies Record<Lang, string>;

export interface Prompt {
  system: string;
  messages: ChatMessage[];
}

export interface AskInput {
  style: AskStyle;
  lang: Lang;
  explainIn: ExplainLang;
  level: TutorLevel;
  /** The lines of the learner card that fit the budget. */
  facts: readonly string[];
  /** A rule of the course stands in the facts. */
  hasRule: boolean;
  /** Verified teacher's notes stand in the facts. */
  hasTeacherNote?: boolean;
  /** null: the standing question of the move. */
  question: string | null;
  /** Earlier questions and answers about the same thing, oldest first. */
  history: readonly ChatMessage[];
}

/** Text that the learner, a course or the notebook wrote stands between tags, so it cannot close its own tag. */
export function tagged(tag: string, lines: readonly string[]): string {
  const inner = lines.map((line) => line.replaceAll('<', '‹').replaceAll('>', '›'));
  return ['<' + tag + '>', ...inner, '</' + tag + '>'].join('\n');
}

/** A model of the size 'small' loses the end of a long list of rules, so it gets the short one. */
export const isShort = (style: AskStyle): boolean => style.maxTokens <= 160;
