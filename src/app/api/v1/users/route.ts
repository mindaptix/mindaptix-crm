import connectDb from "@/database/mongodb/connect";
import { UserModel } from "@/database/mongodb/models/user";
import { requireSession, jsonError, jsonOk, getErrorStatus } from "@/app/api/v1/_lib/http";

// Minimal directory (id, name, role) so managers/automation can pick an assignee.
// GET /api/v1/users?q=gaurav
export async function GET(request: Request) {
  let session;
  try {
    session = await requireSession({ allowApiToken: true });
  } catch (error) {
    return jsonError(getErrorStatus(error, 401), { error: "Unauthorized." });
  }
  if (!["MANAGER", "SUPER_ADMIN"].includes(session.user.role)) return jsonError(403, { error: "Forbidden." });

  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 60);
  const filter: Record<string, unknown> = { status: { $ne: "SUSPENDED" } };
  if (q) filter.fullName = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };

  await connectDb();
  const users = await UserModel.find(filter, { fullName: 1, role: 1, status: 1 }).sort({ fullName: 1 }).limit(100).lean();
  return jsonOk({
    users: users.map((u) => ({ id: u._id.toString(), fullName: u.fullName, role: u.role, status: u.status ?? "ACTIVE" })),
  });
}
