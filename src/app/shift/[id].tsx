import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { DayPoolCard } from "@/components/DayPoolCard";
import { CloseoutFigures, EntryRow } from "@/components/figures";
import { MoneyField } from "@/components/Money";
import { ShiftFields, type ShiftDraft } from "@/components/ShiftFields";
import { CategoryEditor, TipOutLinesEditor } from "@/components/TipOutEditor";
import { Button, Card, Header, IconButton, Screen } from "@/components/ui";
import { summarizeShift } from "@/data/calculations";
import { minutesSince } from "@/data/dates";
import { formatMoney } from "@/data/money";
import { useDatabase } from "@/data/DatabaseProvider";
import { normalizeCategorySales, normalizeTipOuts } from "@/data/tipOuts";
import { useDayPools, useEntries, useShift } from "@/data/useTill";
import { nudge } from "@/feedback";
import type { CategorySaleInput, Shift, TipOutInput } from "@/data/types";

type Editor = ShiftDraft & {
  netSalesCents: number | null;
  grossSalesCents: number | null;
  categorySales: CategorySaleInput[];
  tipOuts: TipOutInput[];
};

export default function ShiftDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const shift = useShift(id);
  const entries = useEntries() ?? [];
  const pools = useDayPools();
  const { run } = useDatabase();
  const [override, setOverride] = useState<Editor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const now = new Date();
  const draft =
    override ??
    (shift
      ? {
          date: shift.date,
          startMinutes: shift.startMinutes,
          endMinutes: shift.endMinutes,
          role: shift.role,
          venue: shift.venue,
          notes: shift.notes,
          netSalesCents: shift.netSalesCents ?? null,
          grossSalesCents: shift.grossSalesCents ?? null,
          categorySales: (shift.categorySales ?? []).map((sale) => ({ ...sale })),
          tipOuts: (shift.tipOuts ?? []).map((line) => ({ ...line, categories: [...line.categories] })),
        }
      : null);

  if (shift === undefined || (shift && !draft)) {
    return (
      <Screen bottomInset>
        <Text className="font-outfit text-base text-mute">Opening the shift…</Text>
      </Screen>
    );
  }

  if (!shift || !draft || !id) {
    return (
      <Screen bottomInset>
        <Header title="Missing shift" />
        <Button label="Back to shifts" variant="secondary" onPress={() => router.replace("/shifts")} />
      </Screen>
    );
  }

  const currentShift = shift;
  const currentDraft = draft;
  const shiftId = id;
  const previewSales = normalizeCategorySales(currentDraft.categorySales.filter((sale) => sale.category.trim()));
  const previewShift: Shift = {
    ...currentShift,
    date: currentDraft.date,
    startMinutes: currentDraft.startMinutes,
    endMinutes: currentDraft.endMinutes,
    role: currentDraft.role,
    venue: currentDraft.venue,
    notes: currentDraft.notes,
    netSalesCents: currentDraft.netSalesCents,
    grossSalesCents: currentDraft.grossSalesCents,
    categorySales: previewSales,
    tipOuts: normalizeTipOuts(currentDraft.tipOuts, previewSales),
  };
  const summary = summarizeShift(entries, previewShift, now);
  const mine = entries.filter((entry) => entry.shiftId === currentShift.id);
  const pool = pools?.find((item) => item.date === currentShift.date) ?? null;

  function edit(next: Editor) {
    setOverride(next);
  }

  async function save(next: Editor = currentDraft) {
    setError(null);
    try {
      await run((repo) =>
        repo.updateShift(shiftId, {
          ...next,
          netSalesCents: next.netSalesCents && next.netSalesCents > 0 ? next.netSalesCents : null,
          grossSalesCents: next.grossSalesCents && next.grossSalesCents > 0 ? next.grossSalesCents : null,
          categorySales: next.categorySales.filter((sale) => sale.category.trim()),
        }),
      );
      setOverride(null);
      await nudge();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update the shift.");
    }
  }

  async function clockOut() {
    const endMinutes = Math.max(currentShift.startMinutes + 1, minutesSince(currentShift.date, new Date()));
    const next: Editor = { ...currentDraft, endMinutes };
    setOverride(next);
    await save(next);
  }

  async function savePool(pooled: boolean, shareCents: number) {
    await run((repo) => repo.saveDayPool({ date: currentShift.date, pooled, shareCents }));
  }

  async function remove() {
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    await run((repo) => repo.deleteShift(shiftId));
    router.replace("/shifts");
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="Shift"
        title={currentShift.venue || "Untitled"}
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/shifts"))} />}
      />
      <Card>
        <CloseoutFigures summary={summary} label="Net tips" />
        {previewShift.grossSalesCents ? (
          <Text className="mt-3 font-outfit text-sm text-mute">Gross sales {formatMoney(previewShift.grossSalesCents)}</Text>
        ) : null}
        {currentShift.endMinutes == null ? (
          <View className="mt-4">
            <Button label="Clock out" icon="stopwatch-outline" onPress={() => void clockOut()} />
          </View>
        ) : null}
      </Card>
      {pools ? (
        <View className="mt-4">
          <DayPoolCard pooled={pool?.pooled ?? false} shareCents={pool?.shareCents ?? 0} onChange={(pooled, shareCents) => void savePool(pooled, shareCents)} />
        </View>
      ) : null}
      <View className="mt-6">
        <Text className="mb-1 font-outfit-medium text-xs uppercase tracking-widest text-mute">Checks</Text>
        {mine.length === 0 ? <Text className="py-3 font-outfit text-base text-mute">No checks on this shift yet.</Text> : null}
        {mine.map((entry) => (
          <EntryRow key={entry.id} entry={entry} onPress={() => router.push(`/entry/${entry.id}`)} />
        ))}
        <View className="mt-3">
          <Button label="Add a tip" icon="add" variant="secondary" onPress={() => router.push(`/log?shiftId=${currentShift.id}`)} />
        </View>
      </View>
      <View className="mt-8 gap-5">
        <Text className="font-fraunces text-2xl text-ink">Edit</Text>
        <ShiftFields
          value={currentDraft}
          onChange={(value) => edit({ ...currentDraft, ...value })}
        />
        <View className="flex-row gap-3">
          <MoneyField
            label="Net sales"
            cents={currentDraft.netSalesCents ?? 0}
            onChangeCents={(cents) => edit({ ...currentDraft, netSalesCents: cents > 0 ? cents : null })}
          />
          <MoneyField
            label="Gross sales"
            cents={currentDraft.grossSalesCents ?? 0}
            onChangeCents={(cents) => edit({ ...currentDraft, grossSalesCents: cents > 0 ? cents : null })}
          />
        </View>
        <CategoryEditor sales={currentDraft.categorySales} onChange={(categorySales) => edit({ ...currentDraft, categorySales })} />
        <TipOutLinesEditor lines={currentDraft.tipOuts} sales={currentDraft.categorySales} onChange={(tipOuts) => edit({ ...currentDraft, tipOuts })} />
        {error ? <Text className="font-outfit text-sm text-danger">{error}</Text> : null}
        <View className="gap-3">
          <Button label="Save changes" onPress={() => void save()} />
          <Button label={confirmDelete ? "Delete this shift" : "Delete shift"} variant="danger" onPress={() => void remove()} />
        </View>
      </View>
    </Screen>
  );
}
