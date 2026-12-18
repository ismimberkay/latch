import { AlertTriangle, Clock } from "lucide-react";
import type { UiCopy } from "../../copy";

interface OverdueBannerProps {
  copy: UiCopy;
  count: number;
  showViewButton: boolean;
  busy: boolean;
  onSnoozeAll: () => void;
  onViewOverdue: () => void;
}

export function OverdueBanner({
  copy,
  count,
  showViewButton,
  busy,
  onSnoozeAll,
  onViewOverdue,
}: OverdueBannerProps) {
  if (count <= 0) {
    return null;
  }

  return (
    <div className="latch-fade-up mb-3.5 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EF4444]/30 bg-[#EF4444]/10 px-4 py-3">
      <div className="flex items-center gap-2.5 text-[13px] font-medium text-[#FCA5A5]">
        <AlertTriangle className="h-4 w-4 shrink-0 text-[#EF4444]" />
        <span>{copy.overdue.bannerTitle(count)}</span>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onSnoozeAll}
          className="inline-flex items-center gap-1.5 rounded-full border border-[#EF4444]/30 bg-[#181C24] px-3 py-1.5 text-xs font-medium text-[#E6EAF2] transition-all duration-150 hover:border-[#EF4444]/50 hover:bg-[#232936] active:scale-[0.97] disabled:opacity-50"
        >
          <Clock className="h-3.5 w-3.5 text-[#EF4444]" />
          {copy.overdue.snoozeAll10m}
        </button>
        {showViewButton && (
          <button
            type="button"
            onClick={onViewOverdue}
            className="rounded-full bg-[#EF4444]/20 px-3 py-1.5 text-xs font-medium text-[#FCA5A5] transition-all duration-150 hover:bg-[#EF4444]/30 active:scale-[0.97]"
          >
            {copy.overdue.viewOverdue}
          </button>
        )}
      </div>
    </div>
  );
}
