import { router, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { summarizeShift } from "@/data/calculations";
import { minutesSince } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { useDays, useEntries, useShift } from "@/data/useTill";
import { nudge } from "@/feedback";
import { DayPoolCard, isPooledDate } from "@/components/DayPool";
import { CloseoutFigures, EntryRow } from "@/components/figures";
import { ShiftFields, type ShiftDraft } from "@/components/ShiftFields";
import { Button, Card, Header, IconButton, Screen } from "@/components/ui";

export default function ShiftDetailScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;
  const shift = useShift(id);
  const entries = useEntries() ?? [];
  const days = useDays();
  const { run } = useDatabase();
  const [override, setOverride] = useState<ShiftDraft | null>(null);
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
          tipOuts: shift.tipOuts,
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
  const summary = summarizeShift(entries, currentShift, now);
  const mine = entries.filter((entry) => entry.shiftId === currentShift.id);

  async function save(next: ShiftDraft = currentDraft) {
    setError(null);
    try {
      await run((repo) => repo.updateShift(shiftId, next));
      await nudge();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not update the shift.");
    }
  }

  async function clockOut() {
    const endMinutes = Math.max(currentShift.startMinutes + 1, minutesSince(currentShift.date, new Date()));
    const next: ShiftDraft = { ...currentDraft, endMinutes };
    setOverride(next);
    await save(next);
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
        {currentShift.endMinutes == null ? (
          <View className="mt-4">
            <Button label="Clock out" icon="stopwatch-outline" onPress={() => void clockOut()} />
          </View>
        ) : null}
      </Card>
      <View className="mt-4">
        <DayPoolCard date={currentShift.date} />
        {isPooledDate(days, currentShift.date) ? (
          <Text className="mt-3 font-outfit text-sm leading-5 text-mute">This shift still shows its own checks. The day total uses your pooled share.</Text>
        ) : null}
      </View>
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
      <View className="mt-8">
        <Text className="mb-4 font-fraunces text-2xl text-ink">Edit</Text>
        <ShiftFields value={currentDraft} onChange={setOverride} />
        {error ? <Text className="mt-3 font-outfit text-sm text-danger">{error}</Text> : null}
        <View className="mt-4 gap-3">
          <Button label="Save changes" onPress={() => void save()} />
          <Button label={confirmDelete ? "Delete this shift" : "Delete shift"} variant="danger" onPress={() => void remove()} />
        </View>
      </View>
    </Screen>
  );
}
