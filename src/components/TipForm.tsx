import { useState } from "react";
import { Image, Pressable, Text, TextInput, View } from "react-native";

import { entryTips } from "@/data/calculations";
import { formatClock, parseLocalDate } from "@/data/dates";
import { formatMoney, tipRatio } from "@/data/money";
import type { Shift } from "@/data/types";
import { roleLabel } from "@/data/types";
import { MoneyField, PercentPill } from "@/components/Money";
import { DateStepper, TimeStepper } from "@/components/Pickers";
import { Button, cx } from "@/components/ui";
import type { TipFormValues } from "@/components/tipValues";

export function TipForm({
  values,
  shifts,
  onChange,
  onAttach,
  onClearReceipt,
  message,
  error,
  busy,
}: {
  values: TipFormValues;
  shifts: Shift[];
  onChange: (values: TipFormValues) => void;
  onAttach: (source: "camera" | "library") => void;
  onClearReceipt: () => void;
  message: string | null;
  error: string | null;
  busy: boolean;
}) {
  const [showText, setShowText] = useState(false);
  const tips = entryTips(values);
  const recent = shifts.slice(0, 6);
  const patch = (partial: Partial<TipFormValues>) => onChange({ ...values, ...partial });

  return (
    <View className="gap-5">
      {message ? (
        <View className="rounded-2xl bg-copper-soft px-4 py-3">
          <Text className="font-outfit text-sm leading-5 text-ink">{message}</Text>
        </View>
      ) : null}

      <View className="flex-row gap-3">
        <MoneyField label="Sales" cents={values.salesCents} onChangeCents={(salesCents) => patch({ salesCents })} />
      </View>
      <View className="flex-row gap-3">
        <MoneyField label="Cash tip" cents={values.cashTipCents} onChangeCents={(cashTipCents) => patch({ cashTipCents })} />
        <MoneyField label="Card tip" cents={values.cardTipCents} onChangeCents={(cardTipCents) => patch({ cardTipCents })} />
      </View>
      <View className="flex-row items-center justify-between">
        <Text className="font-outfit text-base text-ink">Tip {formatMoney(tips)}</Text>
        <PercentPill ratio={tipRatio(tips, values.salesCents)} />
      </View>

      <View>
        <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">Shift</Text>
        <View className="flex-row flex-wrap gap-2">
          <ShiftChip label="No shift" selected={values.shiftId == null} onPress={() => patch({ shiftId: null })} />
          {recent.map((shift) => (
            <ShiftChip
              key={shift.id}
              label={shiftChipLabel(shift)}
              selected={values.shiftId === shift.id}
              onPress={() => patch({ shiftId: shift.id })}
            />
          ))}
        </View>
      </View>

      <View className="flex-row gap-3">
        <DateStepper label="When" value={values.date} onChange={(date) => patch({ date })} />
        <TimeStepper label="Time" minutes={values.minutes} onChange={(minutes) => patch({ minutes })} />
      </View>

      <View>
        <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">Note</Text>
        <Note value={values.notes} onChange={(notes) => patch({ notes })} />
      </View>

      <View className="gap-3">
        <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">Receipt</Text>
        {values.receiptBase64 ? (
          <Image
            source={{ uri: `data:image/jpeg;base64,${values.receiptBase64}` }}
            resizeMode="contain"
            className="h-56 w-full rounded-2xl bg-paper-deep"
            accessibilityLabel="Receipt photo"
          />
        ) : null}
        <View className="flex-row gap-3">
          <View className="flex-1">
            <Button label={busy ? "Reading…" : "Camera"} icon="camera-outline" variant="secondary" disabled={busy} onPress={() => onAttach("camera")} />
          </View>
          <View className="flex-1">
            <Button label="Library" icon="images-outline" variant="secondary" disabled={busy} onPress={() => onAttach("library")} />
          </View>
        </View>
        {values.receiptBase64 ? <Button label="Remove photo" variant="ghost" onPress={onClearReceipt} /> : null}
        {values.ocrText ? (
          <Pressable onPress={() => setShowText((open) => !open)}>
            <Text className="font-outfit-medium text-sm text-copper">{showText ? "Hide what we read" : "What we read"}</Text>
            {showText ? <Text className="mt-2 font-outfit text-sm leading-5 text-mute">{values.ocrText}</Text> : null}
          </Pressable>
        ) : null}
      </View>

      {error ? <Text className="font-outfit text-sm text-danger">{error}</Text> : null}
    </View>
  );
}

function shiftChipLabel(shift: Shift): string {
  const day = parseLocalDate(shift.date).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return `${shift.venue || roleLabel(shift.role)} · ${day} · ${formatClock(shift.startMinutes)}`;
}

function ShiftChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={cx("rounded-full border px-3 py-2", selected ? "border-ink bg-ink" : "border-line bg-card")}>
      <Text className={cx("font-outfit-medium text-sm", selected ? "text-card" : "text-ink")}>{label}</Text>
    </Pressable>
  );
}

function Note({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder="Table 12, patio, birthday…"
      placeholderTextColor="#74695C"
      className="rounded-2xl border border-line bg-card px-4 py-3 font-outfit text-base text-ink"
    />
  );
}
