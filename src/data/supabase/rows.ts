import { isRole, type CategorySale, type DayPool, type Preferences, type Shift, type TipEntry, type TipOutKind, type TipOutLine, type TipOutRule } from "@/data/types";

export type ShiftRow = {
  id: string;
  user_id: string;
  date: string;
  start_minutes: number;
  end_minutes: number | null;
  role: string;
  venue: string;
  notes: string;
  net_sales_cents?: number | null;
  gross_sales_cents?: number | null;
  created_at: string;
  updated_at: string;
};

export type CategorySaleRow = {
  id: string;
  user_id: string;
  shift_id: string;
  category: string;
  quantity: number | null;
  sales_cents: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type TipOutRow = {
  id: string;
  user_id: string;
  shift_id: string;
  role: string;
  label: string;
  kind: string;
  percent_bps: number;
  categories: string;
  basis_cents: number;
  amount_cents: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type TipOutRuleRow = {
  id: string;
  user_id: string;
  role: string;
  label: string;
  kind: string;
  percent_bps: number;
  categories: string;
  flat_cents: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
};

export type DayPoolRow = {
  id: string;
  user_id: string;
  date: string;
  pooled: boolean;
  share_cents: number;
  created_at: string;
  updated_at: string;
};

export type PreferencesRow = {
  user_id: string;
  week_starts_on: number;
  rules_configured: boolean;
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
    net_sales_cents: shift.netSalesCents ?? null,
    gross_sales_cents: shift.grossSalesCents ?? null,
    created_at: shift.createdAt,
    updated_at: shift.updatedAt,
  };
}

export function shiftFromRow(row: ShiftRow, categorySales: CategorySale[] = [], tipOuts: TipOutLine[] = []): Shift {
  return {
    id: row.id,
    date: asDate(row.date),
    startMinutes: row.start_minutes,
    endMinutes: row.end_minutes,
    role: isRole(row.role) ? row.role : "other",
    venue: row.venue,
    notes: row.notes,
    netSalesCents: row.net_sales_cents ?? null,
    grossSalesCents: row.gross_sales_cents ?? null,
    categorySales: [...categorySales].sort((left, right) => left.sortOrder - right.sortOrder),
    tipOuts: [...tipOuts].sort((left, right) => left.sortOrder - right.sortOrder),
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function categoryToRow(sale: CategorySale, shiftId: string, userId: string, stamp: string): CategorySaleRow {
  return {
    id: sale.id,
    user_id: userId,
    shift_id: shiftId,
    category: sale.category,
    quantity: sale.quantity,
    sales_cents: sale.salesCents,
    sort_order: sale.sortOrder,
    created_at: stamp,
    updated_at: stamp,
  };
}

export function categoryFromRow(row: CategorySaleRow): CategorySale & { shiftId: string } {
  return {
    id: row.id,
    shiftId: row.shift_id,
    category: row.category,
    quantity: row.quantity,
    salesCents: row.sales_cents,
    sortOrder: row.sort_order ?? 0,
  };
}

export function tipOutToRow(line: TipOutLine, shiftId: string, userId: string, stamp: string): TipOutRow {
  return {
    id: line.id,
    user_id: userId,
    shift_id: shiftId,
    role: line.role,
    label: line.label,
    kind: line.kind,
    percent_bps: line.percentBps,
    categories: JSON.stringify(line.categories),
    basis_cents: line.basisCents,
    amount_cents: line.amountCents,
    sort_order: line.sortOrder,
    created_at: stamp,
    updated_at: stamp,
  };
}

export function tipOutFromRow(row: TipOutRow): TipOutLine & { shiftId: string } {
  return {
    id: row.id,
    shiftId: row.shift_id,
    role: isRole(row.role) ? row.role : "other",
    label: row.label,
    kind: asKind(row.kind),
    percentBps: row.percent_bps,
    categories: parseCategories(row.categories),
    basisCents: row.basis_cents,
    amountCents: row.amount_cents,
    sortOrder: row.sort_order ?? 0,
  };
}

export function ruleToRow(rule: TipOutRule, userId: string): TipOutRuleRow {
  return {
    id: rule.id,
    user_id: userId,
    role: rule.role,
    label: rule.label,
    kind: rule.kind,
    percent_bps: rule.percentBps,
    categories: JSON.stringify(rule.categories),
    flat_cents: rule.flatCents,
    sort_order: rule.sortOrder,
    created_at: rule.createdAt,
    updated_at: rule.updatedAt,
  };
}

export function ruleFromRow(row: TipOutRuleRow): TipOutRule {
  return {
    id: row.id,
    role: isRole(row.role) ? row.role : "other",
    label: row.label,
    kind: asKind(row.kind),
    percentBps: row.percent_bps,
    categories: parseCategories(row.categories),
    flatCents: row.flat_cents,
    sortOrder: row.sort_order ?? 0,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function poolToRow(pool: DayPool, userId: string): DayPoolRow {
  return {
    id: pool.id,
    user_id: userId,
    date: pool.date,
    pooled: pool.pooled,
    share_cents: pool.shareCents,
    created_at: pool.createdAt,
    updated_at: pool.updatedAt,
  };
}

export function poolFromRow(row: DayPoolRow): DayPool {
  return {
    id: row.id,
    date: asDate(row.date),
    pooled: Boolean(row.pooled),
    shareCents: row.share_cents,
    createdAt: asIso(row.created_at),
    updatedAt: asIso(row.updated_at),
  };
}

export function preferencesToRow(preferences: Preferences, userId: string): PreferencesRow {
  return {
    user_id: userId,
    week_starts_on: preferences.weekStartsOn,
    rules_configured: preferences.rulesConfigured,
    updated_at: preferences.updatedAt,
  };
}

export function preferencesFromRow(row: PreferencesRow): Preferences {
  const week = row.week_starts_on;
  return {
    weekStartsOn: Number.isInteger(week) && week >= 0 && week <= 6 ? week : 0,
    rulesConfigured: Boolean(row.rules_configured),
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

function asKind(value: string): TipOutKind {
  return value === "flat" ? "flat" : "percent";
}

function parseCategories(value: string): string[] {
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
  } catch {
    return [];
  }
}

function asDate(value: string): string {
  return value.slice(0, 10);
}

function asIso(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toISOString();
}
