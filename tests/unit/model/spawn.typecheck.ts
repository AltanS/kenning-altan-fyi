/** Never run. The type check proves that a real Worker fits the port that the client asks for. */
import type { LanguageModelDeps } from '#app/lib/ai/lm/client';

export const browserSpawn: LanguageModelDeps['spawn'] = () => new Worker('x');
