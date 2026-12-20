import { describe, expect, it } from "vitest";
import {
  formatTimeOnly,
  isOverdue,
  isTodayLocal,
  isUpcomingLocal,
  localInputToUtcIso,
  utcIsoToLocalInput,
} from "./datetime";

describe("datetime helpers", () => {
  it("round-trips local datetime input through UTC ISO", () => {
    const iso = localInputToUtcIso("2026-12-20T14:30");
    expect(iso).not.toBeNull();
    expect(utcIsoToLocalInput(iso)).toBe("2026-12-20T14:30");
  });

  it("handles blank and invalid inputs safely", () => {
    expect(localInputToUtcIso("   ")).toBeNull();
    expect(localInputToUtcIso("not-a-date")).toBeNull();
    expect(utcIsoToLocalInput(null)).toBe("");
    expect(utcIsoToLocalInput("invalid")).toBe("");
    expect(formatTimeOnly("invalid", "tr")).toBe("");
  });

  it("evaluates overdue status accurately", () => {
    const nowMs = Date.parse("2026-12-20T12:00:00.000Z");
    expect(isOverdue("2026-12-20T11:59:00.000Z", false, nowMs)).toBe(true);
    expect(isOverdue("2026-12-20T12:00:00.000Z", false, nowMs)).toBe(true);
    expect(isOverdue("2026-12-20T12:01:00.000Z", false, nowMs)).toBe(false);
    expect(isOverdue("2026-12-20T11:59:00.000Z", true, nowMs)).toBe(false);
    expect(isOverdue(null, false, nowMs)).toBe(false);
  });

  it("distinguishes today vs upcoming local dates", () => {
    const now = new Date();
    const future = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2, 10, 0, 0);
    expect(isTodayLocal(now.toISOString())).toBe(true);
    expect(isUpcomingLocal(now.toISOString())).toBe(false);
    expect(isTodayLocal(future.toISOString())).toBe(false);
    expect(isUpcomingLocal(future.toISOString())).toBe(true);
  });
});
