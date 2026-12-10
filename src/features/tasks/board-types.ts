export type TaskBoardCard = {
  id: string;
  title: string;
  description: string;
  status: string;
  priority: string;
  labels: string[];
  checklist: Array<{ title: string; completed: boolean }>;
  attachments: Array<{ name: string; url: string }>;
  assignedUserId: string;
  assignedUserName: string;
  assignedUserPhotoUrl: string;
  assignedByName: string;
  projectName: string;
  dueDate: string;
  deadlineAt: string;
  isOverdue: boolean;
  updatedAt: string;
  /** Assigned to the viewer: pinned to the top, and the only cards they can start or close. */
  isMine: boolean;
  /** Assigned to someone in a manager's team. */
  isTeam: boolean;
  canChangeStatus: boolean;
  /** False when no GitHub repo is linked: closing then needs a proof link or screenshot. */
  hasLinkedRepo: boolean;
  /** Task only asks for info or a status update: the written reply is enough to close it. */
  isInfoTask: boolean;
  /** Set once the assignee sends the task for review. */
  completedAt: string;
  completionNote: string;
  proofUrls: string[];
  /** Kryvo AI verdict on a completion request ("" when not checked). */
  verificationStatus: string;
  verificationSummary: string;
};

/** Monthly numbers for the viewer's scope: own work, a manager's team, or the whole company. */
export type TaskBoardStats = {
  scope: "me" | "team" | "company";
  monthLabel: string;
  doneThisMonth: number;
  assignedThisMonth: number;
  remaining: number;
  inProgress: number;
  inReview: number;
  overdue: number;
  sentBack: number;
  onTimeRate: number | null;
  dsrThisMonth: number;
};

export type TaskBoardData = {
  viewerId: string;
  viewerRole: string;
  canCloseAny: boolean;
  /** Super admin and managers can approve or send back tasks waiting for review. */
  canReview: boolean;
  cards: TaskBoardCard[];
  stats: TaskBoardStats;
};
