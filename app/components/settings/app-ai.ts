/**
 * What Settings works with, for the whole page. The start of the app gives it (app/components/model/start-ai.ts), after
 * the first text. Until then the AI section has its heading and nothing else.
 */
import type { AiServices } from './ai-services';

let current: AiServices | null = null;
const listeners = new Set<() => void>();

export const appAi = {
  give(services: AiServices): void {
    current = services;
    for (const listener of listeners) listener();
  },
  read: (): AiServices | null => current,
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
};
