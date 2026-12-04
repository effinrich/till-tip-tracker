import { Ionicons } from "@expo/vector-icons";
import { Pressable, Text, View } from "react-native";

import { formatClock, formatDayHeading, formatHours, formatTime } from "@/data/dates";
import { formatMoney, formatPercent } from "@/data/money";
import type { Summary } from "@/data/calculations";
import { entryTips } from "@/data/calculations";
import type { Shift, TipEntryListItem } from "@/data/types";
import { roleLabel } from "@/data/types";
import { HeroMoney, PercentPill } from "@/components/Money";
import { PooledMark } from "@/components/DayPool";
import { Card, cx } from "@/components/ui";

export function CloseoutFigures({ summary, label }: { summary: Summary; label: string }) {
  const checkTips = summary.grossTipCents - summary.pooledShareCents;
  const pooled = summary.pooledDayCount > 0;
  return (
    <View>
      <View className="flex-row items-center gap-2">
        <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">{label}</Text>
        {pooled ? <PooledMark /> : null}
      </View>
      <HeroMoney cents={summary.tipCents} />
      <Text className="mt-1 font-outfit text-sm text-mute">{breakdownLine(summary, checkTips, pooled)}</Text>
      <View className="mt-2 flex-row flex-wrap items-center gap-2">
        <Text className="font-outfit text-base text-ink">Sales {formatMoney(summary.salesCents)}</Text>
        <PercentPill ratio={summary.tipRate} />
      </View>
      <View className="mt-4 h-2 flex-row overflow-hidden rounded-full bg-line">
        <View className="h-2 bg-sage" style={{ flex: Math.max(summary.cashTipCents, 0.001) }} />
        <View className="h-2 bg-copper" style={{ flex: Math.max(summary.cardTipCents, 0.001) }} />
      </View>
      <View className="mt-2 flex-row justify-between">
        <Text className="font-outfit text-sm text-mute">Cash {formatMoney(summary.cashTipCents)}</Text>
        <Text className="font-outfit text-sm text-mute">Card {formatMoney(summary.cardTipCents)}</Text>
      </View>
      <Text className="mt-3 font-outfit text-sm text-mute">
        {summary.checkCount} {summary.checkCount === 1 ? "check" : "checks"}
        {summary.hours != null && summary.hourlyCents != null
          ? ` · ${formatHours(summary.hours)} on the clock · ${formatMoney(summary.hourlyCents)}/hr`
          : ""}
      </Text>
    </View>
  );
}

function breakdownLine(summary: Summary, checkTips: number, pooled: boolean): string {
  const tipOut = `Tip-out ${formatMoney(summary.tipOutCents)}`;
  if (!pooled) return `Gross ${formatMoney(summary.grossTipCents)} · ${tipOut}`;
  if (checkTips > 0) {
    return `Share ${formatMoney(summary.pooledShareCents)} · Other tips ${formatMoney(checkTips)} · ${tipOut}`;
  }
  return `Share ${formatMoney(summary.pooledShareCents)} · ${tipOut}`;
}

export function closeoutPlainText(title: string, summary: Summary): string {
  const checkTips = summary.grossTipCents - summary.pooledShareCents;
  const lines = [
    title,
    `Net ${formatMoney(summary.tipCents)}`,
    breakdownLine(summary, checkTips, summary.pooledDayCount > 0),
    `Cash ${formatMoney(summary.cashTipCents)} · Card ${formatMoney(summary.cardTipCents)}`,
    `Sales ${formatMoney(summary.salesCents)} · ${formatPercent(summary.tipRate)}`,
  ];
  if (summary.hours != null && summary.hourlyCents != null) {
    lines.push(`${formatHours(summary.hours)} · ${formatMoney(summary.hourlyCents)}/hr`);
  }
  lines.push(`${summary.checkCount} ${summary.checkCount === 1 ? "check" : "checks"}`);
  return lines.join("\n");
}

export function BarChart({
  bars,
  onPress,
}: {
  bars: { key: string; label: string; cents: number }[];
  onPress?: (key: string) => void;
}) {
  const max = Math.max(...bars.map((bar) => bar.cents), 1);
  return (
    <View className="h-40 flex-row items-end gap-1">
      {bars.map((bar) => {
        const height = bar.cents <= 0 ? 4 : Math.max(8, Math.round((bar.cents / max) * 112));
        return (
          <Pressable key={bar.key} accessibilityRole="button" onPress={() => onPress?.(bar.key)} className="flex-1 items-center">
            <View className="h-28 w-full justify-end">
              <View className={cx("w-full rounded-t-md", bar.cents > 0 ? "bg-copper" : "bg-line")} style={{ height }} />
            </View>
            <Text className="mt-2 font-outfit text-[10px] text-mute">{bar.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function EntryRow({ entry, onPress }: { entry: TipEntryListItem; onPress: () => void }) {
  const tips = entryTips(entry);
  return (
    <Pressable onPress={onPress} className="flex-row items-center gap-3 border-b border-line py-3 active:opacity-70">
      <View className="flex-1">
        <Text className="font-outfit-medium text-base text-ink">{entry.notes || "Check"}</Text>
        <Text className="mt-0.5 font-outfit text-sm text-mute">
          {formatTime(entry.occurredAt)} · Sales {formatMoney(entry.salesCents)}
        </Text>
      </View>
      {entry.hasReceipt ? <Ionicons name="receipt-outline" size={16} color="#74695C" /> : null}
      <View className="items-end">
        <Text className="font-outfit-semibold text-base text-ink">{formatMoney(tips)}</Text>
        <Text className="font-outfit text-xs text-mute">{formatPercent(entry.salesCents > 0 ? tips / entry.salesCents : null)}</Text>
      </View>
    </Pressable>
  );
}

export function ShiftCard({ shift, summary, pooled = false, onPress }: { shift: Shift; summary: Summary; pooled?: boolean; onPress: () => void }) {
  const open = shift.endMinutes == null;
  return (
    <Pressable onPress={onPress} className="active:opacity-80">
      <Card>
        <View className="flex-row items-start justify-between gap-3">
          <View className="flex-1">
            <View className="flex-row flex-wrap items-center gap-2">
              <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">
                {formatDayHeading(shift.date)} · {roleLabel(shift.role)}
              </Text>
              {pooled ? <PooledMark /> : null}
            </View>
            <Text className="mt-1 font-fraunces text-2xl text-ink">{shift.venue || "No venue"}</Text>
            <Text className="mt-1 font-outfit text-sm text-mute">
              {formatClock(shift.startMinutes)} – {open ? "on the floor" : formatClock(shift.endMinutes ?? shift.startMinutes)}
              {summary.hours != null ? ` · ${formatHours(summary.hours)}` : ""}
            </Text>
          </View>
          <View className="items-end">
            <Text className="font-outfit-semibold text-base text-ink">{formatMoney(summary.tipCents)}</Text>
            <Text className="mt-1 font-outfit text-xs text-mute">{formatPercent(summary.tipRate)}</Text>
            {summary.tipOutCents > 0 ? (
              <Text className="mt-1 font-outfit text-xs text-mute">Tip-out {formatMoney(summary.tipOutCents)}</Text>
            ) : null}
          </View>
        </View>
      </Card>
    </Pressable>
  );
}
