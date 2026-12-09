export type FinanceEntryView = {
  id: string;
  kind: "REVENUE" | "EXPENSE";
  category: "RECURRING" | "TEMPORARY" | "ONE_TIME" | "PROSPECT" | "SALARY" | "RENT" | "FREELANCER" | "MISC";
  name: string;
  currency: "INR" | "USD_HOURLY";
  amountInr: number;
  hourlyUsd: number;
  hoursPerDay: number;
  daysPerMonth: number;
  platformFeePercent: number;
  usdInrRate: number;
  receivedInr: number;
  active: boolean;
  notes: string;
  projectId: string;
};

export const CATEGORY_LABELS: Record<FinanceEntryView["category"], string> = {
  RECURRING: "Recurring (monthly)",
  TEMPORARY: "Temporary (monthly)",
  ONE_TIME: "One-time project",
  PROSPECT: "Prospect / offer",
  SALARY: "Salary",
  RENT: "Rent",
  FREELANCER: "Freelancer",
  MISC: "Other expense",
};

/** Monthly INR value of an entry. ONE_TIME entries return 0 (they are tracked as pending, not monthly). */
export function monthlyInr(e: Pick<FinanceEntryView, "category" | "currency" | "amountInr" | "hourlyUsd" | "hoursPerDay" | "daysPerMonth" | "platformFeePercent" | "usdInrRate">) {
  if (e.category === "ONE_TIME") return 0;
  if (e.currency === "USD_HOURLY") {
    const usd = e.hourlyUsd * e.hoursPerDay * e.daysPerMonth * (1 - e.platformFeePercent / 100);
    return Math.round(usd * e.usdInrRate);
  }
  return Math.round(e.amountInr);
}

export function summarize(entries: FinanceEntryView[]) {
  const active = entries.filter((e) => e.active);
  const sum = (list: FinanceEntryView[]) => list.reduce((t, e) => t + monthlyInr(e), 0);
  const revenue = active.filter((e) => e.kind === "REVENUE");
  const expenses = active.filter((e) => e.kind === "EXPENSE");
  const recurring = sum(revenue.filter((e) => e.category === "RECURRING"));
  const temporary = sum(revenue.filter((e) => e.category === "TEMPORARY"));
  const prospect = sum(revenue.filter((e) => e.category === "PROSPECT"));
  const totalExpenses = sum(expenses);
  const oneTimePending = revenue
    .filter((e) => e.category === "ONE_TIME")
    .reduce((t, e) => t + Math.max(0, e.amountInr - e.receivedInr), 0);
  return {
    recurring,
    temporary,
    prospect,
    totalExpenses,
    oneTimePending,
    monthlyRevenue: recurring + temporary,
    net: recurring + temporary - totalExpenses,
    netRecurringOnly: recurring - totalExpenses,
    netWithProspects: recurring + temporary + prospect - totalExpenses,
  };
}

export function formatInr(value: number) {
  return `₹${Math.round(value).toLocaleString("en-IN")}`;
}
