/**
 * The decision about a shared course. It stays at the lower edge while the owner reads, because the course above it
 * is some screens long.
 */
import { useState, type ReactNode } from 'react';
import { Form } from 'react-router';

import { Button } from '#app/components/ui/button';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '#app/components/ui/sheet';
import { Textarea } from '#app/components/ui/textarea';
import { COURSE_LIMITS } from '#app/lib/shared-courses/contract';
import { DECISION_REASON_IDS, DECISION_REASONS, INTENT, MAY_OBJECT, WHAT_TO_LOOK_FOR, type ReasonIntent } from '#app/lib/shared-courses/decision';
import { cn } from '#app/lib/utils';
import type { CourseUnderReview } from '#app/models/course-review.server';
import { PANEL } from '../own-course/panel';

const MAIN = 'h-11 flex-[1_1_9rem] px-4 sm:min-w-36 sm:flex-none';

const SHEET_WORDS = {
  [INTENT.REFUSE]: { open: 'Refuse', send: 'Refuse and send the reason' },
  [INTENT.TAKE_DOWN]: { open: 'Take it down', send: 'Take down and send the reason' },
} as const satisfies Record<ReasonIntent, { open: string; send: string }>;

function Problem({ children }: { children: string }) {
  return (
    <p role="alert" className="my-2 text-sm text-destructive">
      {children}
    </p>
  );
}

interface DecisionProps {
  version: number;
  /** What the owner has just sent, or `null`. */
  sending: string | null;
}

/** The reason stands in a sheet of its own. The author reads the chosen sentence and the words after it. */
function ReasonSheet({ intent, version, sending, error }: DecisionProps & { intent: ReasonIntent; error: string | null }) {
  const [chosen, setChosen] = useState<string | null>(null);
  const words = SHEET_WORDS[intent];
  return (
    <Sheet>
      <SheetTrigger asChild>
        <Button type="button" variant="outline" disabled={sending !== null} className="h-11 px-4 max-sm:only:flex-1">
          {words.open}
        </Button>
      </SheetTrigger>
      <SheetContent side="right" className="w-full gap-0 overflow-y-auto sm:max-w-lg">
        <SheetHeader className="pr-12">
          <SheetTitle className="font-display text-xl">{words.open}</SheetTitle>
          <SheetDescription className="sr-only">Choose the reason that the author reads.</SheetDescription>
        </SheetHeader>
        <Form method="post" preventScrollReset className="px-4 pb-6">
          <input type="hidden" name="version" value={version} />
          <fieldset>
            <legend className="mb-2 text-sm font-semibold">The reason, for the author to read</legend>
            <div className={cn('divide-y overflow-hidden', PANEL)}>
              {DECISION_REASON_IDS.map((reason) => (
                <label key={reason} className="grid min-h-11 cursor-pointer grid-cols-[1.25rem_1fr] items-center gap-2.5 px-4 py-2.5 hover:bg-surface-subtle has-checked:bg-target-subtle">
                  <input
                    type="radio"
                    name="reason"
                    value={reason}
                    required
                    checked={chosen === reason}
                    onChange={() => setChosen(reason)}
                    className="size-4.5 accent-primary"
                  />
                  <span>{reason === 'other' ? 'Something else' : DECISION_REASONS[reason].replace(/\.$/u, '')}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <Textarea
            name="text"
            aria-label="More about the reason"
            maxLength={COURSE_LIMITS.reasonText}
            required={chosen === 'other'}
            className="mt-5"
          />
          <p className="mt-2 text-sm text-muted-foreground">{MAY_OBJECT}</p>
          {error !== null && <Problem>{error}</Problem>}
          <div className="mt-5 flex flex-wrap gap-2">
            <Button type="submit" name="intent" value={intent} pending={sending === intent} className={MAIN}>
              {words.send}
            </Button>
            <SheetClose asChild>
              <Button type="button" variant="outline" className="h-11 px-4">
                Back
              </Button>
            </SheetClose>
          </div>
        </Form>
      </SheetContent>
    </Sheet>
  );
}

function Bar({ children }: { children: ReactNode }) {
  return (
    <div className="sticky bottom-[calc(env(safe-area-inset-bottom)+3.5rem)] z-30 -mx-4 mt-6 border-t border-brand-ink bg-background px-4 py-3 md:bottom-0 md:-mx-6 md:px-6">
      <div className="mx-auto max-w-3xl">{children}</div>
    </div>
  );
}

export interface CourseVerdictProps {
  found: Pick<CourseUnderReview, 'version' | 'state'>;
  sending: string | null;
  /** Why the last decision changed nothing. */
  problem: { intent: string | null; error: string } | null;
}

export function CourseVerdict({ found: { version, state }, sending, problem }: CourseVerdictProps) {
  const errorOf = (intent: ReasonIntent) => (problem?.intent === intent ? problem.error : null);
  if (state === 'waiting') {
    return (
      <Bar>
        {problem !== null && <Problem>{problem.error}</Problem>}
        <p className="text-sm">{WHAT_TO_LOOK_FOR}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Form method="post" preventScrollReset className="flex flex-[1_1_9rem] sm:flex-none">
            <input type="hidden" name="version" value={version} />
            <Button type="submit" name="intent" value={INTENT.PUBLISH} pending={sending === INTENT.PUBLISH} className={MAIN}>
              Make it public
            </Button>
          </Form>
          <ReasonSheet intent={INTENT.REFUSE} version={version} sending={sending} error={errorOf(INTENT.REFUSE)} />
        </div>
      </Bar>
    );
  }
  if (state === 'public') {
    return (
      <Bar>
        {problem !== null && <Problem>{problem.error}</Problem>}
        <div className="flex flex-wrap gap-2">
          <ReasonSheet intent={INTENT.TAKE_DOWN} version={version} sending={sending} error={errorOf(INTENT.TAKE_DOWN)} />
        </div>
      </Bar>
    );
  }
  if (problem === null) return null;
  return (
    <Bar>
      <Problem>{problem.error}</Problem>
    </Bar>
  );
}
