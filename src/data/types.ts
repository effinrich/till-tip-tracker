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

/** Roles a server can tip out. Bartender and host are the usual rows; busser and support are the same shape. */
export const TIP_OUT_ROLES = [
  { id: "bartender", label: "Bartender" },
  { id: "host", label: "Host" },
  { id: "busser", label: "Busser" },
  { id: "support", label: "Support" },
] as const;

export type TipOutRole = (typeof TIP_OUT_ROLES)[number]["id"];

export function isTipOutRole(value: string): value is TipOutRole {
  return TIP_OUT_ROLES.some((role) => role.id === value);
}

export function tipOutRoleLabel(role: TipOutRole): string {
  return TIP_OUT_ROLES.find((item) => item.id === role)?.label ?? "Tip-out";
}

/** Drop unknown or empty rows when reading a book saved before tip-outs existed. */
export function readTipOuts(value: unknown): TipOut[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const cleaned: TipOut[] = [];
  for (const item of value) {
    if (!item || typeof item !== "object") continue;
    const role = (item as { role?: unknown }).role;
    const amountCents = (item as { amountCents?: unknown }).amountCents;
    if (typeof role !== "string" || !isTipOutRole(role)) continue;
    if (typeof amountCents !== "number" || !Number.isInteger(amountCents) || amountCents <= 0 || amountCents > 1_000_000_00) continue;
    if (seen.has(role)) continue;
    seen.add(role);
    cleaned.push({ role, amountCents });
  }
  return cleaned;
}

export type TipOut = {
  role: TipOutRole;
  amountCents: number;
};

export type Shift = {
  id: string;
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
  tipOuts: TipOut[];
  createdAt: string;
  updatedAt: string;
};

export type NewShift = {
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
  tipOuts: TipOut[];
};

/** One calendar day. Pooled tips are a property of the day, shared by every shift on that date. */
export type ServiceDay = {
  id: string;
  date: string;
  pooled: boolean;
  pooledShareCents: number;
  createdAt: string;
  updatedAt: string;
};

export type NewServiceDay = {
  date: string;
  pooled: boolean;
  pooledShareCents: number;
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
  days: ServiceDay[];
};
