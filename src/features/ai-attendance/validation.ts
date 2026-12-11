export function parseOccupancy(value: unknown) {
  if (!value || typeof value !== "object") return null;
  const body = value as Record<string, unknown>;
  const { personCount, occupiedDesks, totalDesks } = body;
  if (![personCount, occupiedDesks, totalDesks].every(n => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 1000)) return null;
  if ((occupiedDesks as number) > (totalDesks as number) || (occupiedDesks as number) > (personCount as number)) return null;
  return { personCount: personCount as number, occupiedDesks: occupiedDesks as number, totalDesks: totalDesks as number };
}

export function isOccupancyFresh(recordedAt: Date, now = Date.now()) {
  const age = now - recordedAt.getTime();
  return age >= 0 && age <= 120_000;
}
