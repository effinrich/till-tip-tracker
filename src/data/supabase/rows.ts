import { isRole, isTipOutRole, readTipOuts, type ServiceDay, type Shift, type TipEntry, type TipOut } from "@/data/types";

export type ShiftRow = {
  id: string;
  user_id: string;
  date: string;
  start_minutes: number;
  end_minutes: number | null;
  role: string;
  venue: string;
  notes: string;
  created_at: string;
  updated_at: string;
};

export type EntryRow = {
  id: string;
  user_id: string;
  shift_id: string | null;
  occurred_at: string;
  sales_cents: number;
  cash_tip_cents: number;
  card_tip_cents: number;
  notes: string;
  ocr_text: string | null;
  created_at: string;
  updated_at: string;
};

export type TipOutRow = {
  id: string;
  user_id: string;
  shift_id: string;
  role: string;
  amount_cents: number;
  created_at: string;
  updated_at: string;
};

export type ServiceDayRow = {
  id: string;
  user_id: string;
  date: string;
  pooled: boolean;
  pooled_share_cents: number;
  created_at: string;
  updated_at: string;
};

export type ReceiptRow = {
  entry_id: string;
  user_id: string;
  storage_path: string;
  content_type: string;
  byte_size: number;
  created_at: string;
  updated_at: string;
};

export function receiptPath(userId: string, entryId: string): string {
  return `${userId}/${entryId}.jpg`;
}

export function shiftToRow(shift: Shift, userId: string): ShiftRow {
  return {
    id: shift.id,
    user_id: userId,
    date: shift.date,
    start_minutes: shift.startMinutes,
    end_minutes: shift.endMinutes,
    role: shift.role,
    venue: shift.venue,
    notes: shift.notes,
    created_at: shift.createdAt,
    updated_at: shift.updatedAt,
  };
}

export function shiftFromRow(row: ShiftRow, tipOuts: TipOut[] = []): Shift {
  return {
    id: row.id,
    date: asDate(row.date),
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    role: isRole(row.role) ? row.role : "other",
    venue: row.venue,
    notes: row.notes,
    tipOuts,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function tipOutId(shiftId: string, role: string): string {
  return `${shiftId}:${role}`;
}

export function tipOutToRow(shift: Shift, tipOut: TipOut, userId: string): TipOutRow {
  return {
    id: tipOutId(shift.id, tipOut.role),
    user_id: userId,
    shift_id: shift.id,
    role: tipOut.role,
    amount_cents: tipOut.amountCents,
    created_at: shift.updatedAt,
    updated_at: shift.updatedAt,
  };
}

export function tipOutsFromRows(rows: TipOutRow[]): Map<string, TipOut[]> {
  const grouped = new Map<string, TipOut[]>();
  for (const row of rows) {
    const [tipOut] = readTipOuts([{ role: row.role, amountCents: row.amount_cents }]);
    if (!tipOut || !isTipOutRole(tipOut.role)) continue;
    const list = grouped.get(row.shift_id) ?? [];
    list.push(tipOut);
    grouped.set(row.shift_id, list);
  }
  return grouped;
}

export function serviceDayId(userId: string, date: string): string {
  return `${userId}:${date}`;
}

export function dayToRow(day: ServiceDay, userId: string): ServiceDayRow {
  return {
    id: day.id,
    user_id: userId,
    date: day.date,
    pooled: day.pooled,
    pooled_share_cents: day.pooledShareCents,
    created_at: day.createdAt,
    updated_at: day.updatedAt,
  };
}

export function dayFromRow(row: ServiceDayRow): ServiceDay {
  return {
    id: row.id,
    date: asDate(row.date),
    pooled: row.pooled === true,
    pooledShareCents: row.pooled_share_cents,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function entryToRow(entry: TipEntry, userId: string): EntryRow {
  return {
    id: entry.id,
    user_id: userId,
    shift_id: entry.shiftId,
    occurred_at: entry.occurredAt,
    sales_cents: entry.salesCents,
    cash_tip_cents: entry.cashTipCents,
    card_tip_cents: entry.cardTipCents,
    notes: entry.notes,
    ocr_text: entry.ocrText,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
  };
}

export function entryFromRow(row: EntryRow, receiptBase64: string | null): TipEntry {
  return {
    id: row.id,
    shiftId: row.shift_id,
    occurredAt: asIso(row.occurred_at),
    salesCents: row.sales_cents,
    cashTipCents: row.cash_tip_cents,
    cardTipCents: row.card_tip_cents,
    notes: row.notes,
    ocrText: row.ocr_text,
    receiptBase64,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function receiptToRow(entry: TipEntry, userId: string, byteSize: number): ReceiptRow {
  const now = entry.updatedAt;
  return {
    entry_id: entry.id,
    user_id: userId,
    storage_path: receiptPath(userId, entry.id),
    content_type: "image/jpeg",
    byte_size: byteSize,
    created_at: entry.createdAt || now,
    updated_at: now,
  };
}

function asDate(value: string): string {
  return value.slice(0, 10);
}

function asIso(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString();
}
