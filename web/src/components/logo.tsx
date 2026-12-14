// The Trace mark: one line traced through three records.
export function Logo({ size = 20 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
      <rect width="32" height="32" rx="7" className="fill-accent" />
      <path d="M8 22 L14 12 L19 18 L24 9" fill="none" stroke="white" strokeWidth="2.25" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="8" cy="22" r="2.6" fill="white" />
      <circle cx="24" cy="9" r="2.6" fill="white" />
    </svg>
  );
}
