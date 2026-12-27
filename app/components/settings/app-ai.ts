/**
 * The model layer of this page, for Settings. The start of the app gives it once, right where it makes the services
 * of the tutor. Until then the AI section has its heading and nothing else.
 */
import type { AiServices } from './ai-services';

let current: AiServices | null = null;

export const appAi = {
  give(services: AiServices): void {
    current = services;
  },
  read: (): AiServices | null => current,
};
