/** An answer, a talk or a single suggestion that the learner kept, with the model that wrote it. */
import { BookOpen } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { Link } from '#app/components/link';
import { AskWord } from '#app/components/model/ask-word';
import { CardLinks } from '#app/components/model/card-links';
import { HINT_BOX } from '#app/components/model/hint-box';
import { TutorText } from '#app/components/model/model-answer';
import { ModelLine, WentLine, type InfoGroup } from '#app/components/model/model-line';
import { useTutorServices } from '#app/components/model/tutor-services';
import { isWritten, WrittenVoice } from '#app/components/model/written-voice';
import { DevicePageServices } from '#app/components/page/device-page-services';
import { rulePath } from '#app/components/practice/own/paths';
import { SuggestionText } from '#app/components/practice/talk/suggestions';
import { TalkScript } from '#app/components/practice/talk/talk-script';
import type { TutorMove } from '#app/lib/ai/tutor/ask-table';
import type { AnchorKind, ModelMark, TutorNoteBody } from '#app/lib/ai/tutor/contracts';
import type { Lang } from '#app/lib/lang';
import { writeFragment } from '#app/lib/shell/contract';
import { cardsOf, onlySuggestion } from './notes-model';

/** The numbers of our tests are per move, and a note keeps the thing that it is about. */
const MOVES = {
  word: 'ask-word',
  sentence: 'ask-sentence',
  rule: 'ask-rule',
  miss: 'explain-miss',
  week: 'week-lesson',
  scene: 'talk-scene',
  free: 'talk-free',
} as const satisfies Record<AnchorKind, TutorMove>;

interface MarkProps {
  mark: ModelMark;
  move: TutorMove;
  group: InfoGroup;
  lang: Lang;
}

/** The mark keeps no numbers: they are of today, and the model may have been tested since. */
export function NoteMark({ mark, move, group, lang }: MarkProps) {
  const { tutor } = useTutorServices();
  const { family, cls } = mark;
  return (
    <>
      <ModelLine who={mark} info={tutor.infoOf({ family, cls, move, lang })} group={group} />
      <WentLine who={mark} />
    </>
  );
}

const LINK = 'inline-flex min-h-11 items-center gap-2.5 text-sm underline underline-offset-4 hover:no-underline';

function AboutLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className={LINK}>
      <BookOpen className="size-4 shrink-0" aria-hidden="true" />
      <span className="min-w-0 wrap-anywhere">{children}</span>
    </Link>
  );
}

/** The place that the question was asked at. null where the title says it, or where there is no page for it. */
function aboutOf({ anchor, question }: TutorNoteBody, explain: Lang, openRule: string): ReactNode {
  switch (anchor.kind) {
    case 'word':
      return (
        <AboutLink to={'/' + writeFragment({ q: anchor.lemma, from: anchor.lang, to: explain })}>
          <AskWord textKey="page.lookUp" word={anchor.lemma} lang={anchor.lang} />
        </AboutLink>
      );
    case 'sentence':
      return (
        <AboutLink to={'/' + writeFragment({ q: anchor.text, from: anchor.lang, to: anchor.translationLang })}>
          <span lang={anchor.lang}>{anchor.text}</span>
        </AboutLink>
      );
    case 'rule':
      return <AboutLink to={rulePath(anchor.unitId)}>{openRule}</AboutLink>;
    case 'miss':
      return question === null ? null : <p lang={anchor.lang} className="py-2.5 text-sm">{anchor.right}</p>;
    case 'week':
    case 'scene':
    case 'free':
      return null;
  }
}

function About({ note, explain }: TutorNoteProps) {
  const { t } = useTranslation(['tutor', 'course']);
  const about = aboutOf(note, explain, t('course:openRule'));
  if (about === null) return null;
  return (
    <div className="mt-4 border-t pt-3">
      <p className="text-xs text-muted-foreground">{t('tutor:page.about')}</p>
      {about}
    </div>
  );
}

function AnswerNote({ note, explain }: TutorNoteProps) {
  const { anchor, blocks } = note;
  const { lang } = anchor;
  const written = blocks.filter(isWritten);
  const cards = cardsOf(note);
  return (
    <div>
      <div lang={explain} className="grid gap-4">
        {written.length > 0 && <WrittenVoice blocks={written} lang={lang} hasLinks={false} />}
        {blocks.map(
          (block) =>
            block.kind === 'model' && (
              <div key={block.text} className={HINT_BOX}>
                <TutorText sentences={block.text.split('\n').filter((line) => line.trim() !== '')} lang={lang} />
                <NoteMark mark={block.mark} move={MOVES[anchor.kind]} group="answers" lang={lang} />
              </div>
            ),
        )}
      </div>
      {/* Only a note with a card asks for the course of this device. */}
      {cards.length > 0 && (
        <DevicePageServices>
          <CardLinks unitIds={cards} lang={lang} />
        </DevicePageServices>
      )}
      <About note={note} explain={explain} />
    </div>
  );
}

function TalkNote({ note, talk, mark }: { note: TutorNoteBody; talk: NonNullable<TutorNoteBody['talk']>; mark: ModelMark }) {
  const { t } = useTranslation('tutor');
  const { kind, lang } = note.anchor;
  const entries = talk.lines.map(({ who, text }, id) => ({ id, kind: who, text }));
  return (
    <div className="max-w-3xl">
      <TalkScript entries={entries} partner={mark.model} playedBy={mark.model} lang={lang} />
      <NoteMark mark={mark} move={MOVES[kind]} group="lines" lang={lang} />
      {talk.suggestions.length > 0 && (
        <section className="mt-8">
          <h3 className="pb-2 text-sm font-semibold">{t('talk.from', { model: mark.model })}</h3>
          <ol className="border-t">
            {talk.suggestions.map((suggestion) => (
              <li key={suggestion.id} className="border-b py-4 last:border-b-0">
                <SuggestionText suggestion={suggestion} lang={lang} />
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

export interface TutorNoteProps {
  note: TutorNoteBody;
  /** The language that the tutor explained in. */
  explain: Lang;
}

export function TutorNoteView({ note, explain }: TutorNoteProps) {
  const { talk, blocks, anchor } = note;
  const mark = blocks.find((block) => block.kind === 'model')?.mark;
  const suggestion = onlySuggestion(note);
  if (talk === null || mark === undefined) return <AnswerNote note={note} explain={explain} />;
  if (suggestion === null) return <TalkNote note={note} talk={talk} mark={mark} />;
  return (
    <div>
      <SuggestionText suggestion={suggestion} lang={anchor.lang} />
      <NoteMark mark={mark} move="corrections" group="suggestions" lang={anchor.lang} />
    </div>
  );
}
