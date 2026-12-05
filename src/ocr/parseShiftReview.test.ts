import { describe, expect, it } from "vitest";

import { parseShiftReview } from "@/ocr/parseShiftReview";

const SCREEN_REVIEW = `
Sun 11/29/2026, 9:44 AM - 1:26 PM
Employee account: cash in hand $0.00, cash in drawer $0.00, cash bank $0.00, total gratuity and fees $0.00, non-cash tips (22.8%) $85.40, owed to Brooke $85.40
Tips and fees earned: total gratuity and fees $0.00, non-cash tips (22.8%) $85.40, cash tips (declared) blank, total tips and fees $85.40
Tip sharing: 'Host Tip Out - 2% of Appetizers, Entree, Sandwiches' $6.30; 'Bar Tip Out - 3% of Liquor' $1.02; total $7.32
You are owed $85.40 ($85.40 non-cash tips - $0.00 cash sales)
`;

const PRINTED_REVIEW = `
Shift Review Summary
Brooke Green
MOSAIC Restaurant - Richmond
Thu, 11/12/2026
4:09 PM - 9:33 PM
*** EMPLOYEE ACCOUNT ***
Cash in hand (collected cash sales) Paid ..... $52.80
Cash in drawer ..... $0.00
Cash bank ..... $52.80
Total gratuity and fees ..... $0.00
Non-cash tips (18.1%) ..... $197.9O
Owed to Brooke Collected ..... $145.10
*** TIPS & FEES EARNED ***
Total gratuity and fees ..... $0.00
Non-cash tips (18.1%) ..... $197.90
Cash tips (declared) (0%) -
T0tal tips & fees ..... $197.90
*** TIP SHARING ***
Host Tip Out - 2% of Appetizers, Entree, Salads, Sandwiches ..... $14.72
Bar Tip Out - 3% of Beer, Liquor, Wine ..... $9.57
Total ..... $24.29
*** SALES & TAXES SUMMARY ***
Category Quantity / Net sales
Appetizers (9) ..... $109.00
Beer (2) ..... $16.00
Desserts (5) ..... $62.00
Entree (15) ..... $410.00
Liquor (7) ..... $94.00
N/A Beverage (6) ..... $24.00
Salads (4) ..... $89.00
Sandwiches (6) ..... $128.00
Wine (12) ..... $209.00
T0tal net sales ..... $1,141.00
Tax ..... $114.10
Gr0ss sales ..... $1,255.10
Total gratuity and fees ..... $0.00
Non-cash tips ..... $197.90
Total amount ..... $1,453.00
*** TOTAL CASH PAYMENTS ***
Amount (1) ..... $52.80
Tips (0%) ..... $0.00
Gratuity ..... $0.00
Total cash ..... $52.80
*** TOTAL CREDIT PAYMENTS ***
Amount (19) ..... $1,202.30
Tips (18.1%) ..... $197.90
Gratuity ..... $0.00
Total credit ..... $1,400.20
`;

describe("parseShiftReview", () => {
  it("reads the on-screen Toast shift review", () => {
    const parsed = parseShiftReview(SCREEN_REVIEW);
    expect(parsed?.date).toBe("2026-11-29");
    expect(parsed?.startMinutes).toBe(9 * 60 + 44);
    expect(parsed?.endMinutes).toBe(13 * 60 + 26);
    expect(parsed?.cardTipCents).toBe(8540);
    expect(parsed?.cashTipCents).toBeNull();
    expect(parsed?.totalTipCents).toBe(8540);
    expect(parsed?.cashCollectedCents).toBe(0);
    expect(parsed?.owedCents).toBe(8540);
    expect(parsed?.netSalesCents).toBeNull();
    expect(parsed?.tipOuts).toEqual([
      {
        role: "host",
        label: "Host",
        percentBps: 200,
        categories: ["Appetizers", "Entree", "Sandwiches"],
        amountCents: 630,
        basisCents: 31500,
      },
      {
        role: "bartender",
        label: "Bar",
        percentBps: 300,
        categories: ["Liquor"],
        amountCents: 102,
        basisCents: 3400,
      },
    ]);
    expect(parsed?.tipOutTotalCents).toBe(732);
  });

  it("reads a printed Shift Review Summary, including noisy OCR", () => {
    const parsed = parseShiftReview(PRINTED_REVIEW);
    expect(parsed?.date).toBe("2026-11-12");
    expect(parsed?.startMinutes).toBe(16 * 60 + 9);
    expect(parsed?.endMinutes).toBe(21 * 60 + 33);
    expect(parsed?.employeeName).toBe("Brooke Green");
    expect(parsed?.venue).toBe("MOSAIC Restaurant - Richmond");
    expect(parsed?.cardTipCents).toBe(19790);
    expect(parsed?.cashTipCents).toBe(0);
    expect(parsed?.totalTipCents).toBe(19790);
    expect(parsed?.netSalesCents).toBe(114100);
    expect(parsed?.grossSalesCents).toBe(125510);
    expect(parsed?.cashCollectedCents).toBe(5280);
    expect(parsed?.owedCents).toBe(14510);
    expect(parsed?.categories).toEqual([
      { category: "Appetizers", quantity: 9, salesCents: 10900 },
      { category: "Beer", quantity: 2, salesCents: 1600 },
      { category: "Desserts", quantity: 5, salesCents: 6200 },
      { category: "Entree", quantity: 15, salesCents: 41000 },
      { category: "Liquor", quantity: 7, salesCents: 9400 },
      { category: "N/A Beverage", quantity: 6, salesCents: 2400 },
      { category: "Salads", quantity: 4, salesCents: 8900 },
      { category: "Sandwiches", quantity: 6, salesCents: 12800 },
      { category: "Wine", quantity: 12, salesCents: 20900 },
    ]);
    expect(parsed?.tipOuts.map((line) => ({ role: line.role, percentBps: line.percentBps, categories: line.categories, amountCents: line.amountCents }))).toEqual([
      { role: "host", percentBps: 200, categories: ["Appetizers", "Entree", "Salads", "Sandwiches"], amountCents: 1472 },
      { role: "bartender", percentBps: 300, categories: ["Beer", "Liquor", "Wine"], amountCents: 957 },
    ]);
    expect(parsed?.tipOutTotalCents).toBe(2429);
  });

  it("leaves a guest check to the receipt parser", () => {
    expect(parseShiftReview("Subtotal 39.00\nTip 8.00\nTotal 47.00\n")).toBeNull();
  });
});
