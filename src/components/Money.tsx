import { useState } from "react";
import { Text, TextInput, View } from "react-native";

import { formatMoneyParts, formatPercent, parseMoneyToCents, sanitizeMoneyInput } from "@/data/money";

export function HeroMoney({ cents }: { cents: number }) {
  const parts = formatMoneyParts(cents);
  return (
    <View className="flex-row items-start">
      <Text className="font-fraunces text-5xl text-ink" numberOfLines={1} adjustsFontSizeToFit>
        {parts.dollars}
      </Text>
      <Text className="mt-2 font-fraunces-medium text-2xl text-mute">.{parts.cents}</Text>
    </View>
  );
}

export function MoneyField({
  label,
  cents,
  onChangeCents,
  onEndEditing,
}: {
  label: string;
  cents: number;
  onChangeCents: (cents: number) => void;
  onEndEditing?: (cents: number) => void;
}) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState<string | null>(null);
  const formatted = cents === 0 ? "" : (cents / 100).toFixed(2);
  const text = focused && draft != null ? draft : formatted;

  return (
    <View className="flex-1">
      <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">{label}</Text>
      <View className="flex-row items-center rounded-2xl border border-line bg-card px-4">
        <Text className="font-outfit text-base text-mute">$</Text>
        <TextInput
          accessibilityLabel={label}
          value={text}
          onChangeText={(value) => {
            const next = sanitizeMoneyInput(value);
            setDraft(next);
            onChangeCents(parseMoneyToCents(next));
          }}
          onFocus={() => {
            setDraft(formatted);
            setFocused(true);
          }}
          onBlur={() => {
            const committed = draft != null ? parseMoneyToCents(draft) : cents;
            setFocused(false);
            setDraft(null);
            onEndEditing?.(committed);
          }}
          keyboardType="decimal-pad"
          placeholder="0.00"
          placeholderTextColor="#74695C"
          className="ml-1 flex-1 py-3 font-outfit text-base text-ink"
        />
      </View>
    </View>
  );
}

export function PercentPill({ ratio }: { ratio: number | null }) {
  const strong = ratio != null && ratio >= 0.18;
  return (
    <View className={strong ? "rounded-full bg-sage-soft px-2.5 py-1" : "rounded-full bg-paper-deep px-2.5 py-1"}>
      <Text className={strong ? "font-outfit-semibold text-xs text-sage" : "font-outfit-semibold text-xs text-ink"}>{formatPercent(ratio)}</Text>
    </View>
  );
}
