import { CheckCircle2, Info, AlertTriangle, XCircle, X } from 'lucide-react';
import { useAppStore, type ToastTone } from '../../store/useAppStore';

const TONE_STYLE: Record<ToastTone, { bg: string; icon: typeof CheckCircle2 }> = {
  success: {
    bg: 'bg-mastered border-mastered-dark text-white',
    icon: CheckCircle2,
  },
  info: {
    bg: 'bg-brand border-brand-dark text-white',
    icon: Info,
  },
  warning: {
    bg: 'bg-pending border-pending-dark text-amber-950',
    icon: AlertTriangle,
  },
  danger: {
    bg: 'bg-danger border-danger-dark text-white',
    icon: XCircle,
  },
};

export function ToastContainer() {
  const toasts = useAppStore((s) => s.toasts);
  const dismissToast = useAppStore((s) => s.dismissToast);

  if (toasts.length === 0) return null;

  return (
    <div
      className="no-print fixed top-4 right-4 z-[80] flex flex-col gap-2 max-w-[calc(100vw-2rem)] sm:max-w-sm pointer-events-none"
      aria-live="polite"
    >
      {toasts.map((toast) => {
        const cfg = TONE_STYLE[toast.tone];
        const Icon = cfg.icon;
        return (
          <div
            key={toast.id}
            className={[
              'pointer-events-auto animate-pop flex items-start gap-2.5 px-4 py-3',
              'rounded-2xl border-2 border-b-4 shadow-lg text-xs sm:text-sm font-extrabold',
              cfg.bg,
            ].join(' ')}
          >
            <Icon className="w-4 h-4 shrink-0 mt-0.5" />
            <span className="flex-1 leading-snug">{toast.message}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="关闭提示"
              className="opacity-80 hover:opacity-100 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
