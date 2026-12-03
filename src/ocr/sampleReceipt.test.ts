/// <reference types="node" />

import { readFileSync } from "fs";
import { tmpdir } from "os";
import { resolve } from "path";

import { describe, expect, it } from "vitest";
import Tesseract from "tesseract.js";

import { parseReceiptText } from "@/ocr/parseReceipt";

describe("sample receipt image", () => {
  it("prefills sales and tip from the Copper Tap receipt", async () => {
    const image = readFileSync(resolve("assets/samples/copper-tap-receipt.png"));
    const worker = await Tesseract.createWorker("eng", 1, { cachePath: tmpdir() });
    try {
      const result = await worker.recognize(image);
      const parsed = parseReceiptText(result.data.text);
      expect(parsed.salesCents, result.data.text).toBe(3900);
      expect(parsed.tipCents, result.data.text).toBe(800);
    } finally {
      await worker.terminate();
    }
  });
});
