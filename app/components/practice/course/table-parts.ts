/** How a rule table fits a phone: a cut last column reads like another word, and nobody expects a table to scroll sideways. */
import { plain } from '#app/lib/lang';
import type { RuleTable } from '#app/lib/tutor/types';

/** The mono face at the size of a wide table on a phone. */
const CHAR_PX = 7.8;
const GAP_PX = 8;
/** A phone of 360 px without the margins of the page. */
const ROOM_PX = 328;

/** A cell can wrap between its words, so its longest word decides how narrow a column can get. */
function columnWidth(table: RuleTable, column: number): number {
  const words = table.rows.flatMap((cells) => plain(cells[column] ?? '').split(' '));
  return Math.max(...words.map((word) => word.length)) * CHAR_PX;
}

/**
 * The columns of each part. A table that fits is one part. In a longer one every part starts with the first
 * column again, because it says what a row is about.
 */
export function tableParts(table: RuleTable): number[][] {
  const label = columnWidth(table, 0);
  const parts: number[][] = [];
  let used = Number.POSITIVE_INFINITY;
  for (let column = 1; column < table.head.length; column += 1) {
    const width = GAP_PX + columnWidth(table, column);
    const part = parts.at(-1);
    if (part === undefined || used + width > ROOM_PX) {
      parts.push([0, column]);
      used = label + width;
      continue;
    }
    part.push(column);
    used += width;
  }
  return parts;
}
