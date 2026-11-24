import * as React from 'react';

function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(' ');
}

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline' | 'success' | 'warning' | 'info' | 'gold';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const variantStyles = {
    default: 'border-slate-800/70 bg-slate-950 text-slate-200',
    secondary: 'border-slate-800/60 bg-slate-950/70 text-slate-400',
    destructive: 'border-red-500/25 bg-red-500/10 text-red-500',
    outline: 'border-slate-800 text-slate-300 bg-transparent',
    success: 'border-emerald-500/25 bg-emerald-500/10 text-emerald-600',
    warning: 'border-amber-500/25 bg-amber-500/10 text-amber-600',
    info: 'border-blue-500/25 bg-blue-500/10 text-blue-600',
    gold: 'border-amber-500/30 bg-amber-500/10 text-amber-500 font-semibold',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-[-0.005em] transition-colors',
        variantStyles[variant],
        className
      )}
      {...props}
    />
  );
}
