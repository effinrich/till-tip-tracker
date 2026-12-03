import { Platform } from "react-native";

import { getOcrBridge } from "@/ocr/bridge";
import { recognizeWithCloud } from "@/ocr/cloud";
import { cloudOcrConfig, ocrPreference } from "@/ocr/config";
import type { OcrImage, OcrRecognition } from "@/ocr/types";

async function recognizeNative(uri: string): Promise<OcrRecognition> {
  const extractor = await import("expo-text-extractor");
  if (!extractor.isSupported) {
    throw new Error("On-device text recognition is not supported on this device.");
  }
  const lines = await extractor.extractTextFromImage(uri);
  const text = lines.map((line) => line.trim()).filter(Boolean).join("\n");
  if (!text) throw new Error("No text was found on the receipt.");
  return { text, engine: "native", confidence: null };
}

export async function recognizeImage(image: OcrImage): Promise<OcrRecognition> {
  const preference = ocrPreference();
  if (preference === "cloud") return recognizeWithCloud(image);

  const errors: string[] = [];
  if (preference === "auto" || preference === "native") {
    try {
      return await recognizeNative(image.uri);
    } catch (error) {
      const message = error instanceof Error ? error.message : "On-device OCR failed.";
      if (preference === "native") throw new Error(message);
      errors.push(message);
    }
  }

  if ((preference === "auto" || preference === "tesseract") && Platform.OS !== "web") {
    try {
      const bridge = await getOcrBridge();
      return await bridge.recognize(image.base64);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Tesseract failed.";
      if (preference === "tesseract") throw new Error(message);
      errors.push(message);
    }
  }

  if (preference === "auto" && cloudOcrConfig()) {
    try {
      return await recognizeWithCloud(image);
    } catch (error) {
      errors.push(error instanceof Error ? error.message : "Cloud OCR failed.");
    }
  }

  throw new Error(errors[0] ?? "Receipt reading is unavailable. Enter the amounts yourself.");
}
