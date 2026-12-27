/** "Could mine be right too?" The verdict of the checker is no part of this: whatever comes back is a note. */
import type { ModelPort } from '#app/lib/ai/model/port';
import type { AskStyle, GuardName } from '#app/lib/ai/tutor/ask-table';
import { packContext, type LearnerCard, type TutorAnchor, type TutorAnswer, type TutorModel } from '#app/lib/ai/tutor/contracts';
import { checkProse, firstFailure, MAX_WORDS, oneLine, starsToQuotes } from '#app/lib/ai/tutor/guards';
import { quotedToBraces } from '#app/lib/ai/tutor/marked-text';
import { changedWords } from '#app/lib/ai/tutor/moves/changed-words';
import { readOneSentence } from '#app/lib/ai/tutor/moves/corrections';
import type { Prompt } from '#app/lib/ai/tutor/moves/move';
import {
  askIfCorrect,
  askIfSame,
  differInOneEnding,
  inItsSentence,
  isFromTheAnswers,
  readIfSame,
  readSecondLook,
  secondLook,
  SECOND_LOOK_JSON,
  type SecondLook,
  type SecondLookInput,
  type TwoAnswers,
} from '#app/lib/ai/tutor/moves/second-look';
import type { Lang } from '#app/lib/lang';
import { askWhole, formatFor, markOf, rowFor, type MoveRequest } from './ask-model';
import { triesOf } from './partner';

const MOVE = 'second-look';

export interface LookAgainInput {
  port: ModelPort;
  model: TutorModel;
  card: LearnerCard;
  anchor: Extract<TutorAnchor, { kind: 'miss' }>;
  signal?: AbortSignal;
}

type Read = { state: 'read'; value: SecondLook } | Extract<TutorAnswer<never>, { state: 'refused' | 'problem' }>;

interface Reading extends SecondLookInput {
  cls: TutorModel['cls'];
  guards: AskStyle['guards'];
  ask: (prompt: Prompt, json?: MoveRequest['json']) => ReturnType<typeof askWhole>;
}

const UNREADABLE = { state: 'problem', problem: 'unreadable' } as const satisfies Read;
const refused = (failure: GuardName): Read => ({ state: 'refused', failure });

const inBraces = (text: string): string => '{' + text + '}';

const areEqual = ({ typed, right }: TwoAnswers): string => inBraces(typed) + ' = ' + inBraces(right);

async function inOneQuestion({ ask, cls, guards, ...input }: Reading): Promise<Read> {
  const answer = await ask(secondLook(input), SECOND_LOOK_JSON);
  if (!answer.ok) return { state: 'problem', problem: answer.problem };
  const read = readSecondLook(answer.text);
  if (read === null) return UNREADABLE;
  const { explainIn, facts, typed, right } = input;
  // The yes of this class can be trusted, and its reasons for it were false in 2 to 9 of 100.
  if (read.couldBeRight && cls === 'middle') {
    const answers = { typed: inItsSentence(typed, facts), right: inItsSentence(right, facts) };
    return { state: 'read', value: { couldBeRight: true, note: areEqual(answers) } };
  }
  const text = starsToQuotes(oneLine(read.note));
  const failure = checkProse({ move: MOVE, guards, text, explainIn, facts: [...facts, typed, right] });
  if (failure !== null) return refused(failure);
  return { state: 'read', value: { couldBeRight: read.couldBeRight, note: quotedToBraces(text) } };
}

/** "{der} → {dem}", or both sentences where more than two places differ. */
function sideBySide({ from, to, sign, lang }: { from: string; to: string; sign: '→' | '≠'; lang: Lang }): string {
  const changed = changedWords({ said: from, better: to, lang });
  const isShort = changed.length <= 2 && changed.every((pair) => pair.from !== '' && pair.to !== '');
  const pairs = isShort ? changed : [{ from, to }];
  return pairs.map((pair) => inBraces(pair.from) + ' ' + sign + ' ' + inBraces(pair.to)).join(', ');
}

/** Code writes the note out of the two sentences. A small model is good at yes and no, and bad at reasons. */
async function inTwoQuestions({ ask, guards, ...input }: Reading): Promise<Read> {
  const { lang, facts } = input;
  const typed = inItsSentence(input.typed, facts);
  const right = inItsSentence(input.right, facts);
  const first = await ask(askIfCorrect(input));
  if (!first.ok) return { state: 'problem', problem: first.problem };
  const better = readOneSentence(first.text);
  const said = { lang, isProse: false, maxWords: MAX_WORDS[MOVE], line: typed };
  // The same sentence once more is no fault that it found.
  if (better !== null && firstFailure(['same'], { ...said, text: better }) === null) {
    const text = oneLine(better.replaceAll(/[*_`{}|]/gu, ''));
    const failure = firstFailure(guards, { ...said, text });
    if (failure !== null) return refused(failure);
    if (!isFromTheAnswers(text, { typed, right })) return refused('unknown-form');
    return { state: 'read', value: { couldBeRight: false, note: sideBySide({ from: typed, to: text, sign: '→', lang }) } };
  }
  const second = await ask(askIfSame(input));
  if (!second.ok) return { state: 'problem', problem: second.problem };
  const isSame = readIfSame(second.text);
  if (isSame === null) return UNREADABLE;
  // Code called it a miss, and nothing but an ending is different.
  if (isSame && differInOneEnding({ typed, right })) return refused('against-verdict');
  const note = isSame ? areEqual({ typed, right }) : sideBySide({ from: typed, to: right, sign: '≠', lang });
  return { state: 'read', value: { couldBeRight: isSame, note } };
}

export async function lookAgain({ port, model, card, anchor, signal }: LookAgainInput): Promise<TutorAnswer<SecondLook>> {
  const { lang, typed, right } = anchor;
  const { explainIn, level } = card;
  const style = rowFor(MOVE, model);
  if (!style.offered) return { state: 'not-offered', cls: model.cls };
  const read = (await formatFor({ port, model }, style)) === 'json' ? inOneQuestion : inTwoQuestions;
  const input: SecondLookInput = { lang, explainIn, level, facts: packContext(card, style.contextTokens), typed, right };
  let failure: GuardName = 'empty';
  for (const temperature of triesOf(style)) {
    const ask: Reading['ask'] = (prompt, json) =>
      askWhole({ port, model, move: MOVE, style, langs: [lang, explainIn] }, { ...prompt, maxTokens: style.maxTokens, temperature, json, signal });
    const answer = await read({ ...input, cls: model.cls, guards: style.guards, ask });
    if (answer.state === 'problem') return answer;
    if (answer.state === 'read') return { state: 'ok', value: answer.value, mark: markOf({ model, move: MOVE, lang }) };
    failure = answer.failure;
  }
  return { state: 'refused', failure };
}
