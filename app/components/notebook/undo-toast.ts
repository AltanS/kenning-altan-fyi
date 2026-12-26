import { toast } from 'sonner';

import { reportError } from '#app/lib/report-error';
import type { Undo } from './saved-actions';

export interface NoticeText {
  done: string;
  undoLabel: string;
  failed: string;
}

/** Runs a write, then says what happened with a way back. A failed write says so and changes nothing. */
export async function runUndoable(work: () => Promise<Undo>, text: NoticeText): Promise<void> {
  try {
    const undo = await work();
    toast.success(text.done, {
      duration: 8000,
      action: { label: text.undoLabel, onClick: () => void runWrite(undo, text.failed) },
    });
  } catch (cause) {
    reportError(cause, { operation: 'notebook-write' });
    toast.error(text.failed);
  }
}

export async function runWrite(work: () => Promise<void | string>, failed: string): Promise<void> {
  try {
    await work();
  } catch (cause) {
    reportError(cause, { operation: 'notebook-write' });
    toast.error(failed);
  }
}
