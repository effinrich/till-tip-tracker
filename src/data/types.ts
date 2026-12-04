export const ROLES = [
  { id: "server", label: "Server" },
  { id: "bartender", label: "Bartender" },
  { id: "barback", label: "Barback" },
  { id: "host", label: "Host" },
  { id: "busser", label: "Busser" },
  { id: "other", label: "Other" },
] as const;

export type Role = (typeof ROLES)[number]["id"];

export function isRole(value: string): value is Role {
  return ROLES.some((role) => role.id === value);
}

export function roleLabel(role: Role): string {
  return ROLES.find((item) => item.id === role)?.label ?? "Other";
}

export type TipOutKind = "percent" | "flat";

export type CategorySale = {
  id: string;
  category: string;
  quantity: number | null;
  salesCents: number;
  sortOrder: number;
};

export type TipOutLine = {
  id: string;
  role: Role;
  label: string;
  kind: TipOutKind;
  percentBps: number;
  categories: string[];
  basisCents: number;
  amountCents: number;
  sortOrder: number;
};

export type TipOutRule = {
  id: string;
  role: Role;
  label: string;
  kind: TipOutKind;
  percentBps: number;
  categories: string[];
  flatCents: number;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
};

/** One row per calendar day. When pooled, day and period totals use shareCents. */
export type DayPool = {
  id: string;
  date: string;
  pooled: boolean;
  shareCents: number;
  createdAt: string;
  updatedAt: string;
};

/** weekStartsOn uses Date.getDay(): 0 is Sunday. rulesConfigured is false until the user saves rules. */
export type Preferences = {
  weekStartsOn: number;
  rulesConfigured: boolean;
  updatedAt: string;
};

export type Shift = {
  id: string;
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
  netSalesCents?: number | null;
  grossSalesCents?: number | null;
  categorySales?: CategorySale[];
  tipOuts?: TipOutLine[];
  createdAt: string;
  updatedAt: string;
};

export type CategorySaleInput = {
  id?: string;
  category: string;
  quantity?: number | null;
  salesCents: number;
};

export type TipOutInput = {
  id?: string;
  role: Role;
  label: string;
  kind: TipOutKind;
  percentBps: number;
  categories: string[];
  basisCents: number;
  amountCents: number;
  sortOrder: number;
};

export type TipOutRuleInput = {
  id?: string;
  role: Role;
  label: string;
  kind: TipOutKind;
  percentBps: number;
  categories: string[];
  flatCents: number;
  sortOrder: number;
};

export type NewShift = {
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
  netSalesCents?: number | null;
  grossSalesCents?: number | null;
  categorySales?: CategorySaleInput[];
  tipOuts?: TipOutInput[];
};

export type TipEntry = {
  id: string;
  shiftId: string | null;
  occurredAt: string;
  salesCents: number;
  cashTipCents: number;
  cardTipCents: number;
  notes: string;
  ocrText: string | null;
  receiptBase64: string | null;
  createdAt: string;
  updatedAt: string;
};

export type TipEntryListItem = Omit<TipEntry, "receiptBase64"> & {
  hasReceipt: boolean;
};

export type NewTipEntry = {
  shiftId: string | null;
  occurredAt: string;
  salesCents: number;
  cashTipCents: number;
  cardTipCents: number;
  notes: string;
  ocrText: string | null;
  receiptBase64: string | null;
};

export type TillSnapshot = {
  shifts: Shift[];
  entries: TipEntry[];
  tipOutRules?: TipOutRule[];
  dayPools?: DayPool[];
  preferences?: Preferences | null;
};

export function dayPoolId(userId: string, date: string): string {
  return `day:${userId}:${date}`;
}

export function defaultPreferences(): Preferences {
  return { weekStartsOn: 0, rulesConfigured: false, updatedAt: "" };
}
