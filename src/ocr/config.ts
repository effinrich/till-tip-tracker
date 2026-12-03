export type OcrEnginePreference = "auto" | "tesseract" | "native" | "cloud";

/**
 * OCR is selected here, never by a hardcoded key.
 *
 * EXPO_PUBLIC_OCR_ENGINE
 *   auto      Web uses Tesseract. iOS/Android try Apple Vision or ML Kit,
 *             then the bundled Tesseract fallback, then cloud if configured.
 *   tesseract Force Tesseract (in-page on web, hidden WebView on iOS).
 *   native    Force Apple Vision / ML Kit. Requires a development build.
 *   cloud     POST the image to EXPO_PUBLIC_OCR_ENDPOINT.
 *
 * Cloud request:  { "imageBase64": "...", "mimeType": "image/jpeg" }
 * Cloud response: { "text": "recognized text" }
 * Optional EXPO_PUBLIC_OCR_API_KEY is sent as `Authorization: Bearer <key>`.
 */
export function ocrPreference(): OcrEnginePreference {
  const value = process.env.EXPO_PUBLIC_OCR_ENGINE?.trim();
  if (value === "tesseract" || value === "native" || value === "cloud" || value === "auto") return value;
  return "auto";
}

export function cloudOcrConfig(): { endpoint: string; apiKey: string } | null {
  const endpoint = process.env.EXPO_PUBLIC_OCR_ENDPOINT?.trim();
  if (!endpoint) return null;
  return {
    endpoint,
    apiKey: process.env.EXPO_PUBLIC_OCR_API_KEY?.trim() ?? "",
  };
}

export function engineLabel(engine: "tesseract" | "native" | "cloud", platform: string): string {
  if (engine === "tesseract") return "Tesseract";
  if (engine === "cloud") return "Cloud OCR";
  if (platform === "ios") return "Apple Vision";
  if (platform === "android") return "ML Kit";
  return "On-device OCR";
}
