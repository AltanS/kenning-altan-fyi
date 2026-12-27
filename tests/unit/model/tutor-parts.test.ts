/** The parts that every screen with the tutor is made of. */
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createElement } from 'react';

import { AskField, type AskFieldProps } from '#app/components/model/ask-field';
import { AskProblem, type ShownProblem } from '#app/components/model/ask-problem';
import { ModelOnItsWay } from '#app/components/model/ask-waiting';
import { DoneLinks, KeptLinks, ModelAnswer, WritingLinks } from '#app/components/model/model-answer';
import { ModelLine, PlaceLine, WentLine, type InfoGroup, type ModelWho } from '#app/components/model/model-line';
import { formRow, WrittenVoice, type WrittenBlock } from '#app/components/model/written-voice';
import { AI_PROBLEMS, PLACES } from '#app/lib/ai/model/port';
import type { InfoLine } from '#app/lib/ai/tutor/ask-table';
import { draw, said } from './draw';

const nothing = (): void => undefined;

const SONNET: ModelWho = {
  model: 'Claude Sonnet 5.6',
  name: 'Anthropic',
  maker: null,
  provider: 'anthropic',
  place: 'cloud',
};
const ROUTED: ModelWho = { ...SONNET, name: 'OpenRouter', maker: 'Anthropic', provider: 'openrouter' };
const DEVICE: ModelWho = { model: 'Gemma 4 E4B', name: null, maker: null, provider: 'device', place: 'device' };
const BROWSER: ModelWho = { model: 'Gemini Nano', name: null, maker: null, provider: 'browser', place: 'browser' };
const OLLAMA: ModelWho = {
  model: 'gemma4:12b-it-qat',
  name: 'Ollama',
  maker: null,
  provider: 'ollama',
  place: 'this-computer',
};
const HOME: ModelWho = {
  model: 'Gemma 4 31B',
  name: '192.168.1.10',
  maker: null,
  provider: 'custom',
  place: 'home-network',
};
const HOST: ModelWho = {
  model: 'qwen3.8-27b',
  name: 'ai.example.org',
  maker: null,
  provider: 'custom',
  place: 'address',
};

const UNTESTED: InfoLine = {
  standing: 'untested',
  family: 'claude',
  lang: 'tr',
  samples: null,
  wrong: null,
  misfit: null,
  readBy: null,
};
const tested = (change: Partial<InfoLine>): InfoLine => ({
  ...UNTESTED,
  standing: 'judged',
  samples: 70,
  wrong: 1,
  misfit: 2,
  ...change,
});

const line = (who: ModelWho, info = UNTESTED, group: InfoGroup = 'answers'): string =>
  said(createElement(ModelLine, { who, info, group }));

const place = (who: ModelWho): string => said(createElement(PlaceLine, { who }));
const went = (who: ModelWho): string => said(createElement(WentLine, { who }));

const block = (text: string, from: WrittenBlock['from'] = 'word-list'): WrittenBlock => ({
  kind: 'written',
  from,
  text,
  unitId: null,
});

describe('the line of a model', () => {
  it('names the model, the place and what we know from tests', () => {
    assert.equal(line(SONNET), 'Claude Sonnet 5.6At Anthropic. We have not tested its answers in Turkish.');
    assert.match(line(ROUTED), /At OpenRouter\./);
    assert.match(line(DEVICE), /On this device\./);
    assert.match(line(BROWSER), /Built into this browser\./);
    assert.match(line(OLLAMA), /^gemma4:12b-it-qatIn Ollama on this computer\./);
    assert.match(line(HOME), /In your home network\./);
    assert.match(line(HOST), /At ai\.example\.org\./);
  });

  it('has its own words for answers, lines and suggestions', () => {
    assert.match(line(SONNET, UNTESTED, 'lines'), /We have not tested its talks in Turkish\./);
    assert.match(line(SONNET, UNTESTED, 'suggestions'), /We have not tested its suggestions in Turkish\./);
  });

  it('says who read the answers: judges or a person with a name', () => {
    assert.match(line(DEVICE, tested({})), /Two AI judges read 70 Turkish answers and found 1 wrong\. No person has/);
    const read = tested({ standing: 'read', readBy: 'Elif K.' });
    assert.match(line(DEVICE, read), /Read by Elif K\. for Turkish: 1 of 70 answers had a mistake\./);
  });

  it('calls a model weak only when too many answers were wrong', () => {
    const odd = line(DEVICE, tested({ standing: 'weak', wrong: 1, misfit: 9 }));
    assert.match(odd, /On this device\. Of 70 Turkish answers in our test, 1 had a mistake and 9 did not fit\./);
    const weak = line(DEVICE, tested({ standing: 'weak', wrong: 5, misfit: 9 }));
    assert.match(weak, /Weak here\. Of 70 Turkish answers in our test, 5 had a mistake and 9 did not fit\./);
  });

  it('never fills a sentence with numbers that are not there', () => {
    assert.match(line(DEVICE, tested({ samples: null })), /We have not tested/);
  });
});

describe('where the words go', () => {
  it('names both companies when one passes the words on', () => {
    assert.match(place(ROUTED), /^What you write here goes to OpenRouter and Anthropic, with the words/);
    assert.equal(went(ROUTED), 'What you wrote went to OpenRouter and Anthropic.');
  });

  it('has a sentence for every place, before and after', () => {
    const all = [DEVICE, BROWSER, OLLAMA, HOME, HOST, SONNET];
    assert.deepEqual(new Set(all.map((who) => who.place)), new Set(PLACES));
    for (const sentences of [all.map(place), all.map(went)]) {
      assert.equal(new Set(sentences).size, all.length);
      assert.ok(
        sentences.every((sentence) => sentence.endsWith('.') && !sentence.includes('{{')),
        sentences.join('\n'),
      );
    }
    assert.equal(place(OLLAMA), 'Kenning sends what you write only to Ollama on this computer.');
    assert.equal(went(HOME), 'What you wrote went only to 192.168.1.10 in your home network.');
  });

  it('names the model when nobody knows the name of the address', () => {
    assert.match(place({ ...HOST, name: null }), /goes to qwen3\.8-27b\. We cannot tell/);
  });
});

describe('an answer', () => {
  const answer = (sentences: string[], isWriting = false): string =>
    draw(
      createElement(ModelAnswer, {
        lang: 'tr',
        question: 'Is okulu the school?',
        sentences,
        who: SONNET,
        info: UNTESTED,
        isWriting,
        links:
          isWriting ?
            createElement(WritingLinks, { onStop: nothing })
          : createElement(DoneLinks, { onKeep: nothing, onDrop: nothing, onMore: nothing }),
      }),
    );

  it('draws the words of the learned language in bold, with their language, and no bars', () => {
    const markup = answer(['{Okul|u| görüyorum} means that you see it.']);
    assert.match(markup, /<b lang="tr"[^>]*>Okulu görüyorum<\/b> means that you see it\./);
  });

  it('is text and never markup', () => {
    const markup = answer(['<img src=x onerror=alert(1)> {<i>x</i>}']);
    assert.ok(!markup.includes('<img'));
    assert.ok(!markup.includes('<i>'));
  });

  it('says that it is being written, without anything that moves', () => {
    const markup = answer(['It can be both.'], true);
    assert.ok(markup.includes('The answer is being written.'));
    assert.ok(markup.includes('>Stop<'));
    assert.ok(!markup.includes('>Keep<'));
    assert.doesNotMatch(markup, /animate-/);
  });

  it('leads to its note once it is kept', () => {
    const markup = draw(createElement(KeptLinks, { noteId: 'a/b' }));
    assert.ok(markup.includes('Kept in your notebook.'));
    assert.ok(markup.includes('href="/notes/a%2Fb"'));
    assert.ok(!markup.includes('Ask something else'), 'no field, no link to it');
  });
});

describe('the written voice', () => {
  it('is a table for the forms of a word and a paragraph for everything else', () => {
    assert.deepEqual(formRow('{okul|lar|} plural'), { form: 'okul|lar|', says: 'plural' });
    assert.equal(formRow('{okul} and {okula} differ'), null);
    const markup = draw(
      createElement(WrittenVoice, {
        lang: 'tr',
        blocks: [block('A noun.'), block('{okul|lar|} plural')],
        hasLinks: false,
      }),
    );
    assert.ok(markup.includes('What the word list knows'));
    assert.match(markup, /<p[^>]*>A noun\.<\/p>/);
    assert.match(markup, /lang="tr"[^>]*>okul<b[^>]*>lar<\/b><\/span><span[^>]*>plural/);
  });

  it('does not say that the word list knows what a rule card says', () => {
    const text = said(
      createElement(WrittenVoice, { lang: 'tr', blocks: [block('A rule.', 'rule-card')], hasLinks: false }),
    );
    assert.equal(text, 'A rule.');
  });
});

describe('the field of a question', () => {
  const field = (change: Partial<AskFieldProps> = {}): string =>
    draw(
      createElement(AskField, {
        label: 'Your question about okul',
        standing: 'What should I know about this word?',
        who: SONNET,
        value: '',
        onChange: nothing,
        onAsk: nothing,
        onStanding: nothing,
        onClose: nothing,
        ...change,
      }),
    );

  it('says where the words go before the reader can write', () => {
    const markup = field();
    const says = markup.indexOf('What you write here goes to Anthropic');
    assert.ok(says !== -1 && says < markup.indexOf('<textarea'));
    assert.match(markup, /aria-describedby="[^"]+-place /);
  });

  it('offers the standing question only while it is empty', () => {
    assert.ok(field().includes('What should I know about this word?'));
    assert.ok(!field({ value: 'Why?' }).includes('What should I know about this word?'));
  });

  it('counts the letters only when it gets tight', () => {
    assert.doesNotMatch(field({ value: 'x'.repeat(259) }), /left</);
    assert.match(field({ value: 'x'.repeat(260) }), />40 characters left</);
    assert.match(field({ value: 'x'.repeat(299) }), />1 character left</);
  });
});

describe('a question without an answer', () => {
  const shown = AI_PROBLEMS.filter(
    (problem): problem is ShownProblem => problem !== 'not-connected' && problem !== 'stopped',
  );
  const problemOf = (problem: ShownProblem, who: ModelWho): string =>
    said(createElement(AskProblem, { problem, who, onAgain: nothing, onClose: nothing, onMore: nothing }));

  it('has a sentence for every problem at every place', () => {
    for (const problem of shown) {
      for (const who of [DEVICE, OLLAMA, HOST, SONNET]) {
        const text = problemOf(problem, who);
        assert.match(text, /\S[.?](?: |$)/, problem);
        assert.doesNotMatch(text, /\{\{|problem\.|ask\.|null/, problem);
      }
    }
  });

  it('offers what helps', () => {
    assert.equal(problemOf('key-rejected', SONNET), 'Anthropic does not accept the key any more. Open Settings');
    assert.equal(
      problemOf('no-funds', ROUTED),
      'Your account at OpenRouter has no credit left. Open OpenRouter Try again',
    );
    assert.equal(problemOf('unreachable', OLLAMA), 'Ollama does not answer. Is it running? Try again Open Settings');
    assert.match(problemOf('refused', SONNET), /Ask it in another way\. Ask something else$/);
    assert.match(problemOf('too-long', DEVICE), /too long for Gemma 4 E4B\. .+ Close$/);
  });

  it('offers no page for money where there is none', () => {
    assert.doesNotMatch(problemOf('no-funds', HOST), /Open/);
  });
});

describe('a model on its way', () => {
  const way = (isPaused: boolean): string =>
    said(
      createElement(ModelOnItsWay, {
        arrival: { doneBytes: 1_200_000_000, totalBytes: 3_357_796_980, isPaused },
        onPause: nothing,
        onGoOn: nothing,
        onClose: nothing,
      }),
    );

  it('says how far it is, and can be paused and go on', () => {
    assert.equal(way(false), 'The model is on its way, 1.2 GB of 3.4 GB. Your question waits here. Pause Close');
    assert.equal(way(true), 'Paused at 1.2 GB of 3.4 GB. It goes on from there. Go on Close');
  });
});
