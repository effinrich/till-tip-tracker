import { cloudOcrConfig } from "@/ocr/config";
import type { OcrImage, OcrRecognition } from "@/ocr/types";

export async function recognizeWithCloud(image: OcrImage): Promise<OcrRecognition> {
  const config = cloudOcrConfig();
  if (!config) {
    throw new Error("Cloud OCR is not configured. Set EXPO_PUBLIC_OCR_ENDPOINT.");
  }
  const response = await fetch(config.endpoint, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(config.apiKey ? { Authorization: `Bearer ${config.apiKey}` } : {}),
    },
    body: JSON.stringify({ imageBase64: image.base64, mimeType: "image/jpeg" }),
  });
  if (!response.ok) {
    throw new Error(`Cloud OCR responded with ${response.status}.`);
  }
  const body: unknown = await response.json();
  if (!body || typeof body !== "object" || !("text" in body) || typeof body.text !== "string") {
    throw new Error("Cloud OCR did not return text.");
  }
  return { text: body.text, engine: "cloud", confidence: null };
}
