/** The sign of the app: three bars in the organisation's colours. */
export function Mark({ className = 'size-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden>
      <path d="M2 22V13h5.5v9z" fill="var(--brand-blue)" />
      <path d="M9.25 22V8h5.5v14z" fill="var(--brand-yellow)" />
      <path d="M16.5 22V2H22v20z" fill="var(--brand-fuchsia)" />
    </svg>
  );
}
