import connectDb from "@/database/mongodb/connect";
import { ProjectModel } from "@/database/mongodb/models/project";
import { UserModel } from "@/database/mongodb/models/user";
import { jsonOk } from "@/app/api/v1/_lib/http";
import { adminError, istDateKey, requireAdmin } from "../_lib";

export const dynamic = "force-dynamic";

/** GET /api/v1/admin/projects?q=<name or client>&includeArchived=true */
export async function GET(request: Request) {
  try {
    await requireAdmin();
    await connectDb();
    const url = new URL(request.url);
    const q = (url.searchParams.get("q") ?? "").trim();
    const filter: Record<string, unknown> = url.searchParams.get("includeArchived") === "true" ? {} : { archivedAt: null };
    if (q) { const rx = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"); filter.$or = [{ name: rx }, { clientName: rx }]; }
    const [projects, users] = await Promise.all([ProjectModel.find(filter).sort({ updatedAt: -1 }).lean(), UserModel.find({}, { fullName: 1 }).lean()]);
    const nameById = new Map(users.map((user) => [user._id.toString(), user.fullName]));
    return jsonOk({
      projects: projects.map((project) => ({
        id: project._id.toString(), name: project.name, client: project.clientName ?? "", clientBudget: project.clientBudget ?? 0, status: project.status, priority: project.priority,
        dueDate: istDateKey(project.dueDate), techStack: project.techStack ?? [], repositoryUrls: project.repositoryUrls ?? [],
        team: (project.assignedUserIds ?? []).map((id) => nameById.get(id) ?? id), archived: Boolean(project.archivedAt),
      })),
    });
  } catch (error) { return adminError(error); }
}
