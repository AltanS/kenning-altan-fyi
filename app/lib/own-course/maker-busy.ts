/**
 * Whether a model is at work right now. A reload would take the key in memory and the calls under way with it,
 * so the update ribbon asks here. No imports: every app page loads this, and none of them should load the maker.
 */
let isBusy = false;
const listeners = new Set<() => void>();

export const makerBusy = {
  set(next: boolean): void {
    if (next === isBusy) return;
    isBusy = next;
    for (const listener of listeners) listener();
  },
  subscribe(listener: () => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  },
  read: (): boolean => isBusy,
};
