/**
 * The language that is learned, in the chrome of every screen: a select in the sidebar and in the drawer, a pill in the
 * header. Practice, the courses and Translate all read the same profile row, so one tap here changes all of them.
 *
 * THE CHROME BRINGS THE STORE ITSELF. `AppWrapper` also stands around the pages that a server writes (`_super.tsx`,
 * `_doc.screens.tsx`), and those have no `StoreProvider`. The store is read in effects only, so a server draws the
 * select without a choice in it, and the first answer fills it in.
 */
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronDown, Languages } from 'lucide-react';

import { LangFace, NoLangFace, SWITCHER_BOX } from '#app/components/learning-lang-face';
import { keepLearningPair } from '#app/components/page/learning-pair';
import { useChooseLanguage } from '#app/components/practice/learner/use-choose-language';
import { toExplainLang } from '#app/components/practice/learner/learner-setup';
import { useLearner } from '#app/components/practice/learner/use-learner';
import { Fill, SLOT } from '#app/components/practice/text/fill';
import { languageName } from '#app/lib/dictionary/languages';
import { isLang, type ExplainLang, type Lang } from '#app/lib/lang';
import { explainLangOf } from '#app/lib/page/app-lang';
import { reportError } from '#app/lib/report-error';
import { appStore } from '#app/lib/shell/app-store';
import { latePart, useLatePart } from '#app/lib/shell/late-part';
import { StoreProvider, useStore } from '#app/lib/store/use-live';
import { cn } from '#app/lib/utils';

/** The order of the four languages. The two that most readers learn stand first. */
const CHOICES = ['tr', 'de', 'es', 'en'] as const satisfies readonly Lang[];

interface Learning {
  /** null while the store has not answered. */
  now: { lang: Lang | null; explainIn: ExplainLang } | null;
  choose: (lang: Lang) => void;
}

const LearningContext = createContext<Learning | null>(null);

/** After a new choice, wherever it was made, Translate starts with that language too. */
function useFollowingPair(chosen: Lang | null | undefined): void {
  const store = useStore();
  const { i18n } = useTranslation();
  const ui = explainLangOf(i18n.language);
  const last = useRef(chosen);
  useEffect(() => {
    const before = last.current;
    last.current = chosen;
    // The first answer of the store is no choice.
    if (before === undefined || chosen === undefined || chosen === null || chosen === before) return;
    keepLearningPair(store, { lang: chosen, ui }).catch((cause: Error) =>
      reportError(cause, { operation: 'follow-language' }),
    );
  }, [store, chosen, ui]);
}

function LearningReader({ children }: { children: ReactNode }) {
  const { i18n } = useTranslation();
  const setup = useLearner();
  const choose = useChooseLanguage(setup?.explainIn ?? toExplainLang(i18n.language));
  const isKnown = setup !== null;
  const lang = setup?.lang ?? null;
  const explainIn = setup?.explainIn ?? null;
  useFollowingPair(isKnown ? (setup.person?.activeLang ?? null) : undefined);
  const learning = useMemo<Learning>(
    () => ({ now: explainIn === null ? null : { lang, explainIn }, choose }),
    [lang, explainIn, choose],
  );
  return <LearningContext value={learning}>{children}</LearningContext>;
}

/** Around the whole chrome, so that its three places read the store once. */
export function LearningLangProvider({ children }: { children: ReactNode }) {
  return (
    <StoreProvider value={appStore}>
      <LearningReader>{children}</LearningReader>
    </StoreProvider>
  );
}

const CODE = 'rounded-full border border-dashed border-target-border bg-target-subtle font-bold text-target';

const learningLangSelect = latePart(async () => (await import('./learning-lang-select')).LearningLangSelect);

/**
 * One select under the name of the app, as a tool for many websites has its switcher. Its place is there at once and
 * the list comes after the first text. A tap that is faster opens the list when it is there. Nothing at all outside
 * of the provider.
 */
export function LearningLangSwitcher({ className }: { className?: string }) {
  const { t } = useTranslation();
  const learning = useContext(LearningContext);
  const LearningLangSelect = useLatePart(learningLangSelect);
  const [wasTapped, setWasTapped] = useState(false);
  const [hasFocus, setHasFocus] = useState(false);
  const labelId = useId();
  if (learning === null) return null;
  const { now, choose } = learning;
  const lang = now?.lang ?? null;
  const isKnown = now !== null;
  return (
    <div className={className}>
      <p
        id={labelId}
        className="mb-2 px-0.5 text-[0.6875rem] leading-4 font-semibold tracking-wider text-muted-foreground uppercase"
      >
        {t('learning.now')}
      </p>
      {LearningLangSelect === null ?
        <button
          type="button"
          aria-labelledby={labelId}
          aria-haspopup="listbox"
          aria-expanded={false}
          onClick={() => setWasTapped(true)}
          onFocus={() => setHasFocus(true)}
          onBlur={() => setHasFocus(false)}
          className={SWITCHER_BOX}
        >
          {lang === null ?
            <NoLangFace isKnown={isKnown} />
          : <LangFace lang={lang} />}
          <ChevronDown className="size-4 shrink-0 text-muted-foreground opacity-50" aria-hidden="true" />
        </button>
      : <LearningLangSelect
          lang={lang}
          isKnown={isKnown}
          choices={CHOICES}
          labelId={labelId}
          defaultOpen={wasTapped}
          takesFocus={hasFocus}
          onChoose={choose}
        />
      }
    </div>
  );
}

/**
 * The code of the language alone, for the collapsed sidebar and the header of a phone. The select of the browser lies
 * over it: a phone opens its own wheel, and the first screen loads no menu for it.
 */
export function LearningLangPill({ isRail = false, className }: { isRail?: boolean; className?: string }) {
  const { t, i18n } = useTranslation();
  const learning = useContext(LearningContext);
  if (learning === null || learning.now === null) return null;
  const {
    now: { lang },
    choose,
  } = learning;
  const name = lang === null ? t('learning.choose') : t('learning.context', { language: languageName(lang, i18n.language) });
  return (
    <span
      title={name}
      className={cn(
        CODE,
        'relative inline-flex h-8 shrink-0 items-center justify-center gap-1 text-xs has-[select:focus-visible]:ring-[3px] has-[select:focus-visible]:ring-ring/50',
        isRail ? 'w-8 rounded-lg pointer-coarse:size-11' : 'px-2.5',
        className,
      )}
    >
      {lang === null ?
        <Languages className="size-4" aria-hidden="true" />
      : <span aria-hidden="true" className="uppercase">
          {lang}
        </span>
      }
      {!isRail && <ChevronDown className="size-3.5" aria-hidden="true" />}
      <select
        aria-label={t(lang === null ? 'learning.choose' : 'learning.now')}
        value={lang ?? ''}
        onChange={({ target: { value } }) => {
          if (isLang(value)) choose(value);
        }}
        // The pill is 32 px high, the place to tap is 44.
        className="absolute -inset-x-0 -inset-y-1.5 h-11 w-full cursor-pointer appearance-none text-base opacity-0"
      >
        {lang === null && (
          <option value="" disabled>
            {t('learning.choose')}
          </option>
        )}
        {CHOICES.map((choice) => (
          <option key={choice} value={choice}>
            {languageName(choice, i18n.language)}
          </option>
        ))}
      </select>
    </span>
  );
}

/** "Learning Turkish · Explanations in English", beside the title of the screen. Nothing before there is a language. */
export function LearningContextPill({ className }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const now = useContext(LearningContext)?.now ?? null;
  if (now === null || now.lang === null) return null;
  return (
    <p
      className={cn(
        'items-center gap-1.5 rounded-full border bg-surface-subtle px-3 py-1 text-xs whitespace-nowrap text-muted-foreground',
        className,
      )}
    >
      <Languages className="size-3.5 shrink-0" aria-hidden="true" />
      <span>
        <Fill text={t('learning.context', { language: SLOT })}>
          <b className="font-semibold text-foreground">{languageName(now.lang, i18n.language)}</b>
        </Fill>
        <span className="hidden lg:inline">
          {' · '}
          {t('learning.explained', { language: languageName(now.explainIn, i18n.language) })}
        </span>
      </span>
    </p>
  );
}
