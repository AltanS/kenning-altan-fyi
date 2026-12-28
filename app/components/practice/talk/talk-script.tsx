/** The lines of a talk, as a page of a play: a name, a line, a name, a line. No bubbles. */
import { Cpu, Info } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import type { Lang } from '#app/lib/lang';
import { cn } from '#app/lib/utils';
import { TONE_BOX } from '../ui/tones';
import { ScriptLine } from './script-line';
import type { TalkEntry } from './talk-state';

type Partner = Pick<TalkScriptProps, 'partner' | 'playedBy'>;

const SAID = 'mt-1 font-mono text-lg leading-snug wrap-anywhere';

/** The name of the other person. The sign of a model stands beside it, and its name is said aloud. */
function PartnerName({ partner, playedBy }: Partner) {
  return (
    <>
      {partner}
      {playedBy !== partner && <span className="sr-only"> ({playedBy})</span>}
    </>
  );
}

function ScriptEntry({ entry, partner, playedBy, lang }: Partner & { entry: TalkEntry; lang: Lang }) {
  const { t } = useTranslation(['talk', 'explain']);
  switch (entry.kind) {
    case 'aside': {
      const text =
        entry.aside === 'language-question' ?
          t('explain:talkAboutLanguage', { name: partner })
        : t('explain:talkOffScene', { name: partner });
      return (
        <p className={cn('flex items-start gap-2 rounded-xl px-4 py-3 text-sm', TONE_BOX.hint)}>
          <Info aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-hint" />
          <span className="min-w-0">{text}</span>
        </p>
      );
    }
    case 'learner':
      return (
        <ScriptLine isOwn name={t('you')}>
          <p lang={lang} className={SAID}>
            {entry.text}
          </p>
        </ScriptLine>
      );
    case 'partner':
      return (
        <ScriptLine isOwn={false} icon={Cpu} name={<PartnerName partner={partner} playedBy={playedBy} />}>
          <p lang={lang} className={SAID}>
            {entry.text}
          </p>
        </ScriptLine>
      );
  }
}

export interface TalkScriptProps {
  entries: readonly TalkEntry[];
  /** The name in the scene, or the name of the model in a free talk. */
  partner: string;
  /** The name of the model. Said aloud beside the name of a person in a scene. */
  playedBy: string;
  lang: Lang;
  isWaiting?: boolean;
}

export function TalkScript({ entries, partner, playedBy, lang, isWaiting = false }: TalkScriptProps) {
  const { t } = useTranslation('talk');
  return (
    <ol aria-label={t('scriptLabel')} aria-live="polite" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      {entries.map((entry) => (
        <li key={entry.id}>
          <ScriptEntry entry={entry} partner={partner} playedBy={playedBy} lang={lang} />
        </li>
      ))}
      {isWaiting && (
        <li>
          <ScriptLine isOwn={false} icon={Cpu} name={<PartnerName partner={partner} playedBy={playedBy} />}>
            <p className="mt-1 text-sm text-muted-foreground">{t('writing')}</p>
          </ScriptLine>
        </li>
      )}
    </ol>
  );
}
