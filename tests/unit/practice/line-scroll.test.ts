import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { scrollFor } from '#app/components/practice/session/line-scroll';

const HEAD = 56;
const BAR = 54;
const VIEW = 844;

/** A phone, scrolled by `scrolled`, with a line that starts at `top` of the page. */
function moved({
  scrolled,
  top,
  height,
  isNew = true,
  view = VIEW,
}: {
  scrolled: number;
  top: number;
  height: number;
  isNew?: boolean;
  view?: number;
}) {
  const by = scrollFor({
    line: { top: top - scrolled, bottom: top + height - scrolled },
    bar: { top: Math.max(0, HEAD - scrolled), height: BAR },
    scrolled,
    viewBottom: view,
    isNew,
  });
  const at = scrolled + by;
  return { by, at, lineTop: top - at, lineBottom: top + height - at, barBottom: Math.max(0, HEAD - at) + BAR };
}

describe('the page while the session goes on', () => {
  it('stays where it is when the new line fits, so the head of the app is not cut off', () => {
    for (const top of [HEAD + BAR, 200, 300, 454]) assert.equal(moved({ scrolled: 0, top, height: 390 }).by, 0);
  });

  it('brings a line that is not whole to the top, under the bar and not behind it', () => {
    const { lineTop, barBottom, at } = moved({ scrolled: 0, top: 600, height: 390 });
    assert.equal(lineTop, barBottom);
    assert.ok(at >= HEAD, 'the head of the app is gone and not cut in half');
  });

  it('shows the whole head again when a long rule was put away and the browser stopped halfway', () => {
    assert.equal(moved({ scrolled: 29, top: 110, height: 400 }).at, 0);
    assert.equal(moved({ scrolled: 29, top: 110, height: 400, isNew: false }).by, 0);
  });

  it('goes back up when the line came to lie behind the bar', () => {
    const { by, lineTop, barBottom } = moved({ scrolled: 500, top: 520, height: 300 });
    assert.ok(by < 0);
    assert.equal(lineTop, barBottom);
  });

  it('moves no further than it must for a verdict that grows below the screen', () => {
    const { by, lineBottom } = moved({ scrolled: 300, top: 500, height: 700, isNew: false });
    assert.equal(by, 56);
    assert.equal(lineBottom, VIEW);
  });

  it('never puts the line behind the bar or cuts the head of the app, wherever the line is', () => {
    for (const isNew of [true, false]) {
      for (const view of [VIEW, 420]) {
        for (let top = HEAD + BAR; top <= 1500; top += 35) {
          for (const height of [120, 390, 700, 1200]) {
            for (const scrolled of [0, 29, 90, 400]) {
              const { by, at, lineTop, lineBottom, barBottom } = moved({ scrolled, top, height, isNew, view });
              const where = JSON.stringify({ isNew, view, top, height, scrolled });
              assert.ok(lineTop >= barBottom, `${where}: behind the bar`);
              assert.ok(by === 0 || at === 0 || at >= HEAD, `${where}: the head is cut`);
              assert.ok(lineBottom <= view || lineTop === BAR, `${where}: more of it could be seen`);
            }
          }
        }
      }
    }
  });
});
