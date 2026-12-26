/**
 * "Go on" right after "Stop": the maker starts when the calls from before have ended, and says nothing until then.
 * The page remembers that it asked.
 */
import type { MakerCommand, RunView } from './worker/protocol';

type Stopped = Pick<RunView, 'status' | 'problem'> | null;

/** Whether a command has to wait for calls that are still running. */
export function startsWaiting(command: Pick<MakerCommand, 'type'>, run: Stopped): boolean {
  return command.type === 'go' && run?.status === 'stopped' && run.problem === 'stopped';
}

/** The calls that end still report a stopped run. Anything else says that the wait is over. */
export function isStillWaiting(isWaiting: boolean, run: Stopped): boolean {
  return isWaiting && run?.status === 'stopped';
}
