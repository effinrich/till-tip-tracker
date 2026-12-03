export function parseMoneyToCents(input: string): number {
  const cleaned = input.replace(/[$,\s]/g, "");
  if (!cleaned) return 0;
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return 0;
  const [dollars, fraction = ""] = cleaned.split(".");
  const cents = Number((fraction + "00").slice(0, 2));
  return Number(dollars) * 100 + cents;
}

export function sanitizeMoneyInput(input: string): string {
  const cleaned = input.replace(/[^0-9.]/g, "");
  const [head, ...rest] = cleaned.split(".");
  if (rest.length === 0) return head ?? "";
  return `${head}.${rest.join("").slice(0, 2)}`;
}

export function formatMoney(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  const dollars = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  return `${sign}$${dollars.toLocaleString("en-US")}.${remainder.toString().padStart(2, "0")}`;
}

export function formatMoneyParts(cents: number): { dollars: string; cents: string } {
  const sign = cents < 0 ? "-" : "";
  const absolute = Math.abs(Math.round(cents));
  const dollars = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  return {
    dollars: `${sign}$${dollars.toLocaleString("en-US")}`,
    cents: remainder.toString().padStart(2, "0"),
  };
}

export function formatPercent(ratio: number | null): string {
  if (ratio == null || !Number.isFinite(ratio)) return "—";
  return `${(ratio * 100).toFixed(1)}%`;
}

export function tipRatio(tipsCents: number, salesCents: number): number | null {
  if (salesCents <= 0) return null;
  return tipsCents / salesCents;
}
