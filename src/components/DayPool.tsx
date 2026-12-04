import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useDatabase } from "@/data/DatabaseProvider";
import { useDays } from "@/data/useTill";
import type { ServiceDay } from "@/data/types";
import { MoneyField } from "@/components/Money";
import { Card, cx } from "@/components/ui";

export function PooledMark() {
  return (
    <View className="rounded-full bg-copper-soft px-2 py-0.5">
      <Text className="font-outfit-medium text-xs text-copper-dark">Pooled</Text>
    </View>
  );
}

export function DayPoolCard({ date }: { date: string }) {
  const days = useDays();
  const { run } = useDatabase();
  const [error, setError] = useState<string | null>(null);
  const [shareDraft, setShareDraft] = useState<{ date: string; cents: number } | null>(null);
  const day = days?.find((item) => item.date === date) ?? null;
  const pooled = day?.pooled ?? false;
  const share = shareDraft?.date === date ? shareDraft.cents : (day?.pooledShareCents ?? 0);

  async function save(next: { pooled: boolean; pooledShareCents: number }) {
    try {
      await run((repo) => repo.saveDay({ date, pooled: next.pooled, pooledShareCents: next.pooledShareCents }));
      setError(null);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save this day.");
    }
  }

  if (!days) return null;

  return (
    <Card>
      <Pressable
        accessibilityRole="switch"
        accessibilityState={{ checked: pooled }}
        onPress={() => void save({ pooled: !pooled, pooledShareCents: share })}
        className="flex-row items-center gap-3"
      >
        <View className="flex-1">
          <Text className="font-outfit-semibold text-base text-ink">Pooled tips</Text>
          <Text className="mt-1 font-outfit text-sm leading-5 text-mute">
            {pooled
              ? "This day's tips are your share, minus tip-out. Checks still count as sales."
              : "Turn this on when the house pools the day and you take a share."}
          </Text>
        </View>
        <View className={cx("rounded-full px-3 py-1", pooled ? "bg-ink" : "border border-line bg-card")}>
          <Text className={cx("font-outfit-medium text-sm", pooled ? "text-card" : "text-ink")}>{pooled ? "On" : "Off"}</Text>
        </View>
      </Pressable>
      {pooled ? (
        <View className="mt-4">
          <MoneyField
            label="Your share"
            cents={share}
            onChangeCents={(cents) => setShareDraft({ date, cents })}
            onEndEditing={(pooledShareCents) => {
              setShareDraft({ date, cents: pooledShareCents });
              void save({ pooled: true, pooledShareCents });
            }}
          />
        </View>
      ) : null}
      {error ? <Text className="mt-3 font-outfit text-sm text-danger">{error}</Text> : null}
    </Card>
  );
}

export function isPooledDate(days: ServiceDay[] | null, date: string): boolean {
  return days?.some((day) => day.date === date && day.pooled) ?? false;
}
