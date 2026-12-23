export type DeskState = {
  lastSeenAt: number; lastOccupiedAt: number; absentSince: number | null;
  returnSince: number | null; breakStartedAt: number | null; breakSeconds: number;
  requiresReview: boolean; events: { type: "BREAK_START" | "BREAK_END"; at: number }[];
};
export const emptyDeskState = (): DeskState => ({ lastSeenAt: 0, lastOccupiedAt: 0, absentSince: null, returnSince: null, breakStartedAt: null, breakSeconds: 0, requiresReview: false, events: [] });

export const DAILY_BREAK_LIMIT_SECONDS = 60 * 60;

// Length of the break in progress, up to the last camera observation. Once a
// session needs review its open break is unverified, so it must not keep growing.
export function openBreakSeconds(state: DeskState) {
  if (state.requiresReview || state.breakStartedAt === null) return 0;
  return Math.max(0, Math.floor(((state.returnSince ?? state.lastSeenAt) - state.breakStartedAt) / 1000));
}

// The one break total used by the limit warning, the popup and the break table.
export function totalBreakSeconds(state: DeskState) {
  return state.breakSeconds + openBreakSeconds(state);
}

// Only desk occupancy is inferred. Identity is bound by the authenticated employee.
export function observeDesk(previous: DeskState, occupied: boolean | null, now: number): DeskState {
  if (now <= previous.lastSeenAt || previous.requiresReview) return previous;
  const state: DeskState = { ...previous, events: [...previous.events] };
  if (previous.lastSeenAt && now - previous.lastSeenAt > 45_000) {
    state.absentSince = null; state.returnSince = null;
    state.lastOccupiedAt = 0;
    state.requiresReview = true;
  }
  state.lastSeenAt = now;
  if (state.requiresReview) return state;
  if (occupied === null) {
    state.absentSince = null; state.returnSince = null;
    state.lastOccupiedAt = 0;
    if (state.breakStartedAt !== null) state.requiresReview = true;
    return state;
  }
  if (occupied) {
    state.lastOccupiedAt = now; state.absentSince = null;
    if (state.breakStartedAt !== null) {
      state.returnSince ??= now;
      if (now - state.returnSince >= 15_000) {
        state.breakSeconds += Math.max(0, Math.floor((state.returnSince - state.breakStartedAt) / 1000));
        state.events.push({ type: "BREAK_END", at: state.returnSince });
        state.breakStartedAt = null; state.returnSince = null;
      }
    }
  } else {
    state.returnSince = null;
    // A session must see the desk occupied before it can infer a departure.
    if (!state.lastOccupiedAt || state.breakStartedAt !== null) return state;
    state.absentSince ??= now;
    if (now - state.absentSince >= 90_000) {
      state.breakStartedAt = state.absentSince;
      state.events.push({ type: "BREAK_START", at: state.absentSince });
    }
  }
  return state;
}
