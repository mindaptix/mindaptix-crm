"use client";

import { useActionState, useMemo, useState } from "react";
import { deleteClientAccount, importClientAccountsCsv, saveClientAccount } from "@/features/dashboard/actions/client-accounts";
import type { ClientAccountView, ClientStatus } from "@/features/clients/types";
import { PROJECT_CATEGORIES, partnerNames, projectCategories, referralKind, type ProjectCategory } from "@/features/clients/categories";

const STATUS_TABS: Array<{ key: "CURRENT" | ClientStatus | "ALL"; label: string }> = [
  { key: "CURRENT", label: "Current (Active + Recent)" },
  { key: "PROSPECT", label: "Prospects" },
  { key: "INACTIVE", label: "Old / Inactive" },
  { key: "COMPLETED", label: "Completed" },
  { key: "ALL", label: "All" },
];

const STATUS_STYLE: Record<ClientStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700 border-emerald-200",
  RECENT: "bg-sky-50 text-sky-700 border-sky-200",
  PROSPECT: "bg-amber-50 text-amber-700 border-amber-200",
  COMPLETED: "bg-violet-50 text-violet-700 border-violet-200",
  INACTIVE: "bg-slate-100 text-slate-600 border-slate-200",
};

export function ClientAccountsPanel({ accounts }: { accounts: ClientAccountView[] }) {
  const [tab, setTab] = useState<(typeof STATUS_TABS)[number]["key"]>("CURRENT");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ProjectCategory | "">("");
  const [source, setSource] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [editing, setEditing] = useState<ClientAccountView | "new" | null>(null);
  const [importState, importAction, importing] = useActionState(importClientAccountsCsv, {});

  const counts = useMemo(() => {
    const c: Record<string, number> = { ALL: accounts.length, CURRENT: 0 };
    for (const a of accounts) {
      c[a.status] = (c[a.status] ?? 0) + 1;
      if (a.status === "ACTIVE" || a.status === "RECENT") c.CURRENT++;
    }
    return c;
  }, [accounts]);

  const categoriesById = useMemo(() => new Map(accounts.map((a) => [a.id, new Set(a.engagements.flatMap((e) => projectCategories(e.project)))])), [accounts]);
  const partners = useMemo(() => [...new Set(accounts.flatMap((a) => partnerNames(a.referral)))].sort(), [accounts]);
  const summary = useMemo(() => ({
    current: counts.CURRENT,
    direct: accounts.filter((a) => referralKind(a.referral) === "Direct").length,
    partner: accounts.filter((a) => referralKind(a.referral) === "Partner").length,
    contacts: accounts.reduce((t, a) => t + a.contacts.length, 0),
  }), [accounts, counts]);

  const q = query.trim().toLowerCase();
  const filtersOn = Boolean(category || source || q);
  const visible = accounts.filter((a) => {
    const inTab = tab === "ALL" || (tab === "CURRENT" ? a.status === "ACTIVE" || a.status === "RECENT" : a.status === tab);
    if (!inTab) return false;
    if (category && !categoriesById.get(a.id)?.has(category)) return false;
    if (source === "Direct" || source === "Partner") {
      if (!a.referral.split(",").some((r) => referralKind(r) === source)) return false;
    } else if (source && !partnerNames(a.referral).includes(source)) return false;
    if (!q) return true;
    return [a.companyName, a.referral, a.notes, ...a.engagements.map((e) => e.project), ...a.contacts.flatMap((c) => [c.name, c.phone, c.email])].join(" ").toLowerCase().includes(q);
  });
  const monthlyTotal = accounts.filter((a) => a.status === "ACTIVE").reduce((t, a) => t + a.monthlyValueInr, 0);

  return (
    <div className="space-y-5 px-3 py-3 sm:px-7 sm:py-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[.14em] text-indigo-600">Super Admin</p>
            <h1 className="mt-1 text-2xl font-semibold text-slate-900">All clients</h1>
            <p className="mt-1 text-sm text-slate-500">Current, old and prospective clients with every contact and project. Active monthly value: ₹{monthlyTotal.toLocaleString("en-IN")}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <form action={importAction} className="flex items-center gap-2">
              <input accept=".csv,text/csv" className="max-w-[220px] text-xs" name="file" required type="file" />
              <button className="rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50" disabled={importing} type="submit">{importing ? "Importing…" : "Import CSV"}</button>
            </form>
            <button className="rounded-md bg-indigo-600 px-4 py-2 text-sm font-semibold text-white" onClick={() => setEditing("new")} type="button">Add client</button>
          </div>
        </div>
        {importState.error ? <p className="mt-2 text-sm text-rose-600">{importState.error}</p> : null}
        {importState.success ? <p className="mt-2 text-sm text-emerald-600">{importState.success}</p> : null}
      </section>

      <section className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {([["Total clients", accounts.length], ["Current (Active + Recent)", summary.current], ["Direct / via partner", `${summary.direct} / ${summary.partner}`], ["Contacts", summary.contacts]] as const).map(([label, value]) => (
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm" key={label}>
            <p className="text-xs font-medium text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </section>

      <section className="flex flex-wrap items-center gap-2">
        {STATUS_TABS.map((t) => (
          <button className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${tab === t.key ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-300 bg-white text-slate-700"}`} key={t.key} onClick={() => setTab(t.key)} type="button">
            {t.label} ({counts[t.key] ?? 0})
          </button>
        ))}
      </section>

      <section className="flex flex-wrap items-center gap-2">
        <select aria-label="Project type" className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" onChange={(e) => setCategory(e.target.value as ProjectCategory | "")} value={category}>
          <option value="">All project types</option>
          {PROJECT_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
        </select>
        <select aria-label="Source" className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm" onChange={(e) => setSource(e.target.value)} value={source}>
          <option value="">All sources</option>
          <option value="Direct">Direct</option>
          <option value="Partner">Any partner</option>
          {partners.length ? <optgroup label="Partner">{partners.map((p) => <option key={p} value={p}>{p}</option>)}</optgroup> : null}
        </select>
        {filtersOn ? <button className="text-xs font-semibold text-indigo-700" onClick={() => { setCategory(""); setSource(""); setQuery(""); }} type="button">Clear filters</button> : null}
        <span className="text-xs text-slate-500">Showing {visible.length} of {accounts.length}</span>
        <input className="ml-auto w-full rounded-md border border-slate-300 px-3 py-2 text-sm sm:w-64" onChange={(e) => setQuery(e.target.value)} placeholder="Search name, project, phone…" value={query} />
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs text-slate-500">
              <tr>{["Client", "Status", "Projects", "Came via", "Monthly (₹)", "Last activity", ""].map((h) => <th className="px-4 py-3 font-medium" key={h}>{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visible.map((a) => (
                <ClientRow account={a} key={a.id} onEdit={() => setEditing(a)} onToggle={() => setOpen(open === a.id ? null : a.id)} open={open === a.id} />
              ))}
              {visible.length === 0 ? <tr><td className="px-4 py-6 text-center text-slate-500" colSpan={7}>{accounts.length ? "No clients match." : "No clients yet. Import the client sheet CSV or add one."}</td></tr> : null}
            </tbody>
          </table>
        </div>
      </section>

      {editing ? <ClientForm account={editing === "new" ? null : editing} key={editing === "new" ? "new" : editing.id} onClose={() => setEditing(null)} /> : null}
    </div>
  );
}

function ClientRow({ account: a, open, onToggle, onEdit }: { account: ClientAccountView; open: boolean; onToggle: () => void; onEdit: () => void }) {
  return (
    <>
      <tr className="cursor-pointer hover:bg-slate-50" onClick={onToggle}>
        <td className="px-4 py-3 font-semibold text-slate-800">{a.companyName}<p className="text-xs font-normal text-slate-500">{a.contacts.length} contact{a.contacts.length === 1 ? "" : "s"}</p></td>
        <td className="px-4 py-3"><span className={`rounded-full border px-2 py-0.5 text-xs font-semibold ${STATUS_STYLE[a.status]}`}>{a.status}</span></td>
        <td className="max-w-xs px-4 py-3 text-slate-600">{[...new Set(a.engagements.map((e) => e.project).filter(Boolean))].join(", ") || "—"}</td>
        <td className="px-4 py-3 text-slate-600">{a.referral ? <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${referralKind(a.referral) === "Direct" ? "bg-indigo-50 text-indigo-700" : "bg-orange-50 text-orange-700"}`}>{a.referral}</span> : "—"}</td>
        <td className="px-4 py-3 text-slate-700">{a.monthlyValueInr ? a.monthlyValueInr.toLocaleString("en-IN") : "—"}</td>
        <td className="px-4 py-3 text-slate-600">{a.lastActivity || "—"}</td>
        <td className="px-4 py-3"><button className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700" onClick={(e) => { e.stopPropagation(); onEdit(); }} type="button">Edit</button></td>
      </tr>
      {open ? (
        <tr className="bg-slate-50/60">
          <td className="px-4 pb-4 pt-1" colSpan={7}>
            <div className="grid gap-4 lg:grid-cols-3">
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Contacts</p>
                <ul className="mt-1 space-y-1.5">
                  {a.contacts.map((c, i) => (
                    <li className="text-slate-700" key={i}>
                      <span className="font-medium">{c.name || c.whatsappName || "—"}</span>{c.whatsappName && c.name && c.whatsappName !== c.name ? <span className="text-xs text-slate-500"> (WA: {c.whatsappName})</span> : null}{c.role ? <span className="text-slate-500"> · {c.role}</span> : null}
                      <p className="text-xs text-slate-600">{c.phone ? <a className="text-indigo-700" href={`https://wa.me/${c.phone.replace(/[^\d]/g, "")}`} onClick={(e) => e.stopPropagation()} rel="noreferrer" target="_blank">{c.phone}</a> : null}{c.phone && c.email ? " · " : ""}{c.email ? <a className="text-indigo-700" href={`mailto:${c.email}`}>{c.email}</a> : null}</p>
                    </li>
                  ))}
                  {a.contacts.length === 0 ? <li className="text-slate-500">No contacts.</li> : null}
                </ul>
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Projects / groups</p>
                <ul className="mt-1 space-y-1.5">
                  {a.engagements.map((e, i) => <li className="text-slate-700" key={i}><span className="font-medium">{e.project || "—"}</span> <span className="text-xs text-slate-500">{e.status} · {e.lastActivity || "no date"}</span>{e.whatsappGroup ? <p className="text-xs text-slate-500">WhatsApp: {e.whatsappGroup}</p> : null}</li>)}
                </ul>
                {a.source ? <p className="mt-2 text-xs text-slate-500">Source: {a.source}</p> : null}
              </div>
              <div>
                <p className="text-xs font-semibold uppercase text-slate-500">Notes</p>
                <p className="mt-1 whitespace-pre-line text-slate-700">{a.notes || "—"}</p>
              </div>
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}

function ClientForm({ account, onClose }: { account: ClientAccountView | null; onClose: () => void }) {
  const [state, action, saving] = useActionState(saveClientAccount, {});
  const [deleteState, deleteAction, deleting] = useActionState(deleteClientAccount, {});
  const contactsText = (account?.contacts ?? []).map((c) => [c.name || c.whatsappName, c.phone, c.email, c.role].join(" | ")).join("\n");
  const engagementsText = (account?.engagements ?? []).map((e) => [e.project, e.status, e.lastActivity, e.whatsappGroup].join(" | ")).join("\n");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4" role="dialog">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="flex items-center justify-between"><h2 className="font-semibold text-slate-900">{account ? `Edit ${account.companyName}` : "Add client"}</h2><button className="text-sm text-slate-500" onClick={onClose} type="button">Close</button></div>
        <form action={action} className="mt-4 grid gap-3 sm:grid-cols-2">
          <input name="accountId" type="hidden" value={account?.id ?? ""} />
          <Field defaultValue={account?.companyName} label="Company / client *" name="companyName" required />
          <label><span className="mb-1 block text-xs font-medium text-slate-700">Status *</span>
            <select className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" defaultValue={account?.status ?? "ACTIVE"} name="status">
              {(["ACTIVE", "RECENT", "PROSPECT", "COMPLETED", "INACTIVE"] as const).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
          <Field defaultValue={account?.referral} label="Came via (Direct / partner)" name="referral" />
          <Field defaultValue={account?.source} label="Source (WhatsApp / Gmail)" name="source" />
          <Field defaultValue={account?.monthlyValueInr || ""} label="Monthly value (₹)" name="monthlyValueInr" type="number" />
          <Field defaultValue={account?.lastActivity} label="Last activity" name="lastActivity" type="date" />
          <TextArea defaultValue={contactsText} hint="One per line: Name | Phone | Email | Role" label="Contacts" name="contacts" />
          <TextArea defaultValue={engagementsText} hint="One per line: Project | Status | Last activity (YYYY-MM-DD) | WhatsApp group" label="Projects" name="engagements" />
          <TextArea defaultValue={account?.notes} label="Notes" name="notes" />
          {state.error ? <p className="text-sm text-rose-600 sm:col-span-2">{state.error}</p> : null}
          {state.success ? <p className="text-sm text-emerald-600 sm:col-span-2">{state.success}</p> : null}
          <button className="rounded-md bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2" disabled={saving} type="submit">{saving ? "Saving…" : "Save"}</button>
        </form>
        {account ? (
          <form action={deleteAction} className="mt-3">
            <input name="accountId" type="hidden" value={account.id} />
            <button className="text-xs font-semibold text-rose-700" disabled={deleting} onClick={(e) => { if (!confirm(`Delete ${account.companyName}?`)) e.preventDefault(); }} type="submit">Delete client</button>
            {deleteState.error ? <p className="text-sm text-rose-600">{deleteState.error}</p> : null}
            {deleteState.success ? <p className="text-sm text-emerald-600">{deleteState.success}</p> : null}
          </form>
        ) : null}
      </div>
    </div>
  );
}

function Field({ label, name, defaultValue, required = false, type = "text" }: { label: string; name: string; defaultValue?: string | number; required?: boolean; type?: string }) {
  return <label><span className="mb-1 block text-xs font-medium text-slate-700">{label}</span><input className="w-full rounded-md border border-slate-300 px-3 py-2.5 text-sm" defaultValue={defaultValue} min={type === "number" ? 0 : undefined} name={name} required={required} type={type} /></label>;
}

function TextArea({ label, name, defaultValue, hint }: { label: string; name: string; defaultValue?: string; hint?: string }) {
  return <label className="sm:col-span-2"><span className="mb-1 block text-xs font-medium text-slate-700">{label}</span><textarea className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs" defaultValue={defaultValue} name={name} rows={4} />{hint ? <span className="text-xs text-slate-500">{hint}</span> : null}</label>;
}
