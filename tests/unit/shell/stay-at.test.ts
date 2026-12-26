/**
 * A link into a section of a screen that still grows. A small page stands in for the browser: blocks on top of each
 * other, a window that shows a part of them, and a scroll event after each scroll, as the browsers send it.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { stayAt, type PageEvents, type PageView } from '#app/lib/shell/stay-at';

const WINDOW_HEIGHT = 800;

class FakePage implements PageView {
  #blocks = new Map<string, number>();
  #events: PageEvents | null = null;
  #y = 0;
  #hasScrolled = false;

  constructor(blocks: Record<string, number>) {
    this.#blocks = new Map(Object.entries(blocks));
  }

  y = (): number => this.#y;

  height = (): number => [...this.#blocks.values()].reduce((sum, height) => sum + height, 0);

  watch = (events: PageEvents): (() => void) => {
    this.#events = events;
    return () => {
      this.#events = null;
    };
  };

  isWatched(): boolean {
    return this.#events !== null;
  }

  /** How far below the edge of the window a block begins. null: it is not on the page. */
  topOf(name: string): number | null {
    let top = -this.#y;
    for (const [block, height] of this.#blocks) {
      if (block === name) return top;
      top += height;
    }
    return null;
  }

  #scrollTo(y: number): void {
    const before = this.#y;
    this.#y = Math.max(0, Math.min(y, this.height() - WINDOW_HEIGHT));
    this.#hasScrolled ||= this.#y !== before;
  }

  /** A browser says that it has scrolled with the next frame, and before it speaks of a new layout. */
  #frame(): void {
    if (!this.#hasScrolled) return;
    this.#hasScrolled = false;
    this.#events?.onScroll();
  }

  #layout(change: () => void): void {
    this.#frame();
    change();
    // A page that got shorter is pushed back to its end.
    this.#scrollTo(this.#y);
    this.#frame();
    this.#events?.onLayout();
    this.#frame();
  }

  show(name: string): void {
    const top = this.topOf(name);
    if (top !== null) this.#scrollTo(this.#y + top);
  }

  resize(name: string, height: number): void {
    this.#layout(() => void this.#blocks.set(name, height));
  }

  /** A block that was not there before, above the others. */
  addOnTop(name: string, height: number): void {
    this.#layout(() => {
      this.#blocks = new Map([[name, height], ...this.#blocks]);
    });
  }

  tap(): void {
    this.#events?.onReader();
  }

  dragBarTo(y: number): void {
    this.#frame();
    this.#scrollTo(y);
    this.#frame();
  }
}

/** Settings right after it is drawn: too short to bring "data" to the top. */
function settings(): FakePage {
  return new FakePage({ top: 56, languages: 60, packs: 60, data: 300, account: 500 });
}

describe('a link into a section', () => {
  it('ends at the section, also when what is above it arrives later', () => {
    const page = settings();
    stayAt({ view: page, goThere: () => page.show('data') });
    assert.equal(page.topOf('data'), 0);
    page.resize('languages', 400);
    page.resize('packs', 600);
    assert.equal(page.topOf('data'), 0);
    page.addOnTop('notice', 120);
    assert.equal(page.topOf('data'), 0);
  });

  it('goes on when the page was too short at first', () => {
    const page = new FakePage({ top: 56, languages: 60, data: 300, account: 100 });
    stayAt({ view: page, goThere: () => page.show('data') });
    assert.equal(page.topOf('data'), 116, 'nothing to scroll yet');
    page.resize('languages', 1500);
    assert.equal(page.topOf('data'), 400, 'the end of the page');
    page.resize('account', 900);
    assert.equal(page.topOf('data'), 0);
  });

  it('waits for a section that is not there yet', () => {
    const page = settings();
    stayAt({ view: page, goThere: () => page.show('model') });
    assert.equal(page.y(), 0);
    page.resize('model', 900);
    assert.equal(page.topOf('model'), 0);
  });

  it('is not put off by a page that gets shorter', () => {
    const page = settings();
    page.resize('packs', 900);
    page.resize('account', 700);
    stayAt({ view: page, goThere: () => page.show('data') });
    page.resize('packs', 60);
    page.resize('languages', 500);
    assert.equal(page.topOf('data'), 0);
  });
});

describe('after the reader did something', () => {
  const acts = {
    'tapped or typed': (page) => page.tap(),
    'moved the scroll bar, which is only a scroll': (page) => page.dragBarTo(40),
  } satisfies Record<string, (page: FakePage) => void>;

  for (const [name, act] of Object.entries(acts)) {
    it(`never moves the page again: ${name}`, () => {
      const page = settings();
      let visits = 0;
      let handovers = 0;
      const goThere = (): void => {
        visits += 1;
        page.show('data');
      };
      const onReader = (): void => {
        handovers += 1;
      };
      stayAt({ view: page, goThere, onReader });
      act(page);
      assert.equal(handovers, 1);
      const y = page.y();
      page.resize('packs', 600);
      page.addOnTop('notice', 120);
      assert.equal(page.y(), y);
      assert.equal(visits, 1);
      assert.ok(!page.isWatched());
    });
  }

  it('and also before the section was there', () => {
    const page = settings();
    stayAt({ view: page, goThere: () => page.show('model') });
    page.tap();
    page.resize('model', 900);
    assert.equal(page.y(), 0);
  });
});

it('ends with the screen', () => {
  const page = settings();
  const stop = stayAt({ view: page, goThere: () => page.show('data') });
  stop();
  page.resize('languages', 900);
  assert.notEqual(page.topOf('data'), 0);
});
