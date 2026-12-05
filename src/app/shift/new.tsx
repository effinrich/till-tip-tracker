import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { CategoryEditor, TipOutLinesEditor } from "@/components/TipOutEditor";
import { ShiftFields, type ShiftDraft } from "@/components/ShiftFields";
import { Button, Header, IconButton, Screen } from "@/components/ui";
import { localDateString } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { effectiveRules, linesFromRules } from "@/data/tipOuts";
import { usePreferences, useTipOutRules } from "@/data/useTill";
import { nudge } from "@/feedback";
import type { CategorySaleInput, TipOutInput } from "@/data/types";

export default function NewShiftScreen() {
  const { run } = useDatabase();
  const savedRules = useTipOutRules();
  const preferences = usePreferences();
  const now = new Date();
  const [draft, setDraft] = useState<ShiftDraft>(() => ({
    date: localDateString(now),
    startMinutes: now.getHours() * 60 + now.getMinutes(),
    endMinutes: null,
    role: "server",
    venue: "",
    notes: "",
  }));
  const [categories, setCategories] = useState<CategorySaleInput[]>([]);
  const [tipOutEdits, setTipOutEdits] = useState<TipOutInput[] | null>(null);
  const tipOuts =
    tipOutEdits ?? (savedRules && preferences ? linesFromRules(effectiveRules(savedRules, preferences.rulesConfigured)) : null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!tipOuts) return;
    setSaving(true);
    setError(null);
    try {
      const shift = await run((repo) =>
        repo.createShift({
          ...draft,
          categorySales: categories.filter((sale) => sale.category.trim()),
          tipOuts: tipOuts ?? [],
        }),
      );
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
      <View className="mt-6 gap-5">
        <Text className="font-outfit text-base leading-6 text-mute">
          Tip-out rules are filled in. Type the sales for each one, or add category sales and Till will do the math.
        </Text>
        <CategoryEditor sales={categories} onChange={setCategories} />
        {tipOuts ? <TipOutLinesEditor lines={tipOuts} sales={categories} onChange={setTipOutEdits} /> : null}
      </View>
      {error ? <Text className="mt-4 font-outfit text-sm text-danger">{error}</Text> : null}
      <View className="mt-6">
        <Button label={tipOuts == null ? "Loading tip-out…" : saving ? "Saving…" : "Save shift"} disabled={saving || tipOuts == null} onPress={() => void save()} />
      </View>
    </Screen>
  );
}
