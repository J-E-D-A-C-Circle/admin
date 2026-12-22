'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-react';

export type ToastType = 'success' | 'error' | 'warning' | 'info';

export interface ToastMessage {
  id: string;
  type: ToastType;
  title?: string;
  message: string;
  duration?: number;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastMessage, 'id'>) => void;
  success: (message: string, title?: string) => void;
  error: (message: string, title?: string) => void;
  warning: (message: string, title?: string) => void;
  info: (message: string, title?: string) => void;
  removeToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | undefined>(undefined);

const TYPE_META: Record<
  ToastType,
  {
    defaultTitle: string;
    iconBg: string;
    iconColor: string;
    barColor: string;
    borderColor: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    defaultTitle: 'Success',
    iconBg: 'bg-emerald-50',
    iconColor: 'text-emerald-600',
    barColor: 'bg-emerald-600',
    borderColor: 'border-emerald-200/80',
    Icon: CheckCircle2,
  },
  error: {
    defaultTitle: 'Error',
    iconBg: 'bg-rose-50',
    iconColor: 'text-rose-600',
    barColor: 'bg-rose-600',
    borderColor: 'border-rose-200/80',
    Icon: AlertCircle,
  },
  warning: {
    defaultTitle: 'Attention',
    iconBg: 'bg-amber-50',
    iconColor: 'text-amber-600',
    barColor: 'bg-amber-500',
    borderColor: 'border-amber-200/80',
    Icon: AlertTriangle,
  },
  info: {
    defaultTitle: 'Notice',
    iconBg: 'bg-blue-50',
    iconColor: 'text-blue-600',
    barColor: 'bg-blue-600',
    borderColor: 'border-blue-200/80',
    Icon: Info,
  },
};

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const removeToast = useCallback((id: string) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const showToast = useCallback(
    ({ type, title, message, duration = 4200 }: Omit<ToastMessage, 'id'>) => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
      const newToast: ToastMessage = { id, type, title, message, duration };

      setToasts((prev) => [...prev.slice(-4), newToast]);

      if (duration > 0) {
        const timer = setTimeout(() => {
          removeToast(id);
        }, duration);
        timersRef.current.set(id, timer);
      }
    },
    [removeToast]
  );

  const success = useCallback(
    (message: string, title?: string) => showToast({ type: 'success', title, message }),
    [showToast]
  );

  const error = useCallback(
    (message: string, title?: string) => showToast({ type: 'error', title, message, duration: 5500 }),
    [showToast]
  );

  const warning = useCallback(
    (message: string, title?: string) => showToast({ type: 'warning', title, message, duration: 4800 }),
    [showToast]
  );

  const info = useCallback(
    (message: string, title?: string) => showToast({ type: 'info', title, message }),
    [showToast]
  );

  const contextValue = useMemo(
    () => ({ showToast, success, error, warning, info, removeToast }),
    [showToast, success, error, warning, info, removeToast]
  );

  return (
    <ToastContext.Provider value={contextValue}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed top-5 right-5 z-[250] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-[380px] pointer-events-none print:hidden"
      >
        {toasts.map((toast) => {
          const meta = TYPE_META[toast.type];
          const Icon = meta.Icon;
          const duration = toast.duration ?? 4200;

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto relative overflow-hidden flex items-start gap-3 p-3.5 rounded-2xl border ${meta.borderColor} dark:border-white/10 bg-white/95 dark:bg-[#111927]/95 backdrop-blur-md shadow-[0_14px_34px_-10px_rgba(15,23,42,0.18)] dark:shadow-[0_18px_40px_-10px_rgba(0,0,0,0.6)] dvla-toast-enter`}
            >
              <div className={`w-8 h-8 rounded-xl ${meta.iconBg} dark:bg-white/[0.06] flex items-center justify-center shrink-0 mt-0.5`}>
                <Icon className={`w-4 h-4 ${meta.iconColor}`} />
              </div>

              <div className="flex-1 min-w-0 pr-1">
                <h4 className="text-xs font-bold tracking-tight text-zinc-950 dark:text-white leading-snug">
                  {toast.title || meta.defaultTitle}
                </h4>
                <p className="text-xs font-medium text-zinc-600 dark:text-zinc-400 leading-relaxed mt-0.5 break-words">
                  {toast.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-zinc-400 hover:text-zinc-700 dark:hover:text-white p-1 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/10 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {duration > 0 && (
                <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-zinc-100 dark:bg-white/10 overflow-hidden">
                  <div
                    className={`h-full ${meta.barColor} dvla-toast-progress`}
                    style={{ animationDuration: `${duration}ms` }}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
