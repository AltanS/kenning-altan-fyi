/** Something is under way. In the colour of the text around it. */
export function Dots() {
  return (
    <span aria-hidden="true" className="loading-dots inline-flex shrink-0 items-center gap-1">
      {[1, 2, 3].map((dot) => (
        <span key={dot} className="size-1.5 rounded-full bg-current" />
      ))}
    </span>
  );
}
