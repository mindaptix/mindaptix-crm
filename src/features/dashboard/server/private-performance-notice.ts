import "server-only";

/** Private HR content: resolve on the server, never include in other users' payloads. */
export function getPrivatePerformanceNotice(userId: string, role: string, today: string) {
  if (role !== "EMPLOYEE" || userId !== "6a9a5cc81345de4f91b0f3a9" || today < "2026-12-09" || today > "2026-12-30") return null;
  return {
    id: "private-performance-warning-vishal-2026-12-09-v1",
    title: "Formal Performance Warning and Review Notice",
    type: "URGENT" as const,
    expiresAt: "2026-12-30",
    body: "Dear Vishal,\n\nThis is a formal and serious warning regarding the timeliness, consistency and accountability of your work. Your current delivery and communication do not meet the professional standards expected of your role.\n\nEffective immediately, you are expected to complete your assigned daily work within agreed deadlines, provide clear progress updates and completion evidence, and report any blocker promptly to Kartik Sir before the deadline. Submit completed work for Super Admin review and closure.\n\nYour performance will be reviewed through 15 December 2026. Immediate and sustained improvement is required. If you do not demonstrate and maintain satisfactory improvement in daily task completion and professional accountability, 30 December 2026 will be your last working day, subject to management review and formal confirmation.\n\nPlease treat this notice with the utmost seriousness and discuss any clarification with Kartik Sir.\n\nManagement, Mindaptix",
  };
}
