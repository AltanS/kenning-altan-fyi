/** The nine planted errors of the design's validator, each of which the checks must report. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import type { ExerciseItem, Unit } from '../../../app/lib/tutor/types.ts';
import { messages, outcomesOf, readUnit, writeTree } from './harness.ts';

function itemOfType<Type extends ExerciseItem['type']>(unit: Unit, type: Type): Extract<ExerciseItem, { type: Type }> {
  const found = unit.items.find((item): item is Extract<ExerciseItem, { type: Type }> => item.type === type);
  assert.ok(found, `the fixture has a ${type} item`);
  return found;
}

async function findingsAfter(damage: (unit: Unit) => void): Promise<string[]> {
  const unit = readUnit('tr');
  damage(unit);
  const outcomes = await outcomesOf(writeTree(unit));
  return (['schema', 'keys', 'forms'] as const).flatMap((check) => messages(outcomes, check).map((message) => `${check} ${message}`));
}

function assertOne(findings: readonly string[], pattern: RegExp): void {
  assert.ok(findings.some((finding) => pattern.test(finding)), `no finding matches ${pattern} in:\n${findings.join('\n')}`);
}

describe('planted errors', () => {
  it('passes the untouched units', async () => {
    assert.deepEqual(await findingsAfter(() => undefined), []);
    const german = await outcomesOf(writeTree(readUnit('de')));
    assert.deepEqual([...messages(german, 'schema'), ...messages(german, 'keys')], []);
  });

  it('a wrong Turkish key', async () => {
    const findings = await findingsAfter((unit) => {
      const form = itemOfType(unit, 'form');
      form.accepted = [`${form.lemma}de`];
    });
    assertOne(findings, /forms .*the rule gives/u);
  });

  it('a wrong answer that names the wrong tag', async () => {
    const findings = await findingsAfter((unit) => {
      const [first, second] = itemOfType(unit, 'form').wrong;
      assert.ok(first && second);
      [first.tag, second.tag] = [second.tag, first.tag];
    });
    assertOne(findings, /forms .*is not the form for/u);
  });

  it('a wrong answer equal to a key', async () => {
    const findings = await findingsAfter((unit) => {
      const item = itemOfType(unit, 'translate');
      const [wrong] = item.wrong;
      assert.ok(wrong);
      wrong.answer = item.accepted[0] ?? '';
    });
    assertOne(findings, /keys .*does not give/u);
  });

  it('a missing chip', async () => {
    const findings = await findingsAfter((unit) => {
      itemOfType(unit, 'order').tokens.pop();
    });
    assertOne(findings, /keys .*chips do not make/u);
  });

  it('a missing gloss', async () => {
    const findings = await findingsAfter((unit) => {
      delete itemOfType(unit, 'gap').gloss.es;
    });
    assertOne(findings, /schema .*no gloss in es/u);
  });

  it('a sentence without its gap', async () => {
    const findings = await findingsAfter((unit) => {
      const gap = itemOfType(unit, 'gap');
      gap.sentence = gap.sentence.replace('___', 'x');
    });
    assertOne(findings, /schema .*not exactly one gap/u);
  });

  it('one option only', async () => {
    const findings = await findingsAfter((unit) => {
      itemOfType(unit, 'choose').wrong.splice(1);
    });
    assertOne(findings, /schema .*two or three wrong options/u);
  });

  it('an unknown tag', async () => {
    const findings = await findingsAfter((unit) => {
      const [wrong] = itemOfType(unit, 'gap').wrong;
      assert.ok(wrong);
      wrong.tag = 'tr.case.nowhere';
    });
    assertOne(findings, /schema tr\.case\.nowhere: tag is not in tags\.json/u);
  });

  it('a long dash', async () => {
    const findings = await findingsAfter((unit) => {
      unit.title.en = `${unit.title.en} \u2014 more`;
    });
    assertOne(findings, /schema title\.en: long dash/u);
  });
});

describe('the bar rule', () => {
  const rule = async (damage: (unit: Unit) => void): Promise<string[]> => findingsAfter(damage);

  it('takes paired bars in a rule example', async () => {
    const findings = await rule((unit) => {
      const [example] = unit.rule.examples;
      assert.ok(example);
      example.target = 'Okul|a| gidiyorum.';
    });
    assert.deepEqual(findings, []);
  });

  it('refuses an odd number of bars', async () => {
    const findings = await rule((unit) => {
      const [example] = unit.rule.examples;
      assert.ok(example);
      example.target = 'Okula| gidiyorum.';
    });
    assertOne(findings, /odd number of bars/u);
  });

  it('refuses a bar in an answer outside a choice', async () => {
    const findings = await rule((unit) => {
      itemOfType(unit, 'form').accepted.push('okul|a|');
    });
    assertOne(findings, /ink bar in an answer/u);
  });

  it('refuses a bar where nothing is inked', async () => {
    const findings = await rule((unit) => {
      unit.title.en = 'Where |to|';
    });
    assertOne(findings, /ink bar where nothing is inked/u);
  });
});
