/** Знак «мишень-смайл» (аватарка бота). */
export function Logo({ size = 132 }: { size?: number }) {
  const ink = '#1E1B16';
  return (
    <svg width={size} height={size} viewBox="0 0 512 512" aria-hidden="true">
      <circle cx="256" cy="262" r="186" fill="none" stroke={ink} strokeWidth="16" />
      <circle cx="256" cy="262" r="146" fill="none" stroke={ink} strokeWidth="16" />
      <circle cx="256" cy="262" r="104" fill="#FF5A36" stroke={ink} strokeWidth="12" />
      <ellipse cx="222" cy="238" rx="11" ry="16" fill={ink} />
      <ellipse cx="290" cy="238" rx="11" ry="16" fill={ink} />
      <path d="M200 278 Q256 340 312 278" fill="none" stroke={ink} strokeWidth="14" strokeLinecap="round" />
    </svg>
  );
}
