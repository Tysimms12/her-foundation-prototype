import { useId } from 'react';

/**
 * Decorative butterfly in the soft-luxury style: translucent champagne wings with fine gold veins and a thin trailing line.
 * Colors come from the theme (accent text color for lines), so it follows every palette. Purely decorative: hidden from assistive tech.
 */
export function Butterfly({ size = 64, rotate = 0, swoosh = false, className = '' }: { size?: number; rotate?: number; swoosh?: boolean; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '');
  const g = `bf-${uid}`;
  return (
    <svg className={`butterfly ${className}`.trim()} width={size} height={size * 0.85} viewBox="0 0 120 100" style={{ transform: `rotate(${rotate}deg)` }} aria-hidden="true" focusable="false" overflow="visible">
      <defs>
        <radialGradient id={g} cx="50%" cy="55%" r="60%">
          <stop offset="0" stopColor="#ffffff" stopOpacity=".95" />
          <stop offset=".65" stopColor="var(--bf-wing, #f6ead2)" stopOpacity=".8" />
          <stop offset="1" stopColor="var(--bf-edge, #d9b877)" stopOpacity=".85" />
        </radialGradient>
      </defs>
      {swoosh && <path d="M62 62 C78 84 108 96 150 86" fill="none" stroke="var(--bf-line, #a98a4a)" strokeWidth=".8" opacity=".6" />}
      <g fill={`url(#${g})`} stroke="var(--bf-line, #a98a4a)" strokeWidth=".9" strokeLinejoin="round">
        <path d="M60 50 C52 22 26 4 11 13 C0 20 5 40 18 50 C29 58 46 56 60 52Z" />
        <path d="M60 50 C68 22 94 4 109 13 C120 20 115 40 102 50 C91 58 74 56 60 52Z" />
        <path d="M60 54 C45 56 27 62 23 76 C21 89 36 92 47 82 C55 74 59 64 60 58Z" />
        <path d="M60 54 C75 56 93 62 97 76 C99 89 84 92 73 82 C65 74 61 64 60 58Z" />
      </g>
      <g fill="none" stroke="var(--bf-line, #a98a4a)" strokeWidth=".6" strokeLinecap="round" opacity=".7">
        <path d="M58 50 C46 38 30 24 14 17" /><path d="M58 51 C44 46 28 42 12 38" /><path d="M58 52 C48 54 36 54 24 52" />
        <path d="M62 50 C74 38 90 24 106 17" /><path d="M62 51 C76 46 92 42 108 38" /><path d="M62 52 C72 54 84 54 96 52" />
        <path d="M58 56 C46 62 34 70 28 80" /><path d="M62 56 C74 62 86 70 92 80" />
      </g>
      <ellipse cx="60" cy="54" rx="1.9" ry="13" fill="var(--bf-body, #4a3228)" />
      <path d="M60 41 C58 31 52 24 46 20 M60 41 C62 31 68 24 74 20" fill="none" stroke="var(--bf-body, #4a3228)" strokeWidth="1" strokeLinecap="round" />
    </svg>
  );
}
