import type { ClientAccountStatus } from "@/database/mongodb/models/sales/client-account";

export type ParsedClient = {
  companyName: string;
  status: ClientAccountStatus;
  referral: string;
  source: string;
  lastActivity: string;
  notes: string;
  engagements: Array<{ project: string; whatsappGroup: string; status: ClientAccountStatus; lastActivity: string }>;
  contacts: Array<{ name: string; whatsappName: string; phone: string; email: string; role: string }>;
};

const STATUS_RANK: ClientAccountStatus[] = ["ACTIVE", "RECENT", "PROSPECT", "COMPLETED", "INACTIVE"];

export function normalizeStatus(raw: string): ClientAccountStatus {
  const s = raw.trim().toLowerCase();
  if (s.startsWith("active")) return "ACTIVE";
  if (s.startsWith("recent")) return "RECENT";
  if (s.startsWith("prospect") || s.startsWith("lead")) return "PROSPECT";
  if (s.startsWith("complete")) return "COMPLETED";
  return "INACTIVE";
}

/** RFC 4180-ish CSV parser (quotes, escaped quotes, newlines in quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (quoted) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i++; }
      else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") { row.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      if (row.some((c) => c.trim())) rows.push(row);
      row = [];
    } else field += ch;
  }
  row.push(field);
  if (row.some((c) => c.trim())) rows.push(row);
  return rows;
}

/**
 * Groups the client sheet (one row per contact/WhatsApp group) into one record per client.
 * Expected headers: Client, Project, Status, Kaise aaya (Direct / Partner), WhatsApp group, Last activity,
 * Contact name, WhatsApp profile name, Phone, Role, Group admin, Notes, Email, Source.
 */
export function groupClientRows(text: string): ParsedClient[] {
  const [header, ...rows] = parseCsv(text);
  if (!header) return [];
  const col = (name: string) => header.findIndex((h) => h.trim().toLowerCase().startsWith(name));
  const idx = {
    client: col("client"), project: col("project"), status: col("status"), referral: col("kaise aaya"),
    group: col("whatsapp group"), last: col("last activity"), contact: col("contact name"), waName: col("whatsapp profile"),
    phone: col("phone"), role: col("role"), notes: col("notes"), email: col("email"), source: col("source"),
  };
  if (idx.client < 0) throw new Error("CSV must have a 'Client' column.");
  const get = (r: string[], i: number) => (i >= 0 ? (r[i] ?? "").trim() : "");

  const byName = new Map<string, ParsedClient & { _notes: Set<string>; _sources: Set<string>; _referrals: Set<string> }>();
  for (const r of rows) {
    const companyName = get(r, idx.client);
    if (companyName.length < 2) continue;
    let c = byName.get(companyName);
    if (!c) {
      c = { companyName, status: "INACTIVE", referral: "", source: "", lastActivity: "", notes: "", engagements: [], contacts: [], _notes: new Set(), _sources: new Set(), _referrals: new Set() };
      byName.set(companyName, c);
    }
    const status = normalizeStatus(get(r, idx.status));
    const last = get(r, idx.last);
    const project = get(r, idx.project);
    const group = get(r, idx.group);
    if (!c.engagements.some((e) => e.project === project && e.whatsappGroup === group)) {
      c.engagements.push({ project, whatsappGroup: group, status, lastActivity: last });
    }
    if (STATUS_RANK.indexOf(status) < STATUS_RANK.indexOf(c.status)) c.status = status;
    if (last > c.lastActivity) c.lastActivity = last;
    const contact = { name: get(r, idx.contact), whatsappName: get(r, idx.waName), phone: get(r, idx.phone), email: get(r, idx.email).toLowerCase(), role: get(r, idx.role) };
    const key = contact.phone || contact.email || contact.name;
    if (key && !c.contacts.some((x) => (x.phone || x.email || x.name) === key)) c.contacts.push(contact);
    for (const [set, value] of [[c._notes, get(r, idx.notes)], [c._sources, get(r, idx.source)], [c._referrals, get(r, idx.referral)]] as const) {
      if (value) set.add(value);
    }
  }

  return [...byName.values()].map(({ _notes, _sources, _referrals, ...c }) => ({
    ...c,
    notes: [..._notes].join("\n").slice(0, 4000),
    source: [..._sources].join(", ").slice(0, 120),
    referral: [..._referrals].join(", ").slice(0, 120),
  }));
}
