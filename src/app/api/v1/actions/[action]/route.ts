import { getErrorStatus, jsonError, jsonOk, requireSession } from "@/app/api/v1/_lib/http";
import { createAnnouncement, deleteAnnouncement, togglePinAnnouncement } from "@/features/dashboard/actions/announcements";
import { addAsset, assignAsset, deleteAsset, returnAsset, updateAsset } from "@/features/dashboard/actions/assets";
import { adminManualAttendance } from "@/features/dashboard/actions/attendance";
import { deleteClientAccount, saveClientAccount } from "@/features/dashboard/actions/client-accounts";
import { createClientMeeting } from "@/features/dashboard/actions/client-meetings";
import { createClient, deleteClient } from "@/features/dashboard/actions/clients";
import { deleteEmployeeDocument, uploadEmployeeDocument } from "@/features/dashboard/actions/documents";
import { markExpensePaid, reviewExpense, submitExpense } from "@/features/dashboard/actions/expenses";
import { deleteFinanceEntry, markSkydoInvoicePaid, saveFinanceEntry } from "@/features/dashboard/actions/finance";
import { addHoliday, deleteHoliday } from "@/features/dashboard/actions/holidays";
import { applyLeaveRequest, deleteLeaveRequest, reviewLeaveRequest } from "@/features/dashboard/actions/leaves";
import { addManualDeduction, generatePayslip, markPayslipPaid, setSalaryStructure } from "@/features/dashboard/actions/payroll";
import { addProjectRepository } from "@/features/dashboard/actions/project-repositories";
import {
  archiveProject,
  assignProjectToUser,
  createManagedProject,
  deleteManagedProject,
  markProjectClosedByEmployee,
  restoreArchivedProject,
  updateManagedProject,
} from "@/features/dashboard/actions/projects";
import { deleteRegularizationRequest, reviewRegularizationRequest, submitRegularizationRequest } from "@/features/dashboard/actions/regularization";
import { reviewRewardClaim, submitRewardClaim } from "@/features/dashboard/actions/reward-claims";
import { createSalesLead, deleteSalesLead, updateSalesLeadCall, updateSalesLeadFull } from "@/features/dashboard/actions/sales-leads";
import { updateAccountPassword, updateAccountProfile, updateBankDetails, updateCompanySettings, uploadProfilePhoto } from "@/features/dashboard/actions/settings";
import { addTaskComment, closeTask, createTask, deleteTask, reviewTask, updateTaskStatus } from "@/features/dashboard/actions/tasks";
import { createManagedUser, deleteManagedUser, updateManagedUserAccess } from "@/features/dashboard/actions/users";
import { explainTaskDelay } from "@/features/tasks/delay-actions";
import { rerunTaskVerification } from "@/features/task-verification/actions";
import { addPaymentInstallment, createClientPayment, deleteClientPayment, markPaymentReceived, updateClientPayment } from "@/features/payments/actions";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/* eslint-disable @typescript-eslint/no-explicit-any */
type StateAction = (previous: any, formData: FormData) => Promise<unknown>;
type FormAction = (formData: FormData) => Promise<unknown>;
type ActionEntry = { kind: "state"; run: StateAction } | { kind: "form"; run: FormAction };

const state = (run: StateAction): ActionEntry => ({ kind: "state", run });
const form = (run: FormAction): ActionEntry => ({ kind: "form", run });

/**
 * Every write the web dashboard can do, exposed to the mobile app. Each entry calls the same
 * server action as the web, so authorization (Super Admin / Admin / Employee) is enforced in one place.
 * Field names are the web form field names (documented in docs/api.md).
 */
const ACTIONS: Record<string, ActionEntry> = {
  // Tasks
  "task.create": state(createTask),
  "task.status": form(updateTaskStatus),
  "task.comment": form(addTaskComment),
  "task.review": form(reviewTask),
  "task.close": form(closeTask),
  "task.delete": form(deleteTask),
  "task.explain-delay": state(explainTaskDelay),
  "task.reverify": form(rerunTaskVerification),
  // Leaves
  "leave.apply": state(applyLeaveRequest),
  "leave.review": form(reviewLeaveRequest),
  "leave.delete": form(deleteLeaveRequest),
  // Attendance
  "attendance.manual": state(adminManualAttendance),
  "regularization.submit": state(submitRegularizationRequest),
  "regularization.review": state(reviewRegularizationRequest),
  "regularization.delete": state(deleteRegularizationRequest),
  // Employees
  "employee.create": state(createManagedUser),
  "employee.update": state(updateManagedUserAccess),
  "employee.delete": form(deleteManagedUser),
  // Projects
  "project.create": state(createManagedProject),
  "project.update": state(updateManagedProject),
  "project.assign": form(assignProjectToUser),
  "project.delete": form(deleteManagedProject),
  "project.archive": state(archiveProject),
  "project.restore": state(restoreArchivedProject),
  "project.close-by-employee": state(markProjectClosedByEmployee),
  "project.add-repository": state(addProjectRepository),
  // Expenses
  "expense.submit": state(submitExpense),
  "expense.review": state(reviewExpense),
  "expense.mark-paid": state(markExpensePaid),
  // Payroll
  "payroll.set-structure": state(setSalaryStructure),
  "payroll.generate-payslip": state(generatePayslip),
  "payroll.mark-paid": state(markPayslipPaid),
  "payroll.add-deduction": state(addManualDeduction),
  // Earn more
  "reward.submit": state(submitRewardClaim),
  "reward.review": state(reviewRewardClaim),
  // Assets
  "asset.add": state(addAsset),
  "asset.update": state(updateAsset),
  "asset.assign": state(assignAsset),
  "asset.return": state(returnAsset),
  "asset.delete": state(deleteAsset),
  // Announcements & holidays
  "announcement.create": state(createAnnouncement),
  "announcement.pin": state(togglePinAnnouncement),
  "announcement.delete": state(deleteAnnouncement),
  "holiday.add": state(addHoliday),
  "holiday.delete": state(deleteHoliday),
  // Documents
  "document.upload": state(uploadEmployeeDocument),
  "document.delete": state(deleteEmployeeDocument),
  // Clients, sales & meetings
  "client.create": state(createClient),
  "client.delete": state(deleteClient),
  "client-account.save": state(saveClientAccount),
  "client-account.delete": state(deleteClientAccount),
  "meeting.create": state(createClientMeeting),
  "lead.create": state(createSalesLead),
  "lead.update": state(updateSalesLeadFull),
  "lead.update-call": state(updateSalesLeadCall),
  "lead.delete": state(deleteSalesLead),
  // Payments & finance (Super Admin)
  "payment.create": state(createClientPayment),
  "payment.update": state(updateClientPayment),
  "payment.delete": form(deleteClientPayment),
  "payment.mark-received": state(markPaymentReceived),
  "payment.add-installment": state(addPaymentInstallment),
  "payment.mark-skydo-paid": state(markSkydoInvoicePaid),
  "finance.save": state(saveFinanceEntry),
  "finance.delete": state(deleteFinanceEntry),
  // Settings & profile
  "settings.company": state(updateCompanySettings),
  "account.profile": state(updateAccountProfile),
  "account.password": state(updateAccountPassword),
  "account.bank": state(updateBankDetails),
  "account.photo": state(uploadProfilePhoto),
};

async function readFormData(request: Request) {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) return request.formData();
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object" || Array.isArray(body)) throw Object.assign(new Error("Invalid request body."), { status: 400 });
  const formData = new FormData();
  for (const [key, value] of Object.entries(body)) {
    if (value === null || value === undefined) continue;
    const values = Array.isArray(value) ? value : [value];
    for (const item of values) {
      if (item === null || item === undefined) continue;
      if (typeof item === "boolean") {
        // Web checkboxes are "on" when ticked and absent otherwise.
        if (item) formData.append(key, "on");
      } else {
        formData.append(key, typeof item === "object" ? JSON.stringify(item) : String(item));
      }
    }
  }
  return formData;
}

function normalizeResult(result: unknown): { ok: boolean; message: string; data?: Record<string, unknown> } {
  if (!result || typeof result !== "object") return { ok: true, message: "Done." };
  const record = result as Record<string, unknown>;
  const error = typeof record.error === "string" && record.error ? record.error : record.ok === false ? "Request failed." : "";
  if (error) return { ok: false, message: error };
  const { success, ...rest } = record;
  return { ok: true, message: typeof success === "string" && success ? success : "Done.", data: rest };
}

/** POST /api/v1/actions/{action}: JSON or multipart body with the web form's field names. */
export async function POST(request: Request, { params }: { params: Promise<{ action: string }> }) {
  try {
    await requireSession();
    const { action } = await params;
    const entry = ACTIONS[action];
    if (!entry) return jsonError(404, { error: "Unknown action.", code: "UNKNOWN_ACTION" });
    const formData = await readFormData(request);
    const result = entry.kind === "state" ? await entry.run({}, formData) : await entry.run(formData);
    const normalized = normalizeResult(result);
    if (!normalized.ok) return jsonError(400, { error: normalized.message, code: "ACTION_FAILED" });
    return jsonOk({ success: normalized.message, ...(normalized.data ?? {}) });
  } catch (error) {
    // Next's redirect()/notFound() are thrown as control-flow errors: the action itself succeeded.
    const digest = typeof error === "object" && error && "digest" in error ? String((error as { digest?: unknown }).digest) : "";
    if (digest.startsWith("NEXT_REDIRECT")) return jsonOk({ success: "Done." });
    // Actions throw plain Errors for validation messages; anything else (database, network) stays generic.
    const isPlainError = error instanceof Error && error.constructor === Error && Boolean(error.message);
    const status = getErrorStatus(error, isPlainError ? 400 : 500);
    if (status === 401) return jsonError(401, { error: "Authentication required.", code: "UNAUTHORIZED" });
    if (status >= 500) console.error("v1 action failed", error);
    return jsonError(status >= 500 ? 500 : status, { error: status < 500 && isPlainError ? (error as Error).message : "Request failed. Please try again." });
  }
}
