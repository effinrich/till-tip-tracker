import Tesseract from "tesseract.js";

import { recognizeWithCloud } from "@/ocr/cloud";
import { cloudOcrConfig, ocrPreference } from "@/ocr/config";
import type { OcrImage, OcrRecognition } from "@/ocr/types";

let workerPromise: Promise<Tesseract.Worker> | null = null;

function getWorker(): Promise<Tesseract.Worker> {
  if (!workerPromise) {
    workerPromise = Tesseract.createWorker("eng");
  }
  return workerPromise;
}

export async function recognizeImage(image: OcrImage): Promise<OcrRecognition> {
  const preference = ocrPreference();
  if (preference === "native") {
    throw new Error("Apple Vision and ML Kit run in the iOS and Android apps. This browser reads receipts with Tesseract.");
  }
  if (preference === "cloud") return recognizeWithCloud(image);

  try {
    const worker = await getWorker();
    const result = await worker.recognize(`data:image/jpeg;base64,${image.base64}`);
    return {
      text: result.data.text,
      engine: "tesseract",
      confidence: result.data.confidence,
    };
  } catch (error) {
    workerPromise = null;
    if (preference === "auto" && cloudOcrConfig()) return recognizeWithCloud(image);
    throw error instanceof Error ? error : new Error("Could not read the receipt.");
  }
}
