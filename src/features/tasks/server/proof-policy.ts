import "server-only";
import connectDb from "@/database/mongodb/connect";
import { ProjectModel } from "@/database/mongodb/models/operations/project";
import { taskHasLinkedRepo } from "../proof-policy";

export async function taskHasLinkedRepoFor(task: { title: string; description?: string; assignedUserId: string }) {
  await connectDb();
  const projects = await ProjectModel.find({ assignedUserIds: task.assignedUserId, archivedAt: null }, { name: 1, clientName: 1, repositoryUrls: 1 }).lean();
  return taskHasLinkedRepo(task, projects.map((project) => ({ id: String(project._id), name: project.name, clientName: project.clientName ?? "", repositoryUrls: project.repositoryUrls ?? [] })));
}
