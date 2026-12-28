/** The labelled answers about one word, in the order of trust. They stand under each other and are never merged. */
import type { TFunction } from 'i18next';
import { BookOpen } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { LangNotes } from '#app/components/lang-notes';
import { Link } from '#app/components/link';
import { SourceMark } from '#app/components/page/source-mark';
import { useUnitTitle } from '#app/components/page/use-unit-title';
import type { FormMatch, ListSense, WordAnswer, WordLayer } from '#app/lib/dictionary/contracts';
import { plain, type Lang, type MarkedPart } from '#app/lib/lang';
import { groupBy } from '#app/lib/page/group-by';
import { headOf } from '#app/lib/page/learner-word';
import { slotLabel } from '#app/lib/page/slot-label';
import { cn } from '#app/lib/utils';

type Layer<S extends WordLayer['source']> = Extract<WordLayer, { source: S }>;

export function Senses({ senses, lang, into }: { senses: readonly ListSense[]; lang: Lang; into: Lang }) {
  const isNumbered = senses.length > 1;
  return (
    <ol className="mt-2">
      {senses.map((sense, index) => (
        <li key={sense.conceptId} className="flex gap-2.5 py-1">
          {isNumbered && (
            <span aria-hidden="true" className="min-w-3 pt-0.5 text-sm text-muted-foreground">
              {index + 1}
            </span>
          )}
          <span>
            <span lang={into} className="font-medium">
              {sense.gloss}
            </span>
            {sense.hint !== null && <span className="text-sm text-muted-foreground"> {sense.hint}</span>}
            <LangNotes notes={sense.notes} />
            {sense.example !== null && (
              <span className="block text-sm">
                <span lang={lang}>{plain(sense.example.target)}</span>{' '}
                <span lang={into} className="text-muted-foreground">
                  {sense.example.gloss}
                </span>
              </span>
            )}
          </span>
        </li>
      ))}
    </ol>
  );
}

/** "hesab + ı" for a stem with one ending. A form that changes inside is written in one piece, its new letters inked. */
function Parts({ parts, lang }: { parts: readonly MarkedPart[]; lang: Lang }) {
  const [stem, ending] = parts;
  const isStemAndEnding = parts.length === 2 && stem?.inked === false && ending?.inked === true;
  return (
    <p lang={lang} className="mt-0.5 mb-1 font-mono text-lg">
      {parts.map((part) => (
        <span
          key={`${part.inked ? 'ink' : 'stem'} ${part.text}`}
          className={cn(
            part.inked && 'font-bold text-target',
            part.inked && !isStemAndEnding && 'underline decoration-2 underline-offset-4',
          )}
        >
          {isStemAndEnding && part.inked && <span className="px-1.5 font-normal text-muted-foreground">+</span>}
          {part.text}
        </span>
      ))}
    </p>
  );
}

function RuleLink({ unitId, lang }: { unitId: string; lang: Lang }) {
  const { t } = useTranslation('word');
  const title = useUnitTitle(lang, unitId);
  if (title === null) return null;
  return (
    <Link
      to={`/practice/course/${unitId}`}
      className="inline-flex min-h-11 items-center text-sm underline underline-offset-4 hover:no-underline"
    >
      {t('sameEnding', { title })}
    </Link>
  );
}

function labelOf(form: FormMatch, lang: Lang, t: TFunction<'word'>) {
  const label = slotLabel(lang, form.slot);
  if (label === null) return { person: null, text: t('formOther', { word: form.lemma }) };
  return { person: label.person ?? null, text: t(label.key) };
}

/** How the tapped form is built. Two readings of one spelling both stand here: the code cannot know which one it is. */
export function Forms({ forms, lang, className }: { forms: readonly FormMatch[]; lang: Lang; className?: string }) {
  const { t } = useTranslation('word');
  if (forms.length === 0) return null;
  const builds = [...groupBy(forms, (form) => `${form.lemma} ${form.parts.map((part) => part.text).join('+')}`)];
  return (
    <div className={cn('rounded-xl border border-dotted border-hint-border bg-hint-subtle px-4 py-3', className)}>
      <p className="flex items-center gap-1.5 text-xs font-semibold text-hint">
        <BookOpen className="size-3.5 shrink-0" aria-hidden="true" />
        {t('formLabel')}
      </p>
      {builds.map(([key, readings]) => (
        <div key={key}>
          <Parts parts={readings[0]?.parts ?? []} lang={lang} />
          {readings.length > 1 && <p className="text-sm text-muted-foreground">{t('formTwo')}</p>}
          <ul>
            {readings.map((form) => {
              const { person, text } = labelOf(form, lang, t);
              return (
                <li key={form.slot} className="text-sm">
                  {person !== null && (
                    <>
                      <span lang={lang} className="font-mono">
                        {person}
                      </span>
                      {', '}
                    </>
                  )}
                  {text}
                  {form.unitId !== null && (
                    <span className="block">
                      <RuleLink unitId={form.unitId} lang={lang} />
                    </span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

/** One word of the list. A second word with the same spelling repeats its own head. */
export function ListLayer({ layer, answer, isFirst }: { layer: Layer<'list'>; answer: WordAnswer; isFirst: boolean }) {
  const { t } = useTranslation('word');
  const { lang, into } = answer;
  const forms = answer.forms.filter((form) => form.lemma === layer.lemma);
  return (
    <div className={cn(!isFirst && 'mt-3 border-t pt-3')}>
      {!isFirst && (
        <p>
          <span lang={lang} className="mr-2 font-mono font-semibold text-target">
            {headOf(layer)}
          </span>
          <span className="text-sm text-muted-foreground">{t(`pos.${layer.pos}`)}</span>
        </p>
      )}
      {/* The meanings, and beside them the form where there is room. */}
      <div className="grid items-start gap-x-6 gap-y-3 @2xl:grid-cols-2">
        <div className="min-w-0">
          <Senses senses={layer.senses} lang={lang} into={into} />
          {layer.plural !== null && (
            <p className="mt-2 text-sm">
              <span className="text-muted-foreground">{t('plural')}</span>{' '}
              <span lang={lang} className="font-mono text-target">
                {layer.plural}
              </span>
            </p>
          )}
        </div>
        <Forms forms={isFirst ? forms : []} lang={lang} className="@2xl:mt-3" />
      </div>
    </div>
  );
}

/** Whose words these are: the file that the reader added. */
export function DeviceNote({ layer, className }: { layer: Layer<'device'>; className?: string }) {
  const { t } = useTranslation('word');
  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-1', className)}>
      <SourceMark source="device" />
      <span className="text-xs text-muted-foreground">
        {t('sourceDeviceHint')} {layer.attribution}
      </span>
    </div>
  );
}

/** That a program made it and that it can be wrong. This one is never behind a tap. */
export function GuessNote({ className }: { className?: string }) {
  const { t } = useTranslation('word');
  return (
    <div className={className}>
      <SourceMark source="guess" />
      <p className="mt-1.5 text-xs text-muted-foreground">{t('sourceGuessHint')}</p>
    </div>
  );
}

export function DeviceLayer({ layer, into, className }: { layer: Layer<'device'>; into: Lang; className?: string }) {
  return (
    <div className={className}>
      <p lang={into} className="font-mono">
        {layer.translations.join(', ')}
      </p>
      <DeviceNote layer={layer} className="mt-2" />
    </div>
  );
}

export function GuessLayer({ layer, into, className }: { layer: Layer<'guess'>; into: Lang; className?: string }) {
  return (
    <div className={className}>
      <p lang={into} className="font-mono text-lg">
        {layer.text}
      </p>
      <GuessNote className="mt-1.5" />
    </div>
  );
}
