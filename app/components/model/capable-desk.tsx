/**
 * Capable-model Translate desk actions: verify a shown translation ("Check with AI") and expand a word or phrase
 * ("Explore word" / "Explore phrases") with related collocations, examples, stack saves, and mini-course links.
 */
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Compass,
  Plus,
  ShieldCheck,
  Sparkles,
  type LucideIcon,
} from 'lucide-react';
import { useCallback, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';

import { Link } from '#app/components/link';
import { CopyButton, ListenButton } from '#app/components/page/icon-button';
import { PILL, pillClasses } from '#app/components/page/status-pill';
import { shownProblem } from '#app/components/practice/talk/talk-problem';
import { Button } from '#app/components/ui/button';
import type { AiProblem } from '#app/lib/ai/model/port';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import type {
  CheckTranslationResult,
  CheckVerdict,
  ExploreEntryResult,
  ExploreRelatedKind,
  ModelMark,
  ShownTranslation,
  TutorAnchor,
  TutorModel,
} from '#app/lib/ai/tutor/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { ExplainLang, Lang } from '#app/lib/lang';
import { newCourseAddress } from '#app/lib/own-course/addresses';
import { reportError } from '#app/lib/report-error';
import { writeFragment } from '#app/lib/shell/contract';
import { learnerItemId, type LearnerItem, type Stored } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';
import { addWordToStack } from './add-to-stack';
import { AskNotice, AskProblem } from './ask-problem';
import { useAbortable } from './hooks';
import { KeptLinks, StillWriting } from './model-answer';
import { ModelLine, PlaceLine, whoOf, type ModelWho } from './model-line';
import { QuietButton } from './quiet-button';
import { useTutorServices } from './tutor-services';
import { useCapableModel } from './use-capable-model';

const MAX_STACKABLE_LENGTH = 60;
const EMPTY_ITEMS: Stored<LearnerItem>[] = [];

const VERDICT_META = {
  good: {
    labelKey: 'tutor:desk.verdictGood',
    icon: CheckCircle2,
    className: pillClasses('ready'),
  },
  partly: {
    labelKey: 'tutor:desk.verdictPartly',
    icon: AlertTriangle,
    className: cn(PILL, 'border-dashed border-warning/50 bg-primary/10 text-warning'),
  },
  better: {
    labelKey: 'tutor:desk.verdictBetter',
    icon: Sparkles,
    className: pillClasses('target'),
  },
} as const satisfies Record<CheckVerdict, { labelKey: string; icon: LucideIcon; className: string }>;

const RELATED_KIND_KEYS = {
  collocation: 'tutor:desk.kindCollocation',
  compound: 'tutor:desk.kindCompound',
  synonym: 'tutor:desk.kindSynonym',
  verb: 'tutor:desk.kindVerb',
  related: 'tutor:desk.kindRelated',
} as const satisfies Record<ExploreRelatedKind, string>;

export interface AddStackRequest {
  lemma: string;
  gloss: string;
  context?: string | null;
  contextGloss?: string | null;
}

type CheckState =
  | { kind: 'idle' }
  | { kind: 'loading'; who: ModelWho }
  | { kind: 'ok'; value: CheckTranslationResult; mark: ModelMark }
  | { kind: 'refused' }
  | { kind: 'problem'; problem: AiProblem; who: ModelWho };

type ExploreState =
  | { kind: 'idle' }
  | { kind: 'loading'; who: ModelWho }
  | { kind: 'ok'; value: ExploreEntryResult; mark: ModelMark }
  | { kind: 'refused' }
  | { kind: 'problem'; problem: AiProblem; who: ModelWho };

function formatCheckNote(value: CheckTranslationResult, verdictLabel: string): string {
  const lines: string[] = [`${verdictLabel}: ${value.best}`, value.note];
  for (const alternative of value.alternatives) {
    lines.push(`${alternative.text}: ${alternative.nuance}`);
  }
  if (value.example !== null) {
    lines.push(`${value.example.target} (${value.example.gloss})`);
  }
  return lines.join('\n');
}

function formatExploreNote(value: ExploreEntryResult): string {
  const lines: string[] = [value.headword, value.summary];
  for (const item of value.related) {
    const detail = item.note !== null ? ` (${item.note})` : '';
    lines.push(`${item.term}: ${item.gloss}${detail}`);
  }
  for (const example of value.examples) {
    lines.push(`${example.target} (${example.gloss})`);
  }
  if (value.watchOut !== null) {
    lines.push(value.watchOut);
  }
  return lines.join('\n');
}

interface StackActionButtonProps {
  term: string;
  isInStack: boolean;
  isPending: boolean;
  onAdd: () => void;
}

function StackActionButton({ term, isInStack, isPending, onAdd }: StackActionButtonProps) {
  const { t } = useTranslation('tutor');
  if (isInStack) {
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled
        className="h-9 rounded-lg border-success-border bg-success-subtle px-2.5 text-xs font-medium text-success disabled:opacity-100"
      >
        <Check className="size-3.5 shrink-0" aria-hidden="true" />
        {t('tutor:desk.inStack')}
      </Button>
    );
  }
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      pending={isPending}
      aria-label={t('tutor:desk.addWordToStack', { word: term })}
      className="h-9 rounded-lg border-border bg-card px-2.5 text-xs font-medium shadow-xs hover:border-brand-ink/40 hover:bg-primary/5"
      onClick={onAdd}
    >
      {!isPending && <Plus className="size-3.5 shrink-0" aria-hidden="true" />}
      {t('tutor:desk.addToStack')}
    </Button>
  );
}

export interface CheckResultViewProps {
  source: string;
  from: Lang;
  to: Lang;
  studied: Lang;
  value: CheckTranslationResult;
  mark: ModelMark;
  info: InfoLine;
  stackIds: ReadonlySet<string>;
  pendingTerm: string | null;
  keptNoteId: string | null;
  isKeeping: boolean;
  onAddToStack: (request: AddStackRequest) => void;
  onKeep: () => void;
  onAgain: () => void;
  onClose: () => void;
}

/** Structured translation check card with verdict pill, best translation, alternatives, example, and actions. */
export function CheckResultView({
  source,
  from,
  to,
  studied,
  value,
  mark,
  info,
  stackIds,
  pendingTerm,
  keptNoteId,
  isKeeping,
  onAddToStack,
  onKeep,
  onAgain,
  onClose,
}: CheckResultViewProps) {
  const { t } = useTranslation('tutor');
  const verdict = VERDICT_META[value.verdict];
  const VerdictIcon = verdict.icon;
  const canStackBest = to === studied && value.best.length <= MAX_STACKABLE_LENGTH;
  const bestId = learnerItemId({ lang: studied, lemma: value.best.trim(), glossLang: from });

  return (
    <section
      aria-label={t('tutor:desk.checkAction')}
      className="rounded-xl border border-border bg-background/70 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={verdict.className}>
          <VerdictIcon className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{t(verdict.labelKey)}</span>
        </span>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <p lang={to} className="min-w-0 flex-1 text-lg font-semibold wrap-anywhere text-foreground">
          {value.best}
        </p>
        <div className="-mr-2 flex shrink-0 flex-wrap items-center gap-1">
          <ListenButton text={value.best} lang={to} />
          <CopyButton text={value.best} />
          {canStackBest && (
            <div className="mr-2">
              <StackActionButton
                term={value.best}
                isInStack={stackIds.has(bestId)}
                isPending={pendingTerm === bestId}
                onAdd={() =>
                  onAddToStack({
                    lemma: value.best,
                    gloss: source,
                    context: value.example?.target ?? null,
                    contextGloss: value.example?.gloss ?? null,
                  })
                }
              />
            </div>
          )}
        </div>
      </div>

      <p className="mt-2.5 max-w-[65ch] text-sm leading-relaxed wrap-anywhere text-foreground">{value.note}</p>

      {value.alternatives.length > 0 && (
        <div className="mt-4">
          <h4 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
            {t('tutor:desk.alternativesHeading')}
          </h4>
          <ul className="mt-2 grid gap-2">
            {value.alternatives.map((alternative) => {
              const altId = learnerItemId({ lang: studied, lemma: alternative.text.trim(), glossLang: from });
              return (
                <li
                  key={`${alternative.text}:${alternative.nuance}`}
                  className="rounded-lg border border-border bg-card p-3 shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span lang={to} className="min-w-0 flex-1 text-sm font-medium wrap-anywhere text-foreground">
                      {alternative.text}
                    </span>
                    <div className="-mr-2 flex shrink-0 items-center gap-1">
                      <CopyButton text={alternative.text} />
                      {to === studied && (
                        <div className="mr-2">
                          <StackActionButton
                            term={alternative.text}
                            isInStack={stackIds.has(altId)}
                            isPending={pendingTerm === altId}
                            onAdd={() => onAddToStack({ lemma: alternative.text, gloss: source })}
                          />
                        </div>
                      )}
                    </div>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                    {alternative.nuance}
                  </p>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      {value.example !== null && (
        <div className="mt-4 rounded-lg border border-border bg-card p-3 shadow-xs">
          <p className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
            {t('tutor:desk.exampleHeading')}
          </p>
          <div className="mt-1 flex items-start justify-between gap-2">
            <p lang={to} className="min-w-0 flex-1 text-sm font-medium wrap-anywhere text-foreground">
              {value.example.target}
            </p>
            <div className="-mt-2 -mr-2 shrink-0">
              <ListenButton text={value.example.target} lang={to} />
            </div>
          </div>
          <p lang={from} className="mt-1 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
            {value.example.gloss}
          </p>
        </div>
      )}

      <ModelLine who={mark} info={info} />
      <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1">
        {keptNoteId === null ?
          <QuietButton disabled={isKeeping} onClick={onKeep}>
            {t('tutor:ask.keep')}
          </QuietButton>
        : <KeptLinks noteId={keptNoteId} />}
        <QuietButton onClick={onAgain}>{t('tutor:desk.checkAgain')}</QuietButton>
        <QuietButton onClick={onClose}>{t('tutor:ask.close')}</QuietButton>
      </div>
    </section>
  );
}

export interface ExploreResultViewProps {
  studied: Lang;
  glossLang: Lang;
  explainIn: ExplainLang;
  isWord: boolean;
  value: ExploreEntryResult;
  mark: ModelMark;
  info: InfoLine;
  stackIds: ReadonlySet<string>;
  pendingTerm: string | null;
  keptNoteId: string | null;
  isKeeping: boolean;
  onAddToStack: (request: AddStackRequest) => void;
  onKeep: () => void;
  onClose: () => void;
}

/** Structured word and phrase explorer card with related items, examples, watch-out note, and mini-course link. */
export function ExploreResultView({
  studied,
  glossLang,
  explainIn,
  isWord,
  value,
  mark,
  info,
  stackIds,
  pendingTerm,
  keptNoteId,
  isKeeping,
  onAddToStack,
  onKeep,
  onClose,
}: ExploreResultViewProps) {
  const { t } = useTranslation('tutor');
  const courseHref = newCourseAddress({
    wish: t('tutor:desk.courseWish', { word: value.headword }),
    lang: studied,
    explainIn,
    size: 'lesson',
  });

  return (
    <section
      aria-label={t(isWord ? 'tutor:desk.exploreWordAction' : 'tutor:desk.exploreSentenceAction')}
      className="rounded-xl border border-border bg-background/70 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 lang={studied} className="min-w-0 flex-1 text-lg font-semibold wrap-anywhere text-foreground">
          {value.headword}
        </h3>
        <div className="-mr-2 flex shrink-0 items-center">
          <ListenButton text={value.headword} lang={studied} />
          <CopyButton text={value.headword} />
        </div>
      </div>

      <p className="mt-1 max-w-[65ch] text-sm leading-relaxed wrap-anywhere text-muted-foreground">{value.summary}</p>

      <div className="mt-4">
        <h4 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
          {t('tutor:desk.relatedHeading')}
        </h4>
        <ul className="mt-2 grid gap-2 sm:grid-cols-2">
          {value.related.map((item) => {
            const cleanTerm = item.term.trim();
            const itemId = learnerItemId({ lang: studied, lemma: cleanTerm, glossLang });
            const matchedExample =
              value.examples.find((example) => example.target.toLowerCase().includes(cleanTerm.toLowerCase())) ?? null;
            return (
              <li
                key={`${item.term}:${item.kind}`}
                className="flex flex-col justify-between gap-2 rounded-lg border border-border bg-card p-3 shadow-xs"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      to={`/${writeFragment({ q: item.term, from: studied, to: glossLang })}`}
                      lang={studied}
                      className="min-w-0 font-mono text-sm font-semibold wrap-anywhere text-target underline decoration-target/60 decoration-dotted underline-offset-4 hover:decoration-solid"
                    >
                      {item.term}
                    </Link>
                    <span className={cn(pillClasses('quiet'), 'shrink-0')}>{t(RELATED_KIND_KEYS[item.kind])}</span>
                  </div>
                  <p lang={glossLang} className="mt-1 text-sm wrap-anywhere text-foreground">
                    {item.gloss}
                  </p>
                  {item.note !== null && (
                    <p className="mt-1 text-xs leading-relaxed wrap-anywhere text-muted-foreground">{item.note}</p>
                  )}
                </div>
                <div className="-ml-2 flex items-center justify-between gap-2 pt-1">
                  <ListenButton text={item.term} lang={studied} />
                  <StackActionButton
                    term={item.term}
                    isInStack={stackIds.has(itemId)}
                    isPending={pendingTerm === itemId}
                    onAdd={() =>
                      onAddToStack({
                        lemma: item.term,
                        gloss: item.gloss,
                        context: matchedExample?.target ?? null,
                        contextGloss: matchedExample?.gloss ?? null,
                      })
                    }
                  />
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="mt-4">
        <h4 className="text-xs font-semibold tracking-wide uppercase text-muted-foreground">
          {t('tutor:desk.examplesHeading')}
        </h4>
        <ul className="mt-2 grid gap-2">
          {value.examples.map((example) => (
            <li
              key={`${example.target}:${example.gloss}`}
              className="rounded-lg border border-border bg-card p-3 shadow-xs"
            >
              <div className="flex items-start justify-between gap-2">
                <p lang={studied} className="min-w-0 flex-1 text-sm font-medium wrap-anywhere text-foreground">
                  {example.target}
                </p>
                <div className="-mt-2 -mr-2 shrink-0">
                  <ListenButton text={example.target} lang={studied} />
                </div>
              </div>
              <p lang={glossLang} className="mt-1 text-xs leading-relaxed wrap-anywhere text-muted-foreground">
                {example.gloss}
              </p>
            </li>
          ))}
        </ul>
      </div>

      {value.watchOut !== null && (
        <div className="mt-4 flex items-start gap-2.5 rounded-lg border border-dashed border-primary/50 bg-primary/5 p-3">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold text-warning">{t('tutor:desk.watchOutHeading')}</p>
            <p className="mt-0.5 text-sm leading-relaxed wrap-anywhere text-foreground">{value.watchOut}</p>
          </div>
        </div>
      )}

      <ModelLine who={mark} info={info} />
      <div className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1">
        {keptNoteId === null ?
          <QuietButton disabled={isKeeping} onClick={onKeep}>
            {t('tutor:ask.keep')}
          </QuietButton>
        : <KeptLinks noteId={keptNoteId} />}
        <Link
          to={courseHref}
          className="inline-flex min-h-11 items-center gap-1.5 text-sm text-brand-ink underline underline-offset-4 hover:no-underline"
        >
          <BookOpen className="size-4 shrink-0" aria-hidden="true" />
          <span>{t('tutor:desk.makeMiniCourse')}</span>
        </Link>
        <QuietButton onClick={onClose}>{t('tutor:ask.close')}</QuietButton>
      </div>
    </section>
  );
}

export interface CapableDeskActionsProps {
  source: string;
  from: Lang;
  to: Lang;
  studied: Lang;
  shown: readonly ShownTranslation[];
  isWord: boolean;
  noteAnchor: Extract<TutorAnchor, { kind: 'word' | 'sentence' }>;
  translation: string | null;
  lexicon: Lexicon | null;
  /** Optional initial capable model for static rendering before client effects settle. */
  initialModel?: TutorModel | null;
}

/** Mobile-first action bar and result panels for checking translations and exploring related vocabulary. */
export function CapableDeskActions({
  source,
  from,
  to,
  studied,
  shown,
  isWord,
  noteAnchor,
  translation,
  lexicon,
  initialModel,
}: CapableDeskActionsProps) {
  const { t, i18n } = useTranslation(['tutor', 'settings']);
  const store = useStore();
  const { tutor, notes, FirstModelSheet } = useTutorServices();
  const liveModel = useCapableModel();
  const model = liveModel !== undefined ? liveModel : initialModel;

  const nextCheckSignal = useAbortable();
  const nextExploreSignal = useAbortable();
  const pendingSheetAction = useRef<'check' | 'explore' | null>(null);

  const [checkState, setCheckState] = useState<CheckState>({ kind: 'idle' });
  const [exploreState, setExploreState] = useState<ExploreState>({ kind: 'idle' });
  const [keptCheckId, setKeptCheckId] = useState<string | null>(null);
  const [keptExploreId, setKeptExploreId] = useState<string | null>(null);
  const [isKeepingCheck, setIsKeepingCheck] = useState(false);
  const [isKeepingExplore, setIsKeepingExplore] = useState(false);
  const [pendingTerm, setPendingTerm] = useState<string | null>(null);
  const [sheet, setSheet] = useState<'unused' | 'open' | 'closed'>('unused');

  const stackItems = useLive(
    useCallback(() => store.rows.items.where('lang', studied), [store, studied]),
    EMPTY_ITEMS,
  );
  const stackIds = useMemo(() => new Set(stackItems.map((item) => item.id)), [stackItems]);

  const glossLang: Lang = studied === from ? to : from;
  const explainIn: ExplainLang = i18n.language === 'de' ? 'de' : 'en';

  const isChecking = checkState.kind === 'loading';
  const isExploring = exploreState.kind === 'loading';

  const runCheck = async (resolvedModel?: TutorModel): Promise<void> => {
    const active = resolvedModel ?? (model !== undefined ? model : await tutor.capableModel());
    if (active === null) {
      pendingSheetAction.current = 'check';
      setSheet('open');
      return;
    }
    const who = whoOf(active);
    const signal = nextCheckSignal();
    setKeptCheckId(null);
    setCheckState({ kind: 'loading', who });
    try {
      const answer = await tutor.checkTranslation({ source, from, to, shown, isWord, signal });
      if (signal.aborted) return;
      switch (answer.state) {
        case 'ok':
          setCheckState({ kind: 'ok', value: answer.value, mark: answer.mark });
          return;
        case 'no-model':
          setCheckState({ kind: 'idle' });
          pendingSheetAction.current = 'check';
          setSheet('open');
          return;
        case 'refused':
        case 'not-offered':
          setCheckState({ kind: 'refused' });
          return;
        case 'problem':
          setCheckState({ kind: 'problem', problem: answer.problem, who });
          return;
      }
    } catch (cause) {
      if (signal.aborted) return;
      reportError(cause, { operation: 'desk-check' });
      setCheckState({ kind: 'problem', problem: 'failed', who });
    }
  };

  const runExplore = async (resolvedModel?: TutorModel): Promise<void> => {
    const active = resolvedModel ?? (model !== undefined ? model : await tutor.capableModel());
    if (active === null) {
      pendingSheetAction.current = 'explore';
      setSheet('open');
      return;
    }
    const who = whoOf(active);
    const signal = nextExploreSignal();
    setKeptExploreId(null);
    setExploreState({ kind: 'loading', who });
    try {
      const answer = await tutor.exploreEntry({ source, from, to, studied, translation, isWord, signal });
      if (signal.aborted) return;
      switch (answer.state) {
        case 'ok':
          setExploreState({ kind: 'ok', value: answer.value, mark: answer.mark });
          return;
        case 'no-model':
          setExploreState({ kind: 'idle' });
          pendingSheetAction.current = 'explore';
          setSheet('open');
          return;
        case 'refused':
        case 'not-offered':
          setExploreState({ kind: 'refused' });
          return;
        case 'problem':
          setExploreState({ kind: 'problem', problem: answer.problem, who });
          return;
      }
    } catch (cause) {
      if (signal.aborted) return;
      reportError(cause, { operation: 'desk-explore' });
      setExploreState({ kind: 'problem', problem: 'failed', who });
    }
  };

  const closeCheck = (): void => {
    nextCheckSignal();
    setKeptCheckId(null);
    setCheckState({ kind: 'idle' });
  };

  const closeExplore = (): void => {
    nextExploreSignal();
    setKeptExploreId(null);
    setExploreState({ kind: 'idle' });
  };

  const handleAddToStack = async (request: AddStackRequest): Promise<void> => {
    const itemId = learnerItemId({ lang: studied, lemma: request.lemma.trim(), glossLang });
    setPendingTerm(itemId);
    try {
      const result = await addWordToStack({
        store,
        lexicon,
        lang: studied,
        glossLang,
        lemma: request.lemma,
        gloss: request.gloss,
        context: request.context ?? null,
        contextGloss: request.contextGloss ?? null,
      });
      if (result.state === 'added') {
        toast.success(t('tutor:desk.addedToStack', { word: request.lemma.trim() }));
        return;
      }
      toast(t('tutor:desk.alreadyInStack', { word: request.lemma.trim() }));
    } catch (cause) {
      reportError(cause, { operation: 'desk-add-to-stack' });
      toast.error(t('settings:writeFailed'));
    } finally {
      setPendingTerm((current) => (current === itemId ? null : current));
    }
  };

  const handleKeepCheck = async (): Promise<void> => {
    if (checkState.kind !== 'ok' || keptCheckId !== null || isKeepingCheck) return;
    setIsKeepingCheck(true);
    try {
      const verdictLabel = t(VERDICT_META[checkState.value.verdict].labelKey);
      const { id } = await notes.keep({
        schema: 1,
        anchor: noteAnchor,
        question: t('tutor:desk.checkNoteTitle', { text: source }),
        blocks: [{ kind: 'model', text: formatCheckNote(checkState.value, verdictLabel), mark: checkState.mark }],
        talk: null,
      });
      setKeptCheckId(id);
    } catch (cause) {
      reportError(cause, { operation: 'desk-keep-check' });
      toast.error(t('settings:writeFailed'));
    } finally {
      setIsKeepingCheck(false);
    }
  };

  const handleKeepExplore = async (): Promise<void> => {
    if (exploreState.kind !== 'ok' || keptExploreId !== null || isKeepingExplore) return;
    setIsKeepingExplore(true);
    try {
      const { id } = await notes.keep({
        schema: 1,
        anchor: noteAnchor,
        question: t('tutor:desk.exploreNoteTitle', { word: exploreState.value.headword }),
        blocks: [{ kind: 'model', text: formatExploreNote(exploreState.value), mark: exploreState.mark }],
        talk: null,
      });
      setKeptExploreId(id);
    } catch (cause) {
      reportError(cause, { operation: 'desk-keep-explore' });
      toast.error(t('settings:writeFailed'));
    } finally {
      setIsKeepingExplore(false);
    }
  };

  const handleSheetClose = async (): Promise<void> => {
    setSheet('closed');
    const wanted = pendingSheetAction.current;
    pendingSheetAction.current = null;
    if (wanted === null) return;
    try {
      const connected = await tutor.capableModel();
      if (connected === null) return;
      if (wanted === 'check') {
        await runCheck(connected);
        return;
      }
      await runExplore(connected);
    } catch (cause) {
      reportError(cause, { operation: 'desk-after-sheet' });
    }
  };

  return (
    <div className="flex flex-col gap-3">
      <div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center">
          <Button
            type="button"
            variant="outline"
            pending={isChecking}
            aria-expanded={checkState.kind !== 'idle'}
            className={cn(
              'h-auto min-h-11 justify-center rounded-xl border border-border bg-surface-subtle px-3.5 py-2 text-center whitespace-normal shadow-xs hover:border-brand-ink/40 hover:bg-primary/5',
              checkState.kind === 'ok' && 'border-border-strong bg-primary/10',
            )}
            onClick={() => void runCheck()}
          >
            {!isChecking && <ShieldCheck className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />}
            {isChecking ? t('tutor:desk.checking') : t('tutor:desk.checkAction')}
          </Button>
          <Button
            type="button"
            variant="outline"
            pending={isExploring}
            aria-expanded={exploreState.kind !== 'idle'}
            className={cn(
              'h-auto min-h-11 justify-center rounded-xl border border-border bg-surface-subtle px-3.5 py-2 text-center whitespace-normal shadow-xs hover:border-brand-ink/40 hover:bg-primary/5',
              exploreState.kind === 'ok' && 'border-border-strong bg-primary/10',
            )}
            onClick={() => void runExplore()}
          >
            {!isExploring && <Compass className="size-4 shrink-0 text-brand-ink" aria-hidden="true" />}
            {isExploring ?
              t('tutor:desk.exploring')
            : t(isWord ? 'tutor:desk.exploreWordAction' : 'tutor:desk.exploreSentenceAction')}
          </Button>
        </div>

        {model !== null && model !== undefined && (
          <div className="mt-1.5">
            <PlaceLine who={whoOf(model)} />
          </div>
        )}
        {model === null && <p className="mt-1.5 max-w-[60ch] text-xs text-muted-foreground">{t('tutor:desk.connectHint')}</p>}
      </div>

      {checkState.kind === 'loading' && (
        <div className="rounded-xl border border-border bg-background/70 p-4 shadow-xs">
          <output className="block">
            <StillWriting>{t('tutor:desk.checkLoading', { model: checkState.who.model })}</StillWriting>
          </output>
          <div className="mt-1 flex flex-wrap items-center gap-x-5">
            <QuietButton onClick={closeCheck}>{t('tutor:ask.stop')}</QuietButton>
          </div>
        </div>
      )}

      {checkState.kind === 'refused' && (
        <AskNotice text={t('tutor:problem.refused')}>
          <QuietButton onClick={() => void runCheck()}>{t('tutor:problem.again')}</QuietButton>
          <QuietButton onClick={closeCheck}>{t('tutor:ask.close')}</QuietButton>
        </AskNotice>
      )}

      {checkState.kind === 'problem' && (
        <AskProblem
          problem={shownProblem(checkState.problem)}
          who={checkState.who}
          onAgain={() => void runCheck()}
          onClose={closeCheck}
          hasWords={false}
        />
      )}

      {checkState.kind === 'ok' && (
        <CheckResultView
          source={source}
          from={from}
          to={to}
          studied={studied}
          value={checkState.value}
          mark={checkState.mark}
          info={tutor.infoOf({
            family: checkState.mark.family,
            cls: checkState.mark.cls,
            move: 'second-translation',
            lang: to,
          })}
          stackIds={stackIds}
          pendingTerm={pendingTerm}
          keptNoteId={keptCheckId}
          isKeeping={isKeepingCheck}
          onAddToStack={(request) => void handleAddToStack(request)}
          onKeep={() => void handleKeepCheck()}
          onAgain={() => void runCheck()}
          onClose={closeCheck}
        />
      )}

      {exploreState.kind === 'loading' && (
        <div className="rounded-xl border border-border bg-background/70 p-4 shadow-xs">
          <output className="block">
            <StillWriting>{t('tutor:desk.exploreLoading', { model: exploreState.who.model })}</StillWriting>
          </output>
          <div className="mt-1 flex flex-wrap items-center gap-x-5">
            <QuietButton onClick={closeExplore}>{t('tutor:ask.stop')}</QuietButton>
          </div>
        </div>
      )}

      {exploreState.kind === 'refused' && (
        <AskNotice text={t('tutor:problem.refused')}>
          <QuietButton onClick={() => void runExplore()}>{t('tutor:problem.again')}</QuietButton>
          <QuietButton onClick={closeExplore}>{t('tutor:ask.close')}</QuietButton>
        </AskNotice>
      )}

      {exploreState.kind === 'problem' && (
        <AskProblem
          problem={shownProblem(exploreState.problem)}
          who={exploreState.who}
          onAgain={() => void runExplore()}
          onClose={closeExplore}
          hasWords={false}
        />
      )}

      {exploreState.kind === 'ok' && (
        <ExploreResultView
          studied={studied}
          glossLang={glossLang}
          explainIn={explainIn}
          isWord={isWord}
          value={exploreState.value}
          mark={exploreState.mark}
          info={tutor.infoOf({
            family: exploreState.mark.family,
            cls: exploreState.mark.cls,
            move: isWord ? 'ask-word' : 'ask-sentence',
            lang: studied,
          })}
          stackIds={stackIds}
          pendingTerm={pendingTerm}
          keptNoteId={keptExploreId}
          isKeeping={isKeepingExplore}
          onAddToStack={(request) => void handleAddToStack(request)}
          onKeep={() => void handleKeepExplore()}
          onClose={closeExplore}
        />
      )}

      {sheet !== 'unused' && <FirstModelSheet isOpen={sheet === 'open'} onClose={() => void handleSheetClose()} />}
    </div>
  );
}
