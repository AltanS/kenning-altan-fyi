import type { Both, ExplainLang, Lang } from '#app/lib/lang';
import { diffAnswer } from '#app/lib/tutor/feedback/diff';
import type { CheckResult, ErrorTag, Feedback, Unit } from '#app/lib/tutor/types';

export interface FeedbackInput {
  result: Extract<CheckResult, { kind: 'verdict' }>;
  typed: string;
  /** The language of the answer. */
  lang: Lang;
  explainIn: ExplainLang;
  tags: ReadonlyMap<string, ErrorTag>;
  /** The unit of a course item. null for an own word, which has no rule card. */
  unit: Unit | null;
  /** The `why` of the item. */
  why: Both | null;
}

/** The miss message, built from data: both forms, and one sentence why. No text is generated. */
export function buildFeedback({ result, typed, lang, explainIn, tags, unit, why }: FeedbackInput): Feedback {
  const { verdict, closest } = result;
  const answer = {
    given: typed.trim(),
    right: closest,
    diff: diffAnswer({ typed, right: closest, lang }),
    note: why?.[explainIn] ?? null,
  };
  const hasRule = unit !== null;
  if (verdict.kind === 'correct') return { ...answer, frame: verdict.slip === null ? 'right' : 'right-exact-form', say: null, linkToRule: false };
  if (verdict.kind === 'not-checked') return { ...answer, frame: 'not-checked', say: null, linkToRule: hasRule };
  const tag = verdict.errorTag === null ? undefined : tags.get(verdict.errorTag);
  return { ...answer, frame: 'different', say: tag?.say[explainIn] ?? unit?.rule.short[explainIn] ?? null, linkToRule: hasRule };
}
