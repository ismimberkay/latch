import type { UiCopy } from "../copy";
import type { Language } from "../types/models";

export type SchedulePresetKey =
  | "15m"
  | "30m"
  | "1h"
  | "3h"
  | "tonight21"
  | "tomorrow09";

export interface SchedulePresetOption {
  key: SchedulePresetKey;
  label: string;
}

export interface CalendarCell {
  date: Date;
  inCurrentMonth: boolean;
}

export function getSchedulePresets(
  copy: UiCopy,
  keys: SchedulePresetKey[] = ["15m", "30m", "1h", "3h", "tonight21", "tomorrow09"]
): SchedulePresetOption[] {
  const labels: Record<SchedulePresetKey, string> = {
    "15m": copy.schedule.preset15m,
    "30m": copy.schedule.preset30m,
    "1h": copy.schedule.preset1h,
    "3h": copy.schedule.preset3h,
    tonight21: copy.schedule.tonight21,
    tomorrow09: copy.schedule.tomorrow09,
  };
  return keys.map((key) => ({ key, label: labels[key] }));
}

export function computePresetIso(key: SchedulePresetKey, now = new Date()): string {
  const target = new Date(now.getTime());
  target.setSeconds(0, 0);

  switch (key) {
    case "15m":
      target.setTime(now.getTime() + 15 * 60_000);
      target.setSeconds(0, 0);
      return target.toISOString();
    case "30m":
      target.setTime(now.getTime() + 30 * 60_000);
      target.setSeconds(0, 0);
      return target.toISOString();
    case "1h":
      target.setTime(now.getTime() + 60 * 60_000);
      target.setSeconds(0, 0);
      return target.toISOString();
    case "3h":
      target.setTime(now.getTime() + 180 * 60_000);
      target.setSeconds(0, 0);
      return target.toISOString();
    case "tonight21": {
      target.setHours(21, 0, 0, 0);
      if (target.getTime() <= now.getTime()) {
        target.setDate(target.getDate() + 1);
      }
      return target.toISOString();
    }
    case "tomorrow09": {
      target.setDate(target.getDate() + 1);
      target.setHours(9, 0, 0, 0);
      return target.toISOString();
    }
  }
}

export function isSameDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function buildCalendarCells(year: number, month: number): CalendarCell[] {
  const firstOfMonth = new Date(year, month, 1);
  const mondayOffset = (firstOfMonth.getDay() + 6) % 7;
  const gridStart = new Date(year, month, 1 - mondayOffset);
  const cells: CalendarCell[] = [];

  for (let i = 0; i < 42; i += 1) {
    const cellDate = new Date(
      gridStart.getFullYear(),
      gridStart.getMonth(),
      gridStart.getDate() + i
    );
    cells.push({
      date: cellDate,
      inCurrentMonth: cellDate.getMonth() === month,
    });
  }

  return cells;
}

export function formatMonthYear(
  year: number,
  month: number,
  language: Language
): string {
  return new Intl.DateTimeFormat(language === "tr" ? "tr-TR" : "en-US", {
    month: "long",
    year: "numeric",
  }).format(new Date(year, month, 1));
}

export function formatShortLocalDate(date: Date, language: Language): string {
  return new Intl.DateTimeFormat(language === "tr" ? "tr-TR" : "en-US", {
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}
