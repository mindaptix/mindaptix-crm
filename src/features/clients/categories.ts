/** Groups free-text project names from the client sheet into a few filterable work types. */
export const PROJECT_CATEGORIES = ["Website", "SEO", "Marketing & Ads", "App / Software", "Design & Content", "Other"] as const;
export type ProjectCategory = (typeof PROJECT_CATEGORIES)[number];

const RULES: Array<[ProjectCategory, RegExp]> = [
  ["App / Software", /\b(app|crm|erp|ehr|portal|backend|software|saas|dev project|development work|development quotation)\b/i],
  ["SEO", /\b(seo|orm|rankings?)\b/i],
  ["Marketing & Ads", /\b(marketing|ads|ppc|smo|social media|influencer|pr|email marketing)\b/i],
  ["Website", /\b(website|web|shopify|wordpress|pages|hosting|migration|redesign|email setup)\b/i],
  ["Design & Content", /\b(figma|design|ui\/ux|editing|shoot|artists)\b/i],
];

/** Every category a project string touches, e.g. "SEO + website" is both SEO and Website. */
export function projectCategories(project: string): ProjectCategory[] {
  const found = RULES.filter(([, re]) => re.test(project)).map(([c]) => c);
  return found.length ? found : ["Other"];
}

/** "Direct", "Direct (Upwork)" → Direct; "Via SEO Discovery" → Partner. */
export function referralKind(referral: string): "Direct" | "Partner" | "" {
  const r = referral.trim().toLowerCase();
  if (!r) return "";
  return r.startsWith("direct") ? "Direct" : "Partner";
}

/** Partner name from "Via SEO Discovery" → "SEO Discovery"; several referrals are comma-joined. */
export function partnerNames(referral: string): string[] {
  return referral.split(",").map((s) => s.trim()).filter((s) => /^via\s+/i.test(s)).map((s) => s.replace(/^via\s+/i, ""));
}
