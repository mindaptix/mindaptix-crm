export type ClientStatus = "ACTIVE" | "RECENT" | "PROSPECT" | "COMPLETED" | "INACTIVE";

export type ClientAccountView = {
  id: string;
  companyName: string;
  status: ClientStatus;
  referral: string;
  source: string;
  monthlyValueInr: number;
  lastActivity: string;
  notes: string;
  engagements: Array<{ project: string; whatsappGroup: string; status: ClientStatus; lastActivity: string }>;
  contacts: Array<{ name: string; whatsappName: string; phone: string; email: string; role: string }>;
};
