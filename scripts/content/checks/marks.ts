/**
 * Text rules that hold for every string of a file: the bars of STYLE.md and the long dash.
 * A bar inks a part of a word. It is allowed only where ink is drawn, and in even numbers.
 */
import { isWellMarked, INK_MARK } from '#app/lib/lang';
import { collector, type Finding } from '../report';
import type { Loaded } from '../load';
import { walkStrings } from './walk';

const LONG_DASH = /[\u2012-\u2015]/u;
const INKED_PATHS = [
  /^rule\.examples\.\d+\.target$/u,
  /^rule\.table\.rows\.\d+\.\d+$/u,
  /^rule\.mix\.\d+\.target$/u,
  /^\d+\.words\.[a-z]{2}\.forms\./u,
];
const KEY_PATHS = /(?:^|\.)(?:accepted\.\d+|wrong\.\d+\.answer)$/u;
const CHOICE = /\[[^[\]]*\]/gu;
/** Learner-facing explanations: no exclamation mark there. A target sentence may well have one. */
const EXPLANATION_PATHS = /(?:^|\.)(?:say|why|short|body|says|setting)\.(?:en|de)$/u;

export function checkMarks(files: readonly Loaded<object>[], into: Finding[]): void {
  for (const { file, json, isTarget } of files) {
    if (!isTarget) continue;
    const say = collector('schema', file, into);
    walkStrings(json, (path, text) => {
      if (LONG_DASH.test(text)) say(path, 'long dash');
      if (EXPLANATION_PATHS.test(path) && text.includes('!')) say(path, 'exclamation mark in an explanation');
      if (KEY_PATHS.test(path)) {
        if (text.replace(CHOICE, '').includes(INK_MARK)) say(path, 'ink bar in an answer, a bar belongs to "[a|b]" there');
        return;
      }
      if (!text.includes(INK_MARK)) return;
      if (!INKED_PATHS.some((allowed) => allowed.test(path))) say(path, 'ink bar where nothing is inked');
      else if (!isWellMarked(text)) say(path, `odd number of bars: ${text}`);
    });
  }
}
