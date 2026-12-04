import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { localDateString } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { nudge } from "@/feedback";
import { DayPoolCard } from "@/components/DayPool";
import { ShiftFields, type ShiftDraft } from "@/components/ShiftFields";
import { Button, Header, IconButton, Screen } from "@/components/ui";

export default function NewShiftScreen() {
  const { run } = useDatabase();
  const now = new Date();
  const [draft, setDraft] = useState<ShiftDraft>(() => ({
    date: localDateString(now),
    startMinutes: now.getHours() * 60 + now.getMinutes(),
    endMinutes: null,
    role: "server",
    venue: "",
    notes: "",
    tipOuts: [],
  }));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      const shift = await run((repo) => repo.createShift(draft));
      await nudge();
      router.replace(`/shift/${shift.id}`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the shift.");
      setSaving(false);
    }
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="New"
        title="Shift"
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/shifts"))} />}
      />
      <ShiftFields value={draft} onChange={setDraft} />
      <View className="mt-5">
        <DayPoolCard date={draft.date} />
      </View>
      {error ? <Text className="mt-4 font-outfit text-sm text-danger">{error}</Text> : null}
      <View className="mt-6">
        <Button label={saving ? "Saving…" : "Save shift"} disabled={saving} onPress={() => void save()} />
      </View>
    </Screen>
  );
}
