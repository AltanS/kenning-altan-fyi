/** The pieces of one text, each with the place where it starts. That place is its key on the page. */
export interface PlacedPart<Part> {
  at: number;
  part: Part;
}

/** Empty pieces are left out, so no two pieces start at the same place. */
export function placeParts<Part extends { text: string }>(parts: readonly Part[]): PlacedPart<Part>[] {
  let next = 0;
  return parts.flatMap((part) => {
    const at = next;
    next += part.text.length;
    return part.text === '' ? [] : [{ at, part }];
  });
}
