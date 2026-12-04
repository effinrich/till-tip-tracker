import * as Clipboard from "expo-clipboard";
import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { activeShift, latestShift, summarizeRange, summarizeShift } from "@/data/calculations";
import { dayRange, formatClock, formatHours, formatLongDate, fromIso, localDateString, toIso } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { buildDemo } from "@/data/seed";
import { useDays, useEntries, useShifts } from "@/data/useTill";
import { roleLabel, type Shift } from "@/data/types";
import { DayPoolCard, isPooledDate } from "@/components/DayPool";
import { CloseoutFigures, closeoutPlainText, EntryRow } from "@/components/figures";
import { DateStepper, TimeStepper } from "@/components/Pickers";
import { Button, Card, EmptyState, Header, IconButton, Screen, Segmented } from "@/components/ui";

type Mode = "today" | "shift" | "range";

export default function TodayScreen() {
  const now = new Date();
  const today = localDateString(now);
  const shifts = useShifts();
  const entries = useEntries();
  const days = useDays();
  const { run } = useDatabase();
  const [mode, setMode] = useState<Mode>("today");
  const [copied, setCopied] = useState(false);
  const [loadingDemo, setLoadingDemo] = useState(false);
  const initial = fromIso(now.toISOString());
  const [startDate, setStartDate] = useState(today);
  const [startMinutes, setStartMinutes] = useState(0);
  const [endDate, setEndDate] = useState(initial.date);
  const [endMinutes, setEndMinutes] = useState(initial.minutes);

  const open = shifts ? activeShift(shifts, now) : null;
  const shift = open ?? (shifts ? latestShift(shifts) : null);

  const rangeStart = new Date(toIso(startDate, startMinutes));
  const rangeEnd = new Date(toIso(endDate, endMinutes));
  const summary = !entries || !shifts || !days
    ? null
    : mode === "shift"
      ? shift
        ? summarizeShift(entries, shift, now)
        : null
      : mode === "range"
        ? rangeEnd.getTime() < rangeStart.getTime()
          ? null
          : summarizeRange(entries, shifts, { start: rangeStart, end: rangeEnd }, now, days)
        : summarizeRange(entries, shifts, dayRange(today), now, days);

  const listed = !entries
    ? []
    : mode === "shift" && shift
      ? entries.filter((entry) => entry.shiftId === shift.id)
      : mode === "range"
        ? entries.filter((entry) => {
            const time = new Date(entry.occurredAt).getTime();
            return time >= rangeStart.getTime() && time <= rangeEnd.getTime();
          })
        : entries.filter((entry) => {
            const time = new Date(entry.occurredAt).getTime();
            const range = dayRange(today);
            return time >= range.start.getTime() && time <= range.end.getTime();
          });

  const title =
    mode === "today" ? `Tip out · ${formatLongDate(now)}` : mode === "shift" ? shiftLabel(shift) : "Custom range";

  async function copy() {
    if (!summary) return;
    await Clipboard.setStringAsync(closeoutPlainText(title, summary));
    setCopied(true);
  }

  async function loadDemo() {
    setLoadingDemo(true);
    try {
      await run((repo) => repo.replaceAll(buildDemo(new Date())));
    } finally {
      setLoadingDemo(false);
    }
  }

  if (!entries || !shifts || !days) {
    return (
      <Screen>
        <Header eyebrow="Till" title={formatLongDate(now)} />
        <Text className="font-outfit text-base text-mute">Opening your book…</Text>
      </Screen>
    );
  }

  const recordedDay = days.some((day) => day.pooled || day.pooledShareCents > 0);
  const empty = entries.length === 0 && shifts.length === 0 && !recordedDay;

  return (
    <Screen>
      <Header
        eyebrow="Till"
        title={formatLongDate(now)}
        right={<IconButton label="Settings" name="settings-outline" onPress={() => router.push("/settings")} />}
      />

      {open ? (
        <Card className="mb-4 bg-ink">
          <Text className="font-outfit-medium text-xs uppercase tracking-widest text-copper-soft">On the floor</Text>
          <Text className="mt-1 font-fraunces text-2xl text-card">{open.venue || roleLabel(open.role)}</Text>
          <Text className="mt-1 font-outfit text-sm text-copper-soft">
            {roleLabel(open.role)} · since {formatClock(open.startMinutes)} · this shift {formatHours(Math.max(0, (now.getTime() - new Date(toIso(open.date, open.startMinutes)).getTime()) / 3_600_000))}
          </Text>
        </Card>
      ) : null}

      {empty ? (
        <EmptyState title="Nothing on the book yet." body="Log a check after a table, or load a demo week from a server at The Copper Tap.">
          <Button label="Log a tip" icon="add" onPress={() => router.push("/log")} />
          <Button label="Scan a receipt" icon="camera-outline" variant="secondary" onPress={() => router.push("/scan")} />
          <Button label={loadingDemo ? "Loading…" : "Load a demo week"} variant="ghost" disabled={loadingDemo} onPress={() => void loadDemo()} />
        </EmptyState>
      ) : (
        <View className="gap-4">
          <Segmented
            value={mode}
            onChange={(next) => {
              setCopied(false);
              setMode(next);
            }}
            options={[
              { id: "today", label: "Today" },
              { id: "shift", label: "Shift" },
              { id: "range", label: "Range" },
            ]}
          />
          <Card>
            {mode === "shift" && !shift ? (
              <Text className="font-outfit text-base text-mute">Start a shift to see this total.</Text>
            ) : summary ? (
              <CloseoutFigures summary={summary} label={mode === "today" ? "Total tip out for today" : mode === "shift" ? "This shift" : "Selected range"} />
            ) : (
              <Text className="font-outfit text-base text-mute">The end of the range is before the start.</Text>
            )}
            {mode === "range" ? (
              <View className="mt-4 gap-3">
                <View className="flex-row gap-3">
                  <DateStepper label="From" value={startDate} onChange={setStartDate} />
                  <TimeStepper label="Time" minutes={startMinutes} onChange={setStartMinutes} />
                </View>
                <View className="flex-row gap-3">
                  <DateStepper label="To" value={endDate} onChange={setEndDate} />
                  <TimeStepper label="Time" minutes={endMinutes} onChange={setEndMinutes} />
                </View>
              </View>
            ) : null}
            {summary ? (
              <View className="mt-4">
                <Button label={copied ? "Copied" : "Copy close-out"} icon="copy-outline" variant="secondary" onPress={() => void copy()} />
              </View>
            ) : null}
          </Card>
          {mode === "today" ? <DayPoolCard date={today} /> : null}
          {mode === "shift" && shift ? <DayPoolCard date={shift.date} /> : null}
          {mode === "shift" && shift && isPooledDate(days, shift.date) ? (
            <Text className="font-outfit text-sm leading-5 text-mute">This shift still shows its own checks. The day total uses your pooled share.</Text>
          ) : null}
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Button label="Scan" icon="camera-outline" onPress={() => router.push("/scan")} />
            </View>
            <View className="flex-1">
              <Button label="Log tip" icon="add" variant="secondary" onPress={() => router.push("/log")} />
            </View>
          </View>
          <View>
            <Text className="mb-1 font-outfit-medium text-xs uppercase tracking-widest text-mute">Checks</Text>
            {listed.length === 0 ? (
              <Text className="py-3 font-outfit text-base text-mute">No checks in this range.</Text>
            ) : (
              listed.map((entry) => <EntryRow key={entry.id} entry={entry} onPress={() => router.push(`/entry/${entry.id}`)} />)
            )}
          </View>
        </View>
      )}
    </Screen>
  );
}

function shiftLabel(shift: Shift | null): string {
  if (!shift) return "This shift";
  return `${shift.venue || "Shift"} · ${formatClock(shift.startMinutes)}`;
}
