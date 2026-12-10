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
};

export type TaskBoardData = {
  viewerId: string;
  viewerRole: string;
  canCloseAny: boolean;
  cards: TaskBoardCard[];
};
