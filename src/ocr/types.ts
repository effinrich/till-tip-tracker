export type OcrEngineId = "tesseract" | "native" | "cloud";

export type OcrImage = {
  uri: string;
  base64: string;
};

export type OcrRecognition = {
  text: string;
  engine: OcrEngineId;
  confidence: number | null;
};

export type SalesSource = "subtotal" | "total_minus_tax" | "total" | "total_minus_tip" | null;
export type TipSource = "tip" | "service_charge" | "amount_due_minus_total" | null;

export type ParsedReceipt = {
  salesCents: number | null;
  tipCents: number | null;
  taxCents: number | null;
  totalCents: number | null;
  amountDueCents: number | null;
  salesSource: SalesSource;
  tipSource: TipSource;
  tipIsCash: boolean;
  ignoredSuggestions: boolean;
  notes: string[];
};
