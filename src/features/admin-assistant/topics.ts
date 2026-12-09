export type CrmTopic = "clients" | "payments" | "tasks" | "employees" | "projects" | "activity";

const TOPIC_PATTERNS: Record<CrmTopic, RegExp> = {
  clients: /\b(client|clients|customer|customers|account|accounts|contact|contacts|phone|number|email|whatsapp|prospect|prospects|lead|leads|referral|source)\b|grahak/,
  payments: /\b(payment|payments|revenue|revenues|income|invoice|invoices|paid|pending payment|outstanding|due amount|received|receivable|money|paisa|paise|rupee|rupees|inr|usd|skydo|profit|loss|p&l|expense|expenses|finance|billing|bill|collection|owe|owes|baki|baaki|bakaya)\b|₹/,
  tasks: /\b(task|tasks|overdue|pending|deadline|deadlines|due|late|completed|completion|backlog|assigned|kaam)\b/,
  employees: /\b(employee|employees|team|staff|performance|perform|productivity|member|members|who|kisne|kaun|developer|developers|designer)\b/,
  projects: /\b(project|projects|timeline|timelines|milestone|delivery|deliveries|on hold|planning|in progress|launch)\b/,
  activity: /\b(dsr|dsrs|report|reports|update|updates|attendance|present|absent|leave|leaves|check-in|checkin|checkout|worked|hours|summary|today|aaj|week|hafte|month|mahine)\b/,
};

/** Picks which CRM areas to load for a question. No match means "load a compact view of everything". */
export function detectTopics(text: string): Set<CrmTopic> {
  const normalized = text.toLowerCase();
  const topics = new Set<CrmTopic>();
  for (const [topic, pattern] of Object.entries(TOPIC_PATTERNS) as Array<[CrmTopic, RegExp]>) {
    if (pattern.test(normalized)) topics.add(topic);
  }
  return topics;
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const GENERIC_WORDS = new Set(["the", "and", "pvt", "ltd", "llp", "inc", "co", "company", "group", "india", "solutions", "services", "technologies", "tech", "digital", "media", "studio", "global"]);

/** Clients whose company name (or a distinctive word of it, 4+ letters) appears in the question. */
export function findMentionedClients<T extends { companyName: string }>(text: string, clients: T[]): T[] {
  const normalized = text.toLowerCase();
  const exact = clients.filter((client) => client.companyName.trim().length >= 3 && normalized.includes(client.companyName.trim().toLowerCase()));
  if (exact.length) return exact.slice(0, 5);
  const byWord = clients.filter((client) => client.companyName
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .some((word) => word.length >= 4 && !GENERIC_WORDS.has(word) && new RegExp(`\\b${escapeRegex(word)}\\b`).test(normalized)));
  return byWord.length <= 5 ? byWord : [];
}
