/**
 * The guided talk on the model of this device, as the screens of today call it. The talk itself is
 * app/lib/ai/tutor/talk/guided.ts, and a screen that asks the tutor for its talk does not need this file.
 */
import type { LanguageModel } from '#app/lib/ai/contracts';
import { generateText, openModel, type FeatureDeps } from '#app/lib/ai/features/feature';
import { ModelError } from '#app/lib/ai/lm/errors';
import { ASK_TABLE } from '#app/lib/ai/tutor/ask-table';
import type { TalkTurn } from '#app/lib/ai/tutor/contracts';
import { createGuidedPartner } from '#app/lib/ai/tutor/talk/guided';
import type { AskLine, Partner } from '#app/lib/ai/tutor/talk/partner';
import type { TalkScene } from '#app/lib/ai/tutor/talk/scene';

export type { TalkTurn } from '#app/lib/ai/tutor/contracts';
export type { TalkScene } from '#app/lib/ai/tutor/talk/scene';

export type TalkReply = { state: 'ok'; turn: TalkTurn } | { state: 'stopped' } | { state: 'other-tab' };

export interface TalkSession {
  readonly unread: boolean;
  readonly opening: string;
  readonly maxTurns: number;
  /** Starts the model. */
  prepare(signal?: AbortSignal): Promise<'ready' | 'stopped' | 'other-tab'>;
  /** One line of the learner. After 'stopped' the same line can be sent again. */
  say(text: string, signal?: AbortSignal): Promise<TalkReply>;
  /** Ids of the goals whose phrase the learner has used. */
  usedGoals(): ReadonlySet<string>;
}

/** null: the scene keeps its written dialogue. */
export type OpenTalk = (scene: TalkScene) => Promise<TalkSession | null>;

function askOn(model: LanguageModel): AskLine {
  return async (request) => {
    const answer = await generateText(model, request);
    return answer.state === 'text' ? { ok: true, text: answer.text, finish: answer.finish === 'length' ? 'length' : 'stop' } : { ok: false, problem: answer.state };
  };
}

type PartnerFor = (input: { ask: AskLine; scene: TalkScene }) => Partner | null;

const guided: PartnerFor = (input) => createGuidedPartner({ ...input, style: ASK_TABLE['talk-scene'].small, lines: [] });

/** The bench hands in another partner, to measure another way of asking on the same scenes. */
export function createOpenTalk(deps: FeatureDeps, partnerFor: PartnerFor = guided): OpenTalk {
  return async (scene) => {
    const open = await openModel(deps, { move: 'talk-scene', lang: scene.lang });
    if (open === null) return null;
    const { model, unread } = open;
    const partner = partnerFor({ ask: askOn(model), scene });
    if (partner === null) return null;
    let isWarm = false;
    return {
      unread,
      opening: partner.opening,
      maxTurns: partner.maxTurns,
      usedGoals: () => partner.usedGoals(),
      async prepare(signal) {
        try {
          await model.load({ signal });
        } catch (error) {
          signal?.throwIfAborted();
          if (error instanceof ModelError) return error.reason === 'other-tab' ? 'other-tab' : 'stopped';
          throw error;
        }
        // Without the signal, because the screen ends that one with the first line. A failure shows at the next request.
        if (!isWarm) void partner.warmUp().catch(() => undefined);
        isWarm = true;
        return 'ready';
      },
      async say(text, signal) {
        const said = await partner.say(text, signal);
        if (said.state === 'ok') return said;
        return { state: said.problem === 'other-tab' ? 'other-tab' : 'stopped' };
      },
    };
  };
}
