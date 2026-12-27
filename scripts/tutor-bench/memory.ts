/**
 * What a browser takes while a model runs, on Linux: the resident memory of its processes, and what the graphics
 * driver holds. A chip inside the processor keeps the model in shared memory, which the driver counts as GTT.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DRM = '/sys/class/drm';
const PAGE_BYTES = 4096;

export interface Memory {
  /** Graphics memory in use on the whole machine, so only a difference says something. */
  graphics: number;
  /** Resident memory of the process and of all its children. Shared pages count once per process. */
  processes: number;
}

function graphicsUsed(): number {
  let sum = 0;
  for (const card of readdirSync(DRM).filter((name) => /^card\d+$/.test(name))) {
    for (const file of ['mem_info_gtt_used', 'mem_info_vram_used']) {
      const path = join(DRM, card, 'device', file);
      if (existsSync(path)) sum += Number(readFileSync(path, 'utf8'));
    }
  }
  return sum;
}

/** null: the process ended while we looked. */
function statOf(pid: string): { pid: string; parent: string; bytes: number } | null {
  try {
    const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
    // The name in brackets may hold spaces.
    const fields = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
    return { pid, parent: fields[1] ?? '', bytes: Number(fields[21]) * PAGE_BYTES };
  } catch {
    return null;
  }
}

function residentOf(root: number): number {
  const all = readdirSync('/proc')
    .filter((name) => /^\d+$/.test(name))
    .flatMap((pid) => statOf(pid) ?? []);
  const tree = new Set([String(root)]);
  for (let size = 0; size !== tree.size;) {
    size = tree.size;
    for (const process of all) if (tree.has(process.parent)) tree.add(process.pid);
  }
  return all.filter((process) => tree.has(process.pid)).reduce((sum, process) => sum + process.bytes, 0);
}

export const readMemory = (root: number): Memory => ({ graphics: graphicsUsed(), processes: residentOf(root) });

export const readGraphics = graphicsUsed;
