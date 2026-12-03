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

export type Shift = {
  id: string;
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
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
};
