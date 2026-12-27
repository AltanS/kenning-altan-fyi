/** "Explain this sentence": the model matches the parts of a sentence with the parts of its translation. */
import type { SentenceNote } from '#app/lib/ai/contracts';
import { hasMisleadingPart } from '#app/lib/ai/features/explain-sentence/check-parts';
import { generateText, openModel, type FeatureAnswer, type FeatureDeps } from '#app/lib/ai/features/feature';
import { matchedParts } from '#app/lib/ai/lm/guards';
import { PART_EXAMPLES, partsMessages, partsSystem } from '#app/lib/ai/tutor/moves/sentence-parts';
import { pairKey, type Lang } from '#app/lib/lang';

export interface PartsRequest {
  sentence: string;
  lang: Lang;
  translation: string;
  translationLang: Lang;
  signal?: AbortSignal;
}

export interface ExplainSentence {
  /** null: no control on the screen (closed gate, no model, a pair without a prompt). */
  open(pair: { lang: Lang; translationLang: Lang }): Promise<{ unread: boolean } | null>;
  parts(request: PartsRequest): Promise<FeatureAnswer<SentenceNote[]>>;
}

const MAX_TOKENS = 110;
const MAX_SENTENCE = 200;

/** The token limit cuts the last line in the middle, and half a part must not be judged as a whole one. */
const withoutCutLine = (answer: string) => answer.split('\n').slice(0, -1).join('\n');

function noteOf(line: string): SentenceNote {
  const [words, text] = line.split(' = ');
  return { kind: 'part', words: [words], text };
}

export function createExplainSentence(deps: FeatureDeps): ExplainSentence {
  const openFor = (lang: Lang, translationLang: Lang) =>
    openModel(deps, { feature: 'explain-sentence', target: lang, source: translationLang });

  return {
    async open({ lang, translationLang }) {
      if (!PART_EXAMPLES.has(pairKey(lang, translationLang))) return null;
      const opened = await openFor(lang, translationLang);
      return opened === null ? null : { unread: opened.unread };
    },
    async parts(request) {
      const { sentence, lang, translation, translationLang, signal } = request;
      const example = PART_EXAMPLES.get(pairKey(lang, translationLang));
      if (example === undefined) return { state: 'absent' };
      const opened = await openFor(lang, translationLang);
      if (opened === null) return { state: 'absent' };
      if (sentence.length > MAX_SENTENCE) return { state: 'refused', failure: 'too-long' };
      signal?.throwIfAborted();
      const generated = await generateText(opened.model, {
        system: partsSystem(request),
        messages: partsMessages(example, request),
        maxTokens: MAX_TOKENS,
        temperature: 0,
        signal,
      });
      if (generated.state !== 'text') return { state: generated.state };
      const answer = generated.finish === 'length' ? withoutCutLine(generated.text) : generated.text;
      const checked = matchedParts({ answer, sentence, translation });
      if (!checked.ok) return { state: 'refused', failure: checked.failure };
      if (hasMisleadingPart({ lines: checked.text, sentence, translation, lang, translationLang })) {
        return { state: 'refused', failure: 'not-in-sentence' };
      }
      return {
        state: 'ok',
        value: checked.text.split('\n').map(noteOf),
        modelId: opened.model.modelId,
        unread: opened.unread,
      };
    },
  };
}
