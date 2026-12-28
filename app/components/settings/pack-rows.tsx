import { ChevronRight, TriangleAlert } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { runWrite } from '#app/components/notebook/undo-toast';
import { StatusPill } from '#app/components/page/status-pill';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#app/components/ui/alert-dialog';
import { Button } from '#app/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '#app/components/ui/collapsible';
import { DEFAULT_LANGUAGE, isLanguageCode } from '#app/i18n/language-prefs';
import type { PackEntry, Packs, PackState } from '#app/lib/packs/manifest';
import { localizedLanguageName } from '#app/lib/rooms/language-names';
import { cn } from '#app/lib/utils';
import { arrangePacks, packBytes, sizeText, usualRows, type ReaderLanguages } from './packs-model';
import { SettingsRow } from './row';
import { usePacks, type PackRowState } from './use-packs';

interface PackActions {
  onGet: () => void;
  onStop: () => void;
  onRemove: () => void;
}

function useSize() {
  const { t, i18n } = useTranslation('settings');
  return (bytes: number) => {
    const size = sizeText(bytes, i18n.language);
    return t(`common:${size.key}`, { n: size.n });
  };
}

function usePackName() {
  const { t, i18n } = useTranslation('settings');
  const uiLanguage = isLanguageCode(i18n.resolvedLanguage) ? i18n.resolvedLanguage : DEFAULT_LANGUAGE;
  const name = (code: NonNullable<PackEntry['lang']>) => localizedLanguageName({ code, uiLanguage });
  return (pack: PackEntry) => {
    if (pack.pair !== undefined) return t('packPair', { pair: t('common:common.languages', { from: name(pack.pair.from), to: name(pack.pair.to) }) });
    if (pack.kind === 'lexicon') return t('packWords');
    if (pack.kind === 'course' && pack.lang !== undefined) return t('packCourse', { language: name(pack.lang) });
    if (pack.kind === 'sentences' && pack.lang !== undefined) return t('packSentences', { language: name(pack.lang) });
    if (pack.kind === 'engine') return t('packEngine');
    return pack.id;
  };
}

/** A removal frees room and costs a new download, so it asks first. */
function RemoveButton({ name, size, onConfirm }: { name: string; size: string; onConfirm: () => void }) {
  const { t } = useTranslation('settings');
  return (
    <AlertDialog>
      <AlertDialogTrigger asChild>
        <Button type="button" variant="ghost" className="-mr-2.5 min-h-11 px-2.5" aria-label={t('removeLabel', { name })}>
          {t('common:common.remove')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{t('removeTitle', { name })}</AlertDialogTitle>
          <AlertDialogDescription>{t('removeBody', { size })}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel className="min-h-11">{t('common:common.cancel')}</AlertDialogCancel>
          <AlertDialogAction asChild>
            <Button type="button" variant="destructive" className="min-h-11" onClick={onConfirm}>
              {t('common:common.remove')}
            </Button>
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

function Progress({ label, received, total }: { label: string; received: number; total: number }) {
  return (
    <progress
      aria-label={label}
      value={received}
      max={total}
      className="block h-1.5 w-full appearance-none overflow-hidden rounded-full border-0 bg-accent [&::-moz-progress-bar]:bg-target [&::-webkit-progress-bar]:bg-accent [&::-webkit-progress-value]:bg-target"
    />
  );
}

interface StatusInput {
  pack: PackEntry;
  state: PackState;
  size: (bytes: number) => string;
  t: ReturnType<typeof useTranslation<'settings'>>['t'];
}

function statusLine({ pack, state, size, t }: StatusInput): string {
  if (state.state === 'ready') return t('readySize', { size: size(packBytes(pack)) });
  if (state.state === 'absent') return t('notHere');
  if (state.state === 'other-tab') return t('otherTab');
  if (state.state === 'downloading') return t('downloading', { done: size(state.received), total: size(state.total) });
  if (state.state === 'paused') return t('paused', { done: size(state.received), total: size(state.total) });
  return t(`failed.${state.failure}`);
}

function PackControls({ pack, name, state, actions }: { pack: PackEntry; name: string; state: PackState; actions: PackActions }) {
  const { t } = useTranslation('settings');
  const size = useSize();
  const total = size(packBytes(pack));
  if (state.state === 'ready') return <RemoveButton name={name} size={total} onConfirm={actions.onRemove} />;
  if (state.state === 'downloading') {
    return (
      <Button type="button" variant="outline" className="min-h-11" onClick={actions.onStop}>
        {pack.resumable ? t('pause') : t('common:common.cancel')}
      </Button>
    );
  }
  if (state.state === 'paused') {
    return (
      <div className="flex items-center gap-2">
        <Button type="button" variant="outline" className="min-h-11" onClick={actions.onGet}>
          {t('goOn')}
        </Button>
        <RemoveButton name={name} size={size(state.received)} onConfirm={actions.onRemove} />
      </div>
    );
  }
  if (state.state === 'other-tab') return null;
  return (
    <Button type="button" variant="outline" className="min-h-11" onClick={actions.onGet}>
      {state.state === 'failed' ? t('common:common.tryAgain') : t('get', { size: total })}
    </Button>
  );
}

/** Two packs side by side on a wide screen. With an even number, the left one of the last row needs no line either. */
const PACK_LIST = 'lg:grid lg:grid-cols-2 lg:gap-x-8';
const PACK_LINE = 'border-b last:border-b-0 lg:[&:nth-last-child(2):nth-child(odd)]:border-b-0';

/** Ready and not here are one short pill. A failure is a whole sentence, so it gets a box. A download is plain numbers. */
function PackStatus({ pack, state }: { pack: PackEntry; state: PackState }) {
  const { t } = useTranslation('settings');
  const size = useSize();
  const line = statusLine({ pack, state, size, t });
  if (state.state === 'ready' || state.state === 'absent') {
    return (
      <div className="mt-0.5">
        <StatusPill tone={state.state === 'ready' ? 'ready' : 'quiet'} className="tabular-nums">
          {line}
        </StatusPill>
      </div>
    );
  }
  if (state.state === 'failed') {
    return (
      <div role="alert" className="mt-1 flex items-start gap-2 rounded-lg border border-dashed border-miss-border bg-miss-subtle px-3 py-2 text-sm">
        <TriangleAlert className="mt-0.5 size-4 shrink-0 text-miss" aria-hidden="true" />
        <span className="min-w-0">{line}</span>
      </div>
    );
  }
  return <div className="text-xs text-muted-foreground tabular-nums">{line}</div>;
}

function PackRow({ pack, state, actions }: { pack: PackEntry; state: PackState; actions: PackActions }) {
  const name = usePackName()(pack);
  const showsBar = state.state === 'downloading' || state.state === 'paused';
  // Two buttons, or one beside a long sentence, leave no room for the name on a phone.
  const isStacked = state.state === 'paused' || state.state === 'failed';

  return (
    <li className={cn('@container', PACK_LINE)}>
      <div className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 py-3">
        <div className={cn('min-w-0', isStacked && 'col-span-2 @md:col-span-1')}>
          <div className="wrap-break-word hyphens-auto">{name}</div>
          <PackStatus pack={pack} state={state} />
        </div>
        {showsBar && (
          <div className="col-span-2 mt-2 @md:row-start-2">
            <Progress label={name} received={state.received} total={state.total} />
          </div>
        )}
        <div className={cn(isStacked && 'col-span-2 mt-3 @md:col-span-1 @md:col-start-2 @md:row-start-1 @md:mt-0', state.state === 'downloading' && 'col-start-2 row-start-1')}>
          <PackControls pack={pack} name={name} state={state} actions={actions} />
        </div>
      </div>
    </li>
  );
}

/** The room of the list before it is there, so that nothing below it moves when it arrives. */
export function PacksPlace({ reader }: { reader: ReaderLanguages }) {
  return (
    <div aria-busy="true">
      <div className={PACK_LIST}>
        {Array.from({ length: usualRows(reader) }, (_, row) => (
          <div key={row} className="h-18.25 border-b" />
        ))}
      </div>
      <div className="h-11" />
    </div>
  );
}

export function PackRows({ packs, reader }: { packs: Packs; reader: ReaderLanguages }) {
  const { t } = useTranslation('settings');
  const { list, refresh, download, stop, remove } = usePacks(packs);

  if (list.status === 'loading') return <PacksPlace reader={reader} />;
  if (list.status === 'failed') {
    return (
      <SettingsRow label={t('packsFailed')}>
        <Button type="button" variant="outline" className="min-h-11" onClick={() => void refresh()}>
          {t('common:common.tryAgain')}
        </Button>
      </SettingsRow>
    );
  }
  const { main, more } = arrangePacks(list.rows, reader);
  const toRow = ({ pack, state }: PackRowState) => (
    <PackRow
      key={pack.id}
      pack={pack}
      state={state}
      actions={{
        onGet: () => void download(pack.id),
        onStop: () => stop(pack.id),
        onRemove: () => void runWrite(() => remove(pack.id), t('writeFailed')),
      }}
    />
  );
  return (
    <>
      <ul className={PACK_LIST}>{main.map(toRow)}</ul>
      {more.length > 0 && (
        <Collapsible>
          <CollapsibleTrigger className="group flex min-h-11 w-full items-center gap-2 rounded-sm text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50">
            <ChevronRight className="size-4 transition-transform group-data-[state=open]:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
            {t('moreLanguages')}
          </CollapsibleTrigger>
          <CollapsibleContent>
            <ul className={cn('border-t', PACK_LIST)}>{more.map(toRow)}</ul>
          </CollapsibleContent>
        </Collapsible>
      )}
    </>
  );
}
