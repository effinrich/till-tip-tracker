import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { ROLES, TIP_OUT_ROLES, type Role, type TipOut, type TipOutRole } from "@/data/types";
import { MoneyField } from "@/components/Money";
import { ChoiceChips, DateStepper, TimeStepper } from "@/components/Pickers";
import { Field, cx } from "@/components/ui";

const PRIMARY_TIP_OUTS: TipOutRole[] = ["bartender", "host"];

export type ShiftDraft = {
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  role: Role;
  venue: string;
  notes: string;
  tipOuts: TipOut[];
};

const STARTS = [
  { id: "11", label: "11 AM", minutes: 11 * 60 },
  { id: "16", label: "4 PM", minutes: 16 * 60 },
  { id: "17", label: "5 PM", minutes: 17 * 60 },
  { id: "18", label: "6 PM", minutes: 18 * 60 },
];

export function ShiftFields({ value, onChange }: { value: ShiftDraft; onChange: (value: ShiftDraft) => void }) {
  const open = value.endMinutes == null;
  const [opened, setOpened] = useState<TipOutRole[]>([]);
  const shown = TIP_OUT_ROLES.filter(
    (role) => PRIMARY_TIP_OUTS.includes(role.id) || opened.includes(role.id) || value.tipOuts.some((item) => item.role === role.id),
  );
  const hidden = TIP_OUT_ROLES.filter((role) => !shown.some((item) => item.id === role.id));

  function setTipOut(role: TipOutRole, amountCents: number) {
    if (!PRIMARY_TIP_OUTS.includes(role)) {
      setOpened((current) => (current.includes(role) ? current : [...current, role]));
    }
    const others = value.tipOuts.filter((item) => item.role !== role);
    onChange({
      ...value,
      tipOuts: amountCents > 0 ? [...others, { role, amountCents }] : others,
    });
  }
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
      <View>
        <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">Tip-out</Text>
        <Text className="mb-3 mt-1 font-outfit text-sm leading-5 text-mute">What you gave from this shift. It comes out of the shift and the day.</Text>
        <View className="gap-3">
          {shown.map((role) => (
            <MoneyField
              key={role.id}
              label={role.label}
              cents={value.tipOuts.find((item) => item.role === role.id)?.amountCents ?? 0}
              onChangeCents={(amountCents) => setTipOut(role.id, amountCents)}
            />
          ))}
        </View>
        {hidden.length > 0 ? (
          <View className="mt-3 flex-row flex-wrap gap-2">
            {hidden.map((role) => (
              <Pressable
                key={role.id}
                accessibilityRole="button"
                onPress={() => setOpened((current) => [...current, role.id])}
                className="rounded-full border border-line bg-card px-3 py-2"
              >
                <Text className="font-outfit-medium text-sm text-ink">Add {role.label.toLowerCase()}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </View>
  );
}
