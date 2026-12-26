/** The scene cards and the recorded talks of the fixture, and the replay of a talk through the pure parts. */
import { readFileSync } from 'node:fs';
import { checkReply, type CheckedLine } from '#app/lib/ai/features/talk/check-line';
import type { Moment } from '#app/lib/ai/features/talk/facts';
import { kindOf } from '#app/lib/ai/features/talk/question';
import { EMPTY_STATE, hear, speak, type TalkCard, type TalkState } from '#app/lib/ai/features/talk/state';
import { LANGS } from '#app/lib/lang';
import { z } from 'zod';

const answerSchema = z.strictObject({
  id: z.string(),
  phrases: z.array(z.string()),
  note: z.string(),
  say: z.string().optional(),
  price: z.string().optional(),
  per: z.array(z.enum(['night', 'person'])).optional(),
});

const matterSchema = z.strictObject({
  id: z.string(),
  answers: z.array(answerSchema),
  asks: z.array(z.string()),
  many: z.literal(true).optional(),
  after: z.array(z.string()).optional(),
});

const cardSchema = z.strictObject({
  lang: z.enum(LANGS),
  address: z.enum(['du', 'Sie', 'tú', 'usted', 'sen', 'siz', 'you']),
  role: z.string(),
  facts: z.array(z.string()),
  knows: z.array(z.string()).optional(),
  lines: z.array(z.string()),
  unknown: z.string(),
  matters: z.array(matterSchema),
  total: z.string().optional(),
  totalOf: z.array(z.string()).optional(),
  opening: z.string(),
  close: z.string(),
  maxTurns: z.number(),
});

const talkSchema = z.strictObject({
  id: z.string(),
  card: z.string(),
  turns: z.array(z.strictObject({ learner: z.string(), partner: z.string() })),
});

const fixtureSchema = z.strictObject({ cards: z.record(z.string(), cardSchema), talks: z.array(talkSchema) });

const fixture = fixtureSchema.parse(JSON.parse(readFileSync(new URL('./talk.fixture.json', import.meta.url), 'utf8')));

export type FixtureCard = z.infer<typeof cardSchema>;
export type RecordedTalk = z.infer<typeof talkSchema>;

export const talks: readonly RecordedTalk[] = fixture.talks;

export function cardOf(name: string): FixtureCard & TalkCard {
  const card = fixture.cards[name];
  if (card === undefined) throw new Error(`no card ${name} in the fixture`);
  return card;
}

/** The talk as it stands after the opening and then these lines of the learner. */
export function heard(card: TalkCard, ...learnerTexts: string[]): TalkState {
  return learnerTexts.reduce((state, text) => hear(card, state, text).state, speak(card, EMPTY_STATE, card.opening));
}

/** The moment after a line of the learner, as the session hands it to the guard and the written replies. */
export function momentOf(card: TalkCard, learner: string, before = heard(card)): Moment {
  return { card, learner, kind: kindOf(learner, card.lang), ...hear(card, before, learner) };
}

/** The guard on a line of the model, right after these words of the learner. */
export function guard(card: TalkCard, learner: string, line: string, state = heard(card)): CheckedLine {
  return checkReply(line, momentOf(card, learner, state));
}

export interface ReplayedTurn {
  talk: string;
  card: TalkCard;
  turn: number;
  learner: string;
  recorded: string;
  result: CheckedLine;
}

/** Each recorded line goes through the guard, and the talk goes on with the line as it was recorded. */
export function replay({ id, card: name, turns }: RecordedTalk): ReplayedTurn[] {
  const card = cardOf(name);
  let state = speak(card, EMPTY_STATE, card.opening);
  return turns.map(({ learner, partner }, turn) => {
    const moment = momentOf(card, learner, state);
    const result = checkReply(partner, moment);
    state = speak(card, moment.state, partner);
    return { talk: id, card, turn, learner, recorded: partner, result };
  });
}
