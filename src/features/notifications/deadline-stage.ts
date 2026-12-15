export const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** Reminder stages, checked from the closest to the furthest. Each fires once per task deadline. */
export const DEADLINE_REMINDER_STAGES = [
  { key: "30m", withinMs: 30 * MINUTE, label: "in 30 minutes" },
  { key: "2h", withinMs: 2 * HOUR, label: "in 2 hours" },
  { key: "24h", withinMs: 24 * HOUR, label: "within 24 hours" },
] as const;

export function pickDeadlineStage(deadline: Date, now: Date) {
  const remaining = deadline.getTime() - now.getTime();
  if (remaining <= 0) return remaining > -24 * HOUR ? ("overdue" as const) : null;
  return DEADLINE_REMINDER_STAGES.find((stage) => remaining <= stage.withinMs)?.key ?? null;
}

