/** The models of the bench that sit behind the endpoint, each with its lowest thinking, and how the app asks one. */
import { rowOf, styleOf, type AskStyle, type TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { EndpointModel } from './endpoint';

export const CLOUD_MODELS: readonly EndpointModel[] = [
  { id: 'google/gemma-4-26b-a4b-it', thinking: 'off' },
  { id: 'google/gemma-4-31b-it', thinking: 'off' },
  { id: 'qwen/qwen3.8-27b', thinking: 'off' },
  { id: 'qwen/qwen3.5-9b', thinking: 'off' },
  { id: 'mistralai/ministral-8b-2512', thinking: 'none' },
  { id: 'mistralai/ministral-14b-2512', thinking: 'none' },
  { id: 'google/gemini-3.8-flash', thinking: 'low' },
  { id: 'mistralai/mistral-5-flash', thinking: 'low', hasOwnTemperature: true },
  { id: 'anthropic/claude-sonnet-5.6', thinking: 'low', hasOwnTemperature: true },
];

const CLOUD_IDS: ReadonlySet<string> = new Set(CLOUD_MODELS.map(({ id }) => id));

/** Every other model of the bench is a file on this machine. */
export const placeOf = (model: string): 'cloud' | 'device' => (CLOUD_IDS.has(model) ? 'cloud' : 'device');

export const familyOf = (model: string): string => rowOf(model, placeOf(model)).family;

export function styleOfModel(move: TutorMove, model: string): AskStyle {
  const { cls: _cls, family: _family, ...style } = styleOf(move, { model, place: placeOf(model) });
  return style;
}

/** The app speaks of a family, so the models of one family share its questions. */
export function shareOf(model: string): { at: number; of: number } {
  const family = CLOUD_MODELS.map(({ id }) => id).filter(
    (id) => placeOf(model) === 'cloud' && familyOf(id) === familyOf(model),
  );
  return family.length === 0 ? { at: 0, of: 1 } : { at: family.indexOf(model), of: family.length };
}
