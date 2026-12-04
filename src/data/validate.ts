import { isTipOutRole, type NewServiceDay, type NewShift, type NewTipEntry, type TipOut } from "@/data/types";

/** Matches tip_outs.amount_cents and service_days.pooled_share_cents. */
const MAX_CENTS = 10_000_000;

export function cleanTipOuts(value: TipOut[] | undefined): TipOut[] {
  const list = value ?? [];
  const seen = new Set<string>();
  const cleaned: TipOut[] = [];
  for (const item of list) {
    if (!item || !isTipOutRole(item.role)) {
      throw new Error("Choose a tip-out role.");
    }
    if (!Number.isInteger(item.amountCents) || item.amountCents < 0 || item.amountCents > MAX_CENTS) {
      throw new Error("Enter tip-out amounts as dollars and cents.");
    }
    if (seen.has(item.role)) {
      throw new Error("Each tip-out role is listed once.");
    }
    seen.add(item.role);
    if (item.amountCents > 0) cleaned.push({ role: item.role, amountCents: item.amountCents });
  }
  return cleaned;
}

export function assertShift(input: NewShift): TipOut[] {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Choose a valid shift date.");
  }
  if (!Number.isInteger(input.startMinutes) || input.startMinutes < 0 || input.startMinutes >= 24 * 60) {
    throw new Error("Choose a valid start time.");
  }
  if (input.endMinutes != null) {
    if (!Number.isInteger(input.endMinutes) || input.endMinutes <= input.startMinutes || input.endMinutes > 36 * 60) {
      throw new Error("The end time needs to be after the start.");
    }
  }
  if (input.venue.trim().length > 80) {
    throw new Error("Keep the venue name under 80 characters.");
  }
  return cleanTipOuts(input.tipOuts);
}

export function assertDay(input: NewServiceDay): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) {
    throw new Error("Choose a valid date.");
  }
  if (!Number.isInteger(input.pooledShareCents) || input.pooledShareCents < 0 || input.pooledShareCents > MAX_CENTS) {
    throw new Error("Enter the pooled share as dollars and cents.");
  }
  if (typeof input.pooled !== "boolean") {
    throw new Error("Choose whether this day is pooled.");
  }
}

export function assertEntry(input: NewTipEntry): void {
  const amounts = [input.salesCents, input.cashTipCents, input.cardTipCents];
  if (amounts.some((amount) => !Number.isInteger(amount) || amount < 0 || amount > 1_000_000_00)) {
    throw new Error("Enter amounts as positive dollars and cents.");
  }
  if (amounts.every((amount) => amount === 0)) {
    throw new Error("Enter a sale or a tip before saving.");
  }
  if (Number.isNaN(new Date(input.occurredAt).getTime())) {
    throw new Error("Choose a valid time for this check.");
  }
  if (input.notes.trim().length > 240) {
    throw new Error("Keep the note under 240 characters.");
  }
}
