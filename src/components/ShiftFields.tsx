import { Pressable, Text, View } from "react-native";

import { ROLES, type Role } from "@/data/types";
import { ChoiceChips, DateStepper, TimeStepper } from "@/components/Pickers";
import { Field, cx } from "@/components/ui";

export type ShiftDraft = {
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
};

const STARTS = [
  { id: "11", label: "11 AM", minutes: 11 * 60 },
  { id: "16", label: "4 PM", minutes: 16 * 60 },
  { id: "17", label: "5 PM", minutes: 17 * 60 },
  { id: "18", label: "6 PM", minutes: 18 * 60 },
];

export function ShiftFields({ value, onChange }: { value: ShiftDraft; onChange: (value: ShiftDraft) => void }) {
  const open = value.endMinutes == null;
  return (
    <View className="gap-5">
      <DateStepper label="Date" value={value.date} onChange={(date) => onChange({ ...value, date })} />
      <TimeStepper label="Start" minutes={value.startMinutes} onChange={(startMinutes) => onChange({ ...value, startMinutes })} />
      <View className="flex-row flex-wrap gap-2">
        {STARTS.map((preset) => (
          <Pressable key={preset.id} onPress={() => onChange({ ...value, startMinutes: preset.minutes })} className="rounded-full border border-line bg-card px-3 py-2">
            <Text className="font-outfit-medium text-sm text-ink">{preset.label}</Text>
          </Pressable>
        ))}
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() =>
          onChange({
            ...value,
            endMinutes: open ? Math.min(value.startMinutes + 6 * 60, 36 * 60) : null,
          })
        }
        className={cx("rounded-2xl border px-4 py-3", open ? "border-ink bg-ink" : "border-line bg-card")}
      >
        <Text className={cx("font-outfit-medium text-base", open ? "text-card" : "text-ink")}>
          {open ? "Still on the floor" : "Clocked out"}
        </Text>
      </Pressable>
      {open ? null : (
        <View className="gap-3">
          <TimeStepper
            label="End"
            minutes={value.endMinutes ?? value.startMinutes}
            max={36 * 60}
            onChange={(endMinutes) => onChange({ ...value, endMinutes })}
          />
          <View className="flex-row flex-wrap gap-2">
            {[4, 6, 8].map((hours) => (
              <Pressable
                key={hours}
                onPress={() => onChange({ ...value, endMinutes: Math.min(value.startMinutes + hours * 60, 36 * 60) })}
                className="rounded-full border border-line bg-card px-3 py-2"
              >
                <Text className="font-outfit-medium text-sm text-ink">+{hours}h</Text>
              </Pressable>
            ))}
          </View>
        </View>
      )}
      <View>
        <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">Role</Text>
        <ChoiceChips options={[...ROLES]} value={value.role} onChange={(role) => onChange({ ...value, role })} />
      </View>
      <Field label="Venue" value={value.venue} onChangeText={(venue) => onChange({ ...value, venue })} placeholder="The Copper Tap" />
      <Field label="Notes" value={value.notes} onChangeText={(notes) => onChange({ ...value, notes })} placeholder="Optional" />
    </View>
  );
}
