import { Copy, Minus, Square, X } from "lucide-react";
import type { UiCopy } from "../../copy";

export interface WindowControlsProps {
  copy: UiCopy;
  isMaximized: boolean;
  onMinimize: () => void;
  onToggleMaximize: () => void;
  onClose: () => void;
}

export function WindowControls({
  copy,
  isMaximized,
  onMinimize,
  onToggleMaximize,
  onClose,
}: WindowControlsProps) {
  return (
    <div
      data-no-drag
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-white/[0.16] bg-[#141923]/90 p-1"
    >
      <button
        type="button"
        onClick={onMinimize}
        title={copy.window.minimize}
        aria-label={copy.window.minimize}
        className="flex h-8 w-8 items-center justify-center rounded-full text-[#93A0B8] transition-all duration-150 hover:bg-white/[0.1] hover:text-[#E6EAF2] active:scale-90"
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onToggleMaximize}
        title={isMaximized ? copy.window.restore : copy.window.maximize}
        aria-label={isMaximized ? copy.window.restore : copy.window.maximize}
        className="flex h-8 w-8 items-center justify-center rounded-full text-[#93A0B8] transition-all duration-150 hover:bg-white/[0.1] hover:text-[#E6EAF2] active:scale-90"
      >
        {isMaximized ? (
          <Copy className="h-3.5 w-3.5" />
        ) : (
          <Square className="h-3.5 w-3.5" />
        )}
      </button>
      <button
        type="button"
        onClick={onClose}
        title={copy.window.closeToTray}
        aria-label={copy.window.closeToTray}
        className="flex h-8 w-8 items-center justify-center rounded-full text-[#93A0B8] transition-all duration-150 hover:bg-[#EF4444]/25 hover:text-[#FCA5A5] active:scale-90"
      >
        <X className="h-4 w-4" />
      </button>
    </div>
  );
}
