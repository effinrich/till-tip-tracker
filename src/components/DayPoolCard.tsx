import { Pressable, Text, View } from "react-native";

import { MoneyField } from "@/components/Money";
import { Card, cx } from "@/components/ui";

export function DayPoolCard({
  pooled,
  shareCents,
  onChange,
}: {
  pooled: boolean;
  shareCents: number;
  onChange: (pooled: boolean, shareCents: number) => void;
}) {
  return (
    <Card>
      <Pressable accessibilityRole="switch" accessibilityState={{ checked: pooled }} onPress={() => onChange(!pooled, shareCents)} className="flex-row items-center justify-between gap-3">
        <View className="flex-1">
          <Text className="font-fraunces text-2xl text-ink">Pooled tips</Text>
          <Text className="mt-1 font-outfit text-sm leading-5 text-mute">
            {pooled ? "Day, week, and month totals use your share for this day." : "Turn this on when the house pools the day and you take a share."}
          </Text>
        </View>
        <View className={cx("h-8 w-14 justify-center rounded-full px-1", pooled ? "items-end bg-ink" : "items-start bg-line")}>
          <View className="h-6 w-6 rounded-full bg-card" />
        </View>
      </Pressable>
      {pooled ? (
        <View className="mt-4">
          <MoneyField label="Your share" cents={shareCents} onChangeCents={(cents) => onChange(true, cents)} />
        </View>
      ) : null}
    </Card>
  );
}
