/** Why a question got no answer, in the words of the tutor, and at most two ways on. */
import { TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import type { AiProblem, ProviderId } from '#app/lib/ai/model/port';
import { placeName, type ModelWho } from './model-line';
import { QuietButton } from './quiet-button';

/** 'not-connected' is the state without a model, and 'stopped' is the learner's own doing. */
export type ShownProblem = Exclude<AiProblem, 'not-connected' | 'stopped'>;

type Way = 'again' | 'settings' | 'pay' | 'more' | 'close';

interface ProblemRow {
  /** A key of "tutor", or of another file with its name. */
  text: string;
  ways: readonly Way[];
}

const NO_ANSWER = { text: 'problem.refused', ways: [] } as const;
const BUSY = { text: 'problem.busy', ways: ['again'] } as const;
const NOT_ALLOWED = { text: 'ask.notAllowed', ways: ['settings'] } as const;
const STOPPED = { text: 'problem.stopped', ways: ['again'] } as const;

const PROBLEMS = {
  'needs-key': { text: 'ask.needsKey', ways: ['settings'] },
  'key-rejected': { text: 'problem.key', ways: ['settings'] },
  'no-funds': { text: 'problem.noFunds', ways: ['pay', 'again'] },
  'rate-limited': BUSY,
  overloaded: BUSY,
  'model-not-found': { text: 'problem.gone', ways: ['settings'] },
  refused: { text: 'problem.declined', ways: ['more'] },
  'cut-off': NO_ANSWER,
  unreadable: NO_ANSWER,
  'too-long': { text: 'problem.tooLong', ways: ['close'] },
  offline: { text: 'problem.offline', ways: ['again'] },
  unreachable: { text: 'problem.unreachable', ways: ['again', 'settings'] },
  'permission-needed': NOT_ALLOWED,
  'permission-denied': NOT_ALLOWED,
  opaque: { text: 'ask.noReason', ways: ['pay', 'again'] },
  'not-supported': { text: 'ask.notSupported', ways: ['settings'] },
  'other-tab': { text: 'explain:otherTab', ways: ['again'] },
  'not-installed': { text: 'ask.notInstalled', ways: ['settings'] },
  'no-language': { text: 'problem.noLanguage', ways: ['settings'] },
  'device-failed': STOPPED,
  failed: STOPPED,
} as const satisfies Record<ShownProblem, ProblemRow>;

/** Where a learner puts money in. A place without one costs none, or we do not know its page. */
const ACCOUNT_PAGES = new Map<ProviderId, string>([
  ['openrouter', 'https://openrouter.ai/credits'],
  ['anthropic', 'https://platform.claude.com'],
  ['openai', 'https://platform.openai.com'],
  ['google', 'https://aistudio.google.com'],
  ['mistral', 'https://console.mistral.ai'],
]);

const LINK = 'inline-flex min-h-11 items-center text-sm text-brand-ink underline underline-offset-4 hover:no-underline';

/** A sentence instead of an answer, with its links. It is said aloud, because the learner waits for it. */
export function AskNotice({ text, isWarning = false, children }: { text: string; isWarning?: boolean; children?: ReactNode }) {
  return (
    <div className={isWarning ? 'rounded-xl border border-dashed border-miss-border bg-miss-subtle px-4 py-3' : undefined}>
      <output className="flex max-w-[60ch] items-start gap-2 text-sm">
        {isWarning && <TriangleAlert className="mt-0.5 size-4 shrink-0 text-miss" aria-hidden="true" />}
        <span className="min-w-0">{text}</span>
      </output>
      <div className="flex flex-wrap items-center gap-x-5">{children}</div>
    </div>
  );
}

export interface AskProblemProps {
  problem: ShownProblem;
  who: ModelWho;
  onAgain: () => void;
  onClose: () => void;
  /** Left out where there is no field for another question. */
  onMore?: () => void;
  /** false after a button that asks by itself: there are no words that could stay. */
  hasWords?: boolean;
}

export function AskProblem({ problem, who, onAgain, onClose, onMore, hasWords = true }: AskProblemProps) {
  const { t } = useTranslation('tutor');
  const row: ProblemRow = PROBLEMS[problem];
  const name = placeName(who);
  const text = problem === 'offline' && !hasWords ? 'ask.offline' : row.text;
  const page = ACCOUNT_PAGES.get(who.provider);
  const wayOn = (way: Way): ReactNode => {
    switch (way) {
      case 'again':
        return <QuietButton onClick={onAgain}>{t('problem.again')}</QuietButton>;
      case 'settings':
        return (
          <Link to="/settings#ai" className={LINK}>
            {t('problem.settings')}
          </Link>
        );
      case 'pay':
        return (
          page !== undefined && (
            <a href={page} target="_blank" rel="noreferrer" className={LINK}>
              {t('ask.pay', { provider: name })}
            </a>
          )
        );
      case 'more':
        return onMore !== undefined && <QuietButton onClick={onMore}>{t('ask.more')}</QuietButton>;
      case 'close':
        return <QuietButton onClick={onClose}>{t('ask.close')}</QuietButton>;
    }
  };
  return (
    <AskNotice text={t(text, { name, provider: name, model: who.model })} isWarning>
      {row.ways.map((way) => (
        <span key={way} className="contents">
          {wayOn(way)}
        </span>
      ))}
    </AskNotice>
  );
}
