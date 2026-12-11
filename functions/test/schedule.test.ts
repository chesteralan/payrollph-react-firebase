import { describe, it, expect } from "vitest";
import { calculateNextRun } from "../src/schedule";

describe("calculateNextRun", () => {
  it("schedules daily reports for the next day at the configured time", () => {
    const from = new Date(2026, 5, 1, 10, 30);
    const next = calculateNextRun({ frequency: "daily", time: "08:00" }, from);
    expect(next).toEqual(new Date(2026, 5, 2, 8, 0));
  });

  it("schedules weekly reports on the target weekday", () => {
    const from = new Date(2026, 5, 3, 12, 0); // Wednesday
    const next = calculateNextRun(
      { frequency: "weekly", dayOfWeek: 1, time: "09:15" },
      from,
    );
    expect(next.getDay()).toBe(1);
    expect(next.getHours()).toBe(9);
    expect(next.getMinutes()).toBe(15);
    expect(next.getTime()).toBeGreaterThan(from.getTime());
  });

  it("schedules monthly reports on the configured day next month", () => {
    const from = new Date(2026, 5, 20, 12, 0);
    const next = calculateNextRun(
      { frequency: "monthly", dayOfMonth: 15, time: "06:00" },
      from,
    );
    expect(next).toEqual(new Date(2026, 6, 15, 6, 0));
  });

  it("schedules quarterly reports into the next quarter", () => {
    const from = new Date(2026, 1, 10, 12, 0); // Q1
    const next = calculateNextRun(
      { frequency: "quarterly", dayOfMonth: 1, time: "00:00" },
      from,
    );
    expect(next).toEqual(new Date(2026, 3, 1, 0, 0));
  });
});
