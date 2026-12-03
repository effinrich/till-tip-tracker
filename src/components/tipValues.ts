import { fromIso, toIso } from "@/data/dates";
import type { NewTipEntry, TipEntry } from "@/data/types";
import type { ParsedReceipt } from "@/ocr/types";

export type TipFormValues = {
  salesCents: number;
  cashTipCents: number;
  cardTipCents: number;
  shiftId: string | null;
  date: string;
  minutes: number;
  notes: string;
  receiptBase64: string | null;
  ocrText: string | null;
};

export function blankTip(now = new Date(), shiftId: string | null = null): TipFormValues {
  const when = fromIso(now.toISOString());
  return {
    salesCents: 0,
    cashTipCents: 0,
    cardTipCents: 0,
    shiftId,
    date: when.date,
    minutes: when.minutes,
    notes: "",
    receiptBase64: null,
    ocrText: null,
  };
}

export function entryToValues(entry: TipEntry): TipFormValues {
  const when = fromIso(entry.occurredAt);
  return {
    salesCents: entry.salesCents,
    cashTipCents: entry.cashTipCents,
    cardTipCents: entry.cardTipCents,
    shiftId: entry.shiftId,
    date: when.date,
    minutes: when.minutes,
    notes: entry.notes,
    receiptBase64: entry.receiptBase64,
    ocrText: entry.ocrText,
  };
}

export function valuesToEntry(values: TipFormValues): NewTipEntry {
  return {
    shiftId: values.shiftId,
    occurredAt: toIso(values.date, values.minutes),
    salesCents: values.salesCents,
    cashTipCents: values.cashTipCents,
    cardTipCents: values.cardTipCents,
    notes: values.notes,
    ocrText: values.ocrText,
    receiptBase64: values.receiptBase64,
  };
}

export function applyParse(values: TipFormValues, parsed: ParsedReceipt, base64: string, text: string): TipFormValues {
  const next: TipFormValues = { ...values, receiptBase64: base64, ocrText: text };
  if (parsed.salesCents != null) next.salesCents = parsed.salesCents;
  if (parsed.tipCents != null) {
    if (parsed.tipIsCash) {
      next.cashTipCents = parsed.tipCents;
      next.cardTipCents = 0;
    } else {
      next.cardTipCents = parsed.tipCents;
      next.cashTipCents = 0;
    }
  }
  return next;
}
