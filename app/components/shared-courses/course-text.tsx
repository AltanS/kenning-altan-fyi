/**
 * A whole course as plain text, for the person who decides whether it may be public.
 *
 * EVERY FIELD STANDS HERE, right and wrong answers too, and nothing is made to look nice. Bars and braces that a
 * lesson turns into colours are shown as they were typed. A text that this page hides is a text that nobody read.
 * React writes all of it as text, so a tag in it is a tag to read and not one that runs. Lists that may hold the
 * same line twice are joined into one text, because React may leave out the second child with the same key.
 */
import type { ReactNode } from 'react';

import type { OwnCourse, OwnItem, OwnPart } from '#app/lib/own-course/format';

function Line({ label, children }: { label: string; children: ReactNode }) {
  return (
    <p className="whitespace-pre-line break-words">
      <span className="text-muted-foreground">{label}: </span>
      {children}
    </p>
  );
}

function ItemText({ item }: { item: OwnItem }) {
  return (
    <li className="space-y-1 border-t py-3">
      <p className="font-mono text-xs text-muted-foreground">
        {item.id}, {item.type}
      </p>
      {item.before !== null && <Line label="Before">{`${item.before.who}: ${item.before.text} = ${item.before.meaning}`}</Line>}
      {item.situation !== null && <Line label="Situation">{item.situation}</Line>}
      <Line label="Meaning">{item.meaning}</Line>
      {(item.type === 'gap' || item.type === 'choose') && <Line label="Sentence">{item.sentence}</Line>}
      {(item.type === 'gap' || item.type === 'choose') && item.hint !== null && <Line label="Hint">{item.hint}</Line>}
      {item.type === 'order' && <Line label="Chips">{item.chips.join(' / ')}</Line>}
      <Line label="Right">{item.answers.join(' / ')}</Line>
      {item.wrong.length > 0 && <Line label="Wrong">{item.wrong.map(({ answer, mistake }) => `${answer} (${mistake})`).join(' / ')}</Line>}
      {item.other.length > 0 && <Line label="Other">{item.other.map(({ answer, says }) => `${answer} = ${says}`).join(' / ')}</Line>}
      {item.why !== null && <Line label="Why">{item.why}</Line>}
    </li>
  );
}

function RuleText({ rule }: { rule: OwnPart['rule'] }) {
  const { short, body, table, examples, mixUp } = rule;
  return (
    <div className="space-y-1">
      <Line label="Rule">{short}</Line>
      <Line label="Text">{body}</Line>
      {table !== null && <Line label="Table">{[table.head, ...table.rows].map((row) => row.join(' ; ')).join('\n')}</Line>}
      <Line label="Examples">{examples.map(({ target, meaning }) => `${target} = ${meaning}`).join('\n')}</Line>
      {mixUp !== null && (
        <Line label="Mixed up">{[mixUp.one, mixUp.other].map(({ target, meaning, says }) => `${target} = ${meaning} ${says}`).join('\n')}</Line>
      )}
    </div>
  );
}

function PartText({ part }: { part: OwnPart }) {
  const { id, title, goal, rule, mistakes, words, items } = part;
  return (
    <section className="space-y-2 border-t pt-4">
      <h4 className="font-semibold">
        Part {id}: {title}
      </h4>
      <Line label="Goal">{goal}</Line>
      <RuleText rule={rule} />
      {mistakes.map((mistake) => (
        <Line key={mistake.id} label={`Mistake ${mistake.id}`}>
          {mistake.say}
        </Line>
      ))}
      {words.length > 0 && <Line label="Words">{words.map(({ word, meaning }) => `${word} = ${meaning}`).join('\n')}</Line>}
      <ul>
        {items.map((item) => (
          <ItemText key={item.id} item={item} />
        ))}
      </ul>
    </section>
  );
}

export function CourseText({ course }: { course: OwnCourse }) {
  const { goal, name, assumes, tags, notHere, rough, parts, dialogue, madeBy, checked } = course;
  return (
    <div className="space-y-4 text-sm">
      <div className="space-y-1">
        <Line label="Goal">{goal}</Line>
        <Line label="Topic">{name}</Line>
        {assumes.length > 0 && <Line label="Assumes">{assumes.join('\n')}</Line>}
        {tags.length > 0 && <Line label="Tags">{tags.join(', ')}</Line>}
        {notHere !== '' && <Line label="Not in this course">{notHere}</Line>}
        {rough && <Line label="Marked">rough words</Line>}
        <Line label="Made by">
          {madeBy.advanced}, checked by {madeBy.fast ?? 'no second model'}, on {madeBy.day}, prompt {madeBy.promptVersion}
        </Line>
        <Line label="Checks, as the sender says">
          {checked.solvedBlind} solved without the key, {checked.changed} changed, {checked.dropped} dropped, {checked.keptAgainst} kept against the second reader
        </Line>
      </div>
      {parts.map((part) => (
        <PartText key={part.id} part={part} />
      ))}
      {dialogue !== null && (
        <Line label={`Dialogue, ${dialogue.title}`}>
          {[dialogue.setting, ...dialogue.lines.map(({ who, text, meaning }) => `${who}: ${text} = ${meaning}`)].join('\n')}
        </Line>
      )}
    </div>
  );
}
