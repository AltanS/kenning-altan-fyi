import type { Lang } from '#app/lib/lang';
import { layerOf, listMeanings } from '#app/lib/page/learner-word';
import type { RunState } from '#app/lib/page/translate-run';

export interface SpokenAnswer {
  text: string;
  lang: Lang;
}

/**
 * What a screen reader says when the answer arrives: the answer, and not the whole card with its buttons.
 * null for a state that is not an answer.
 */
export function spokenAnswer(state: RunState): SpokenAnswer | null {
  if (state.step === 'sentence') {
    const { text, written } = state.answer;
    return { text: written?.map((line) => line.text).join(' ') ?? text, lang: state.request.to };
  }
  if (state.step !== 'word') return null;
  const meanings = listMeanings(state.answer).map((meaning) => meaning.gloss);
  const text =
    meanings.length > 0 ?
      meanings.join('; ')
    : (layerOf(state.answer, 'device')?.translations.join(', ') ?? layerOf(state.answer, 'guess')?.text ?? '');
  return { text, lang: state.request.to };
}
