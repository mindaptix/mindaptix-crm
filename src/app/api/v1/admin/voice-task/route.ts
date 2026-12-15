import { jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { createTask } from "@/features/dashboard/actions/tasks";
import { assignProjectToUser } from "@/features/dashboard/actions/projects";
import { draftTaskFromVoice, loadVoiceTaskOptions, VoiceTaskError } from "@/features/voice-task/server/voice-task";
import { adminError } from "../_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Super Admin voice task (mobile app mic button).
 * POST { text }                     → { draft }  Kryvo reads the spoken command; nothing is saved.
 * POST { create: true, employeeId, projectId?, title, description, dueDate, dueTime, priority, labels? }
 *                                   → { success } Creates the task with the same rules as the Tasks page
 *                                     and adds the employee to the project team if needed.
 */
export async function POST(request: Request) {
  try {
    const session = await requireSession();
    if (session.user.role !== "SUPER_ADMIN") throw Object.assign(new Error("Forbidden"), { status: 403 });
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body || typeof body !== "object") return jsonError(400, { error: "Invalid request body." });

    if (body.create !== true) {
      if (typeof body.text !== "string") return jsonError(400, { error: "Say or type the task." });
      return jsonOk({ draft: await draftTaskFromVoice(body.text) });
    }

    const employeeId = String(body.employeeId ?? "").trim();
    const projectId = String(body.projectId ?? "").trim();
    const { people, projects } = await loadVoiceTaskOptions();
    const employee = people.find((person) => person.id === employeeId);
    if (!employee) return jsonError(400, { error: "Pick the employee this task is for." });
    const project = projectId ? projects.find((item) => item.id === projectId) : null;
    if (projectId && !project) return jsonError(400, { error: "That project was not found or is closed." });

    let title = String(body.title ?? "").trim();
    if (project && !title.toLowerCase().includes(project.name.toLowerCase())) title = `${project.name}: ${title}`.slice(0, 160);
    const form = new FormData();
    form.set("title", title);
    form.set("description", String(body.description ?? "").trim());
    form.set("assignedUserId", employee.id);
    form.set("dueDate", String(body.dueDate ?? ""));
    form.set("dueTime", String(body.dueTime ?? ""));
    form.set("priority", String(body.priority ?? "MEDIUM").toUpperCase());
    for (const label of Array.isArray(body.labels) ? body.labels : []) form.append("labels", String(label));

    const result = await createTask({}, form);
    if (result.error) return jsonError(400, { error: result.error });

    if (project) {
      const assign = new FormData();
      assign.set("userId", employee.id);
      assign.set("projectId", project.id);
      await assignProjectToUser(assign).catch((error) => console.error("[voice-task] project assign failed", error));
    }
    return jsonOk({ success: `Task assigned to ${employee.fullName}${project ? ` on ${project.name}` : ""}.` });
  } catch (error) {
    if (error instanceof VoiceTaskError) return jsonError(error.status, { error: error.message });
    return adminError(error);
  }
}
