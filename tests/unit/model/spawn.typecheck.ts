/** Never run. The type check proves that a real Worker fits the port that the client asks for. */
import type { DeviceEngineDeps } from '#app/lib/ai/lm/client';

export const browserSpawn: DeviceEngineDeps['spawn']['litert'] = () => new Worker('x');
