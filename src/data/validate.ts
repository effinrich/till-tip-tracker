import type { NewShift, NewTipEntry, Preferences } from "@/data/types";

export function assertShift(input: NewShift): void {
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
  for (const cents of [input.netSalesCents, input.grossSalesCents]) {
    if (cents != null && (!Number.isInteger(cents) || cents < 0 || cents > 100_000_000)) {
      throw new Error("Enter sales as positive dollars and cents.");
    }
  }
}

export function assertPool(input: { date: string; shareCents: number }): void {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date)) throw new Error("Choose a valid day.");
  if (!Number.isInteger(input.shareCents) || input.shareCents < 0 || input.shareCents > 100_000_000) {
    throw new Error("Enter the pooled share as dollars and cents.");
  }
}

export function assertPreferences(input: Preferences): void {
  if (!Number.isInteger(input.weekStartsOn) || input.weekStartsOn < 0 || input.weekStartsOn > 6) {
    throw new Error("Choose a day for the start of the week.");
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
