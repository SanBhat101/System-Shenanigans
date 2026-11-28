export function Stars({ n, of = 3, label }: { n: number; of?: number; label?: string }) {
  return (
    <span className="stars" role="img" aria-label={label ?? `${n} of ${of} stars`}>
      {Array.from({ length: of }, (_, i) => <span key={i} className={i < n ? "" : "off"} aria-hidden>★</span>)}
    </span>
  );
}
