import { revalidatePath } from "next/cache";
import connectDb from "@/database/mongodb/connect";
import { ProjectModel, PROJECT_PRIORITIES, PROJECT_STATUSES } from "@/database/mongodb/models/project";
import { TaskModel } from "@/database/mongodb/models/task";
import { parseGithubRepository } from "@/features/dsr-review/validation";
import { jsonOk, jsonError } from "@/app/api/v1/_lib/http";
import { adminError, requireAdmin } from "../../_lib";

export const dynamic = "force-dynamic";

/**
 * PATCH /api/v1/admin/projects/:id
 * body: { status?, priority?, dueDate? (YYYY-MM-DD), clientBudget? number (INR, >= 0), techStack? string[], repositoryUrls? string[] (replaces all),
 *         addRepositoryUrls? string[], removeRepositoryUrls? string[], closeTasks?: string }
 * Repository URLs must be GitHub repos; they are normalized to https://github.com/owner/repo.
 * closeTasks: text to match in task titles (e.g. "ppcc"); matching open tasks of the project team are CLOSED too.
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ projectId: string }> }) {
  try {
    await requireAdmin();
    const { projectId } = await params;
    const body = await request.json().catch(() => ({})) as { status?: string; priority?: string; dueDate?: string; clientBudget?: unknown; techStack?: unknown; repositoryUrls?: unknown; addRepositoryUrls?: unknown; removeRepositoryUrls?: unknown; closeTasks?: string };
    const update: Record<string, unknown> = {};
    if (body.status !== undefined) {
      const status = String(body.status).toUpperCase();
      if (!PROJECT_STATUSES.includes(status as (typeof PROJECT_STATUSES)[number])) return jsonError(400, { error: `status must be one of ${PROJECT_STATUSES.join(", ")}.` });
      update.status = status;
    }
    if (body.priority !== undefined) {
      const priority = String(body.priority).toUpperCase();
      if (!PROJECT_PRIORITIES.includes(priority as (typeof PROJECT_PRIORITIES)[number])) return jsonError(400, { error: "Invalid priority." });
      update.priority = priority;
    }
    if (body.dueDate !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(String(body.dueDate))) return jsonError(400, { error: "dueDate must be YYYY-MM-DD." });
      update.dueDate = new Date(`${body.dueDate}T00:00:00+05:30`);
    }
    if (body.clientBudget !== undefined) {
      const clientBudget = Number(String(body.clientBudget).replace(/,/g, ""));
      if (!Number.isFinite(clientBudget) || clientBudget < 0) return jsonError(400, { error: "clientBudget must be a number >= 0." });
      update.clientBudget = clientBudget;
    }
    if (body.techStack !== undefined) {
      if (!Array.isArray(body.techStack)) return jsonError(400, { error: "techStack must be an array." });
      update.techStack = body.techStack.map(String).map((item) => item.trim()).filter(Boolean).slice(0, 20);
    }

    const repoLists: Record<"repositoryUrls" | "addRepositoryUrls" | "removeRepositoryUrls", string[] | undefined> = { repositoryUrls: undefined, addRepositoryUrls: undefined, removeRepositoryUrls: undefined };
    for (const key of Object.keys(repoLists) as (keyof typeof repoLists)[]) {
      const value = body[key];
      if (value === undefined) continue;
      if (!Array.isArray(value)) return jsonError(400, { error: `${key} must be an array.` });
      const urls: string[] = [];
      for (const raw of value) {
        const repo = parseGithubRepository(String(raw).trim());
        if (!repo) return jsonError(400, { error: `Not a GitHub repository URL: ${String(raw)}` });
        if (!urls.includes(repo.url)) urls.push(repo.url);
      }
      repoLists[key] = urls.slice(0, 50);
    }
    if (repoLists.repositoryUrls) update.repositoryUrls = repoLists.repositoryUrls;
    if (repoLists.addRepositoryUrls?.length) update.$addToSet = { repositoryUrls: { $each: repoLists.addRepositoryUrls } };
    if (repoLists.removeRepositoryUrls?.length && !repoLists.repositoryUrls) {
      if (update.$addToSet) return jsonError(400, { error: "Send addRepositoryUrls and removeRepositoryUrls in separate requests." });
      update.$pull = { repositoryUrls: { $in: repoLists.removeRepositoryUrls } };
    }
    if (update.repositoryUrls && update.$addToSet) return jsonError(400, { error: "Use either repositoryUrls or addRepositoryUrls, not both." });

    await connectDb();
    const project = await ProjectModel.findByIdAndUpdate(projectId, update, { new: true }).lean();
    if (!project) return jsonError(404, { error: "Project not found." });

    let closedTasks: string[] = [];
    const match = String(body.closeTasks ?? "").trim();
    if (match.length >= 3) {
      const rx = new RegExp(match.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      const tasks = await TaskModel.find({ assignedUserId: { $in: project.assignedUserIds ?? [] }, status: { $nin: ["CLOSED", "FAILED"] }, $or: [{ title: rx }, { description: rx }] }, { title: 1, completedAt: 1 }).lean();
      const now = new Date();
      await Promise.all(tasks.map((task) => TaskModel.updateOne({ _id: task._id }, { status: "CLOSED", completedAt: task.completedAt ?? now, reviewedAt: now })));
      closedTasks = tasks.map((task) => task.title);
    }
    revalidatePath("/dashboard/projects");
    revalidatePath("/dashboard/tasks");
    revalidatePath("/dashboard/portfolio");
    revalidatePath("/dashboard");
    return jsonOk({ id: projectId, name: project.name, status: project.status, priority: project.priority, clientBudget: project.clientBudget ?? 0, techStack: project.techStack, repositoryUrls: project.repositoryUrls ?? [], closedTasks });
  } catch (error) { return adminError(error); }
}
