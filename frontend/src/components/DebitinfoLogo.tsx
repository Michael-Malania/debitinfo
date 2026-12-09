'use client';

import React, { useId } from 'react';

export interface DebitinfoLogoProps {
  /** 'horizontal': D emblem + balanced "ebitinfo.ge" lockup; 'mark': standalone D emblem */
  variant?: 'horizontal' | 'mark';
  /** Controls lockup height */
  size?: 'xs' | 'sm' | 'md' | 'lg';
  /** Adapts stroke/text fills for dark headers/footers */
  theme?: 'light' | 'dark';
  /** Optional portal/context subtitle rendered cleanly underneath */
  subtitle?: string;
  /** Optional domain suffix (defaults to ".ge") */
  domainSuffix?: string;
  /** Shows the pulsing #0DFCC4 live status dot */
  showPulse?: boolean;
  className?: string;
}

const MARK_SIZE_CLASS: Record<NonNullable<DebitinfoLogoProps['size']>, string> = {
  xs: 'h-6 w-auto',
  sm: 'h-8 w-auto',
  md: 'h-9 w-auto',
  lg: 'h-11 w-auto',
};

const LOCKUP_HEIGHT_CLASS: Record<NonNullable<DebitinfoLogoProps['size']>, string> = {
  xs: 'h-6 w-auto',
  sm: 'h-7 w-auto',
  md: 'h-[34px] w-auto',
  lg: 'h-10 w-auto',
};

function BrandEmblemPaths({
  dGradId,
  infGradId,
  dark,
}: {
  dGradId: string;
  infGradId: string;
  dark: boolean;
}) {
  const leftScaleColor = dark ? '#60A5FA' : '#0032C6';
  const rightScaleColor = dark ? '#38BDF8' : '#0D45FC';
  return (
    <>
      <path
        d="M 30.5 44.0 L 30.5 23.5 C 27.6 19.2, 27.4 13.0, 29.8 8.0 C 35.8 14.0, 44.5 14.2, 55.5 14.8 C 74.5 15.8, 88.8 25.0, 97.1 40.1 A 25.8 25.8 0 0 0 85.3 37.4 C 79.0 29.8, 70.5 26.8, 61.0 27.5 C 53.0 28.1, 46.5 30.2, 38.5 28.4 L 38.5 44.0 Z"
        fill={`url(#${dGradId})`}
      />
      <path
        d="M 30.5 82.0 L 30.5 111.5 L 53.5 111.5 C 73.5 111.5, 88.5 102.0, 97.1 86.2 A 25.8 25.8 0 0 1 85.3 88.8 C 77.8 98.0, 67.5 103.5, 53.5 103.5 L 38.5 103.5 L 38.5 82.0 Z"
        fill={`url(#${dGradId})`}
      />
      <path
        d="M 26.2 66.2 L 34.5 47.8 L 42.8 66.2"
        fill="none"
        stroke={leftScaleColor}
        strokeWidth="2.5"
        strokeLinejoin="miter"
        strokeLinecap="butt"
      />
      <path
        d="M 24.7 65.5 H 44.3 A 9.8 8.5 0 0 1 24.7 65.5 Z"
        fill={leftScaleColor}
      />
      <path
        d="M 77.2 66.2 L 85.5 47.8 L 93.8 66.2"
        fill="none"
        stroke={rightScaleColor}
        strokeWidth="2.5"
        strokeLinejoin="miter"
        strokeLinecap="butt"
      />
      <path
        d="M 75.7 65.5 H 95.3 A 9.8 8.5 0 0 1 75.7 65.5 Z"
        fill={rightScaleColor}
      />
      <path
        d="M 55.0 58.0 L 47.23 50.27 A 18 18 0 1 0 47.23 75.73 L 72.77 50.27 A 18 18 0 1 1 72.77 75.73 L 65.0 68.0"
        fill="none"
        stroke={`url(#${infGradId})`}
        strokeWidth="7.4"
        strokeLinecap="butt"
        strokeLinejoin="round"
      />
    </>
  );
}

/**
 * Unified Debitinfo brand mark & optically balanced horizontal lockup.
 */
export default function DebitinfoLogo({
  variant = 'horizontal',
  size = 'md',
  theme = 'light',
  subtitle,
  domainSuffix = '.ge',
  showPulse = true,
  className = '',
}: DebitinfoLogoProps) {
  const rawUid = useId().replace(/:/g, '');
  const dGradId = `di-d-${rawUid}`;
  const infGradId = `di-inf-${rawUid}`;
  const dark = theme === 'dark';

  const dGradStart = dark ? '#FFFFFF' : '#0F172A';
  const dGradEnd = dark ? '#CBD5E1' : '#001159';
  const infStops = dark
    ? ['#60A5FA', '#38BDF8', '#22D3EE', '#0DFCC4']
    : ['#0032C6', '#0D45FC', '#12BDFD', '#0DFCC4'];

  const defs = (
    <defs>
      <linearGradient id={dGradId} x1="28" y1="12" x2="96" y2="108" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor={dGradStart} />
        <stop offset="100%" stopColor={dGradEnd} />
      </linearGradient>
      <linearGradient id={infGradId} x1="12" y1="63" x2="108" y2="63" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor={infStops[0]} />
        <stop offset="42%" stopColor={infStops[1]} />
        <stop offset="75%" stopColor={infStops[2]} />
        <stop offset="100%" stopColor={infStops[3]} />
      </linearGradient>
    </defs>
  );

  if (variant === 'mark') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="18 4 84 112"
        fill="none"
        aria-label="Debitinfo"
        className={`${MARK_SIZE_CLASS[size]} transition-transform duration-150 group-hover:scale-105 shrink-0 ${className}`}
      >
        {defs}
        <BrandEmblemPaths dGradId={dGradId} infGradId={infGradId} dark={dark} />
      </svg>
    );
  }

  // Widen viewBox gracefully for extended suffixes such as ".Finance"
  const extraWidth = Math.max(0, (domainSuffix.length - 3) * 24);
  const viewBoxWidth = 326 + extraWidth;
  const dotCx = 308 + extraWidth;

  const lockupHeightClass = subtitle ? 'h-[30px] w-auto' : LOCKUP_HEIGHT_CLASS[size];
  const wordColor = dark ? '#FFFFFF' : '#0F172A';
  const suffixColor = dark
    ? domainSuffix === '.Finance'
      ? '#FBBF24'
      : '#38BDF8'
    : domainSuffix === '.Finance'
    ? '#D97706'
    : '#0D45FC';

  const svgElement = (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${viewBoxWidth} 108`}
      fill="none"
      aria-label={`Debitinfo${domainSuffix}`}
      className={`${lockupHeightClass} transition-transform duration-150 group-hover:scale-[1.02] shrink-0 overflow-visible`}
    >
      {defs}
      <g transform="translate(-14, 2) scale(0.84)">
        <BrandEmblemPaths dGradId={dGradId} infGradId={infGradId} dark={dark} />
      </g>
      <text
        x="72"
        y="95"
        fontSize="47"
        fontWeight="600"
        letterSpacing="-0.02em"
        style={{
          fontFamily:
            "'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
        }}
      >
        <tspan fill={wordColor}>ebitinfo</tspan>
        <tspan fill={suffixColor}>{domainSuffix}</tspan>
      </text>
      {showPulse && (
        <>
          <circle
            cx={dotCx}
            cy="54"
            r="6"
            fill="#0DFCC4"
            className="animate-ping opacity-60"
            style={{ transformBox: 'fill-box', transformOrigin: 'center' }}
          />
          <circle cx={dotCx} cy="54" r="4.5" fill="#0DFCC4" />
        </>
      )}
    </svg>
  );

  if (!subtitle) {
    return <span className={`inline-flex items-center shrink-0 ${className}`}>{svgElement}</span>;
  }

  return (
    <div className={`inline-flex flex-col shrink-0 ${className}`}>
      {svgElement}
      <span
        className={`pl-[21px] -mt-0.5 text-[10px] font-medium tracking-wide leading-tight ${
          dark ? 'text-white/80' : 'text-text-muted'
        }`}
      >
        {subtitle}
      </span>
    </div>
  );
}
