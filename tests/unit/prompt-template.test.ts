/**
 * The guard that every prompt stands behind.
 *
 * A prompt that still carries `{{lemma}}` is not a broken prompt, it is a VALID
 * prompt about the wrong thing. The model answers it and the answer parses, so this
 * is the only place the failure can be caught.
 */
import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import { substitutePlaceholders, UnresolvedPlaceholderError } from '#app/prompts/template';

describe('substitutePlaceholders', () => {
  it('fills in every placeholder it has a value for', () => {
    const rendered = substitutePlaceholders('Hello {{name}}, welcome to {{place}}.', {
      name: 'Ada',
      place: 'Berlin',
    });
    assert.equal(rendered, 'Hello Ada, welcome to Berlin.');
  });

  it('throws when the template holds a placeholder with no value behind it', () => {
    assert.throws(
      () => substitutePlaceholders('Hello {{name}}, about {{lemmaa}}.', { name: 'Ada' }),
      UnresolvedPlaceholderError,
    );
  });

  it('names the surviving placeholder in the error, so the drift is findable', () => {
    try {
      substitutePlaceholders('About {{lemmaa}}.', { lemma: 'run' });
      assert.fail('the guard did not throw');
    } catch (cause) {
      assert.ok(cause instanceof UnresolvedPlaceholderError);
      assert.match(cause.message, /\{\{lemmaa\}\}/u);
    }
  });
});
