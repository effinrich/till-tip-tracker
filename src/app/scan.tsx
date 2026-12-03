import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Platform, Text, View } from "react-native";

import { activeShift } from "@/data/calculations";
import { useDatabase } from "@/data/DatabaseProvider";
import { useShifts } from "@/data/useTill";
import { nudge } from "@/feedback";
import { engineLabel } from "@/ocr/config";
import { describeParse, parseReceiptText } from "@/ocr/parseReceipt";
import { pickReceipt } from "@/ocr/pickImage";
import { prepareReceipt } from "@/ocr/prepareImage";
import { recognizeImage } from "@/ocr/recognize";
import { sampleReceiptUri } from "@/ocr/sample";
import { applyParse, blankTip, valuesToEntry, type TipFormValues } from "@/components/tipValues";
import { TipForm } from "@/components/TipForm";
import { Button, Header, IconButton, Screen } from "@/components/ui";

type Phase = "choose" | "reading" | "review";

export default function ScanScreen() {
  const params = useLocalSearchParams<{ sample?: string }>();
  const sample = params.sample === "1";
  const shifts = useShifts() ?? [];
  const { run } = useDatabase();
  const [phase, setPhase] = useState<Phase>(sample || Platform.OS !== "web" ? "reading" : "choose");
  const [preview, setPreview] = useState<string | null>(null);
  const [values, setValues] = useState<TipFormValues>(() => blankTip());
  const [shiftChosen, setShiftChosen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const started = useRef(false);
  const openId = activeShift(shifts, new Date())?.id ?? null;
  const form = !shiftChosen && openId ? { ...values, shiftId: openId } : values;

  const read = useCallback(async (source: "camera" | "library" | "sample") => {
    setError(null);
    setPhase("reading");
    try {
      const uri = source === "sample" ? await sampleReceiptUri() : await pickReceipt(source);
      if (!uri) {
        setPhase("choose");
        return;
      }
      setPreview(uri);
      const image = await prepareReceipt(uri);
      setPreview(`data:image/jpeg;base64,${image.base64}`);
      try {
        const recognition = await recognizeImage(image);
        const parsed = parseReceiptText(recognition.text);
        setValues((current) => applyParse(current, parsed, image.base64, recognition.text));
        setMessage(`${describeParse(parsed)} Read with ${engineLabel(recognition.engine, Platform.OS)}.`);
      } catch (ocrError) {
        setValues((current) => ({ ...current, receiptBase64: image.base64 }));
        setMessage(ocrError instanceof Error ? `${ocrError.message} The photo is saved with the check.` : "Enter the amounts yourself. The photo is saved with the check.");
      }
      setPhase("review");
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Could not open the camera.");
      setPhase("choose");
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const source = sample ? "sample" : Platform.OS === "web" ? null : "camera";
    if (!source) return;
    const timer = setTimeout(() => {
      void read(source);
    }, 0);
    return () => clearTimeout(timer);
  }, [read, sample]);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await run((repo) => repo.createEntry(valuesToEntry(form)));
      await nudge();
      router.replace("/");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the check.");
      setSaving(false);
    }
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="Scan"
        title={phase === "review" ? "Confirm tip" : "Receipt"}
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      />
      {phase === "reading" ? (
        <View className="gap-4">
          {preview ? <Image source={{ uri: preview }} resizeMode="contain" className="h-72 w-full rounded-3xl bg-card" /> : null}
          <Text className="font-fraunces text-3xl text-ink">Reading the receipt…</Text>
          <Text className="font-outfit text-base leading-6 text-mute">
            The first read downloads the English model. The photo stays on this device.
          </Text>
        </View>
      ) : null}
      {phase === "choose" ? (
        <View className="gap-3">
          <Text className="mb-2 font-outfit text-base leading-6 text-mute">
            Point the camera at the bill. Till fills in the sales and the tip, and you confirm before anything is saved.
          </Text>
          {error ? <Text className="font-outfit text-sm text-danger">{error}</Text> : null}
          <Button label="Take photo" icon="camera-outline" onPress={() => void read("camera")} />
          <Button label="Photo library" icon="images-outline" variant="secondary" onPress={() => void read("library")} />
          <Button label="Try the sample receipt" variant="ghost" onPress={() => void read("sample")} />
        </View>
      ) : null}
      {phase === "review" ? (
        <View>
          <TipForm
            values={form}
            shifts={shifts}
            onChange={(next) => {
              setShiftChosen(true);
              setValues(next);
            }}
            onAttach={(source) => void read(source)}
            onClearReceipt={() => setValues((current) => ({ ...current, receiptBase64: null, ocrText: null }))}
            message={message}
            error={error}
            busy={false}
          />
          <View className="mt-6">
            <Button label={saving ? "Saving…" : "Save tip"} disabled={saving} onPress={() => void save()} />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}
