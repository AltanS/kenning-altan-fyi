export function Dots() {
  return (
    <span aria-hidden="true" className="loading-dots inline-flex items-center gap-1">
      {[1, 2, 3].map((dot) => (
        <span key={dot} className="size-1 rounded-full bg-brand-ink" />
      ))}
    </span>
  );
}
