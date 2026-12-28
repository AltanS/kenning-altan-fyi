/** Where the wish is written: a dashed field, as every blank of the app, and solid while it is written in. Enter sends. */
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
      className="mt-3 block field-sizing-content min-h-15 w-full resize-none rounded-xl border-2 border-dashed border-target-border bg-card px-4 py-3 font-mono text-xl leading-relaxed wrap-anywhere shadow-xs transition-[border-color,box-shadow] outline-none hover:border-target focus:border-solid focus:border-target focus:ring-2 focus:ring-target/20 aria-invalid:border-miss aria-invalid:focus:ring-miss/20"
    />
  );
}
