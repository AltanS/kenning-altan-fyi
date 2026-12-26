import type { Route } from './+types/llm';
import { useState } from 'react';
import { Form, useNavigation } from 'react-router';
import { getFormProps, useForm } from '@conform-to/react';
import { parseWithZod } from '@conform-to/zod/v4';
import { Loader2 } from 'lucide-react';
import { z } from 'zod';

import { Button } from '#app/components/ui/button';
import { Input } from '#app/components/ui/input';
import { Label } from '#app/components/ui/label';
import { Link } from '#app/components/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '#app/components/ui/table';
import { getUser } from '#app/middleware/helpers';
import {
  PROVIDERS,
  PROVIDER_IDS,
  type ActiveModelSelection,
  type OptionSupport,
  type ProviderId,
} from '#app/lib/llm/catalog';
import { LlmCapabilityError, LlmNotConfiguredError, registry } from '#app/lib/llm/registry.server';
import { BUDGET_WARN_FRACTION, readBudget } from '#app/lib/abuse/budget.server';
import {
  readRejections,
  TRIGGER_LIMIT_PER_IP_PER_HOUR,
  TRIGGER_LIMIT_PER_SESSION_PER_HOUR,
} from '#app/lib/abuse/rate-limit.server';
import { getActiveModel, listActiveModelAudit, setActiveModel } from '#app/models/app-settings.server';
import { readCorpusStats } from '#app/models/corpus-stats.server';
import { listDownVotedExplanations } from '#app/models/explanation-votes.server';
import { listDownVotedTranslations } from '#app/models/translation-votes.server';
import { listFlaggedForReview } from '#app/models/votes.server';
import { REJECTION_REASONS, type RejectionReason } from '#app/lib/translation/rejection';
import type { DictionaryDb } from '#app/lib/dictionary/queries.server';
import { getRawDb } from '#drizzle/db';
import { headwords, translationRejectionSignals, translationRuns } from '#drizzle/schema';
import { desc, eq, sql } from 'drizzle-orm';

export const handle = {
  title: 'Language model',
};

// =============================================================================
// The active-model switch
// =============================================================================
// Superadmin only. The `_super` layout already runs `superadminMiddleware`, so
// this route neither re-checks the role nor exports a middleware of its own.
//
// THERE IS NO TEMPERATURE CONTROL, ON PURPOSE. Every catalog row marks
// temperature `unsupported`, because @sprqvntrs/llm 3.13.1 has no parameter to
// put one in. A slider here would set a value that never leaves the process,
// which is a lie told in a settings screen. When the client library grows the
// parameter, the catalog rows flip and a control can be added with the rest.
// =============================================================================

/** The model `<select>` value that means "I will type an identifier myself". */
const CUSTOM_MODEL_VALUE = '__custom__';

/** How many switches the history block shows. */
const AUDIT_LIMIT = 20;

/** How many flagged enrichments the review block shows. */
const FLAGGED_LIMIT = 20;

/**
 * How many down-voted rows each of the two blocks below the flagged one shows.
 *
 * CAPPED FOR THE SAME REASON THE FLAGGED LIST IS. Nothing automatic reads either
 * list (M194 decision 8), so they are pages a person scans, and an uncapped one
 * would grow into a report nobody opens. ONE constant for both, because the two
 * blocks sit on the same screen and a reader who scrolls past twenty words then
 * meets fifty answers has been given two different ideas of what "capped" means.
 */
const DOWN_VOTED_LIMIT = 20;

/**
 * How many rejected runs the block at the foot of this page shows.
 *
 * THE SAME FIGURE AS THE TWO VOTE BLOCKS, for the same reason: these are pages a
 * person scans, nothing automatic reads them, and one screenful of the newest
 * complaints is what the operator can act on. A separate constant rather than a
 * shared one, because "down-voted" and "rejected" are different signals and a
 * name that covered both would invite a third list to join whichever it fits
 * worse.
 */
const REJECTED_RUN_LIMIT = 20;

/**
 * One rejected run, as the block below renders it.
 *
 * NO READER APPEARS ON IT, AND NONE CAN. See the comment over
 * {@link listRejectedRuns}.
 */
interface RejectedRunView {
  runId: string;
  /** The word the run was about. */
  lemma: string;
  from: string;
  to: string;
  model: string;
  promptVersion: number;
  /** How many complaints the run collected. */
  rejections: number;
  /** The reason codes and their counts, in the order `REJECTION_REASONS` declares them. */
  reasons: string;
  /** When the run itself was made, which is what "newest first" orders by. */
  createdAt: Date;
}

/**
 * Every run readers rejected, newest run first.
 *
 * IT READS `translation_rejection_signals`, JOINED ONLY TO `translation_runs`
 * AND THE DICTIONARY. IT MUST NEVER READ `translation_rejections`.
 *   The fact table carries the account id, and this page is where a per-reader
 *   listing would be born: an operator screen is the one place somebody can
 *   plausibly argue for "and who rejected it". The signal table names no reader
 *   at all, and the counts here are counts of SIGNAL rows, which
 *   `recordRejection` writes one of per genuinely new fact row, so the number is
 *   the same number with the account column never entering a statement.
 *
 *   This is the rule `drizzle/schema/votes.ts` states for `explanation_votes`,
 *   and the `listDownVotedExplanations` block further down this page already
 *   obeys it: one join, onto the ledger, and nothing else. Do not add a voter or
 *   a rejecter column, a per-reader filter, or an export, to any of the three.
 *
 * GROUPED BY RUN AND BY REASON, AND FOLDED AFTERWARDS. One counted column per
 * code would have to name the four codes in SQL and would drift from
 * `REJECTION_REASONS` the day a fifth is added.
 *
 * THE ROW LIMIT IS THE RUN LIMIT TIMES THE NUMBER OF CODES, which is the most
 * rows the newest `REJECTED_RUN_LIMIT` runs can produce. Both ordering keys are
 * per RUN, so one run's rows are contiguous and every run the slice below keeps
 * is complete.
 *
 * @param db The database handle.
 * @param limit How many runs to return.
 */
async function listRejectedRuns(db: DictionaryDb, limit: number): Promise<RejectedRunView[]> {
  const rows = await db
    .select({
      runId: translationRuns.id,
      lemma: headwords.lemma,
      from: translationRuns.fromLanguageCode,
      to: translationRuns.toLanguageCode,
      model: translationRuns.model,
      promptVersion: translationRuns.promptVersion,
      createdAt: translationRuns.createdAt,
      reason: translationRejectionSignals.reason,
      signals: sql<number>`count(*)`.mapWith(Number),
    })
    .from(translationRejectionSignals)
    .innerJoin(translationRuns, eq(translationRuns.id, translationRejectionSignals.runId))
    .innerJoin(headwords, eq(headwords.id, translationRuns.headwordId))
    .groupBy(translationRuns.id, headwords.lemma, translationRejectionSignals.reason)
    .orderBy(desc(translationRuns.createdAt), translationRuns.id)
    .limit(limit * REJECTION_REASONS.length);

  const byRun = new Map<string, { view: RejectedRunView; counts: Map<RejectionReason, number> }>();
  for (const row of rows) {
    const reason = REJECTION_REASONS.find((candidate) => candidate === row.reason);
    if (reason === undefined) continue;

    const entry = byRun.get(row.runId) ?? {
      view: {
        runId: row.runId,
        lemma: row.lemma,
        from: row.from,
        to: row.to,
        model: row.model,
        promptVersion: row.promptVersion,
        rejections: 0,
        reasons: '',
        createdAt: row.createdAt,
      },
      counts: new Map<RejectionReason, number>(),
    };

    entry.counts.set(reason, row.signals);
    entry.view.rejections += row.signals;
    byRun.set(row.runId, entry);
  }

  // The breakdown is written onto the view rather than mapped into a copy: the
  // view was built here and belongs to nobody else yet.
  const views: RejectedRunView[] = [];
  for (const { view, counts } of byRun.values()) {
    if (views.length === limit) break;
    view.reasons = REJECTION_REASONS.filter((reason) => counts.has(reason))
      .map((reason) => `${reason} ${counts.get(reason) ?? 0}`)
      .join(', ');
    views.push(view);
  }
  return views;
}

/**
 * The switch form.
 *
 * `reasoningEffort` is optional rather than a union with the empty string:
 * Conform normalises an empty form value to `undefined` before the schema sees
 * it, so an `''` member would be unreachable. Absent therefore means "do not set
 * the option at all", which is the same thing the empty option in the select
 * says.
 */
const switchModelSchema = z
  .object({
    provider: z.enum(PROVIDER_IDS),
    model: z.string().min(1),
    customModel: z.string().optional(),
    reasoningEffort: z.enum(['none', 'low', 'medium', 'high']).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.model !== CUSTOM_MODEL_VALUE) return;
    if (value.customModel !== undefined && value.customModel.length > 0) return;
    ctx.addIssue({
      code: 'custom',
      path: ['customModel'],
      message: 'Enter a model identifier.',
    });
  });

export async function loader() {
  const active = await getActiveModel();
  const status = registry.describeConfiguration(active);
  const audit = await listActiveModelAudit(AUDIT_LIMIT);

  // The spend reads, the flagged queue and the corpus counts are independent of
  // each other and of the model reads above, so they are issued together.
  // Every one of them is a plain read: this page never grants, releases or
  // clears anything.
  const [budget, rejections, flagged, downVoted, downVotedExplanations, rejectedRuns, corpus] = await Promise.all([
    readBudget(),
    readRejections(),
    listFlaggedForReview(getRawDb(), FLAGGED_LIMIT),
    listDownVotedTranslations(getRawDb(), DOWN_VOTED_LIMIT),
    listDownVotedExplanations(getRawDb(), DOWN_VOTED_LIMIT),
    listRejectedRuns(getRawDb(), REJECTED_RUN_LIMIT),
    readCorpusStats(getRawDb()),
  ]);

  // The catalog crosses to the client so the two dependent selects can react to
  // a provider change without a round trip. It is plain data with no key values
  // in it, and `describeConfiguration` returns only a reason string, so nothing
  // secret rides along.
  // COMMITTED IS RESERVED PLUS SPENT, and that is the figure the cap is measured
  // against. `spent` alone would show headroom that a call in flight has already
  // claimed, which is exactly the arithmetic `reserve` refuses on.
  //
  // THE WARNING IS DECIDED HERE, NOT IN THE COMPONENT. `BUDGET_WARN_FRACTION`
  // lives in a `.server` module, and reading it from the rendered body would
  // pull that module, and the database handle under it, into the client bundle.
  // The threshold crosses the wire as a plain boolean and a plain percentage.
  const committedUsd = budget.reservedUsd + budget.spentUsd;
  const spend = {
    ...budget,
    committedUsd,
    usedPercent: (committedUsd / budget.capUsd) * 100,
    warnPercent: BUDGET_WARN_FRACTION * 100,
    isNearCap: committedUsd >= budget.capUsd * BUDGET_WARN_FRACTION,
  };

  return {
    active,
    status,
    audit,
    providers: PROVIDERS,
    spend,
    rejections,
    flagged,
    downVoted,
    downVotedExplanations,
    rejectedRuns,
    corpus,
    // The two trigger ceilings travel as data rather than being read from the
    // module in the component, because `rate-limit.server` must never reach the
    // client bundle. They are printed beside the refusal counts so the operator
    // can read the guard and its effect off one page instead of grepping for a
    // constant to find out what "17 refused" was measured against.
    triggerLimits: {
      perIpPerHour: TRIGGER_LIMIT_PER_IP_PER_HOUR,
      perSessionPerHour: TRIGGER_LIMIT_PER_SESSION_PER_HOUR,
    },
  };
}

export async function action({ request, context }: Route.ActionArgs) {
  const user = getUser(context);
  const formData = await request.formData();
  const submission = parseWithZod(formData, { schema: switchModelSchema });

  if (submission.status !== 'success') {
    return { result: submission.reply(), switchedTo: null };
  }

  const { provider, model, customModel, reasoningEffort } = submission.value;
  const resolvedModel = model === CUSTOM_MODEL_VALUE ? (customModel ?? '') : model;
  const candidate = {
    provider,
    model: resolvedModel,
    options: reasoningEffort === undefined ? {} : { reasoningEffort },
  } satisfies ActiveModelSelection;

  // WHY THE TWO ERRORS ARE TREATED DIFFERENTLY, which is the whole point of this
  // page. A capability error is the reason the check runs BEFORE the write: an
  // option the provider cannot express must be refused here, because accepting
  // it would mean the registry silently drops it at call time and the operator
  // never learns the setting did nothing.
  //
  // A missing key is not that. It says the environment is behind the decision,
  // not that the decision is wrong, and an operator must be able to select a
  // provider before its key is deployed. `configureActiveModel` checks
  // capabilities first and the key last, so catching `LlmNotConfiguredError` and
  // carrying on still gets the full capability verdict. The page then shows the
  // absent key as a warning on the next render.
  try {
    registry.configureActiveModel(candidate);
  } catch (cause) {
    if (cause instanceof LlmCapabilityError) {
      return {
        result: submission.reply({ formErrors: [`Switch refused because ${cause.message}.`] }),
        switchedTo: null,
      };
    }
    if (!(cause instanceof LlmNotConfiguredError)) throw cause;
  }

  // THE ACTOR IS A USER, and since M191 a user has a real address, so
  // `actorEmail` holds one again. It held a sign-in name while the account
  // model was an opaque handle with no mailbox behind it.
  await setActiveModel({
    next: candidate,
    actorUserId: String(user.id),
    actorEmail: user.email,
  });

  return { result: submission.reply(), switchedTo: candidate.model };
}

const CARD_CLASS = 'rounded-lg border bg-card p-4 shadow-sm';
const SECTION_LABEL_CLASS = 'text-[11px] font-semibold uppercase tracking-[0.11em] text-brand-ink';
const CONTROL_CLASS =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50';

/**
 * What to say under the reasoning-effort select, per level of end-to-end
 * support. A table rather than a chain of comparisons: no catalog row is
 * `unsupported` today, so comparing against it would be dead code the compiler
 * rejects, while the row below simply waits for the day a provider needs it.
 */
const REASONING_EFFORT_NOTE = {
  supported: null,
  none: 'honours only "none". A graded level would change nothing.',
  unsupported: 'cannot be sent this option on its transport.',
} satisfies Record<OptionSupport, string | null>;

/**
 * A money figure, at the scale the operator has to reason at.
 *
 * FOUR DECIMALS, NOT TWO. One enrichment costs a fraction of a cent, so a
 * two-decimal figure prints `$0.00` for a day that really did spend money and
 * the page would look broken until the cap was nearly gone.
 */
function usd(value: number): string {
  return `$${value.toFixed(4)}`;
}

/** One side of an audit row, as the history table prints it. */
function describeSelection(selection: ActiveModelSelection | null): string {
  if (selection === null) return '-';
  return `${selection.provider} / ${selection.model}`;
}

export default function SuperLlm({ loaderData, actionData }: Route.ComponentProps) {
  const { active, status, audit, providers, spend, rejections, flagged, corpus, triggerLimits } = loaderData;
  const { downVoted, downVotedExplanations, rejectedRuns } = loaderData;
  const navigation = useNavigation();
  const isSubmitting = navigation.state !== 'idle';

  const activeEntry = providers[active.provider];
  const activeIsCatalogued = activeEntry.models.some((entry) => entry.id === active.model);

  const [providerId, setProviderId] = useState<ProviderId>(active.provider);
  const [modelValue, setModelValue] = useState(activeIsCatalogued ? active.model : CUSTOM_MODEL_VALUE);
  const [customModel, setCustomModel] = useState(activeIsCatalogued ? '' : active.model);

  const selectedEntry = providers[providerId];
  const reasoningNote = REASONING_EFFORT_NOTE[selectedEntry.capabilities.reasoningEffort];

  const [form, fields] = useForm({
    lastResult: actionData?.result,
    onValidate({ formData }) {
      return parseWithZod(formData, { schema: switchModelSchema });
    },
    shouldValidate: 'onBlur',
  });

  /**
   * Moving to another provider retargets both dependent selects in the same
   * event, so the form can never post a model belonging to the provider the
   * operator just left.
   */
  function selectProvider(nextProviderId: ProviderId): void {
    const nextEntry = providers[nextProviderId];
    setProviderId(nextProviderId);
    setModelValue(nextEntry.models[0]?.id ?? CUSTOM_MODEL_VALUE);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Language model</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Configure the model and provider used to write dictionary explanations. Courses that wait for a decision are
          under{' '}
          <Link to="/super/courses" className="underline underline-offset-4">
            shared courses
          </Link>
          .
        </p>
      </div>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Current model</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex gap-2">
            <dt className="w-32 shrink-0 text-muted-foreground">Provider</dt>
            <dd className="font-medium">{activeEntry.label}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-32 shrink-0 text-muted-foreground">Model</dt>
            <dd className="font-mono">{active.model}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-32 shrink-0 text-muted-foreground">Reasoning effort</dt>
            <dd>{active.options.reasoningEffort ?? 'Provider default'}</dd>
          </div>
        </dl>

        {status.configured && <p className="mt-3 text-sm text-muted-foreground">API key is present.</p>}
        {!status.configured && (
          <div className="mt-3 space-y-1">
            <p className="text-sm font-medium text-destructive">
              {`The environment variable ${activeEntry.apiKeyEnvVar} is missing. Generations will fail.`}
            </p>
            <p className="text-sm text-muted-foreground">{status.reason}</p>
          </div>
        )}

        {activeEntry.note !== null && (
          <p className="mt-3 border-t pt-3 text-sm text-muted-foreground">{activeEntry.note}</p>
        )}
      </section>

      <section className={CARD_CLASS}>
        <Form method="post" {...getFormProps(form)} className="space-y-4">
          {form.errors && (
            <div className="rounded-md bg-destructive/10 p-3 text-sm text-destructive">
              {form.errors.map((error) => (
                <p key={error}>{error}</p>
              ))}
            </div>
          )}

          {actionData?.switchedTo !== undefined && actionData.switchedTo !== null && (
            <p className="rounded-md bg-primary/10 p-3 text-sm text-brand-ink">
              {`Active model updated to ${actionData.switchedTo}.`}
            </p>
          )}

          <div className="grid gap-2">
            <Label htmlFor={fields.provider.id}>Provider</Label>
            <select
              id={fields.provider.id}
              name={fields.provider.name}
              className={CONTROL_CLASS}
              value={providerId}
              onChange={(event) => {
                const next = z.enum(PROVIDER_IDS).safeParse(event.target.value);
                if (next.success) selectProvider(next.data);
              }}
            >
              {PROVIDER_IDS.map((id) => (
                <option key={id} value={id}>
                  {providers[id].label}
                </option>
              ))}
            </select>
            {fields.provider.errors && <p className="text-sm text-destructive">{fields.provider.errors}</p>}
          </div>

          <div className="grid gap-2">
            <Label htmlFor={fields.model.id}>Model</Label>
            <select
              id={fields.model.id}
              name={fields.model.name}
              className={CONTROL_CLASS}
              value={modelValue}
              onChange={(event) => setModelValue(event.target.value)}
            >
              {selectedEntry.models.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {entry.label}
                </option>
              ))}
              <option value={CUSTOM_MODEL_VALUE}>Other...</option>
            </select>
            {fields.model.errors && <p className="text-sm text-destructive">{fields.model.errors}</p>}
          </div>

          {modelValue === CUSTOM_MODEL_VALUE && (
            <div className="grid gap-2">
              <Label htmlFor={fields.customModel.id}>Model identifier</Label>
              <Input
                id={fields.customModel.id}
                name={fields.customModel.name}
                type="text"
                className="font-mono"
                value={customModel}
                onChange={(event) => setCustomModel(event.target.value)}
              />
              <p className="text-sm text-muted-foreground">Enter a model identifier if it is not in the list.</p>
              {fields.customModel.errors && <p className="text-sm text-destructive">{fields.customModel.errors}</p>}
            </div>
          )}

          <div className="grid gap-2">
            <Label htmlFor={fields.reasoningEffort.id}>Reasoning effort</Label>
            <select
              id={fields.reasoningEffort.id}
              name={fields.reasoningEffort.name}
              className={CONTROL_CLASS}
              defaultValue={active.options.reasoningEffort ?? ''}
            >
              <option value="">Provider default</option>
              <option value="none">none</option>
              <option value="low">low</option>
              <option value="medium">medium</option>
              <option value="high">high</option>
            </select>
            <p className="text-sm text-muted-foreground">
              The switch is refused if the selected provider cannot support this option.
            </p>
            {reasoningNote !== null && (
              <p className="text-sm text-muted-foreground">{`${selectedEntry.label} ${reasoningNote}`}</p>
            )}
            {fields.reasoningEffort.errors && (
              <p className="text-sm text-destructive">{fields.reasoningEffort.errors}</p>
            )}
          </div>

          <Button type="submit" disabled={isSubmitting}>
            {isSubmitting && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
            {isSubmitting ? 'Switching model' : 'Switch model'}
          </Button>
        </Form>
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Recent switches</h2>
        {audit.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No switches recorded.</p>}
        {audit.length > 0 && (
          <div className="mt-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>When</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {audit.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="tabular-nums">{new Date(entry.at).toLocaleString()}</TableCell>
                    <TableCell>{entry.actorEmail ?? entry.actorUserId ?? 'System process'}</TableCell>
                    <TableCell className="font-mono">{describeSelection(entry.before)}</TableCell>
                    <TableCell className="font-mono">{describeSelection(entry.after)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>{`Today's spend`}</h2>
        <dl className="mt-3 space-y-2 text-sm">
          <div className="flex gap-2">
            <dt className="w-40 shrink-0 text-muted-foreground">UTC day</dt>
            <dd className="tabular-nums">{spend.day}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-40 shrink-0 text-muted-foreground">Spent</dt>
            <dd className="tabular-nums">{usd(spend.spentUsd)}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-40 shrink-0 text-muted-foreground">Reserved</dt>
            <dd className="tabular-nums">{usd(spend.reservedUsd)}</dd>
          </div>
          {/* The one row that changes colour, because it is the one figure that
              decides whether enrichment still runs. `text-destructive` and no
              border accent, per the house design rules. */}
          <div className={`flex gap-2 ${spend.isNearCap ? 'text-destructive' : ''}`}>
            <dt className="w-40 shrink-0 text-muted-foreground">Committed of cap</dt>
            <dd className="tabular-nums font-medium">
              {`${usd(spend.committedUsd)} of ${usd(spend.capUsd)} (${spend.usedPercent.toFixed(1)}%)`}
            </dd>
          </div>
        </dl>

        {spend.isNearCap && (
          <p className="mt-3 text-sm font-medium text-destructive">
            {`Spend has passed ${spend.warnPercent.toFixed(0)}% of the daily cap. Enrichment stops at the cap and resumes at the next UTC midnight.`}
          </p>
        )}

        <h3 className="mt-5 text-sm font-medium">Refused today</h3>
        <dl className="mt-2 space-y-2 text-sm">
          <div className="flex gap-2">
            <dt className="w-40 shrink-0 text-muted-foreground">Rate limit</dt>
            <dd className="tabular-nums">{rejections.rateLimited}</dd>
          </div>
          <div className="flex gap-2">
            <dt className="w-40 shrink-0 text-muted-foreground">Budget cap</dt>
            <dd className="tabular-nums">{rejections.budget}</dd>
          </div>
        </dl>
        {/* The counts above are meaningless without the ceilings they were
            measured against, so both figures are printed rather than left in a
            constant somebody has to go and read. */}
        <p className="mt-3 text-sm text-muted-foreground">
          {`Triggers are limited to ${triggerLimits.perIpPerHour} per address per hour and ${triggerLimits.perSessionPerHour} per session per hour.`}
        </p>
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Corpus</h2>
        {/* NOT LICENCE-FILTERED. This is an operator view of what the database
            holds, not a reader view of what is served, see
            `app/models/corpus-stats.server.ts`. Generated and imported are
            always shown as two labelled numbers per cell, never summed into
            one total, so a cell never reads as a single count that means two
            different things. */}
        <h3 className="mt-1 text-sm font-medium">Translations by language pair</h3>
        {corpus.translationsByPair.length === 0 && (
          <p className="mt-2 text-sm text-muted-foreground">No translations yet.</p>
        )}
        {corpus.translationsByPair.length > 0 && (
          <div className="mt-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead>Generated</TableHead>
                  <TableHead>Imported</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {corpus.translationsByPair.map((row) => (
                  <TableRow key={`${row.from}-${row.to}`}>
                    <TableCell className="font-mono">{row.from}</TableCell>
                    <TableCell className="font-mono">{row.to}</TableCell>
                    <TableCell className="tabular-nums">{row.generated}</TableCell>
                    <TableCell className="tabular-nums">{row.imported}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        <h3 className="mt-5 text-sm font-medium">Senses by language</h3>
        {corpus.sensesByLanguage.length === 0 && <p className="mt-2 text-sm text-muted-foreground">No senses yet.</p>}
        {corpus.sensesByLanguage.length > 0 && (
          <div className="mt-2">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Language</TableHead>
                  <TableHead>Generated</TableHead>
                  <TableHead>Imported</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {corpus.sensesByLanguage.map((row) => (
                  <TableRow key={row.language}>
                    <TableCell className="font-mono">{row.language}</TableCell>
                    <TableCell className="tabular-nums">{row.generated}</TableCell>
                    <TableCell className="tabular-nums">{row.imported}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Flagged for review</h2>
        {/* WHY THESE ROWS CANNOT SIMPLY BE RE-RUN, which is the whole reason the
            queue exists. A row is flagged only when readers scored it badly AND
            it already carries the CURRENT model and the CURRENT prompt version.
            Identical input through an identical model under an identical prompt
            reproduces the same answer at full price, so an automatic retry would
            spend money to reproduce the complaint. The way out is a person: a
            better prompt, a different model, or a correction to the entry. Until
            one of those changes, the flag is the only useful record. */}
        <p className="mt-2 text-sm text-muted-foreground">
          These answers were voted down on the current model and prompt version, so re-running them would return the
          same text. Changing the prompt or the model is what clears them.
        </p>
        {flagged.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No flagged enrichments.</p>}
        {flagged.length > 0 && (
          <div className="mt-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Lemma</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Prompt</TableHead>
                  <TableHead>Up</TableHead>
                  <TableHead>Down</TableHead>
                  <TableHead>Created</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {flagged.map((row) => (
                  <TableRow key={row.enrichmentId}>
                    <TableCell>
                      <Link to={`/entry/${row.headwordId}`} className="underline underline-offset-2">
                        {row.lemma}
                      </Link>
                    </TableCell>
                    <TableCell className="font-mono">{row.model}</TableCell>
                    <TableCell className="tabular-nums">{row.promptVersion}</TableCell>
                    <TableCell className="tabular-nums">{row.up}</TableCell>
                    <TableCell className="tabular-nums">{row.down}</TableCell>
                    <TableCell className="tabular-nums">{new Date(row.createdAt).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Down-voted translations</h2>
        {/* WHAT THIS LIST IS FOR, AND WHAT IT DELIBERATELY IS NOT. A reader
            votes on one translated word, and the vote is recorded and nothing
            else: no translation is re-run, hidden or re-ordered because of its
            score. This page is therefore the only place the signal is readable
            at all, and it exists so that a decision about what to DO with these
            votes can be taken on real rows rather than guessed at in advance.
            A row appears on its first down-vote, with no minimum, because the
            cost of showing it early is one extra line and the cost of hiding it
            is a complaint nobody sees. The up count beside it is what separates
            a disputed word from a rejected one. */}
        <p className="mt-2 text-sm text-muted-foreground">
          Words readers marked wrong, most recently voted first. Nothing is re-run or hidden because of a score; these
          rows are the record of what readers think.
        </p>
        {downVoted.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No down-voted translations.</p>}
        {downVoted.length > 0 && (
          <div className="mt-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Word</TableHead>
                  <TableHead>Pair</TableHead>
                  <TableHead>Up</TableHead>
                  <TableHead>Down</TableHead>
                  <TableHead>Last vote</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {downVoted.map((row) => (
                  <TableRow key={row.translationId}>
                    <TableCell className="font-mono">{row.lemma}</TableCell>
                    <TableCell className="font-mono">
                      {row.fromLanguageCode} to {row.toLanguageCode}
                    </TableCell>
                    <TableCell className="tabular-nums">{row.up}</TableCell>
                    <TableCell className="tabular-nums">{row.down}</TableCell>
                    <TableCell className="tabular-nums">{new Date(row.lastVotedAt).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Down-voted explanations</h2>
        {/* WHAT THIS LIST SHOWS, AND WHAT IT DELIBERATELY CANNOT SHOW. A reader
            votes on one written answer, and the vote is recorded: no answer is
            re-run or hidden because of its score. This page is where the raw
            counts are readable.

            IT NAMES THE QUESTION AND NEVER THE PERSON. The query groups the
            account column away before anything is selected, and it joins the
            explanation ledger and nothing else. The authorship table and the
            profile table are out of reach on purpose, so triaging a bad answer
            here cannot also tell you who asked for it. Do not add a voter
            column, a per-reader filter or an export to this block. */}
        <p className="mt-2 text-sm text-muted-foreground">
          Answers readers marked inaccurate, most recently voted first. Nothing is re-run or hidden because of a score;
          these rows are the record of what readers think.
        </p>
        {downVotedExplanations.length === 0 && (
          <p className="mt-3 text-sm text-muted-foreground">No down-voted explanations.</p>
        )}
        {downVotedExplanations.length > 0 && (
          <div className="mt-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Question</TableHead>
                  <TableHead>Pair</TableHead>
                  <TableHead>Up</TableHead>
                  <TableHead>Down</TableHead>
                  <TableHead>Last vote</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {downVotedExplanations.map((row) => (
                  <TableRow key={row.explanationId}>
                    <TableCell>{row.question}</TableCell>
                    <TableCell className="font-mono">
                      {row.from} to {row.to}
                    </TableCell>
                    <TableCell className="tabular-nums">{row.up}</TableCell>
                    <TableCell className="tabular-nums">{row.down}</TableCell>
                    <TableCell className="tabular-nums">{new Date(row.lastVotedAt).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <section className={CARD_CLASS}>
        <h2 className={SECTION_LABEL_CLASS}>Rejected translation runs</h2>
        {/* WHAT THIS LIST IS FOR. A reader pressed "this answer is off" on one
            generated run and picked a reason code. The run's model and prompt
            version are beside the complaint, because those two are what an
            operator can actually change: a reason breakdown that clusters on one
            prompt version is the signal this block exists to make visible.

            IT NAMES THE WORD AND NEVER THE PERSON, AND THAT IS ENFORCED BY THE
            QUERY. The statement behind it reads `translation_rejection_signals`,
            which carries no account column at all, joined to the run and the
            dictionary. The table that knows WHO rejected is deliberately out of
            reach here; see the comment over `listRejectedRuns`. Do not add a
            rejecter column, a per-reader filter or an export to this block. */}
        <p className="mt-2 text-sm text-muted-foreground">
          Generated answers readers marked as off, newest run first. The counts are complaints, not people who can be
          named: the reason codes are stored apart from the accounts that gave them.
        </p>
        {rejectedRuns.length === 0 && <p className="mt-3 text-sm text-muted-foreground">No rejected runs.</p>}
        {rejectedRuns.length > 0 && (
          <div className="mt-3">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Word</TableHead>
                  <TableHead>Pair</TableHead>
                  <TableHead>Model</TableHead>
                  <TableHead>Prompt</TableHead>
                  <TableHead>Rejections</TableHead>
                  <TableHead>Reasons</TableHead>
                  <TableHead>Run</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rejectedRuns.map((row) => (
                  <TableRow key={row.runId}>
                    <TableCell className="font-mono">{row.lemma}</TableCell>
                    <TableCell className="font-mono">
                      {row.from} to {row.to}
                    </TableCell>
                    <TableCell className="font-mono">{row.model}</TableCell>
                    <TableCell className="tabular-nums">v{row.promptVersion}</TableCell>
                    <TableCell className="tabular-nums">{row.rejections}</TableCell>
                    <TableCell>{row.reasons}</TableCell>
                    <TableCell className="tabular-nums">{new Date(row.createdAt).toLocaleString()}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>
    </div>
  );
}
