/** The written line of the wish: the ink line of the lookup field, and it grows with the text. Enter sends. */
import type { ComponentProps } from 'react';

export function InkTextarea({ onEnter, ...props }: ComponentProps<'textarea'> & { onEnter: () => void }) {
  return (
    <textarea
      rows={1}
      autoCapitalize="off"
      {...props}
      onKeyDown={(event) => {
        if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
        event.preventDefault();
        onEnter();
      }}
      className="field-sizing-content mt-2 block min-h-13 w-full resize-none rounded-none border-0 border-b-2 border-brand-ink bg-transparent px-1 py-1.5 font-mono text-[1.375rem] leading-[1.6] font-semibold wrap-anywhere outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
    />
  );
}
