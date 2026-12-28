import { HardDrive, TriangleAlert, WifiOff, type LucideIcon } from 'lucide-react';
import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { NoteBox } from '#app/components/page/note-box';
import { usePairName } from '#app/components/page/use-pair-name';
import { WaitWords } from '#app/components/page/wait-words';
import { Button } from '#app/components/ui/button';
import { megabytes } from '#app/lib/page/sizes';
import type { RunState, StopReason } from '#app/lib/page/translate-run';

type Stopped = Extract<RunState, { step: 'stopped' }>;

interface Message {
  icon: LucideIcon;
  title: string;
  body: string;
  isWarning: boolean;
  /** 'none' where the same tap would end the same way. */
  action: 'again' | 'storage' | 'none';
}

interface MessageInput {
  stopped: Stopped;
  pair: string;
  language: string;
  t: TFunction<['states', 'common']>;
}

function stoppedTitle({ stopped: { bytes, progress }, pair, language, t }: MessageInput): string {
  if (bytes === null) return t('packFailedUnsized', { pair });
  return t('packFailedTitle', { done: megabytes(bytes * progress, language), total: megabytes(bytes, language) });
}

function messageFor(input: MessageInput): Message {
  const { stopped, pair, language, t } = input;
  const { bytes } = stopped;
  const engine: Message = {
    icon: TriangleAlert,
    title: t('engineTitle'),
    body: t('engineBody'),
    isWarning: true,
    action: 'again',
  };
  const messages = {
    network: {
      icon: TriangleAlert,
      title: stoppedTitle(input),
      body: t('packFailedBody'),
      isWarning: true,
      action: 'again',
    },
    hash: { icon: TriangleAlert, title: t('packHash'), body: t('packFailedBody'), isWarning: true, action: 'again' },
    offline: {
      icon: WifiOff,
      title: t('packOfflineTitle', { pair }),
      body: t('packOfflineBody'),
      isWarning: false,
      action: 'none',
    },
    'no-room': {
      icon: HardDrive,
      title:
        bytes === null ?
          t('fullUnsized')
        : t('fullTitle', { size: t('common:common.mb', { n: megabytes(bytes, language) }) }),
      body: t('fullBody'),
      isWarning: true,
      action: 'storage',
    },
    evicted: {
      icon: HardDrive,
      title: t('evictedTitle', { pair }),
      body: t('evictedBody'),
      isWarning: false,
      action: 'again',
    },
    unsupported: {
      icon: TriangleAlert,
      title: t('unsupportedTitle'),
      body: t('unsupportedBody'),
      isWarning: true,
      action: 'none',
    },
    'too-little-memory': {
      icon: TriangleAlert,
      title: t('memoryTitle'),
      body: t('memoryBody'),
      isWarning: true,
      action: 'again',
    },
    engine,
    // These belong to a download that waits or to the language model. When one ends a translation, the text is still there.
    'other-tab': engine,
    'device-lost': engine,
    'not-isolated': engine,
    'needs-tap': engine,
    metered: engine,
  } satisfies Record<StopReason, Message>;
  return messages[stopped.reason];
}

export function StoppedNote({ stopped, onAgain }: { stopped: Stopped; onAgain: () => void }) {
  const { t, i18n } = useTranslation(['states', 'common']);
  const pair = usePairName(stopped.request);
  const { icon, title, body, isWarning, action } = messageFor({ stopped, pair, language: i18n.language, t });
  return (
    <div className="min-w-0">
      <NoteBox icon={icon} title={title} body={body} isWarning={isWarning}>
        {action === 'again' && (
          <Button type="button" variant="outline" className="h-11" onClick={onAgain}>
            {t('common:common.tryAgain')}
          </Button>
        )}
        {action === 'storage' && (
          <Button asChild variant="outline" className="h-11">
            <Link to="/settings">{t('fullAction')}</Link>
          </Button>
        )}
      </NoteBox>
      <WaitWords request={stopped.request} className="pt-4" />
    </div>
  );
}
