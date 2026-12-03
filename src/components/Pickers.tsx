import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { addDays, formatClock, formatDayHeading } from "@/data/dates";
import { cx } from "@/components/ui";

export function DateStepper({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <View className="flex-1">
      <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">{label}</Text>
      <View className="flex-row items-center gap-2">
        <Pressable accessibilityLabel={`Previous ${label}`} onPress={() => onChange(addDays(value, -1))} className="h-11 w-11 items-center justify-center rounded-2xl border border-line bg-card">
          <Ionicons name="chevron-back" size={18} color="#1C1712" />
        </Pressable>
        <View className="h-11 flex-1 items-center justify-center rounded-2xl border border-line bg-card px-2">
          <Text className="font-outfit-medium text-sm text-ink" numberOfLines={1}>
            {formatDayHeading(value)}
          </Text>
        </View>
        <Pressable accessibilityLabel={`Next ${label}`} onPress={() => onChange(addDays(value, 1))} className="h-11 w-11 items-center justify-center rounded-2xl border border-line bg-card">
          <Ionicons name="chevron-forward" size={18} color="#1C1712" />
        </Pressable>
      </View>
    </View>
  );
}

export function TimeStepper({
  label,
  minutes,
  onChange,
  max = 24 * 60 - 1,
}: {
  label: string;
  minutes: number;
  onChange: (minutes: number) => void;
  max?: number;
}) {
  const step = (delta: number) => onChange(Math.min(max, Math.max(0, minutes + delta)));
  return (
    <View className="flex-1">
      <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">{label}</Text>
      <View className="flex-row items-center gap-2">
        <Pressable accessibilityLabel={`Earlier ${label}`} onPress={() => step(-30)} className="h-11 w-11 items-center justify-center rounded-2xl border border-line bg-card">
          <Ionicons name="remove" size={18} color="#1C1712" />
        </Pressable>
        <View className="h-11 flex-1 items-center justify-center rounded-2xl border border-line bg-card">
          <Text className="font-outfit-medium text-sm text-ink">{formatClock(minutes)}</Text>
        </View>
        <Pressable accessibilityLabel={`Later ${label}`} onPress={() => step(30)} className="h-11 w-11 items-center justify-center rounded-2xl border border-line bg-card">
          <Ionicons name="add" size={18} color="#1C1712" />
        </Pressable>
      </View>
    </View>
  );
}

export function ChoiceChips<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { id: T; label: string }[];
  value: T | null;
  onChange: (value: T) => void;
}) {
  return (
    <View className="flex-row flex-wrap gap-2">
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            className={cx("rounded-full border px-3 py-2", selected ? "border-ink bg-ink" : "border-line bg-card")}
          >
            <Text className={cx("font-outfit-medium text-sm", selected ? "text-card" : "text-ink")}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
