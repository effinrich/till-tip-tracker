import type { ParsedReceipt, SalesSource, TipSource } from "@/ocr/types";

type Field = "subtotal" | "tax" | "service" | "tip" | "amountDue" | "total";

type Hit = {
  cents: number;
  line: number;
  text: string;
};

const ALLOWED: Record<Field, string[]> = {
  subtotal: ["subtotal", "sub", "total"],
  tax: ["tax", "sales", "gst", "vat"],
  service: ["service", "charge", "auto", "automatic", "gratuity", "grat"],
  tip: ["tip", "tips", "cash", "card", "gratuity", "grat", "included"],
  amountDue: ["amount", "due", "balance", "grand", "total"],
  total: ["total", "amount"],
};

function fixToken(token: string): string {
  const hasLetter = /[A-Za-z]/.test(token);
  const hasDigit = /\d/.test(token);
  if (hasLetter && hasDigit && !/[.$]/.test(token)) {
    return token.replace(/0/g, "o").replace(/1/g, "l").replace(/5/g, "s");
  }
  if (hasDigit || token.includes("$")) {
    return token.replace(/[Oo]/g, "0").replace(/(?<=[\d$.,])[Il|](?=[\d])/g, "1");
  }
  return token;
}

function normalizeLine(line: string): string {
  const cleaned = line.replace(/\u00a0/g, " ").replace(/[|]/g, " ").replace(/＄/g, "$");
  return cleaned.replace(/[A-Za-z0-9$.,]+/g, (token) => fixToken(token));
}

function amountsIn(line: string): number[] {
  const pattern = /\$\s*(\d{1,5})(?:[.,](\d{2}))?\b|\b(\d{1,5})[.,](\d{2})\b/g;
  const amounts: number[] = [];
  for (const match of line.matchAll(pattern)) {
    if (match[1] != null) {
      const cents = match[2] != null ? Number(match[2]) : 0;
      amounts.push(Number(match[1]) * 100 + cents);
    } else if (match[3] != null && match[4] != null) {
      amounts.push(Number(match[3]) * 100 + Number(match[4]));
    }
  }
  return amounts;
}

function isSuggestion(line: string): boolean {
  return /\d+(?:[.,]\d+)?\s*%/.test(line);
}

function classify(line: string): Field | null {
  if (/^sub[\s-]*total\b/.test(line)) return "subtotal";
  if (/^(service charge|auto(?:matic)?[\s-]*grat\w*)\b/.test(line)) return "service";
  if (/^(sales tax|tax|gst|vat)\b/.test(line)) return "tax";
  if (/^(cash tip|card tip|gratuity|grat\w*|tips?)\b/.test(line)) return "tip";
  if (/^(amount due|balance due|grand total)\b/.test(line)) return "amountDue";
  if (/^total\b/.test(line)) return "total";
  return null;
}

function looksLikeLabel(line: string, field: Field): boolean {
  const words = line
    .replace(/\$?\s*\d+(?:[.,]\d{2})?/g, " ")
    .replace(/[^a-z\s-]/g, " ")
    .split(/[\s-]+/)
    .filter(Boolean);
  const allowed = new Set(ALLOWED[field]);
  return words.length > 0 && words.every((word) => allowed.has(word));
}

function alphaWordCount(line: string): number {
  return line
    .replace(/\$?\s*\d+(?:[.,]\d{2})?/g, " ")
    .split(/\s+/)
    .filter((word) => /[a-z]/i.test(word)).length;
}

export function parseReceiptText(raw: string): ParsedReceipt {
  const lines = raw.split(/\r?\n/);
  const hits: Partial<Record<Field, Hit>> = {};
  let pending: { field: Field; text: string } | null = null;
  let ignoredSuggestions = false;

  const record = (field: Field, cents: number, text: string, line: number) => {
    hits[field] = { cents, line, text };
  };

  lines.forEach((rawLine, index) => {
    const line = normalizeLine(rawLine).trim();
    const lower = line.toLowerCase();
    if (!lower) {
      pending = null;
      return;
    }
    if (isSuggestion(lower) && !/^(service charge|auto(?:matic)?[\s-]*grat\w*)\b/.test(lower)) {
      ignoredSuggestions = true;
      pending = null;
      return;
    }
    const field = classify(lower);
    const amounts = amountsIn(line);
    if (field && amounts.length === 0 && looksLikeLabel(lower, field)) {
      pending = { field, text: lower };
      return;
    }
    if (!field && pending && amounts.length > 0 && alphaWordCount(lower) === 0) {
      record(pending.field, amounts[amounts.length - 1] ?? 0, pending.text, index);
      pending = null;
      return;
    }
    if (field && amounts.length > 0 && looksLikeLabel(lower, field)) {
      record(field, amounts[amounts.length - 1] ?? 0, lower, index);
      pending = null;
    }
  });

  const subtotal = hits.subtotal ?? null;
  const tax = hits.tax ?? null;
  const total = hits.total ?? null;
  const amountDue = hits.amountDue ?? null;
  const explicitTip = hits.tip ?? hits.service ?? null;

  let salesCents: number | null = null;
  let salesSource: SalesSource = null;
  let tipCents: number | null = explicitTip?.cents ?? null;
  let tipSource: TipSource = hits.tip ? "tip" : hits.service ? "service_charge" : null;
  const notes: string[] = [];

  if (subtotal) {
    salesCents = subtotal.cents;
    salesSource = "subtotal";
  } else if (total && tax && total.cents > tax.cents) {
    salesCents = total.cents - tax.cents;
    salesSource = "total_minus_tax";
    notes.push("No subtotal was printed. Sales are the total minus tax.");
  } else if (total && explicitTip && amountDue && Math.abs(amountDue.cents - (total.cents + explicitTip.cents)) <= 2) {
    salesCents = total.cents;
    salesSource = "total";
    notes.push("No subtotal was printed. Sales are the pre-tip total.");
  } else if (total && explicitTip && explicitTip.line > total.line) {
    salesCents = total.cents;
    salesSource = "total";
    notes.push("No subtotal was printed. Sales are the pre-tip total.");
  } else if (total && explicitTip && explicitTip.line < total.line && total.cents > explicitTip.cents) {
    salesCents = total.cents - explicitTip.cents - (tax?.cents ?? 0);
    salesSource = tax ? "total_minus_tax" : "total_minus_tip";
    notes.push("The total looks like it includes the tip. Sales are the total minus the tip.");
  } else if (total) {
    salesCents = total.cents;
    salesSource = "total";
    notes.push("No subtotal was printed. Sales are the printed total.");
  }

  if (tipCents == null && amountDue && total && amountDue.cents > total.cents) {
    tipCents = amountDue.cents - total.cents;
    tipSource = "amount_due_minus_total";
    notes.push("Tip was inferred from the amount due minus the total.");
  }

  if (ignoredSuggestions) notes.push("Suggested percentages were ignored.");
  if (salesCents == null && tipCents == null) notes.push("No bill or tip amount was found.");

  const tipText = explicitTip?.text ?? "";
  return {
    salesCents,
    tipCents,
    taxCents: tax?.cents ?? null,
    totalCents: total?.cents ?? null,
    amountDueCents: amountDue?.cents ?? null,
    salesSource,
    tipSource,
    tipIsCash: /\bcash\b/.test(tipText),
    ignoredSuggestions,
    notes,
  };
}

export function describeParse(parsed: ParsedReceipt): string {
  if (parsed.salesCents == null && parsed.tipCents == null) {
    return "No bill or tip amount found. Enter them below. The photo stays with the check.";
  }
  const parts: string[] = [];
  if (parsed.salesCents != null) {
    parts.push(parsed.salesSource === "subtotal" ? "the subtotal" : "a bill amount");
  }
  if (parsed.tipCents != null) {
    parts.push(parsed.tipIsCash ? "a cash tip" : "a tip");
  }
  const found = parts.length === 2 ? `${parts[0]} and ${parts[1]}` : parts[0];
  return `Read ${found}. Confirm or edit before saving.`;
}
