export type ScheduleFrequency = "daily" | "weekly" | "monthly" | "quarterly";

export interface ScheduleSpec {
  frequency: ScheduleFrequency;
  dayOfWeek?: number;
  dayOfMonth?: number;
  time?: string;
}

/**
 * Pure next-run calculation shared with the client scheduler. Unlike the
 * browser implementation, the reference time is injectable so runs are
 * deterministic and testable.
 */
export function calculateNextRun(
  spec: ScheduleSpec,
  from: Date = new Date(),
): Date {
  const [hours = 0, minutes = 0] = (spec.time || "08:00").split(":").map(Number);
  let next = new Date(from);

  switch (spec.frequency) {
    case "daily":
      next.setDate(next.getDate() + 1);
      break;

    case "weekly": {
      const targetDay = spec.dayOfWeek ?? 1;
      const daysUntil = (targetDay + 7 - from.getDay()) % 7 || 7;
      next.setDate(next.getDate() + daysUntil);
      break;
    }

    case "monthly": {
      const targetDate = spec.dayOfMonth ?? 1;
      next.setMonth(next.getMonth() + 1);
      next.setDate(targetDate);
      break;
    }

    case "quarterly": {
      const currentQuarter = Math.floor(from.getMonth() / 3);
      next = new Date(
        from.getFullYear(),
        (currentQuarter + 1) * 3,
        spec.dayOfMonth ?? 1,
      );
      if (next <= from) {
        next = new Date(
          from.getFullYear(),
          (currentQuarter + 2) * 3,
          spec.dayOfMonth ?? 1,
        );
      }
      break;
    }
  }

  next.setHours(hours, minutes, 0, 0);
  return next;
}
