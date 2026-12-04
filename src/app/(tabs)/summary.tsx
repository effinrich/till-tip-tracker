import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { entriesInRange, percentDelta, periodRange, summarizeRange } from "@/data/calculations";
import { addDays, addMonths, dayRange, eachDate, endOfMonth, endOfWeek, formatDayHeading, formatMonth, formatRangeLabel, formatWeekday, localDateString, startOfMonth, startOfWeek } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { formatMoney, formatPercent } from "@/data/money";
import { useDays, useEntries, useShifts } from "@/data/useTill";
import { DayPoolCard, PooledMark } from "@/components/DayPool";
import { BarChart, EntryRow } from "@/components/figures";
import { Header, Screen, Segmented } from "@/components/ui";

type Mode = "day" | "week" | "month";

export default function SummaryScreen() {
  const entries = useEntries();
  const shifts = useShifts();
  const days = useDays();
  const { weekStartsOn } = useDatabase();
  const now = new Date();
  const [mode, setMode] = useState<Mode>("week");
  const [cursor, setCursor] = useState(localDateString(now));

  const range = periodRange(mode, cursor, weekStartsOn);
  const summary = entries && shifts && days ? summarizeRange(entries, shifts, range, now, days) : null;
  const previousCursor = mode === "day" ? addDays(cursor, -1) : mode === "week" ? addDays(cursor, -7) : addMonths(cursor, -1);
  const previous = entries && shifts && days ? summarizeRange(entries, shifts, periodRange(mode, previousCursor, weekStartsOn), now, days) : null;
  const delta = summary && previous ? percentDelta(summary.tipCents, previous.tipCents) : null;

  const bars =
    !entries || !days || mode === "day"
      ? []
      : eachDate(mode === "week" ? startOfWeek(cursor, weekStartsOn) : startOfMonth(cursor), mode === "week" ? endOfWeek(cursor, weekStartsOn) : endOfMonth(cursor)).map((date) => {
          const day = summarizeRange(entries, shifts ?? [], dayRange(date), now, days);
          return {
            key: date,
            label: mode === "week" ? formatWeekday(date) : String(Number(date.slice(8))),
            cents: day.tipCents,
            salesCents: day.salesCents,
            tipOutCents: day.tipOutCents,
            pooled: day.pooledDayCount > 0,
          };
        });

  const dayEntries = entries ? entriesInRange(entries, mode === "day" ? range : range) : [];
  const heading =
    mode === "day"
      ? cursor === localDateString(now)
        ? "Today"
        : formatDayHeading(cursor)
      : mode === "week"
        ? startOfWeek(cursor, weekStartsOn) === startOfWeek(localDateString(now), weekStartsOn)
          ? "This week"
          : formatRangeLabel(startOfWeek(cursor, weekStartsOn), endOfWeek(cursor, weekStartsOn))
        : formatMonth(cursor);

  function move(direction: -1 | 1) {
    if (mode === "day") setCursor(addDays(cursor, direction));
    else if (mode === "week") setCursor(addDays(cursor, direction * 7));
    else setCursor(addMonths(cursor, direction));
  }

  return (
    <Screen>
      <Header eyebrow="Book" title="Summary" />
      <Segmented
        value={mode}
        onChange={setMode}
        options={[
          { id: "day", label: "Day" },
          { id: "week", label: "Week" },
          { id: "month", label: "Month" },
        ]}
      />
      <View className="mt-4 flex-row items-center justify-between">
        <Pressable accessibilityLabel="Previous period" onPress={() => move(-1)} className="h-11 w-11 items-center justify-center rounded-full border border-line bg-card">
          <Text className="font-outfit-semibold text-lg text-ink">‹</Text>
        </Pressable>
        <View className="items-center">
          <Text className="font-fraunces text-2xl text-ink">{heading}</Text>
          {delta != null ? (
            <Text className="mt-1 font-outfit text-sm text-mute">
              {Math.abs(delta * 100).toFixed(0)}% {delta >= 0 ? "above" : "below"} the previous {mode}
            </Text>
          ) : null}
        </View>
        <Pressable accessibilityLabel="Next period" onPress={() => move(1)} className="h-11 w-11 items-center justify-center rounded-full border border-line bg-card">
          <Text className="font-outfit-semibold text-lg text-ink">›</Text>
        </Pressable>
      </View>

      {summary ? (
        <View className="mt-5 flex-row flex-wrap gap-3">
          <Stat label="Tips" value={formatMoney(summary.tipCents)} />
          <Stat label="Gross" value={formatMoney(summary.grossTipCents)} />
          <Stat label="Tip-out" value={formatMoney(summary.tipOutCents)} />
          <Stat label="Sales" value={formatMoney(summary.salesCents)} />
          <Stat label="Tip %" value={formatPercent(summary.tipRate)} />
          <Stat label="Hourly" value={summary.hourlyCents == null ? "—" : `${formatMoney(summary.hourlyCents)}/hr`} />
        </View>
      ) : null}

      {bars.length > 0 ? (
        <View className="mt-6">
          <BarChart
            bars={bars}
            onPress={(date) => {
              setMode("day");
              setCursor(date);
            }}
          />
        </View>
      ) : null}

      {mode === "day" ? (
        <View className="mt-4">
          <DayPoolCard date={cursor} />
        </View>
      ) : null}

      <Text className="mb-1 mt-6 font-outfit-medium text-xs uppercase tracking-widest text-mute">
        {mode === "day" ? "Checks" : "Days"}
      </Text>
      {mode === "day" ? (
        dayEntries.length === 0 ? (
          <Text className="py-3 font-outfit text-base text-mute">No checks on this day.</Text>
        ) : (
          dayEntries.map((entry) => <EntryRow key={entry.id} entry={entry} onPress={() => router.push(`/entry/${entry.id}`)} />)
        )
      ) : (
        bars
          .filter((bar) => bar.cents !== 0 || bar.salesCents > 0 || bar.tipOutCents > 0 || bar.pooled)
          .map((bar) => (
            <Pressable key={bar.key} onPress={() => { setMode("day"); setCursor(bar.key); }} className="flex-row items-center justify-between gap-3 border-b border-line py-3">
              <View className="flex-1 flex-row items-center gap-2">
                <Text className="font-outfit text-base text-ink">{formatDayHeading(bar.key)}</Text>
                {bar.pooled ? <PooledMark /> : null}
              </View>
              <Text className="font-outfit-semibold text-base text-ink">{formatMoney(bar.cents)}</Text>
            </Pressable>
          ))
      )}
    </Screen>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View className="min-w-[46%] flex-1 rounded-3xl border border-line bg-card p-4">
      <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">{label}</Text>
      <Text className="mt-2 font-fraunces text-2xl text-ink">{value}</Text>
    </View>
  );
}
