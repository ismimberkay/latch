import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
} from "react";
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
} from "lucide-react";
import type { UiCopy } from "../../copy";
import {
  buildCalendarCells,
  formatMonthYear,
  formatShortLocalDate,
  isSameDay,
} from "../../lib/schedule";
import type { Language } from "../../types/models";

export interface SchedulePickerProps {
  value: string | null;
  onChange: (iso: string | null) => void;
  language: Language;
  copy: UiCopy;
  compact?: boolean;
  preserveFocus?: boolean;
  onApply?: () => void;
}

const QUICK_HOURS: Array<{ label: string; hour: number; minute: number }> = [
  { label: "09:00", hour: 9, minute: 0 },
  { label: "13:00", hour: 13, minute: 0 },
  { label: "18:00", hour: 18, minute: 0 },
  { label: "21:00", hour: 21, minute: 0 },
];

const QUICK_MINUTES = [0, 15, 30, 45];

function defaultDateFromValue(value: string | null): Date {
  if (value) {
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      return parsed;
    }
  }
  const fallback = new Date(Date.now() + 60 * 60_000);
  fallback.setMinutes(Math.ceil(fallback.getMinutes() / 5) * 5, 0, 0);
  return fallback;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function isBeforeToday(date: Date, today: Date): boolean {
  const startOfToday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate()
  ).getTime();
  const startOfCell = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate()
  ).getTime();
  return startOfCell < startOfToday;
}

export function SchedulePicker({
  value,
  onChange,
  language,
  copy,
  compact = false,
  preserveFocus = false,
  onApply,
}: SchedulePickerProps) {
  const resolved = useMemo(() => defaultDateFromValue(value), [value]);
  const [viewYear, setViewYear] = useState(() => resolved.getFullYear());
  const [viewMonth, setViewMonth] = useState(() => resolved.getMonth());
  const [hourDraft, setHourDraft] = useState(() => pad2(resolved.getHours()));
  const [minuteDraft, setMinuteDraft] = useState(() =>
    pad2(resolved.getMinutes())
  );

  const timeContainerRef = useRef<HTMLDivElement>(null);
  const hourBoxRef = useRef<HTMLDivElement>(null);
  const minuteBoxRef = useRef<HTMLDivElement>(null);
  const hourInputRef = useRef<HTMLInputElement>(null);
  const minuteInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setHourDraft(pad2(resolved.getHours()));
    setMinuteDraft(pad2(resolved.getMinutes()));
  }, [resolved]);

  useEffect(() => {
    if (!value) {
      return;
    }
    const parsed = new Date(value);
    if (!Number.isNaN(parsed.getTime())) {
      setViewYear(parsed.getFullYear());
      setViewMonth(parsed.getMonth());
    }
  }, [value]);

  const today = useMemo(() => new Date(), []);
  const cells = useMemo(
    () => buildCalendarCells(viewYear, viewMonth),
    [viewYear, viewMonth]
  );

  const selectedHours = resolved.getHours();
  const selectedMinutes = resolved.getMinutes();

  const keepFocus = (e: MouseEvent) => {
    if (preserveFocus) {
      e.preventDefault();
    }
  };

  const emitDate = (next: Date) => {
    next.setSeconds(0, 0);
    setViewYear(next.getFullYear());
    setViewMonth(next.getMonth());
    onChange(next.toISOString());
  };

  const selectDay = (day: Date) => {
    const next = new Date(
      day.getFullYear(),
      day.getMonth(),
      day.getDate(),
      selectedHours,
      selectedMinutes,
      0,
      0
    );
    emitDate(next);
  };

  const shiftDays = (delta: number) => {
    const base = new Date(resolved.getTime());
    base.setDate(base.getDate() + delta);
    emitDate(base);
  };

  const jumpToOffsetFromToday = (daysOffset: number) => {
    const now = new Date();
    const next = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() + daysOffset,
      selectedHours,
      selectedMinutes,
      0,
      0
    );
    emitDate(next);
  };

  const adjustHours = (delta: number) => {
    const next = new Date(resolved.getTime());
    const wrapped = (next.getHours() + delta + 24) % 24;
    next.setHours(wrapped, next.getMinutes(), 0, 0);
    emitDate(next);
  };

  const adjustMinutes = (delta: number) => {
    const next = new Date(resolved.getTime());
    const current = next.getMinutes();
    let target: number;
    if (delta > 0) {
      target = current % 5 !== 0 ? Math.ceil(current / 5) * 5 : current + delta;
    } else {
      target =
        current % 5 !== 0 ? Math.floor(current / 5) * 5 : current + delta;
    }
    const wrapped = ((target % 60) + 60) % 60;
    next.setHours(next.getHours(), wrapped, 0, 0);
    emitDate(next);
  };

  const adjustHoursRef = useRef(adjustHours);
  adjustHoursRef.current = adjustHours;
  const adjustMinutesRef = useRef(adjustMinutes);
  adjustMinutesRef.current = adjustMinutes;

  useEffect(() => {
    const containerEl = timeContainerRef.current;
    const hourEl = hourBoxRef.current;
    const minuteEl = minuteBoxRef.current;

    const onHourWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY !== 0) {
        adjustHoursRef.current(e.deltaY < 0 ? 1 : -1);
      }
    };

    const onMinuteWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.deltaY !== 0) {
        adjustMinutesRef.current(e.deltaY < 0 ? 5 : -5);
      }
    };

    const onContainerWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
    };

    hourEl?.addEventListener("wheel", onHourWheel, { passive: false });
    minuteEl?.addEventListener("wheel", onMinuteWheel, { passive: false });
    containerEl?.addEventListener("wheel", onContainerWheel, {
      passive: false,
    });

    return () => {
      hourEl?.removeEventListener("wheel", onHourWheel);
      minuteEl?.removeEventListener("wheel", onMinuteWheel);
      containerEl?.removeEventListener("wheel", onContainerWheel);
    };
  }, []);

  const commitHourDraft = (rawText: string) => {
    const digits = rawText.replace(/\D/g, "");
    if (!digits) {
      setHourDraft(pad2(selectedHours));
      return;
    }
    const parsedNum = Math.min(23, Math.max(0, Number.parseInt(digits, 10)));
    setHourDraft(pad2(parsedNum));
    const next = new Date(resolved.getTime());
    next.setHours(parsedNum, next.getMinutes(), 0, 0);
    emitDate(next);
  };

  const commitMinuteDraft = (rawText: string) => {
    const digits = rawText.replace(/\D/g, "");
    if (!digits) {
      setMinuteDraft(pad2(selectedMinutes));
      return;
    }
    const parsedNum = Math.min(59, Math.max(0, Number.parseInt(digits, 10)));
    setMinuteDraft(pad2(parsedNum));
    const next = new Date(resolved.getTime());
    next.setHours(next.getHours(), parsedNum, 0, 0);
    emitDate(next);
  };

  const handleHourInputChange = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 2);
    setHourDraft(digits);
    if (digits.length === 2) {
      const parsedNum = Math.min(23, Math.max(0, Number.parseInt(digits, 10)));
      const next = new Date(resolved.getTime());
      next.setHours(parsedNum, next.getMinutes(), 0, 0);
      emitDate(next);
      window.requestAnimationFrame(() => {
        minuteInputRef.current?.focus();
        minuteInputRef.current?.select();
      });
    }
  };

  const handleMinuteInputChange = (val: string) => {
    const digits = val.replace(/\D/g, "").slice(0, 2);
    setMinuteDraft(digits);
    if (digits.length === 2) {
      const parsedNum = Math.min(59, Math.max(0, Number.parseInt(digits, 10)));
      const next = new Date(resolved.getTime());
      next.setHours(next.getHours(), parsedNum, 0, 0);
      emitDate(next);
    }
  };

  const handleHourInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      adjustHours(1);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      adjustHours(-1);
    } else if (e.key === "Enter") {
      e.preventDefault();
      commitHourDraft(hourDraft);
      minuteInputRef.current?.focus();
      minuteInputRef.current?.select();
    }
  };

  const handleMinuteInputKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowUp") {
      e.preventDefault();
      adjustMinutes(5);
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      adjustMinutes(-5);
    } else if (e.key === "Enter") {
      e.preventDefault();
      commitMinuteDraft(minuteDraft);
    }
  };

  const applyClock = (hour: number, minute: number) => {
    const next = new Date(resolved.getTime());
    next.setHours(hour, minute, 0, 0);
    emitDate(next);
  };

  const applyMinute = (minute: number) => {
    const next = new Date(resolved.getTime());
    next.setHours(next.getHours(), minute, 0, 0);
    emitDate(next);
  };

  const stepMonth = (delta: number) => {
    const shifted = new Date(viewYear, viewMonth + delta, 1);
    setViewYear(shifted.getFullYear());
    setViewMonth(shifted.getMonth());
  };

  const handleApplyClick = () => {
    const toCommit = new Date(resolved.getTime());
    toCommit.setSeconds(0, 0);
    onChange(toCommit.toISOString());
    onApply?.();
  };

  return (
    <div
      className={`latch-pill-pop rounded-2xl border border-white/[0.14] bg-[#0D1017] ${
        compact ? "p-2.5" : "p-3"
      }`}
    >
      <div
        className={`grid gap-3 ${
          compact ? "grid-cols-[1.18fr_0.98fr]" : "grid-cols-1"
        }`}
      >
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-1.5">
            <span className="text-[13px] font-semibold capitalize text-[#E6EAF2]">
              {formatMonthYear(viewYear, viewMonth, language)}
            </span>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => stepMonth(-1)}
                aria-label={copy.schedule.prevMonth}
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.24] bg-[#151A23] text-[#93A0B8] transition-colors hover:border-[#4F8CFF]/60 hover:text-[#E6EAF2]"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => stepMonth(1)}
                aria-label={copy.schedule.nextMonth}
                className="flex h-7 w-7 items-center justify-center rounded-full border border-white/[0.24] bg-[#151A23] text-[#93A0B8] transition-colors hover:border-[#4F8CFF]/60 hover:text-[#E6EAF2]"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="mb-1 grid grid-cols-7 text-center">
            {copy.schedule.weekdaysShort.map((day) => (
              <span
                key={day}
                className="py-0.5 text-xs font-medium text-[#8491A8]"
              >
                {day}
              </span>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-0.5">
            {cells.map((cell) => {
              const selected = value !== null && isSameDay(cell.date, resolved);
              const isTodayCell = isSameDay(cell.date, today);
              const isPast = isBeforeToday(cell.date, today);
              return (
                <button
                  key={cell.date.toISOString()}
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => selectDay(cell.date)}
                  className={`flex h-8 items-center justify-center rounded-lg text-[13px] tabular-nums transition-all duration-150 ${
                    selected
                      ? "bg-[#4F8CFF] font-semibold text-[#090B0E] shadow-[0_0_10px_rgba(79,140,255,0.4)]"
                      : isTodayCell
                      ? "bg-[#4F8CFF]/15 font-semibold text-[#7FB0FF] ring-1 ring-[#4F8CFF]/50 hover:bg-[#4F8CFF]/25"
                      : cell.inCurrentMonth
                      ? isPast
                        ? "text-[#8491A8] opacity-65 hover:bg-white/[0.08] hover:text-[#E6EAF2] hover:opacity-100"
                        : "text-[#D7E0EE] hover:bg-white/[0.09] hover:text-[#FFFFFF]"
                      : "text-[#68758D] hover:bg-white/[0.06] hover:text-[#93A0B8]"
                  }`}
                >
                  {cell.date.getDate()}
                </button>
              );
            })}
          </div>
        </div>

        <div
          ref={timeContainerRef}
          className={`flex flex-col justify-between overscroll-contain ${
            compact
              ? "border-l border-white/[0.1] pl-3"
              : "border-t border-white/[0.1] pt-3"
          }`}
        >
          <div>
            <div className="mb-1.5 flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1 text-xs font-medium text-[#93A0B8]">
                <Clock className="h-3.5 w-3.5 text-[#4F8CFF]" />
                {copy.schedule.timeLabel}
              </span>
              <span className="text-xs font-medium text-[#D7E0EE]">
                {formatShortLocalDate(resolved, language)}
              </span>
            </div>

            <div className="mb-1.5 flex items-center justify-center gap-2">
              <div
                ref={hourBoxRef}
                className="flex flex-col items-center rounded-xl border border-[#3B4559] bg-[#151A23] px-2 py-0.5 transition-colors focus-within:border-[#4F8CFF]"
              >
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => adjustHours(1)}
                  aria-label={copy.schedule.increaseHour}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#93A0B8] transition-colors hover:bg-white/[0.08] hover:text-[#E6EAF2]"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <input
                  ref={hourInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label={copy.schedule.hoursLabel}
                  value={hourDraft}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => handleHourInputChange(e.target.value)}
                  onBlur={() => commitHourDraft(hourDraft)}
                  onKeyDown={handleHourInputKeyDown}
                  className="w-10 rounded-lg bg-transparent py-0.5 text-center text-base font-semibold tabular-nums text-[#E6EAF2] focus:bg-[#0D1017]"
                />
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => adjustHours(-1)}
                  aria-label={copy.schedule.decreaseHour}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#93A0B8] transition-colors hover:bg-white/[0.08] hover:text-[#E6EAF2]"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>

              <span className="text-base font-semibold text-[#8491A8]">:</span>

              <div
                ref={minuteBoxRef}
                className="flex flex-col items-center rounded-xl border border-[#3B4559] bg-[#151A23] px-2 py-0.5 transition-colors focus-within:border-[#4F8CFF]"
              >
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => adjustMinutes(5)}
                  aria-label={copy.schedule.increaseMinute}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#93A0B8] transition-colors hover:bg-white/[0.08] hover:text-[#E6EAF2]"
                >
                  <ChevronUp className="h-4 w-4" />
                </button>
                <input
                  ref={minuteInputRef}
                  type="text"
                  inputMode="numeric"
                  maxLength={2}
                  aria-label={copy.schedule.minutesLabel}
                  value={minuteDraft}
                  onFocus={(e) => e.currentTarget.select()}
                  onChange={(e) => handleMinuteInputChange(e.target.value)}
                  onBlur={() => commitMinuteDraft(minuteDraft)}
                  onKeyDown={handleMinuteInputKeyDown}
                  className="w-10 rounded-lg bg-transparent py-0.5 text-center text-base font-semibold tabular-nums text-[#E6EAF2] focus:bg-[#0D1017]"
                />
                <button
                  type="button"
                  onMouseDown={keepFocus}
                  onClick={() => adjustMinutes(-5)}
                  aria-label={copy.schedule.decreaseMinute}
                  className="flex h-7 w-7 items-center justify-center rounded-lg text-[#93A0B8] transition-colors hover:bg-white/[0.08] hover:text-[#E6EAF2]"
                >
                  <ChevronDown className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="mb-1.5 grid grid-cols-4 gap-1">
              {QUICK_MINUTES.map((m) => {
                const active = value !== null && selectedMinutes === m;
                return (
                  <button
                    key={m}
                    type="button"
                    onMouseDown={keepFocus}
                    onClick={() => applyMinute(m)}
                    className={`rounded-lg border py-0.5 text-xs font-medium tabular-nums transition-colors ${
                      active
                        ? "border-[#4F8CFF]/60 bg-[#4F8CFF]/20 text-[#93B8FF]"
                        : "border-white/[0.2] bg-[#151A23] text-[#B8C4D8] hover:border-[#4F8CFF]/50 hover:text-[#E6EAF2]"
                    }`}
                  >
                    :{pad2(m)}
                  </button>
                );
              })}
            </div>

            <div className="mb-1.5 grid grid-cols-4 gap-1">
              {QUICK_HOURS.map((slot) => {
                const active =
                  value !== null &&
                  selectedHours === slot.hour &&
                  selectedMinutes === slot.minute;
                return (
                  <button
                    key={slot.label}
                    type="button"
                    onMouseDown={keepFocus}
                    onClick={() => applyClock(slot.hour, slot.minute)}
                    className={`rounded-lg border py-0.5 text-xs font-medium tabular-nums transition-colors ${
                      active
                        ? "border-[#4F8CFF]/60 bg-[#4F8CFF]/20 text-[#93B8FF]"
                        : "border-white/[0.2] bg-[#151A23] text-[#B8C4D8] hover:border-[#4F8CFF]/50 hover:text-[#E6EAF2]"
                    }`}
                  >
                    {slot.label}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => jumpToOffsetFromToday(0)}
                className="rounded-full border border-white/[0.2] bg-[#151A23] px-2.5 py-0.5 text-xs font-medium text-[#B8C4D8] transition-colors hover:border-[#4F8CFF]/50 hover:text-[#E6EAF2]"
              >
                {copy.schedule.today}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => jumpToOffsetFromToday(1)}
                className="rounded-full border border-white/[0.2] bg-[#151A23] px-2.5 py-0.5 text-xs font-medium text-[#B8C4D8] transition-colors hover:border-[#4F8CFF]/50 hover:text-[#E6EAF2]"
              >
                {copy.schedule.tomorrow}
              </button>
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={() => shiftDays(7)}
                className="rounded-full border border-white/[0.2] bg-[#151A23] px-2.5 py-0.5 text-xs font-medium text-[#B8C4D8] transition-colors hover:border-[#4F8CFF]/50 hover:text-[#E6EAF2]"
              >
                {copy.schedule.nextWeek}
              </button>
            </div>
          </div>

          <div className="mt-1.5 flex items-center justify-between gap-2 border-t border-white/[0.1] pt-1.5">
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => onChange(null)}
              disabled={!value}
              className="rounded-full px-2.5 py-1 text-xs font-medium text-[#93A0B8] transition-colors hover:bg-[#EF4444]/15 hover:text-[#FCA5A5] disabled:opacity-40"
            >
              {copy.schedule.clearTime}
            </button>
            {onApply && (
              <button
                type="button"
                onMouseDown={keepFocus}
                onClick={handleApplyClick}
                className="rounded-full bg-[#4F8CFF] px-3.5 py-1 text-xs font-semibold text-[#090B0E] transition-opacity hover:opacity-90"
              >
                {copy.schedule.apply}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
