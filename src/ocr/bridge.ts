import type { OcrRecognition } from "@/ocr/types";

export type OcrBridge = {
  recognize: (base64: string) => Promise<OcrRecognition>;
};

let current: OcrBridge | null = null;
const waiters: ((bridge: OcrBridge) => void)[] = [];

export function registerOcrBridge(bridge: OcrBridge | null): void {
  current = bridge;
  if (!bridge) return;
  const pending = waiters.splice(0);
  pending.forEach((resolve) => resolve(bridge));
}

export function getOcrBridge(timeoutMs = 20000): Promise<OcrBridge> {
  if (current) return Promise.resolve(current);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error("The on-device reader is still starting. Try again in a moment."));
    }, timeoutMs);
    waiters.push((bridge) => {
      clearTimeout(timer);
      resolve(bridge);
    });
  });
}
