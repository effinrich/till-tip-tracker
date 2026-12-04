import { createId } from "@/data/ids";
import { isRole, type CategorySale, type CategorySaleInput, type Role, type TipOutInput, type TipOutLine, type TipOutRule, type TipOutRuleInput } from "@/data/types";

/** 10_000 basis points = 100%. 200 basis points = 2%. */
export const PERCENT_SCALE = 10_000;

const FOOD = ["Appetizers", "Entree", "Salads", "Sandwiches"];
const BAR = ["Beer", "Liquor", "Wine"];

export function categoryKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

export function splitCategories(value: string): string[] {
  const seen = new Set<string>();
  const categories: string[] = [];
  for (const part of value.split(",")) {
    const name = part.trim().replace(/\s+/g, " ");
    const key = categoryKey(name);
    if (!name || seen.has(key)) continue;
    seen.add(key);
    categories.push(name);
  }
  return categories;
}

export function formatPercentBps(percentBps: number): string {
  const value = percentBps / 100;
  if (!Number.isFinite(value)) return "0";
  const rounded = Math.round(value * 100) / 100;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(2).replace(/0$/, "").replace(/\.0$/, "");
}

export function parsePercentBps(input: string): number {
  const cleaned = input.replace(/[%\s]/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return 0;
  const bps = Math.round(Number(cleaned) * 100);
  if (bps < 0 || bps > PERCENT_SCALE) return 0;
  return bps;
}

export function amountFromBasis(basisCents: number, percentBps: number): number {
  if (basisCents <= 0 || percentBps <= 0) return 0;
  return Math.round((basisCents * percentBps) / PERCENT_SCALE);
}

/** Basis that reproduces amountCents exactly, when the percent divides it. */
export function impliedBasis(amountCents: number, percentBps: number): number | null {
  if (amountCents < 0 || percentBps <= 0) return null;
  const basis = Math.round((amountCents * PERCENT_SCALE) / percentBps);
  return amountFromBasis(basis, percentBps) === amountCents ? basis : null;
}

/**
 * Sum of the named categories when at least one of them has a row.
 * Missing names count as zero. Returns null when none of the names were recorded,
 * so the line can keep a typed sales basis instead.
 */
export function matchedBasis(names: string[], sales: { category: string; salesCents: number }[]): number | null {
  if (names.length === 0 || sales.length === 0) return null;
  const amounts = new Map<string, number>();
  for (const sale of sales) {
    const key = categoryKey(sale.category);
    if (!key) continue;
    amounts.set(key, (amounts.get(key) ?? 0) + sale.salesCents);
  }
  const any = names.some((name) => amounts.has(categoryKey(name)));
  if (!any) return null;
  return names.reduce((sum, name) => sum + (amounts.get(categoryKey(name)) ?? 0), 0);
}

export type CategoryCoverage = "none" | "partial" | "complete";

/** None of the named categories have a row, some do, or every name has one. */
export function categoryCoverage(names: string[], sales: { category: string; salesCents: number }[]): CategoryCoverage {
  if (names.length === 0 || sales.length === 0) return "none";
  const keys = new Set(sales.map((sale) => categoryKey(sale.category)).filter((key) => key.length > 0));
  const present = names.filter((name) => keys.has(categoryKey(name))).length;
  if (present === 0) return "none";
  if (present === names.length) return "complete";
  return "partial";
}

export function settleTipOut(line: TipOutInput, sales: { category: string; salesCents: number }[]): TipOutInput {
  if (line.kind === "flat") {
    return { ...line, basisCents: 0, amountCents: Math.max(0, Math.round(line.amountCents)) };
  }
  const reported = Math.max(0, Math.round(line.amountCents));
  const coverage = categoryCoverage(line.categories, sales);
  const fromCategories = matchedBasis(line.categories, sales);
  if (coverage === "complete" && fromCategories != null) {
    const computed = amountFromBasis(fromCategories, line.percentBps);
    if (reported > 0 && reported !== computed) {
      return { ...line, basisCents: fromCategories, amountCents: reported };
    }
    return { ...line, basisCents: fromCategories, amountCents: computed };
  }
  if (coverage === "partial" && reported > 0) {
    return { ...line, basisCents: Math.max(0, Math.round(line.basisCents)), amountCents: reported };
  }
  const basisCents = Math.max(0, Math.round(line.basisCents));
  if (line.categories.length > 0 && reported > 0 && (basisCents === 0 || line.percentBps === 0)) {
    return { ...line, basisCents, amountCents: reported };
  }
  return { ...line, basisCents, amountCents: amountFromBasis(basisCents, line.percentBps) };
}

export function settleTipOuts(lines: TipOutInput[], sales: { category: string; salesCents: number }[]): TipOutInput[] {
  return lines.map((line) => settleTipOut(line, sales));
}

export function tipOutTotal(lines: { amountCents: number }[] | undefined): number {
  return (lines ?? []).reduce((sum, line) => sum + line.amountCents, 0);
}

export function defaultRuleInputs(): TipOutRuleInput[] {
  return [
    {
      role: "host",
      label: "Host",
      kind: "percent",
      percentBps: 200,
      categories: [...FOOD],
      flatCents: 0,
      sortOrder: 0,
    },
    {
      role: "bartender",
      label: "Bar",
      kind: "percent",
      percentBps: 300,
      categories: [...BAR],
      flatCents: 0,
      sortOrder: 1,
    },
  ];
}

export function effectiveRules(saved: TipOutRule[], rulesConfigured: boolean): TipOutRule[] {
  if (rulesConfigured) return [...saved].sort((left, right) => left.sortOrder - right.sortOrder);
  const stamp = "1970-01-01T00:00:00.000Z";
  return defaultRuleInputs().map((rule, index) => ({
    id: `default-${index}`,
    role: rule.role,
    label: rule.label,
    kind: rule.kind,
    percentBps: rule.percentBps,
    categories: [...rule.categories],
    flatCents: rule.flatCents,
    sortOrder: index,
    createdAt: stamp,
    updatedAt: stamp,
  }));
}

export function linesFromRules(rules: TipOutRule[]): TipOutInput[] {
  return rules.map((rule, index) => ({
    role: rule.role,
    label: rule.label,
    kind: rule.kind,
    percentBps: rule.percentBps,
    categories: [...rule.categories],
    basisCents: 0,
    amountCents: rule.kind === "flat" ? rule.flatCents : 0,
    sortOrder: index,
  }));
}

export function blankTipOut(sortOrder: number): TipOutInput {
  return {
    role: "busser",
    label: "Busser",
    kind: "flat",
    percentBps: 0,
    categories: [],
    basisCents: 0,
    amountCents: 0,
    sortOrder,
  };
}

export function normalizeCategorySales(inputs: CategorySaleInput[] | undefined): CategorySale[] {
  const sales: CategorySale[] = [];
  const seen = new Set<string>();
  for (const input of inputs ?? []) {
    const category = input.category.trim().replace(/\s+/g, " ");
    const key = categoryKey(category);
    if (!key || seen.has(key)) continue;
    if (!Number.isInteger(input.salesCents) || input.salesCents < 0) continue;
    seen.add(key);
    const quantity = input.quantity == null ? null : Math.max(0, Math.round(input.quantity));
    sales.push({
      id: input.id && input.id.length > 0 ? input.id : createId(),
      category,
      quantity,
      salesCents: input.salesCents,
      sortOrder: sales.length,
    });
  }
  return sales;
}

export function normalizeTipOuts(inputs: TipOutInput[] | undefined, sales: CategorySale[]): TipOutLine[] {
  return settleTipOuts(inputs ?? [], sales).flatMap((line, index) => {
    const label = line.label.trim().replace(/\s+/g, " ") || roleFallback(line.role);
    if (!isRole(line.role)) return [];
    if (line.kind !== "percent" && line.kind !== "flat") return [];
    return [
      {
        id: line.id && line.id.length > 0 ? line.id : createId(),
        role: line.role,
        label: label.slice(0, 40),
        kind: line.kind,
        percentBps: line.kind === "percent" ? clampPercent(line.percentBps) : 0,
        categories: line.kind === "percent" ? splitCategories(line.categories.join(", ")) : [],
        basisCents: Math.max(0, line.basisCents),
        amountCents: Math.max(0, line.amountCents),
        sortOrder: index,
      },
    ];
  });
}

export function normalizeRules(inputs: TipOutRuleInput[], now: string): TipOutRule[] {
  return inputs.flatMap((rule, index) => {
    const label = rule.label.trim().replace(/\s+/g, " ");
    if (!label || !isRole(rule.role)) return [];
    if (rule.kind !== "percent" && rule.kind !== "flat") return [];
    return [
      {
        id: rule.id && !rule.id.startsWith("default-") ? rule.id : createId(),
        role: rule.role,
        label: label.slice(0, 40),
        kind: rule.kind,
        percentBps: rule.kind === "percent" ? clampPercent(rule.percentBps) : 0,
        categories: rule.kind === "percent" ? splitCategories(rule.categories.join(", ")) : [],
        flatCents: rule.kind === "flat" ? Math.max(0, Math.round(rule.flatCents)) : 0,
        sortOrder: index,
        createdAt: now,
        updatedAt: now,
      },
    ];
  });
}

function clampPercent(percentBps: number): number {
  if (!Number.isInteger(percentBps) || percentBps < 0) return 0;
  return Math.min(percentBps, PERCENT_SCALE);
}

export function presentShift<T extends { netSalesCents?: number | null; grossSalesCents?: number | null; categorySales?: CategorySale[]; tipOuts?: TipOutLine[] }>(
  shift: T,
): T & { netSalesCents: number | null; grossSalesCents: number | null; categorySales: CategorySale[]; tipOuts: TipOutLine[] } {
  return {
    ...shift,
    netSalesCents: shift.netSalesCents ?? null,
    grossSalesCents: shift.grossSalesCents ?? null,
    categorySales: [...(shift.categorySales ?? [])].sort((left, right) => left.sortOrder - right.sortOrder),
    tipOuts: [...(shift.tipOuts ?? [])].sort((left, right) => left.sortOrder - right.sortOrder),
  };
}

function roleFallback(role: Role): string {
  if (role === "bartender") return "Bar";
  return role.slice(0, 1).toUpperCase() + role.slice(1);
}
