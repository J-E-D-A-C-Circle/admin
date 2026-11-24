import * as React from 'react';

function cn(...classes: (string | undefined | null | false)[]) {
  return classes.filter(Boolean).join(' ');
}

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'default' | 'gold' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
  size?: 'default' | 'sm' | 'lg' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    const variantStyles = {
      default: 'bg-slate-800 text-slate-100 hover:bg-slate-700 active:scale-[0.98] border border-slate-700/60 shadow-xs',
      gold: 'bg-amber-500 text-white font-semibold hover:bg-amber-600 active:scale-[0.98] shadow-[0_8px_18px_-8px_rgba(4,120,87,0.55)]',
      destructive: 'bg-red-600 text-white hover:bg-red-500 active:scale-[0.98] shadow-xs',
      outline: 'border border-slate-800 bg-slate-900 text-slate-200 hover:bg-slate-950 hover:border-slate-700 active:scale-[0.98]',
      secondary: 'bg-slate-950 text-slate-200 hover:bg-slate-800/70 border border-slate-800 active:scale-[0.98]',
      ghost: 'text-slate-300 hover:bg-slate-800/60 hover:text-white',
      link: 'text-amber-400 underline-offset-4 hover:underline p-0 h-auto',
    };

    const sizeStyles = {
      default: 'h-10 px-4 py-2 text-sm',
      sm: 'h-9 rounded-xl px-3.5 text-xs',
      lg: 'h-11 rounded-xl px-8 text-base',
      icon: 'h-9 w-9 p-0 flex items-center justify-center rounded-xl',
    };

    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center rounded-xl font-semibold tracking-[-0.01em] transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500 disabled:pointer-events-none disabled:opacity-50 cursor-pointer',
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
