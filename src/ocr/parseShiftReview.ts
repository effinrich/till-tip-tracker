import { impliedBasis } from "@/data/tipOuts";
import type { Role } from "@/data/types";

export type ParsedCategorySale = {
  category: string;
  quantity: number | null;
  salesCents: number;
};

export type ParsedTipOut = {
  role: Role;
  label: string;
  percentBps: number | null;
  categories: string[];
  amountCents: number;
  basisCents: number | null;
};

export type ParsedShiftReview = {
  date: string | null;
  startMinutes: number | null;
  endMinutes: number | null;
  employeeName: string | null;
  venue: string | null;
  cashTipCents: number | null;
  cardTipCents: number | null;
  totalTipCents: number | null;
  netSalesCents: number | null;
  grossSalesCents: number | null;
  cashCollectedCents: number | null;
  owedCents: number | null;
  categories: ParsedCategorySale[];
  tipOuts: ParsedTipOut[];
  tipOutTotalCents: number | null;
};

const DATE = /(?:(?:sun|mon|tue|wed|thu|fri|sat)[a-z]*\.?,?\s+)?(\d{1,2})\/(\d{1,2})\/(\d{4})/i;
const TIME = /(\d{1,2})\s*:\s*(\d{2})\s*([ap])\.?\s*m\.?\s*[-–—]+\s*(\d{1,2})\s*:\s*(\d{2})\s*([ap])\.?\s*m\.?/i;
const TIP_OUT = /(?:^|[\s;'"])((?:host|barback|bartender|bartenders|bar|busser|bussers|bus|server|servers|other))\s+tip\s*out\s*[-–—:]\s*(\d+(?:\.\d+)?)\s*%\s*of\s+([^$\n;']+?)\s*'?\s*\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})/gi;
const CATEGORY = /^([A-Za-z][A-Za-z0-9/&.'’ -]*?)\s*\((\d+)\)\s+\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})\s*$/;
const SKIP_CATEGORY = /^(amount|tips?|total|gratuity|tax|quantity|net sales|gross sales)$/i;

export function tipAmountsFromReview(parsed: ParsedShiftReview): { cashTipCents: number; cardTipCents: number } {
  const cashTipCents = parsed.cashTipCents ?? 0;
  if (parsed.cardTipCents != null) return { cashTipCents, cardTipCents: parsed.cardTipCents };
  if (parsed.totalTipCents != null) return { cashTipCents, cardTipCents: Math.max(0, parsed.totalTipCents - cashTipCents) };
  return { cashTipCents, cardTipCents: 0 };
}

export function looksLikeShiftReview(raw: string): boolean {
  const text = raw.toLowerCase();
  if (text.includes("shift review")) return true;
  return text.includes("non-cash tips") && (text.includes("tip out") || text.includes("tip sharing"));
}

export function parseShiftReview(raw: string): ParsedShiftReview | null {
  if (!looksLikeShiftReview(raw)) return null;
  const lines = raw.split(/\r?\n/).map((line) => normalizeLine(line).trim());
  const text = lines.filter(Boolean).join("\n");

  const date = readDate(text);
  const times = readTimes(text);
  const cardTipCents = readLastMoney(text, /non[-\s]?cash tips(?:\s*\([^)\n]*\))?\s*\$?\s*/gi);
  const totalTipCents = readLastMoney(text, /total tips\s*(?:&|and)\s*fees\s*\$?\s*/gi);
  const netSalesCents = readLastMoney(text, /total net sales\s*\$?\s*/gi);
  const grossSalesCents = readLastMoney(text, /gross sales\s*\$?\s*/gi);
  const cashCollectedCents = readFirstMoney(text, /cash in hand\b[^$\n]{0,80}\$?\s*/i);
  const owedDirect = readFirstMoney(text, /you are owed\s*\$?\s*/i);
  const owedNamed = readFirstMoney(text, /owed to\s+[a-z][\w.'’]*(?:\s+[a-z][\w.'’]*)?(?:\s+collected)?\s*\$?\s*/i);
  const categories = readCategories(lines);
  const tipOuts = readTipOuts(text);
  const tipOutTotalCents = readTipOutTotal(text);
  const who = readWho(lines);

  return {
    date,
    startMinutes: times?.start ?? null,
    endMinutes: times?.end ?? null,
    employeeName: who.employeeName,
    venue: who.venue,
    cashTipCents: readCashTips(text),
    cardTipCents,
    totalTipCents,
    netSalesCents,
    grossSalesCents,
    cashCollectedCents,
    owedCents: owedDirect ?? owedNamed,
    categories,
    tipOuts,
    tipOutTotalCents,
  };
}

function normalizeLine(line: string): string {
  const cleaned = line
    .replace(/\u00a0/g, " ")
    .replace(/[|]/g, " ")
    .replace(/[·•]/g, " ")
    .replace(/\.{2,}/g, " ")
    .replace(/[_:]{3,}/g, " ")
    .replace(/＄/g, "$")
    .replace(/[–—]/g, "-");
  return cleaned.replace(/[A-Za-z0-9$.,]+/g, (token) => fixToken(token));
}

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

function readDate(text: string): string | null {
  const match = DATE.exec(text);
  if (!match || !match[1] || !match[2] || !match[3]) return null;
  const month = Number(match[1]);
  const day = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 2000) return null;
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function readTimes(text: string): { start: number; end: number } | null {
  const match = TIME.exec(text);
  if (!match) return null;
  const start = clockMinutes(Number(match[1]), Number(match[2]), match[3] ?? "a");
  let end = clockMinutes(Number(match[4]), Number(match[5]), match[6] ?? "p");
  if (start == null || end == null) return null;
  if (end <= start) end += 24 * 60;
  return { start, end };
}

function clockMinutes(hour: number, minute: number, meridiem: string): number | null {
  if (hour < 1 || hour > 12 || minute < 0 || minute > 59) return null;
  const normalized = hour % 12;
  const hours = meridiem.toLowerCase() === "p" ? normalized + 12 : normalized;
  return hours * 60 + minute;
}

function readCashTips(text: string): number | null {
  const match = /(?<!non)(?<!non-)(?<!non\s)cash tips(?:\s*\(declared\))?(?:\s*\([^)\n]*\))?\s*(\$|\bblank\b|-)/i.exec(text);
  if (!match) return null;
  const token = match[1]?.toLowerCase() ?? "";
  if (token === "blank") return null;
  if (token === "$") {
    const tail = text.slice((match.index ?? 0) + match[0].length);
    return centsIn(tail) ?? 0;
  }
  return 0;
}

function readTipOuts(text: string): ParsedTipOut[] {
  const lines: ParsedTipOut[] = [];
  for (const match of text.matchAll(TIP_OUT)) {
    const rawRole = match[1] ?? "";
    const percent = Number(match[2]);
    const categoryText = (match[3] ?? "").replace(/\s+/g, " ").trim().replace(/[.'’]+$/, "");
    const dollars = match[4];
    const fraction = match[5];
    if (!dollars || !fraction || !Number.isFinite(percent)) continue;
    const amountCents = Number(dollars.replace(/,/g, "")) * 100 + Number(fraction);
    const percentBps = Math.round(percent * 100);
    const named = namedRole(rawRole);
    lines.push({
      role: named.role,
      label: named.label,
      percentBps,
      categories: categoryText.split(",").map((part) => part.trim()).filter(Boolean),
      amountCents,
      basisCents: impliedBasis(amountCents, percentBps),
    });
  }
  return lines;
}

function namedRole(raw: string): { role: Role; label: string } {
  const key = raw.trim().toLowerCase();
  if (key.startsWith("host")) return { role: "host", label: "Host" };
  if (key.startsWith("barback")) return { role: "barback", label: "Barback" };
  if (key.startsWith("bartend")) return { role: "bartender", label: "Bartender" };
  if (key === "bar") return { role: "bartender", label: "Bar" };
  if (key.startsWith("bus")) return { role: "busser", label: "Busser" };
  if (key.startsWith("server")) return { role: "server", label: "Server" };
  return { role: "other", label: raw.trim() || "Other" };
}

function readCategories(lines: string[]): ParsedCategorySale[] {
  const sales: ParsedCategorySale[] = [];
  const seen = new Set<string>();
  for (const line of lines) {
    const match = CATEGORY.exec(line);
    if (!match || !match[1] || !match[2] || !match[3] || !match[4]) continue;
    const category = match[1].trim().replace(/\s+/g, " ");
    if (SKIP_CATEGORY.test(category)) continue;
    const key = category.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    sales.push({
      category,
      quantity: Number(match[2]),
      salesCents: Number(match[3].replace(/,/g, "")) * 100 + Number(match[4]),
    });
  }
  return sales;
}

function readTipOutTotal(text: string): number | null {
  const head = text.split(/sales\s*(?:&|and)\s*taxes/i)[0] ?? text;
  let found: number | null = null;
  const pattern = /(?:^|[\s;])total(?!\s+(?:net|tips|gratuity|cash|credit|amount|sales)\b)\s+\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})/gi;
  for (const match of head.matchAll(pattern)) {
    if (!match[1] || !match[2]) continue;
    found = Number(match[1].replace(/,/g, "")) * 100 + Number(match[2]);
  }
  return found;
}

function readWho(lines: string[]): { employeeName: string | null; venue: string | null } {
  const dateIndex = lines.findIndex((line) => DATE.test(line));
  if (dateIndex < 0) return { employeeName: null, venue: null };
  const above = lines
    .slice(0, dateIndex)
    .map((line) => line.trim())
    .filter((line) => line && !/shift review/i.test(line) && !/^\*/.test(line) && !TIME.test(line));
  return {
    venue: above.at(-1) ?? null,
    employeeName: above.length > 1 ? (above.at(-2) ?? null) : null,
  };
}

function readLastMoney(text: string, pattern: RegExp): number | null {
  let found: number | null = null;
  for (const match of text.matchAll(pattern)) {
    const tail = text.slice(match.index + match[0].length);
    const amount = centsIn(tail);
    if (amount != null) found = amount;
  }
  return found;
}

function readFirstMoney(text: string, pattern: RegExp): number | null {
  const match = pattern.exec(text);
  if (!match) return null;
  return centsIn(text.slice(match.index + match[0].length));
}

function centsIn(value: string): number | null {
  const match = /^\$?\s*(\d{1,3}(?:,\d{3})+|\d+)\.(\d{2})/.exec(value.trim());
  if (!match || !match[1] || !match[2]) return null;
  return Number(match[1].replace(/,/g, "")) * 100 + Number(match[2]);
}
