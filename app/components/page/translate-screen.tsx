/**
 * "/": the box, its answer, and the written page of what was looked up.
 *
 * TYPED TEXT STAYS HERE. It goes to the engine on this device, to the store on this device, and into the
 * fragment of the address, which a browser never sends. It is in no path, no query, no log and no request.
 */
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useLocation, useNavigate } from 'react-router';

import { late } from '#app/components/late';
import { Link } from '#app/components/link';
import { FirstExample, FirstHeading } from '#app/components/page/first-visit';
import { PageLanguageBar } from '#app/components/page/language-bar';
import { learningPair } from '#app/components/page/learning-pair';
import { TranslateBox } from '#app/components/page/translate-box';
import { AnswerPlace, DESK, TranslateFrame } from '#app/components/page/translate-frame';
import { useAttempt } from '#app/components/page/use-attempt';
import { useEngineStatus } from '#app/components/page/use-engine-status';
import { useLexicon } from '#app/components/page/use-lexicon';
import { useReadyPhrases } from '#app/components/page/use-ready-phrases';
import { useCalmState, useTranslateRun } from '#app/components/page/use-translate-run';
import { useExplainLang } from '#app/components/page/use-unit-title';
import { useSignedInHint } from '#app/hooks/use-signed-in-hint';
import type { EngineStatus } from '#app/lib/ai/contracts';
import type { Lexicon } from '#app/lib/dictionary/lexicon';
import type { Lang } from '#app/lib/lang';
import { byDay, newestDays, otherDays } from '#app/lib/page/days';
import { notesByEntry } from '#app/lib/page/entry-notes';
import { hashOf, readAddress } from '#app/lib/page/fragment';
import { directionOf, firstPair, type Pair } from '#app/lib/page/pair';
import { arrivingLexicon, readPatiently } from '#app/lib/page/read-patiently';
import { detectedLanguage, readRequest, shownCost, type PageRequest } from '#app/lib/page/request';
import { usePageServices } from '#app/lib/page/services';
import { spokenAnswer } from '#app/lib/page/spoken-answer';
import { hasTappedWord } from '#app/lib/page/tapped-word';
import type { RunState } from '#app/lib/page/translate-run';
import { useFirstTextHold } from '#app/lib/shell/late-part';
import { isFirstStart } from '#app/lib/shell/start-attribute';
import { localDay } from '#app/lib/store/entry-id';
import type { EntryRow } from '#app/lib/store/ports';
import { useLive, useStore } from '#app/lib/store/use-live';

// The answers and what was looked up before. A first visit shows none of them, and the box does not wait for them.
const DayList = late(async () => (await import('#app/components/page/day-list')).DayList);
const PracticeStrip = late(async () => (await import('#app/components/page/practice-strip')).PracticeStrip);
const RunView = late(async () => (await import('#app/components/page/run-view')).RunView);

/** Older entries stand in the notebook. */
const SHOWN = { count: 3, most: 24 };

interface Kept {
  pair: Pair;
  active: Lang | null;
  entries: EntryRow[];
  /** The reader's own line on each entry that has one. */
  notes: ReadonlyMap<string, string>;
  hasTapped: boolean;
}

/** What the store holds for this screen, null until the first read. On the first start of a device that is known without one. */
function useKept(ui: Lang): Kept | null {
  const store = useStore();
  const [atStart] = useState<Kept | null>(() =>
    isFirstStart() ? { pair: firstPair(ui), active: null, entries: [], notes: new Map(), hasTapped: false } : null,
  );
  return useLive(
    useCallback(async () => {
      const [from, to, me, entries, notes, hasTapped] = await Promise.all([
        store.kv.get('sourceLanguage'),
        store.kv.get('targetLanguage'),
        store.rows.profile.get('me'),
        store.rows.history.list(),
        store.rows.notes.list(),
        hasTappedWord(store),
      ]);
      const active = me?.kind === 'person' ? me.activeLang : null;
      // Until the reader picks a pair, the box goes into the language that they learn.
      const first = active === null ? firstPair(ui) : learningPair({ lang: active, ui, from: null });
      const pair = from === undefined || to === undefined || from === to ? first : { from, to };
      return { pair, active, entries, notes: notesByEntry(notes), hasTapped };
    }, [store, ui]),
    atStart,
  );
}

function entryIdOf(state: RunState): string | null {
  return state.step === 'word' || state.step === 'sentence' ? state.entryId : null;
}

function WrittenPage({ kept, shownId, ui }: { kept: Kept; shownId: string | null; ui: Lang }) {
  const { t } = useTranslation('translate');
  const { entries, notes, active } = kept;
  // The entry that is open above is not written twice on one screen.
  const days = newestDays(byDay(entries.filter((entry) => entry.id !== shownId)), SHOWN);
  if (days.length === 0) return <p className="text-sm text-muted-foreground">{t('emptyPage')}</p>;
  // Each day brings its own room above, so the gap of the column is taken back.
  return (
    <div className="-mt-4">
      <DayList
        days={days}
        others={otherDays(entries)}
        notes={notes}
        today={localDay(Date.now())}
        ui={ui}
        active={active}
      />
      <Link
        to="/history"
        className="mt-4 inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline"
      >
        {t('olderPages')}
      </Link>
    </div>
  );
}

interface PageProps {
  kept: Kept;
  ui: Lang;
  /** undefined while it is on its way. */
  list: Lexicon | null | undefined;
}

function Page({ kept, ui, list }: PageProps) {
  const { t } = useTranslation('translate');
  const store = useStore();
  const attempt = useAttempt();
  const services = usePageServices();
  const { detect, translator } = services;
  const lexicon = list ?? null;
  useReadyPhrases(list);
  const { hash } = useLocation();
  const navigate = useNavigate();
  const { run, state } = useTranslateRun(ui);
  const drawn = useCalmState(state);
  const [text, setText] = useState(() => readAddress(hash, kept.pair)?.text ?? '');
  const [pair, setPair] = useState(() => readAddress(hash, kept.pair)?.pair ?? kept.pair);
  /** The button was tapped before the word list was here. */
  const [isReading, setIsReading] = useState(false);
  /** The address whose text is on the screen already. */
  const shownHash = useRef<string | null>(null);

  /** The learned language that the box has followed so far. */
  const [followed, setFollowed] = useState(kept.active);
  // It was changed in the sidebar while this screen is open. A text in the box keeps its pair until the box is empty.
  if (kept.active !== followed && text.trim() === '') {
    setFollowed(kept.active);
    if (kept.active !== null) setPair(learningPair({ lang: kept.active, ui, from: pair.from }));
  }

  const detected = pair.from === 'detect' ? detectedLanguage({ text, ui, lexicon, detect }) : null;
  const direction = directionOf(pair, detected ?? ui, ui);
  const request = text.trim() === '' ? null : readRequest({ text, pair, ui, lexicon, detect });
  const status = useEngineStatus(direction, state.step);
  const isHeldUp = state.step === 'needs-tap' && state.request.text === request?.text;
  const cost = shownCost({ status, request, isListComing: list === undefined, isHeldUp });

  const readWithList = (asked: { text: string; pair: Pair }): Promise<PageRequest> =>
    readPatiently({
      ...asked,
      ui,
      detect,
      readLexicon: () => arrivingLexicon(services),
      isEngineReady: async ({ from, to }) => (await translator.status(from, to)).state === 'ready',
    });
  const openAddress = useEffectEvent((address: string) => {
    const asked = readAddress(address, pair);
    if (asked === null) {
      // "/" without a text: the tab was tapped, or the reader went back to the start.
      setText('');
      run.cancel();
      return;
    }
    setText(asked.text);
    setPair(asked.pair);
    attempt('open-address', async () => {
      const wanted = await readWithList(asked);
      if (shownHash.current === address) run.open(wanted);
    });
  });
  useEffect(() => {
    if (shownHash.current === hash) return;
    const isStart = shownHash.current === null && hash === '';
    shownHash.current = hash;
    if (!isStart) openAddress(hash);
  }, [hash, run]);
  useEffect(
    () => () => {
      run.cancel();
      shownHash.current = null;
    },
    [run],
  );

  const changePair = (next: Pair): void => {
    setPair(next);
    // A pair that the reader picks here counts more than an earlier change of the learned language.
    setFollowed(kept.active);
    attempt('keep-pair', async () => {
      await Promise.all([store.kv.set('sourceLanguage', next.from), store.kv.set('targetLanguage', next.to)]);
    });
  };
  /** `seen` is the cost that the reader could see. Without it the run downloads nothing and shows it first. */
  const start = (asked: PageRequest, seen: EngineStatus | null): void => {
    run.submit(asked, seen);
    const next = hashOf({ text: asked.text, pair });
    if (next === hash) return;
    shownHash.current = next;
    void navigate({ hash: next }, { preventScrollReset: true });
  };

  const again = (asked: PageRequest): void => {
    // The status is that of one direction, and the reader can have changed the pair meanwhile.
    start(asked, asked.from === direction.from && asked.to === direction.to ? status : null);
  };
  const submit = (asked: PageRequest): void => {
    if (list !== undefined || cost !== null) {
      start(asked, cost);
      return;
    }
    const address = shownHash.current;
    setIsReading(true);
    attempt('read-word-list', async () => {
      const wanted = await readWithList({ text: asked.text, pair }).finally(() => setIsReading(false));
      if (shownHash.current === address) start(wanted, null);
    });
  };
  const answerLate = useEffectEvent(() => {
    if (isHeldUp && request !== null && !request.needsEngine) start(request, null);
  });
  useEffect(() => {
    // The reader tapped, the list was too slow, and the cost was shown. Now it is here and may have the answer.
    if (list) answerLate();
  }, [list]);

  const busy = state.step === 'working' || state.step === 'getting' ? state.step : null;
  const spoken = spokenAnswer(drawn);
  const isFirst = kept.entries.length === 0;
  // The hint and not the answer of the server: nothing that this page loads may open a connection.
  const hint = useSignedInHint();
  const isSignedIn = hint !== null && hint.pause === undefined;
  const isQuiet = drawn.step === 'idle';
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      {isFirst && isQuiet && <FirstHeading isSignedIn={isSignedIn} />}
      <div className={DESK}>
        <PageLanguageBar pair={pair} detected={detected} ui={ui} onChange={changePair} />
        <TranslateBox
          text={text}
          pair={pair}
          detected={detected}
          direction={direction}
          cost={cost}
          busy={
            isReading ? 'working'
            : drawn.step === 'working' || busy === 'getting' ?
              busy
            : null
          }
          onText={setText}
          onSubmit={() => {
            if (request !== null && busy === null && !isReading) submit(request);
          }}
        />
        <output className="sr-only" lang={spoken?.lang}>
          {spoken?.text}
        </output>
        {isQuiet && isFirst && <FirstExample ui={ui} />}
        {isQuiet && !isFirst && <AnswerPlace>{t('answerPlace')}</AnswerPlace>}
        <RunView
          state={drawn}
          ui={ui}
          active={kept.active}
          hasTapped={kept.hasTapped}
          onAgain={again}
          onCancel={run.cancel}
          onImprove={run.improve}
        />
      </div>
      {isQuiet && !isFirst && <PracticeStrip />}
      <WrittenPage kept={kept} shownId={entryIdOf(drawn)} ui={ui} />
    </div>
  );
}

export function TranslateScreen() {
  const { t } = useTranslation();
  const ui = useExplainLang();
  const kept = useKept(ui);
  useFirstTextHold(kept === null);
  // Asked for before the store has answered, and before any other pack: most first questions need nothing else.
  const list = useLexicon();
  // No heading for new readers until the first read is done: it must not flash at the others. See `TranslateFrame`.
  if (kept === null) return <TranslateFrame textOf={(place) => t(place.replace('.', ':'))} />;
  return <Page kept={kept} ui={ui} list={list} />;
}
