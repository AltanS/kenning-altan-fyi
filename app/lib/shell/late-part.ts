/**
 * Parts of a page that come after its first text.
 *
 * THE RULE. What a reader sees first loads first: the frame, the texts and the
 * box. An answer card, a menu behind a button, the toasts and the engines are
 * loaded when the first text is on the screen. On a slow phone their code alone
 * takes longer than everything a first visit shows.
 *
 * ALL OF THEM ARE LOADED THEN, NOT AT THEIR FIRST USE. A tab can stay open over a
 * deploy, and the files of its build are gone after that. A part that is loaded
 * already does not notice. It also makes the first tap as quick as the second.
 *
 * A PART THAT CANNOT BE LOADED TAKES NOTHING DOWN. The page stays as it is
 * without the part, and the update ribbon asks the reader to load it again.
 * Nothing reloads by itself here: somebody may be typing.
 */
import { useEffect, useSyncExternalStore, type ComponentType } from 'react';

import { reportError } from '#app/lib/report-error';
import { noticeMissingPart } from './missing-part';
import { endStart } from './start-attribute';

let announce = (): void => undefined;
const firstText = new Promise<void>((resolve) => {
  announce = resolve;
});

/** How long the browser may look for a free moment. A page that is busy for longer needs its parts all the same. */
const FREE_MOMENT_MS = 1000;
/** Safari has no `requestIdleCallback`. */
const NEXT_MOMENT_MS = 50;
/** A screen that never gets its data must not keep the menus and the engines away. */
const LONGEST_HOLD_MS = 3000;

let isFrameDrawn = false;
let holds = 0;

function announceInFreeMoment(): void {
  endStart();
  if (!('requestIdleCallback' in window)) {
    setTimeout(announce, NEXT_MOMENT_MS);
    return;
  }
  window.requestIdleCallback(announce, { timeout: FREE_MOMENT_MS });
}

/** The frame of the page is drawn, with its texts. What comes late starts in the next free moment, unless a screen holds it. */
export function announceFirstText(): void {
  isFrameDrawn = true;
  if (holds === 0) announceInFreeMoment();
  if (holds > 0) setTimeout(announce, LONGEST_HOLD_MS);
}

/** For a screen that is not drawn yet, because it reads the store first. The late parts would compete with that. */
export function useFirstTextHold(isHeld: boolean): void {
  // An effect of a screen runs before the one of the layout that announces.
  useEffect(() => {
    if (!isHeld) return;
    holds += 1;
    return () => {
      holds -= 1;
      if (isFrameDrawn && holds === 0) announceInFreeMoment();
    };
  }, [isHeld]);
}

/** Resolves when the first text is on the screen. Never on a server. */
export function afterFirstText(): Promise<void> {
  return firstText;
}

/**
 * Loads something once, after the first text. A failure is not kept, so the next
 * call tries again.
 */
export function loadLate<Value>(load: () => Promise<Value>): () => Promise<Value> {
  let loading: Promise<Value> | null = null;
  const start = async (): Promise<Value> => {
    await firstText;
    try {
      return await load();
    } catch (cause) {
      loading = null;
      noticeMissingPart();
      throw cause;
    }
  };
  return () => (loading ??= start());
}

export interface LatePart<Props> {
  /** null until the part is there. */
  read: () => ComponentType<Props> | null;
  subscribe: (onChange: () => void) => () => void;
  start: () => void;
}

/** One component in a file of its own. Create it once, outside of any component. */
export function latePart<Props>(load: () => Promise<ComponentType<Props>>): LatePart<Props> {
  let part: ComponentType<Props> | null = null;
  const listeners = new Set<() => void>();
  const loadOnce = loadLate(load);
  const settle = async (): Promise<void> => {
    try {
      part = await loadOnce();
      for (const listener of listeners) listener();
    } catch (cause) {
      reportError(cause, { operation: 'load-late-part' });
    }
  };
  return {
    read: () => part,
    subscribe: (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    start: () => {
      if (part === null) void settle();
    },
  };
}

/** The component, null until it is there. A server never has it, and neither has the render that hydrates. */
export function useLatePart<Props>(part: LatePart<Props>): ComponentType<Props> | null {
  useEffect(() => part.start(), [part]);
  return useSyncExternalStore(part.subscribe, part.read, () => null);
}
