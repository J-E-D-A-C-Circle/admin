'use client';

import React, { createContext, useContext, useState, useCallback, useEffect, useRef } from 'react';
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
    ringColor: string;
    Icon: typeof CheckCircle2;
  }
> = {
  success: {
    defaultTitle: 'Success',
    iconBg: 'bg-emerald-500/15',
    iconColor: 'text-emerald-500',
    barColor: 'bg-emerald-500',
    ringColor: 'border-emerald-500/25',
    Icon: CheckCircle2,
  },
  error: {
    defaultTitle: 'Error',
    iconBg: 'bg-rose-500/15',
    iconColor: 'text-rose-500',
    barColor: 'bg-rose-500',
    ringColor: 'border-rose-500/25',
    Icon: AlertCircle,
  },
  warning: {
    defaultTitle: 'Attention',
    iconBg: 'bg-amber-500/15',
    iconColor: 'text-amber-500',
    barColor: 'bg-amber-500',
    ringColor: 'border-amber-500/25',
    Icon: AlertTriangle,
  },
  info: {
    defaultTitle: 'Notice',
    iconBg: 'bg-blue-500/15',
    iconColor: 'text-blue-500',
    barColor: 'bg-blue-500',
    ringColor: 'border-blue-500/25',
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

  return (
    <ToastContext.Provider value={{ showToast, success, error, warning, info, removeToast }}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="true"
        className="fixed top-5 right-5 z-[250] flex flex-col gap-2.5 w-[calc(100vw-2rem)] max-w-[380px] pointer-events-none"
      >
        {toasts.map((toast) => {
          const meta = TYPE_META[toast.type];
          const Icon = meta.Icon;
          const duration = toast.duration ?? 4200;

          return (
            <div
              key={toast.id}
              role="status"
              className={`pointer-events-auto relative overflow-hidden flex items-start gap-3 p-3.5 rounded-2xl border ${meta.ringColor} bg-slate-900/95 backdrop-blur-md shadow-[0_14px_34px_-10px_rgba(15,23,42,0.28)] dvla-toast-enter`}
            >
              <div className={`w-8 h-8 rounded-xl ${meta.iconBg} flex items-center justify-center shrink-0 mt-0.5`}>
                <Icon className={`w-4 h-4 ${meta.iconColor}`} />
              </div>

              <div className="flex-1 min-w-0 pr-1">
                <h4 className="text-xs font-bold tracking-tight text-slate-100 leading-snug">
                  {toast.title || meta.defaultTitle}
                </h4>
                <p className="text-xs font-medium text-slate-400 leading-relaxed mt-0.5 break-words">
                  {toast.message}
                </p>
              </div>

              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                aria-label="Dismiss notification"
                className="text-slate-400 hover:text-slate-100 p-1 rounded-lg hover:bg-slate-800/70 transition-colors shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>

              {duration > 0 && (
                <div className="absolute bottom-0 left-0 right-0 h-[2.5px] bg-slate-800/40 overflow-hidden">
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
