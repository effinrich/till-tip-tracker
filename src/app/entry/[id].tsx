import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { useDatabase } from "@/data/DatabaseProvider";
import { useEntry, useShifts } from "@/data/useTill";
import { nudge } from "@/feedback";
import { describeParse, parseReceiptText } from "@/ocr/parseReceipt";
import { pickReceipt } from "@/ocr/pickImage";
import { prepareReceipt } from "@/ocr/prepareImage";
import { recognizeImage } from "@/ocr/recognize";
import { applyParse, entryToValues, valuesToEntry, type TipFormValues } from "@/components/tipValues";
import { TipForm } from "@/components/TipForm";
import { Button, Header, IconButton, Screen } from "@/components/ui";

export default function EntryDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const entry = useEntry(id);
  const shifts = useShifts() ?? [];
  const { run } = useDatabase();
  const [override, setOverride] = useState<TipFormValues | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const values = override ?? (entry ? entryToValues(entry) : null);

  if (entry === undefined || (entry && !values)) {
    return (
      <Screen bottomInset>
        <Text className="font-outfit text-base text-mute">Opening the check…</Text>
      </Screen>
    );
  }

  if (!entry || !values || !id) {
    return (
      <Screen bottomInset>
        <Header title="Missing check" />
        <Button label="Back" variant="secondary" onPress={() => router.replace("/")} />
      </Screen>
    );
  }

  const loaded = entry;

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
        setOverride((current) => applyParse(current ?? entryToValues(loaded), parsed, image.base64, recognition.text));
        setMessage(describeParse(parsed));
      } catch (ocrError) {
        setOverride((current) => ({ ...(current ?? entryToValues(loaded)), receiptBase64: image.base64 }));
        setMessage(ocrError instanceof Error ? ocrError.message : "The photo is attached.");
      }
    } catch (pickError) {
      setError(pickError instanceof Error ? pickError.message : "Could not open that photo.");
    } finally {
      setBusy(false);
    }
  }

  const form = values;
  const entryId = id;

  async function save() {
    setError(null);
    try {
      await run((repo) => repo.updateEntry(entryId, valuesToEntry(form)));
      await nudge();
      if (router.canGoBack()) router.back();
      else router.replace("/");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update the check.");
    }
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await run((repo) => repo.deleteEntry(entryId));
    if (router.canGoBack()) router.back();
    else router.replace("/");
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="Check"
        title="Edit"
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      />
      <TipForm
        values={values}
        shifts={shifts}
        onChange={setOverride}
        onAttach={(source) => void attach(source)}
        onClearReceipt={() => setOverride({ ...form, receiptBase64: null, ocrText: null })}
        message={message}
        error={error}
        busy={busy}
      />
      <View className="mt-6 gap-3">
        <Button label="Save changes" disabled={busy} onPress={() => void save()} />
        <Button label={confirmDelete ? "Delete this check" : "Delete check"} variant="danger" onPress={() => void remove()} />
      </View>
    </Screen>
  );
}
