import type { CategorySale, NewShift, NewTipEntry, Preferences, TipOutLine, TipOutRule } from "@/data/types";

const MONEY_MAX = 100_000_000;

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

export function assertShiftChildren(sales: CategorySale[], tipOuts: TipOutLine[]): void {
  for (const sale of sales) {
    if (sale.category.trim().length > 80) throw new Error("Keep each category name under 80 characters.");
    assertMoney(sale.salesCents, "Enter category sales as dollars and cents.");
  }
  for (const line of tipOuts) {
    if (JSON.stringify(line.categories).length > 500) throw new Error("That tip-out's category list is too long.");
    assertMoney(line.basisCents, "Enter the tip-out sales as dollars and cents.");
    assertMoney(line.amountCents, "Enter the tip-out as dollars and cents.");
  }
}

export function assertTipOutRules(rules: TipOutRule[]): void {
  for (const rule of rules) {
    if (JSON.stringify(rule.categories).length > 500) throw new Error("That rule's category list is too long.");
    assertMoney(rule.flatCents, "Enter the flat tip-out as dollars and cents.");
  }
}

function assertMoney(cents: number, message: string): void {
  if (!Number.isInteger(cents) || cents < 0 || cents > MONEY_MAX) throw new Error(message);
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
