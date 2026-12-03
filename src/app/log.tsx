import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { activeShift } from "@/data/calculations";
import { useDatabase } from "@/data/DatabaseProvider";
import { useShifts } from "@/data/useTill";
import { nudge } from "@/feedback";
import { describeParse, parseReceiptText } from "@/ocr/parseReceipt";
import { pickReceipt } from "@/ocr/pickImage";
import { prepareReceipt } from "@/ocr/prepareImage";
import { recognizeImage } from "@/ocr/recognize";
import { applyParse, blankTip, valuesToEntry, type TipFormValues } from "@/components/tipValues";
import { TipForm } from "@/components/TipForm";
import { Button, Header, IconButton, Screen } from "@/components/ui";

export default function LogScreen() {
  const params = useLocalSearchParams<{ shiftId?: string }>();
  const paramShift = typeof params.shiftId === "string" ? params.shiftId : null;
  const shifts = useShifts() ?? [];
  const { run } = useDatabase();
  const [values, setValues] = useState<TipFormValues>(() => blankTip(new Date(), paramShift));
  const [shiftChosen, setShiftChosen] = useState(Boolean(paramShift));
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const openId = activeShift(shifts, new Date())?.id ?? null;
  const form = !shiftChosen && openId ? { ...values, shiftId: openId } : values;

  async function attach(source: "camera" | "library") {
    setError(null);
    try {
      const uri = await pickReceipt(source);
      if (!uri) return;
      setBusy(true);
      const image = await prepareReceipt(uri);
      try {
        const recognition = await recognizeImage(image);
        const parsed = parseReceiptText(recognition.text);
        setValues((current) => applyParse(current, parsed, image.base64, recognition.text));
        setMessage(describeParse(parsed));
      } catch (ocrError) {
        setValues((current) => ({ ...current, receiptBase64: image.base64 }));
        setMessage(ocrError instanceof Error ? ocrError.message : "The photo is attached. Enter the amounts yourself.");
      }
    } catch (pickError) {
      setError(pickError instanceof Error ? pickError.message : "Could not open that photo.");
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await run((repo) => repo.createEntry(valuesToEntry(form)));
      await nudge();
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the check.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="New check"
        title="Log a tip"
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      />
      <TipForm
        values={form}
        shifts={shifts}
        onChange={(next) => {
          setShiftChosen(true);
          setValues(next);
        }}
        onAttach={(source) => void attach(source)}
        onClearReceipt={() => setValues((current) => ({ ...current, receiptBase64: null, ocrText: null }))}
        message={message}
        error={error}
        busy={busy}
      />
      <View className="mt-6">
        <Button label={saving ? "Saving…" : "Save tip"} disabled={saving || busy} onPress={() => void save()} />
      </View>
      <Text className="mt-3 text-center font-outfit text-xs text-mute">Saved on this device. Nothing is uploaded.</Text>
    </Screen>
  );
}
