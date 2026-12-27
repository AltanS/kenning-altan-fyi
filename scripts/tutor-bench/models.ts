/** The models of the bench that sit behind the endpoint, each with its lowest thinking. */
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
