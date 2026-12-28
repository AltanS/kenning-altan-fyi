/** The written voice of the tutor: the forms of a word as a table, everything else as a paragraph. */
import { useTranslation } from 'react-i18next';

import { UnitLink } from '#app/components/page/unit-link';
import { ExplainText } from '#app/components/practice/text/explain-text';
import { InkedText } from '#app/components/practice/text/target-text';
import type { TutorBlock } from '#app/lib/ai/tutor/contracts';
import { plain, type Lang } from '#app/lib/lang';

export type WrittenBlock = Extract<TutorBlock, { kind: 'written' }>;

export const isWritten = (block: TutorBlock): block is WrittenBlock => block.kind === 'written';

/** "{okul|lar|} plural": one form in braces, and what it says. */
const FORM_ROW = /^\{([^{}]+)\}\s+([^{}]+)$/u;

export function formRow(text: string): { form: string; says: string } | null {
  const [, form, says] = FORM_ROW.exec(text) ?? [];
  return form === undefined || says === undefined ? null : { form, says };
}

export interface WrittenVoiceProps {
  blocks: readonly WrittenBlock[];
  lang: Lang;
  /** The rows that lead to a rule card. Not on the card itself. They need the page services of Translate and Saved. */
  hasLinks: boolean;
}

export function WrittenVoice({ blocks, lang, hasLinks }: WrittenVoiceProps) {
  const { t } = useTranslation('tutor');
  const rows = blocks.flatMap((block) => formRow(block.text) ?? []);
  const texts = blocks.filter((block) => formRow(block.text) === null).map((block) => block.text);
  const units = hasLinks ? [...new Set(blocks.flatMap((block) => block.unitId ?? []))] : [];
  return (
    <div>
      {blocks.some((block) => block.from === 'word-list') && (
        <p className="text-sm font-semibold">{t('ask.written')}</p>
      )}
      {texts.map((text) => (
        <p key={text} className="mt-2 max-w-[60ch]">
          <ExplainText text={plain(text)} lang={lang} />
        </p>
      ))}
      {rows.length > 0 && (
        <ul className="mt-2 border-t">
          {rows.map(({ form, says }) => (
            <li key={form + says} className="grid grid-cols-[minmax(0,9rem)_1fr] gap-x-4 border-b py-2.5">
              <span lang={lang} className="font-mono wrap-anywhere text-target">
                <InkedText text={form} />
              </span>
              <span className="text-sm text-muted-foreground">{says}</span>
            </li>
          ))}
        </ul>
      )}
      {units.map((unitId) => (
        <UnitLink key={unitId} unitId={unitId} lang={lang} />
      ))}
    </div>
  );
}
