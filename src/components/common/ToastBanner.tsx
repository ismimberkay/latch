import { useEffect } from "react";
import { AlertCircle, CheckCircle2, RotateCcw, X } from "lucide-react";

export interface ToastAction {
  label: string;
  onClick: () => void;
}

export interface ToastMessage {
  id: number;
  text: string;
  tone?: "info" | "error";
  action?: ToastAction;
  durationMs?: number;
}

interface ToastBannerProps {
  toast: ToastMessage | null;
  closeLabel: string;
  onDismiss: () => void;
}

export function ToastBanner({
  toast,
  closeLabel,
  onDismiss,
}: ToastBannerProps) {
  useEffect(() => {
    if (!toast) {
      return;
    }
    const ms = toast.durationMs ?? (toast.action ? 5000 : 3200);
    const timer = window.setTimeout(onDismiss, ms);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss]);

  if (!toast) {
    return null;
  }

  const isError = toast.tone === "error";

  return (
    <div className="pointer-events-none fixed bottom-5 right-5 z-50 flex items-center">
      <div
        role="status"
        className={`latch-enter-pop pointer-events-auto flex max-w-md items-center gap-2.5 rounded-2xl border px-4 py-2.5 text-[13px] font-medium shadow-[0_14px_34px_rgba(0,0,0,0.55)] backdrop-blur-md ${
          isError
            ? "border-[#EF4444]/45 bg-[#1F1418]/95 text-[#FCA5A5]"
            : "border-white/[0.18] bg-[#181D27]/95 text-[#E6EAF2]"
        }`}
      >
        {isError ? (
          <AlertCircle className="h-4 w-4 shrink-0 text-[#FCA5A5]" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7FB0FF]" />
        )}
        <span className="leading-snug">{toast.text}</span>
        {toast.action && (
          <button
            type="button"
            onClick={() => {
              const fn = toast.action?.onClick;
              onDismiss();
              fn?.();
            }}
            className="ml-1 inline-flex shrink-0 items-center gap-1 rounded-full bg-[#4F8CFF] px-3 py-1 text-xs font-semibold text-[#090B0E] transition-opacity hover:opacity-90 active:scale-[0.96]"
          >
            <RotateCcw className="h-3 w-3" />
            {toast.action.label}
          </button>
        )}
        <button
          type="button"
          onClick={onDismiss}
          aria-label={closeLabel}
          className="ml-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[#93A0B8] transition-colors duration-150 hover:bg-white/[0.1] hover:text-[#E6EAF2] active:scale-[0.95]"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
