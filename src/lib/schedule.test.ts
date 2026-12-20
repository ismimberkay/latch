import { describe, expect, it } from "vitest";
import { getCopy } from "../copy";
import {
  buildCalendarCells,
  computePresetIso,
  getSchedulePresets,
  isSameDay,
} from "./schedule";

describe("schedule helpers", () => {
  it("computes relative presets with zeroed seconds", () => {
    const base = new Date(2026, 11, 20, 10, 15, 42, 500);
    const plus15 = new Date(computePresetIso("15m", base));
    expect(plus15.getHours()).toBe(10);
    expect(plus15.getMinutes()).toBe(30);
    expect(plus15.getSeconds()).toBe(0);

    const plus3h = new Date(computePresetIso("3h", base));
    expect(plus3h.getHours()).toBe(13);
    expect(plus3h.getMinutes()).toBe(15);
  });

  it("rolls tonight21 to the next day when already past 21:00", () => {
    const afternoon = new Date(2026, 11, 20, 14, 0, 0);
    const sameEvening = new Date(computePresetIso("tonight21", afternoon));
    expect(sameEvening.getDate()).toBe(20);
    expect(sameEvening.getHours()).toBe(21);

    const lateNight = new Date(2026, 11, 20, 22, 0, 0);
    const nextEvening = new Date(computePresetIso("tonight21", lateNight));
    expect(nextEvening.getDate()).toBe(21);
    expect(nextEvening.getHours()).toBe(21);
  });

  it("builds a 42-cell Monday-first calendar grid", () => {
    const cells = buildCalendarCells(2026, 11);
    expect(cells).toHaveLength(42);
    expect(cells[0].date.getDay()).toBe(1);
    expect(cells.filter((c) => c.inCurrentMonth)).toHaveLength(31);
  });

  it("returns localized preset labels and compares calendar days", () => {
    const trPresets = getSchedulePresets(getCopy("tr"));
    const enPresets = getSchedulePresets(getCopy("en"));
    expect(trPresets).toHaveLength(6);
    expect(enPresets).toHaveLength(6);
    expect(trPresets[0].label).not.toBe("");
    expect(isSameDay(new Date(2026, 11, 20, 8, 0), new Date(2026, 11, 20, 23, 59))).toBe(true);
    expect(isSameDay(new Date(2026, 11, 20, 23, 59), new Date(2026, 11, 21, 0, 0))).toBe(false);
  });
});
