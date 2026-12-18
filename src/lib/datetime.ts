import { getCopy } from "../copy";
import type { Language } from "../types/models";

function localeTag(language: Language): string {
  return language === "tr" ? "tr-TR" : "en-US";
}

function isSameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

export function formatTimeOnly(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  return new Intl.DateTimeFormat(localeTag(language), {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export function formatReminderBadge(iso: string, language: Language): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const copy = getCopy(language);
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(now.getDate() + 1);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const time = formatTimeOnly(iso, language);

  if (isSameLocalDay(date, now)) {
    return `${copy.time.today} ${time}`;
  }
  if (isSameLocalDay(date, tomorrow)) {
    return `${copy.time.tomorrow} ${time}`;
  }
  if (isSameLocalDay(date, yesterday)) {
    return `${copy.time.yesterday} ${time}`;
  }

  const sameYear = date.getFullYear() === now.getFullYear();
  const datePart = new Intl.DateTimeFormat(localeTag(language), {
    day: "numeric",
    month: "short",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(date);

  return `${datePart}, ${time}`;
}

export function utcIsoToLocalInput(iso: string | null): string {
  if (!iso) {
    return "";
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return "";
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const year = date.getFullYear();
  const month = pad(date.getMonth() + 1);
  const day = pad(date.getDate());
  const hours = pad(date.getHours());
  const minutes = pad(date.getMinutes());
  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

export function localInputToUtcIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) {
    return null;
  }
  return date.toISOString();
}

export function isOverdue(iso: string | null, completed: boolean, nowMs: number): boolean {
  if (!iso || completed) {
    return false;
  }
  const ts = new Date(iso).getTime();
  return !Number.isNaN(ts) && ts <= nowMs;
}

export function isTodayLocal(iso: string | null): boolean {
  if (!iso) {
    return false;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  return isSameLocalDay(date, new Date());
}

export function isUpcomingLocal(iso: string | null): boolean {
  if (!iso) {
    return false;
  }
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return false;
  }
  const endOfToday = new Date();
  endOfToday.setHours(23, 59, 59, 999);
  return date.getTime() > endOfToday.getTime();
}
