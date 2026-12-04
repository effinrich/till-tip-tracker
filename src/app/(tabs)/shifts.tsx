import { router } from "expo-router";
import { Text, View } from "react-native";

import { compareShifts, summarizeShift } from "@/data/calculations";
import { formatRangeLabel, startOfWeek, endOfWeek } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { useDays, useEntries, useShifts } from "@/data/useTill";
import { isPooledDate } from "@/components/DayPool";
import { ShiftCard } from "@/components/figures";
import { Button, EmptyState, Header, Screen } from "@/components/ui";

export default function ShiftsScreen() {
  const shifts = useShifts();
  const entries = useEntries();
  const days = useDays();
  const { weekStartsOn } = useDatabase();
  const now = new Date();
  const ordered = [...(shifts ?? [])].sort(compareShifts);
  const groups: { key: string; label: string; ids: string[] }[] = [];
  for (const shift of ordered) {
    const key = startOfWeek(shift.date, weekStartsOn);
    const existing = groups.find((group) => group.key === key);
    if (existing) existing.ids.push(shift.id);
    else groups.push({ key, label: formatRangeLabel(key, endOfWeek(shift.date, weekStartsOn)), ids: [shift.id] });
  }

  return (
    <Screen>
      <Header eyebrow="Hours" title="Shifts" />
      <Button label="New shift" icon="add" onPress={() => router.push("/shift/new")} />
      {shifts && shifts.length === 0 ? (
        <View className="mt-4">
          <EmptyState title="No shifts yet." body="A shift keeps the hours, so the tip-out can show what you made per hour.">
            <Button label="Start a shift" onPress={() => router.push("/shift/new")} />
          </EmptyState>
        </View>
      ) : (
        <View className="mt-5 gap-5">
          {groups.map((group) => (
            <View key={group.key} className="gap-3">
              <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">{group.label}</Text>
              {group.ids.map((id) => {
                const shift = ordered.find((item) => item.id === id);
                if (!shift || !entries) return null;
                return (
                  <ShiftCard
                    key={id}
                    shift={shift}
                    pooled={isPooledDate(days, shift.date)}
                    summary={summarizeShift(entries, shift, now)}
                    onPress={() => router.push(`/shift/${shift.id}`)}
                  />
                );
              })}
            </View>
          ))}
        </View>
      )}
    </Screen>
  );
}
