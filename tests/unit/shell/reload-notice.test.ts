/** The notice of a tab whose store was taken away by a newer build in another tab. */
import { describe, it, mock } from 'node:test';
import assert from 'node:assert/strict';

interface ShownToast {
  text: string;
  id: string;
  duration: number;
  action: { label: string };
}

const shown: ShownToast[] = [];
mock.module('sonner', {
  namedExports: {
    toast: (text: string, options: Omit<ShownToast, 'text'>) => shown.push({ text, ...options }),
  },
});

const { default: i18n } = await import('#app/i18n/i18n');
const { showReloadNotice } = await import('#app/lib/shell/reload-notice');

describe('showReloadNotice', () => {
  it('says it in the language of the page, stays, and is one notice however often it is asked for', async () => {
    await i18n.changeLanguage('de');
    showReloadNotice();
    showReloadNotice();
    assert.equal(shown[0]?.text, 'Eine neue Version ist bereit.');
    assert.equal(shown[0]?.action.label, 'Neu laden');
    assert.equal(shown[0]?.duration, Infinity);
    assert.equal(new Set(shown.map((toast) => toast.id)).size, 1);
  });
});
