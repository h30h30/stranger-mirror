interface BrandMarkProps {
  size?: number;
  className?: string;
}

/**
 * Original geometric split-aperture mark for Stranger Mirror.
 * Left half stays solid ink (public ledger); right half offsets as an outlined arc (shielded side).
 */
export function BrandMark({ size = 28, className }: BrandMarkProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <path d="M14.5 4C8.15 4 3 9.15 3 15.5S8.15 27 14.5 27V4Z" fill="currentColor" />
      <path
        d="M17.5 4C23.85 4 29 9.15 29 15.5S23.85 27 17.5 27V4Z"
        fill="#E03A2E"
        fillOpacity="0.14"
        stroke="#E03A2E"
        strokeWidth="2.2"
      />
      <rect x="14.7" y="2" width="2.6" height="27" rx="1.3" fill="#DCFA64" />
    </svg>
  );
}
