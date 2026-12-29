import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MetaDescriptor, MetaFunction } from 'react-router';

import { DOCUMENT_ROUTE_ID } from '#app/i18n/meta-title';
import { APP_NAME } from '#app/lib/app-name';
import { meta as grammar } from '#app/routes/grammar';
import { meta as plan } from '#app/routes/practice';
import { meta as course } from '#app/routes/practice.course';
import { meta as unit } from '#app/routes/practice.course.$unitId';
import { meta as ownCourse } from '#app/routes/practice.own.$id';
import { meta as ownPart } from '#app/routes/practice.own.$id.$part';
import { meta as ownDialogue } from '#app/routes/practice.own.$id.dialogue';
import { meta as session } from '#app/routes/practice.session';
import { meta as talkScene } from '#app/routes/practice.talk.$sceneId';
import { meta as talk } from '#app/routes/talk';
import { meta as vocabulary } from '#app/routes/vocabulary';

const PAGES = [plan, grammar, vocabulary, talk, course, unit, session, talkScene, ownCourse, ownPart, ownDialogue];

function tagsOf(meta: MetaFunction, language: string): MetaDescriptor[] {
  const match = {
    id: DOCUMENT_ROUTE_ID,
    loaderData: { language },
    pathname: '/',
    params: {},
    meta: [],
    handle: undefined,
    error: undefined,
  };
  return (
    meta({
      matches: [match],
      params: {},
      location: { pathname: '/', search: '', hash: '', state: null, key: 'x' },
      error: undefined,
      loaderData: undefined,
    }) ?? []
  );
}

/** What stands in the tab and in the description, empty when the page sets none. */
function headOf(meta: MetaFunction, language: string) {
  const tags = tagsOf(meta, language);
  const [title = ''] = tags.flatMap((tag) => ('title' in tag ? [String(tag.title)] : []));
  const [description = ''] = tags.flatMap((tag) => ('content' in tag ? [String(tag.content)] : []));
  return { title, description };
}

describe('the tab titles of Practice', () => {
  for (const language of ['en', 'de']) {
    it(`tell the pages apart and describe them, in ${language}`, () => {
      const heads = PAGES.map((meta) => headOf(meta, language));
      const titles = heads.map(({ title }) => title);
      const descriptions = heads.map(({ description }) => description);
      assert.equal(new Set(titles).size, PAGES.length);
      assert.equal(new Set(descriptions).size, PAGES.length);
      for (const text of [...titles, ...descriptions]) assert.doesNotMatch(text, /^$|meta(?:Title|Description)/iu);
      for (const title of titles) assert.ok(title.endsWith(` · ${APP_NAME}`), title);
    });
  }

  it('are in the language of the document', () => {
    assert.notEqual(headOf(course, 'en').title, headOf(course, 'de').title);
  });
});
