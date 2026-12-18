import type { MouseEvent } from "react";
import {
  AlertCircle,
  Calendar,
  CalendarClock,
  CheckCircle2,
  Hash,
  Inbox,
  Settings,
} from "lucide-react";
import type { UiCopy } from "../../copy";
import type { Language, NavView } from "../../types/models";

interface SidebarCounts {
  today: number;
  upcoming: number;
  overdue: number;
  all: number;
  completed: number;
}

interface SidebarProps {
  copy: UiCopy;
  language: Language;
  activeView: NavView;
  activeTag: string | null;
  counts: SidebarCounts;
  tags: string[];
  dndActive: boolean;
  onSelectView: (view: NavView) => void;
  onSelectTag: (tag: string | null) => void;
  onChangeLanguage: (language: Language) => void;
  onHeaderMouseDown?: (e: MouseEvent<HTMLElement>) => void;
  onHeaderDoubleClick?: (e: MouseEvent<HTMLElement>) => void;
}

export function Sidebar({
  copy,
  language,
  activeView,
  activeTag,
  counts,
  tags,
  dndActive,
  onSelectView,
  onSelectTag,
  onChangeLanguage,
  onHeaderMouseDown,
  onHeaderDoubleClick,
}: SidebarProps) {
  const navItems: Array<{
    id: NavView;
    label: string;
    count: number;
    icon: typeof Calendar;
    danger?: boolean;
  }> = [
    { id: "today", label: copy.nav.today, count: counts.today, icon: Calendar },
    {
      id: "upcoming",
      label: copy.nav.upcoming,
      count: counts.upcoming,
      icon: CalendarClock,
    },
    {
      id: "overdue",
      label: copy.nav.overdue,
      count: counts.overdue,
      icon: AlertCircle,
      danger: true,
    },
    { id: "all", label: copy.nav.all, count: counts.all, icon: Inbox },
    {
      id: "completed",
      label: copy.nav.completed,
      count: counts.completed,
      icon: CheckCircle2,
    },
  ];

  return (
    <aside
      onMouseDown={onHeaderMouseDown}
      className="flex w-[232px] shrink-0 select-none flex-col justify-between rounded-[24px] border border-white/[0.1] bg-[#11151C]/95 p-3.5 shadow-[0_12px_32px_rgba(0,0,0,0.35)]"
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div
          onDoubleClick={onHeaderDoubleClick}
          className="mb-3 flex items-center justify-between px-1.5 py-1"
        >
          <div className="flex items-center gap-2">
            <span className="text-[15px] font-semibold tracking-tight text-[#E6EAF2]">
              {copy.common.appName}
            </span>
            {dndActive && (
              <span
                title={copy.nav.quietHoursActive}
                className="h-2 w-2 rounded-full bg-[#F59E0B] shadow-[0_0_8px_rgba(245,158,11,0.7)]"
              />
            )}
          </div>

          <div className="inline-flex rounded-full border border-white/[0.2] bg-[#0B0E13] p-1 text-xs font-medium">
            <button
              type="button"
              onClick={() => onChangeLanguage("tr")}
              className={`rounded-full px-2 py-0.5 transition-all duration-200 ${
                language === "tr"
                  ? "bg-[#1E2533] text-white shadow-sm"
                  : "text-[#93A0B8] hover:text-[#E6EAF2]"
              }`}
            >
              TR
            </button>
            <button
              type="button"
              onClick={() => onChangeLanguage("en")}
              className={`rounded-full px-2 py-0.5 transition-all duration-200 ${
                language === "en"
                  ? "bg-[#1E2533] text-white shadow-sm"
                  : "text-[#93A0B8] hover:text-[#E6EAF2]"
              }`}
            >
              EN
            </button>
          </div>
        </div>

        <nav className="flex-1 overflow-y-auto pr-0.5">
          <div className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isSelected = activeView === item.id && activeTag === null;
              const showDangerBadge = item.danger && item.count > 0;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelectTag(null);
                    onSelectView(item.id);
                  }}
                  className={`flex w-full items-center justify-between rounded-2xl px-3.5 py-2.5 text-[13px] font-medium transition-all duration-200 active:scale-[0.98] ${
                    isSelected
                      ? "bg-[#1B212E] text-[#E6EAF2] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
                      : "text-[#93A0B8] hover:translate-x-[2px] hover:bg-white/[0.05] hover:text-[#E6EAF2]"
                  }`}
                >
                  <span className="flex items-center gap-2.5 truncate">
                    <Icon
                      className={`h-4 w-4 shrink-0 transition-colors duration-200 ${
                        isSelected
                          ? item.danger && item.count > 0
                            ? "text-[#FCA5A5]"
                            : "text-[#7FB0FF]"
                          : showDangerBadge
                          ? "text-[#FCA5A5]"
                          : "text-[#93A0B8]"
                      }`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span
                    className={`ml-2 rounded-full px-2 py-0.5 text-xs leading-none transition-colors duration-200 ${
                      showDangerBadge
                        ? "bg-[#EF4444]/20 font-semibold text-[#FCA5A5]"
                        : isSelected
                        ? "bg-white/[0.1] text-[#E6EAF2]"
                        : "text-[#93A0B8]"
                    }`}
                  >
                    {item.count}
                  </span>
                </button>
              );
            })}
          </div>

          {tags.length > 0 && (
            <div className="mt-5">
              <div className="mb-1.5 px-3.5 text-xs font-semibold uppercase tracking-wider text-[#8491A8]">
                {copy.nav.tagsHeading}
              </div>
              <div className="space-y-1">
                {tags.map((tag) => {
                  const isSelected = activeTag === tag;
                  return (
                    <button
                      key={tag}
                      type="button"
                      onClick={() => {
                        if (isSelected) {
                          onSelectTag(null);
                        } else {
                          onSelectTag(tag);
                          if (
                            activeView === "settings" ||
                            activeView === "completed"
                          ) {
                            onSelectView("all");
                          }
                        }
                      }}
                      className={`flex w-full items-center gap-2 rounded-2xl px-3.5 py-2 text-[13px] transition-all duration-200 active:scale-[0.98] ${
                        isSelected
                          ? "bg-[#4F8CFF]/18 font-medium text-[#93B8FF]"
                          : "text-[#93A0B8] hover:translate-x-[2px] hover:bg-white/[0.05] hover:text-[#E6EAF2]"
                      }`}
                    >
                      <Hash className="h-3.5 w-3.5 shrink-0 opacity-80" />
                      <span className="truncate">{tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </nav>
      </div>

      <div className="mt-3 border-t border-white/[0.08] pt-3">
        <button
          type="button"
          onClick={() => {
            onSelectTag(null);
            onSelectView("settings");
          }}
          className={`flex w-full items-center gap-2.5 rounded-2xl px-3.5 py-2.5 text-[13px] font-medium transition-all duration-200 active:scale-[0.98] ${
            activeView === "settings"
              ? "bg-[#1B212E] text-[#E6EAF2] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]"
              : "text-[#93A0B8] hover:translate-x-[2px] hover:bg-white/[0.05] hover:text-[#E6EAF2]"
          }`}
        >
          <Settings
            className={`h-4 w-4 shrink-0 ${
              activeView === "settings" ? "text-[#7FB0FF]" : "text-[#93A0B8]"
            }`}
          />
          <span>{copy.nav.settings}</span>
        </button>
      </div>
    </aside>
  );
}
