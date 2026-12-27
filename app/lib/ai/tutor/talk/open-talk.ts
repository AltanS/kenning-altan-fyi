/**
 * The talk of the tutor and the second look, for the composition of the tutor (app/lib/ai/tutor/tutor.ts). Which
 * model leads and how it is asked comes from the ask table, so nothing here knows a provider.
 */
import type { TalkLine } from '#app/lib/ai/contracts';
import { isLocal, type ModelPort } from '#app/lib/ai/model/port';
import type { AskStyle } from '#app/lib/ai/tutor/ask-table';
import {
  packContext,
  type LearnerCard,
  type ReadLearnerCard,
  type Suggestion,
  type Tutor,
  type TutorAnchor,
  type TutorAnswer,
  type TutorModel,
  type TutorTalk,
} from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { askMove, markOf, rowFor } from './ask-model';
import { createGuidedPartner } from './guided';
import { lookAgain } from './look-again';
import type { AskLine, Partner } from './partner';
import { createFreePartner, createPlainScene } from './plain';
import type { TalkScene } from './scene';
import { suggest } from './suggest';

export interface TalkDeps {
  port: ModelPort;
  /** The model of the learner for the tutor. null: none is set. */
  model: () => Promise<TutorModel | null>;
  readCard: ReadLearnerCard;
  /** From the course pack. null: the pack has no such scene. */
  sceneOf: (scene: { lang: Lang; sceneId: string }) => Promise<TalkScene | null>;
  now?: () => number;
}

type TalkAnchor = Extract<TutorAnchor, { kind: 'scene' | 'free' }>;

interface PartnerInput {
  anchor: TalkAnchor;
  card: LearnerCard;
  style: AskStyle;
  ask: AskLine;
  lines: readonly TalkLine[];
}

/** The learner's own words. The topic stands in the prompt by itself, and misses are no matter for a friend. */
function ownWords(card: LearnerCard, style: AskStyle): string[] {
  return packContext({ ...card, lines: card.lines.filter(({ kind }) => kind === 'word') }, style.contextTokens);
}

async function partnerFor(deps: TalkDeps, { anchor, card, style, ask, lines }: PartnerInput): Promise<Partner | null> {
  const { level } = card;
  if (anchor.kind === 'free') {
    const topic = anchor.topic?.trim() || null;
    return createFreePartner({ ask, style, lines, lang: anchor.lang, level, topic, facts: ownWords(card, style) });
  }
  const scene = await deps.sceneOf(anchor);
  if (scene === null) return null;
  return style.way === 'guided' ? createGuidedPartner({ ask, scene, style, lines }) : createPlainScene({ ask, scene, style, lines, level });
}

export function createTalk(deps: TalkDeps): Pick<Tutor, 'openTalk' | 'secondLook'> {
  const { port, readCard } = deps;
  const now = deps.now ?? Date.now;

  const openTalk: Tutor['openTalk'] = async (anchor, goOn) => {
    const model = await deps.model();
    if (model === null) return null;
    const move = anchor.kind === 'scene' ? 'talk-scene' : 'talk-free';
    const { lang } = anchor;
    const style = rowFor(move, model);
    const card = await readCard(anchor, now());
    const ask: AskLine = (request) => askMove({ port, model, move, style }, request);
    const partner = await partnerFor(deps, { anchor, card, style, ask, lines: goOn?.lines ?? [] });
    if (partner === null) return null;
    // A model on this computer has to be loaded and to read the scene. Anywhere else the request would only cost.
    const isAskedFirst = isLocal(model.place) || (anchor.kind === 'free' && partner.lines().length === 1);
    let suggested: TutorAnswer<Suggestion[]> | null = null;

    const talk: TutorTalk = {
      mark: markOf({ model, move, lang }),
      get opening() {
        return partner.opening;
      },
      maxTurns: partner.maxTurns,
      prepare: async (signal) => (isAskedFirst ? partner.warmUp(signal) : 'ready'),
      say: (text, signal) => partner.say(text, signal),
      lines: () => partner.lines(),
      usedGoals: () => partner.usedGoals(),
      async corrections(signal) {
        const { explainIn, level } = card;
        suggested ??= await suggest({ port, model, lang, explainIn, level, lines: partner.lines(), signal });
        const answer = suggested;
        // Paid for once. After a problem or a stop the next tap asks again.
        if (answer.state !== 'ok') suggested = null;
        return answer;
      },
    };
    return talk;
  };

  const secondLook: Tutor['secondLook'] = async (anchor, signal) => {
    const model = await deps.model();
    if (model === null) return { state: 'no-model' };
    return lookAgain({ port, model, card: await readCard(anchor, now()), anchor, signal });
  };

  return { openTalk, secondLook };
}
