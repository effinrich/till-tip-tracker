import { useEffect, useRef, type ComponentType, type RefAttributes } from "react";
import { View } from "react-native";
import { WebView, type WebViewMessageEvent, type WebViewProps } from "react-native-webview";

import { createId } from "@/data/ids";
import { registerOcrBridge } from "@/ocr/bridge";
import type { OcrRecognition } from "@/ocr/types";

const ReceiptWebView = WebView as unknown as ComponentType<WebViewProps & RefAttributes<WebView>>;

const HTML = `<!DOCTYPE html>
<html>
  <head><meta charset="utf-8" /></head>
  <body>
    <script src="https://cdn.jsdelivr.net/npm/tesseract.js@7.0.0/dist/tesseract.min.js"></script>
    <script>
      var workerPromise = null;
      function post(message) {
        window.ReactNativeWebView.postMessage(JSON.stringify(message));
      }
      function worker() {
        if (!workerPromise) workerPromise = window.Tesseract.createWorker("eng");
        return workerPromise;
      }
      window.__tillOcr = async function (id, dataUrl) {
        try {
          var engine = await worker();
          var result = await engine.recognize(dataUrl);
          post({ type: "result", id: id, text: result.data.text, confidence: result.data.confidence });
        } catch (error) {
          post({ type: "result", id: id, error: String(error) });
        }
      };
      if (!window.Tesseract) {
        post({ type: "error", message: "The OCR engine could not be loaded. Check your connection and try again." });
      } else {
        post({ type: "ready" });
      }
    </script>
  </body>
</html>`;

type Pending = {
  resolve: (value: OcrRecognition) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

type Message =
  | { type: "ready" }
  | { type: "error"; message: string }
  | { type: "result"; id: string; text?: string; confidence?: number; error?: string };

/**
 * Hidden WebView that runs Tesseract on iOS, including Expo Go, where Apple
 * Vision is not available. A development build prefers Vision and only falls
 * through to this reader.
 */
export function OcrBridge() {
  const webRef = useRef<WebView>(null);
  const ready = useRef(false);
  const failed = useRef<string | null>(null);
  const readyWaiters = useRef<(() => void)[]>([]);
  const pending = useRef(new Map<string, Pending>());

  useEffect(() => {
    registerOcrBridge({
      recognize(base64) {
        return new Promise((resolve, reject) => {
          const start = () => {
            if (failed.current) {
              reject(new Error(failed.current));
              return;
            }
            const id = createId();
            const timer = setTimeout(() => {
              pending.current.delete(id);
              reject(new Error("Reading the receipt took too long."));
            }, 60_000);
            pending.current.set(id, { resolve, reject, timer });
            webRef.current?.injectJavaScript(
              `window.__tillOcr(${JSON.stringify(id)}, ${JSON.stringify(`data:image/jpeg;base64,${base64}`)}); true;`,
            );
          };
          if (ready.current || failed.current) start();
          else readyWaiters.current.push(start);
        });
      },
    });
    return () => registerOcrBridge(null);
  }, []);

  const onMessage = (event: WebViewMessageEvent) => {
    let message: Message;
    try {
      message = JSON.parse(event.nativeEvent.data) as Message;
    } catch {
      return;
    }
    if (message.type === "ready" || message.type === "error") {
      if (message.type === "error") failed.current = message.message;
      else ready.current = true;
      const waiters = readyWaiters.current.splice(0);
      waiters.forEach((waiter) => waiter());
      return;
    }
    const job = pending.current.get(message.id);
    if (!job) return;
    clearTimeout(job.timer);
    pending.current.delete(message.id);
    if (message.error || !message.text) {
      job.reject(new Error(message.error ?? "No text was found on the receipt."));
      return;
    }
    job.resolve({ text: message.text, engine: "tesseract", confidence: message.confidence ?? null });
  };

  return (
    <View className="absolute h-px w-px opacity-0" pointerEvents="none">
      <ReceiptWebView
        ref={webRef}
        originWhitelist={["*"]}
        source={{ html: HTML }}
        onMessage={onMessage}
        javaScriptEnabled
        domStorageEnabled
        onError={() => {
          failed.current = "The receipt reader could not start.";
          const waiters = readyWaiters.current.splice(0);
          waiters.forEach((waiter) => waiter());
        }}
      />
    </View>
  );
}
