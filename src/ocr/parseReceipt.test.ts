import { describe, expect, it } from "vitest";

import { parseReceiptText } from "@/ocr/parseReceipt";

const COPPER_TAP = `
THE COPPER TAP
142 Mercer Street
New York, NY 10012

Server Alex          Table 14
Dec 2, 2026          9:42 PM

Draft Lager                 8.00
Draft Lager                 8.00
Smash Burger               17.00
Fries                       6.00

Subtotal                   39.00
Tax                         3.46
Total                      42.46

Tip                         8.00
Amount Due                 50.46

Suggested
18%                         7.02
20%                         7.80
22%                         8.58

Thank you
`;

describe("parseReceiptText", () => {
  it("reads the Copper Tap subtotal and tip and ignores suggested percentages", () => {
    const parsed = parseReceiptText(COPPER_TAP);
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.salesSource).toBe("subtotal");
    expect(parsed.tipCents).toBe(800);
    expect(parsed.tipSource).toBe("tip");
    expect(parsed.taxCents).toBe(346);
    expect(parsed.totalCents).toBe(4246);
    expect(parsed.amountDueCents).toBe(5046);
    expect(parsed.tipIsCash).toBe(false);
    expect(parsed.ignoredSuggestions).toBe(true);
  });

  it("joins a label with the amount on the next line", () => {
    const parsed = parseReceiptText("Subtotal\n39.00\nTip\n8.00\n");
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.tipCents).toBe(800);
  });

  it("uses total minus tax when the subtotal is missing", () => {
    const parsed = parseReceiptText("Tax 3.46\nTotal 42.46\nTip 8.00\n");
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.salesSource).toBe("total_minus_tax");
    expect(parsed.tipCents).toBe(800);
  });

  it("treats a total printed before the tip as the pre-tip bill", () => {
    const parsed = parseReceiptText("Total 42.46\nTip 8.00\n");
    expect(parsed.salesCents).toBe(4246);
    expect(parsed.salesSource).toBe("total");
    expect(parsed.tipCents).toBe(800);
  });

  it("removes a tip that was included in the total", () => {
    const parsed = parseReceiptText("Tip 8.00\nTotal 50.46\n");
    expect(parsed.salesCents).toBe(4246);
    expect(parsed.salesSource).toBe("total_minus_tip");
    expect(parsed.tipCents).toBe(800);
  });

  it("does not treat suggested percentages as the charged tip", () => {
    const parsed = parseReceiptText("Subtotal 39.00\nTotal 42.46\nSuggested\n18% 7.02\n20% 7.80\n");
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.tipCents).toBeNull();
    expect(parsed.ignoredSuggestions).toBe(true);
  });

  it("marks a cash tip", () => {
    const parsed = parseReceiptText("Subtotal 39.00\nCash tip 8.00\n");
    expect(parsed.tipCents).toBe(800);
    expect(parsed.tipIsCash).toBe(true);
  });

  it("does not treat a menu item that starts with Tip as the tip", () => {
    const parsed = parseReceiptText("Tip Top Burger 14.00\nSubtotal 14.00\n");
    expect(parsed.salesCents).toBe(1400);
    expect(parsed.tipCents).toBeNull();
  });

  it("repairs common OCR substitutions", () => {
    const parsed = parseReceiptText("Subtota1  39.0O\nTax 3.46\nT0tal 42.46\nGratuity 8.00\n");
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.tipCents).toBe(800);
    expect(parsed.tipSource).toBe("tip");
  });

  it("infers the tip from amount due minus total", () => {
    const parsed = parseReceiptText("Subtotal 39.00\nTotal 42.46\nAmount Due 50.46\n");
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.tipCents).toBe(800);
    expect(parsed.tipSource).toBe("amount_due_minus_total");
  });

  it("reads a service charge as the tip", () => {
    const parsed = parseReceiptText("Subtotal 80.00\nService charge 16.00\nTotal 96.00\n");
    expect(parsed.salesCents).toBe(8000);
    expect(parsed.tipCents).toBe(1600);
    expect(parsed.tipSource).toBe("service_charge");
  });

  it("returns empty fields when the receipt has no amounts", () => {
    const parsed = parseReceiptText("Thank you\nPlease come again\n");
    expect(parsed.salesCents).toBeNull();
    expect(parsed.tipCents).toBeNull();
  });

  it("accepts a dollar sign without cents", () => {
    const parsed = parseReceiptText("Subtotal $39\nTip $8\n");
    expect(parsed.salesCents).toBe(3900);
    expect(parsed.tipCents).toBe(800);
  });
});
