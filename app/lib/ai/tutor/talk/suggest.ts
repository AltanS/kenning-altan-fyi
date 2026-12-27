/** Another way to say single sentences of a talk that is over: asks, checks each proposal, and shows only what passed. */
import type { TalkLine } from '#app/lib/ai/contracts';
import type { ModelPort } from '#app/lib/ai/model/port';
import type { AskStyle, GuardName } from '#app/lib/ai/tutor/ask-table';
import { MAX_SUGGESTIONS, type Suggestion, type TutorAnswer, type TutorLevel, type TutorModel } from '#app/lib/ai/tutor/contracts';
import { checkProse, firstFailure, MAX_WORDS, oneLine, starsToQuotes } from '#app/lib/ai/tutor/guards';
import { quotedToBraces } from '#app/lib/ai/tutor/marked-text';
import { changedWords } from '#app/lib/ai/tutor/moves/changed-words';
import {
  askAllSentences,
  askOneSentence,
  CORRECTIONS_JSON,
  readAllSentences,
  readOneSentence,
  sentencesToRead,
  type NumberedProposal,
  type Said,
} from '#app/lib/ai/tutor/moves/corrections';
import type { ExplainLang, Lang } from '#app/lib/lang';
import { askWhole, formatFor, markOf, rowFor, type AskMove } from './ask-model';
import { triesOf } from './partner';

export interface SuggestInput {
  port: ModelPort;
  model: TutorModel;
  lang: Lang;
  explainIn: ExplainLang;
  level: TutorLevel;
  lines: readonly TalkLine[];
  signal?: AbortSignal;
}

type Judged = { suggestion: Suggestion } | { failure: GuardName };

interface Reading extends Pick<SuggestInput, 'lang' | 'explainIn'> {
  style: AskStyle;
}

/** The note is on top. One that falls does not take the suggestion with it. */
function noteOf(why: string | null, { style, explainIn }: Reading): string | null {
  if (why === null) return null;
  const text = starsToQuotes(oneLine(why));
  const guards = style.guards.filter((guard) => guard !== 'no-such-line' && guard !== 'same' && guard !== 'too-far');
  const failure = checkProse({ move: 'corrections', guards, text, explainIn, facts: [] });
  return failure === null ? quotedToBraces(text) : null;
}

/** The sentence with everything that a model puts around it taken off. */
const bareLine = (text: string): string => oneLine(text.replaceAll(/[*_`]/gu, ''));

function judge({ said, better, why }: NumberedProposal, reading: Reading): Judged {
  const { style, lang } = reading;
  const text = bareLine(better);
  const failure = firstFailure(style.guards, { text, lang, isProse: false, maxWords: MAX_WORDS.corrections, line: said?.text ?? null });
  if (failure !== null) return { failure };
  if (said === null) return { failure: 'no-such-line' };
  const { line, sentence, text: own } = said;
  const changed = changedWords({ said: own, better: text, lang });
  return { suggestion: { id: line + '-' + sentence, line, said: own, better: text, note: noteOf(why, reading), changed } };
}

type Found = { state: 'read'; judged: Judged[] } | { state: 'problem'; problem: Extract<TutorAnswer<never>, { state: 'problem' }>['problem'] };

interface Asking extends SuggestInput {
  ask: AskMove;
  reading: Reading;
  sentences: readonly Said[];
}

/** One question for each sentence, until there are enough. A proposal that fell is asked for once more. */
async function askOneByOne({ ask, reading, sentences, signal, ...input }: Asking): Promise<Found> {
  const { style } = reading;
  const judged: Judged[] = [];
  for (const said of sentences) {
    if (judged.filter((one) => 'suggestion' in one).length === MAX_SUGGESTIONS) break;
    const prompt = askOneSentence(input, said);
    let last: Judged | null = null;
    for (const temperature of triesOf(style)) {
      const answer = await askWhole(ask, { ...prompt, maxTokens: style.maxTokens, temperature, signal });
      if (!answer.ok && answer.problem !== 'cut-off') return { state: 'problem', problem: answer.problem };
      // One sentence that the model runs on about does not cost the learner the others.
      last = { failure: 'too-long' };
      if (!answer.ok) continue;
      const better = readOneSentence(answer.text);
      last = better === null ? null : judge({ better, why: null, said }, reading);
      // Its own sentence once more is its way to say that there is nothing to add.
      if (last === null || 'suggestion' in last || last.failure === 'same') break;
    }
    if (last !== null) judged.push(last);
  }
  return { state: 'read', judged };
}

async function askAtOnce({ ask, reading, sentences, signal, ...input }: Asking): Promise<Found> {
  const { style } = reading;
  const { system, messages } = askAllSentences(input, sentences);
  const { maxTokens, temperature } = style;
  const answer = await askWhole(ask, { system, messages, maxTokens, temperature, json: CORRECTIONS_JSON, signal });
  if (!answer.ok) return { state: 'problem', problem: answer.problem };
  const proposals = readAllSentences(answer.text, sentences);
  if (proposals === null) return { state: 'problem', problem: 'unreadable' };
  return { state: 'read', judged: proposals.map((proposal) => judge(proposal, reading)) };
}

export async function suggest(input: SuggestInput): Promise<TutorAnswer<Suggestion[]>> {
  const { port, model, lang, explainIn, lines } = input;
  const style = rowFor('corrections', model);
  if (!style.offered) return { state: 'not-offered', cls: model.cls };
  const mark = markOf({ model, move: 'corrections', lang });
  const sentences = sentencesToRead(lines, { lang, historyTurns: style.historyTurns });
  if (sentences.length === 0) return { state: 'ok', value: [], mark };
  const asking: Asking = { ...input, sentences, reading: { style, lang, explainIn }, ask: { port, model, move: 'corrections', style, langs: [lang, explainIn] } };
  const found = (await formatFor({ port, model }, style)) === 'json' ? await askAtOnce(asking) : await askOneByOne(asking);
  if (found.state === 'problem') return found;

  const byId = new Map(found.judged.flatMap((one) => ('suggestion' in one ? [[one.suggestion.id, one.suggestion] as const] : [])));
  const value = [...byId.values()].toSorted((a, b) => a.line - b.line).slice(0, MAX_SUGGESTIONS);
  const [failure] = found.judged.flatMap((one) => ('failure' in one && one.failure !== 'same' ? [one.failure] : []));
  // "Nothing to add" would be false when the model had something and none of it may be shown.
  return value.length === 0 && failure !== undefined ? { state: 'refused', failure } : { state: 'ok', value, mark };
}
