'use client';

import React from 'react';
import { cn } from '@/lib/utils';

interface LogoSpinnerProps {
  size?: 'sm' | 'md' | 'lg';
  label?: string;
  fullScreen?: boolean;
  className?: string;
}

const SIZE_MAP = {
  sm: { box: 'w-12 h-12', logo: 'w-8 h-8', pad: 'p-0.5', border: '2px', text: 'text-[11px]' },
  md: { box: 'w-16 h-16', logo: 'w-11 h-11', pad: 'p-0.5', border: '2.5px', text: 'text-xs' },
  lg: { box: 'w-24 h-24', logo: 'w-16 h-16', pad: 'p-1', border: '3px', text: 'text-sm' },
} as const;

export function LogoSpinner({
  size = 'md',
  label,
  fullScreen = false,
  className,
}: LogoSpinnerProps) {
  const s = SIZE_MAP[size];

  const content = (
    <div className={cn('inline-flex flex-col items-center justify-center gap-3 select-none', className)}>
      <div className={cn('relative flex items-center justify-center', s.box)}>
        {/* Soft ambient halo */}
        <span
          aria-hidden="true"
          className="absolute -inset-1.5 rounded-full bg-teal-500/15 blur-md dvla-logo-halo"
        />

        {/* Subtle static orbital track */}
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full border border-teal-600/20"
        />

        {/* Rotating teal/emerald/gold arc */}
        <span
          aria-hidden="true"
          className="absolute inset-0 rounded-full dvla-logo-orbit"
          style={{
            background:
              'conic-gradient(from 0deg, transparent 0deg, transparent 210deg, #0f766e 295deg, #14b8a6 335deg, #fcd116 360deg)',
            WebkitMask: `radial-gradient(farthest-side, transparent calc(100% - ${s.border}), #000 calc(100% - ${s.border} + 0.5px))`,
            mask: `radial-gradient(farthest-side, transparent calc(100% - ${s.border}), #000 calc(100% - ${s.border} + 0.5px))`,
          }}
        />

        {/* Counter-rotating subtle dashed inner ring */}
        <span
          aria-hidden="true"
          className="absolute inset-[5px] rounded-full border border-dashed border-teal-600/30 dvla-logo-counter"
        />

        {/* Sculpted white badge with logo.png */}
        <div
          className={cn(
            'relative z-10 flex items-center justify-center rounded-full bg-white overflow-hidden shadow-[0_4px_14px_rgba(15,118,110,0.18)] ring-1 ring-black/5 dvla-logo-float',
            s.pad
          )}
        >
          <img
            src="/logo.png"
            alt="DVLA"
            className={cn('object-contain scale-[1.18]', s.logo)}
          />
        </div>
      </div>

      {label && (
        <span className={cn('font-semibold tracking-tight text-zinc-500 dark:text-zinc-400', s.text)}>
          {label}
        </span>
      )}
    </div>
  );

  if (fullScreen) {
    return (
      <div className="fixed inset-0 z-[150] flex items-center justify-center bg-[#f6f7f9]/95 dark:bg-[#070b12]/95 backdrop-blur-sm">
        {content}
      </div>
    );
  }

  return content;
}

export default LogoSpinner;
