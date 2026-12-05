import { useAuth, useUser } from "@clerk/expo";
import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { RuleEditor } from "@/components/TipOutEditor";
import { Button, Card, Header, IconButton, Screen, Segmented } from "@/components/ui";
import { useDatabase } from "@/data/DatabaseProvider";
import { buildDemo } from "@/data/seed";
import { effectiveRules } from "@/data/tipOuts";
import { usePreferences, useTipOutRules } from "@/data/useTill";
import { cloudOcrConfig, ocrPreference } from "@/ocr/config";
import type { TipOutRuleInput } from "@/data/types";

export default function SettingsScreen() {
  const { run, sync } = useDatabase();
  const { user } = useUser();
  const { signOut } = useAuth();
  const savedRules = useTipOutRules();
  const preferences = usePreferences();
  const [confirm, setConfirm] = useState<"demo" | "clear" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ruleEdits, setRuleEdits] = useState<TipOutRuleInput[] | null>(null);
  const [weekChoice, setWeekChoice] = useState<"sunday" | "monday" | null>(null);
  const rules =
    ruleEdits ??
    (savedRules && preferences
      ? effectiveRules(savedRules, preferences.rulesConfigured).map((rule) => ({ ...rule, categories: [...rule.categories] }))
      : null);
  const week = weekChoice ?? (preferences ? (preferences.weekStartsOn === 1 ? "monday" : "sunday") : null);

  async function saveWeek(next: "sunday" | "monday") {
    setWeekChoice(next);
    await run((repo) => repo.savePreferences({ weekStartsOn: next === "monday" ? 1 : 0 }));
    setNote(next === "sunday" ? "Weeks run Sunday through Saturday." : "Weeks run Monday through Sunday.");
  }

  async function saveRules() {
    if (!rules) return;
    setBusy(true);
    try {
      await run((repo) => repo.saveTipOutRules(rules));
      setError(null);
      setNote("Tip-out rules saved. New shifts will use them.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save those rules.");
    } finally {
      setBusy(false);
    }
  }

  const preference = ocrPreference();
  const cloud = cloudOcrConfig();

  async function loadDemo() {
    if (confirm !== "demo") {
      setConfirm("demo");
      return;
    }
    setBusy(true);
    try {
      await run((repo) => repo.replaceAll(buildDemo(new Date())));
      setNote("Demo week loaded.");
      setConfirm(null);
      router.replace("/");
    } finally {
      setBusy(false);
    }
  }

  async function clearAll() {
    if (confirm !== "clear") {
      setConfirm("clear");
      return;
    }
    setBusy(true);
    try {
      await run((repo) => repo.clearAll());
      setNote("The book is empty.");
      setConfirm(null);
    } finally {
      setBusy(false);
    }
  }

  const email = user?.primaryEmailAddress?.emailAddress ?? "";
  const name = user?.fullName?.trim() || email || "Signed in";
  const initial = (name.trim()[0] ?? "T").toUpperCase();
  const synced = sync.mode === "cloud";

  async function signOutAndClose() {
    await Promise.race([sync.flush(), new Promise((resolve) => setTimeout(resolve, 4000))]);
    await signOut();
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="Till"
        title="Settings"
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      />
      <View className="gap-4">
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Account</Text>
          <View className="mt-4 flex-row items-center gap-3">
            <View className="h-12 w-12 items-center justify-center rounded-full bg-copper-soft">
              <Text className="font-fraunces text-xl text-copper-dark">{initial}</Text>
            </View>
            <View className="flex-1">
              <Text className="font-outfit-semibold text-base text-ink">{name}</Text>
              {email && email !== name ? <Text className="font-outfit text-sm text-mute">{email}</Text> : null}
            </View>
          </View>
          <Text className="mt-4 font-outfit text-sm leading-5 text-mute">{syncSummary(sync)}</Text>
          {sync.lastError ? <Text className="mt-2 font-outfit text-sm text-danger">{sync.lastError}</Text> : null}
          <View className="mt-4 gap-3">
            {sync.lastError ? <Button label="Try syncing again" variant="secondary" onPress={() => void sync.flush()} /> : null}
            {sync.heldCount > 0 ? (
              <Button label="Upload the book kept on this device" variant="secondary" onPress={() => void sync.uploadHeld()} />
            ) : null}
            <Button label="Sign out" variant="danger" onPress={() => void signOutAndClose()} />
          </View>
        </Card>
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Week</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">Weekly totals and the shifts list group Sunday through Saturday.</Text>
          {week ? (
            <View className="mt-4">
              <Segmented
                value={week}
                onChange={(next) => void saveWeek(next)}
                options={[
                  { id: "sunday", label: "Sunday" },
                  { id: "monday", label: "Monday" },
                ]}
              />
            </View>
          ) : null}
        </Card>
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Tip-out rules</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            New shifts start with these. Host is 2% of food, and bar is 3% of beer, liquor, and wine, until you change them.
          </Text>
          {rules ? (
            <View className="mt-4 gap-4">
              <RuleEditor rules={rules} onChange={setRuleEdits} />
              {error ? <Text className="font-outfit text-sm text-danger">{error}</Text> : null}
              <Button label={busy ? "Saving…" : "Save rules"} disabled={busy} onPress={() => void saveRules()} />
            </View>
          ) : null}
        </Card>
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Demo week</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            {synced
              ? "Replaces the book on this device and in your account with a week of shifts at The Copper Tap and Halden Room."
              : "Replaces everything on this device with a week of shifts at The Copper Tap and Halden Room. Useful for clicking through the book."}
          </Text>
          <View className="mt-4">
            <Button
              label={confirm === "demo" ? "Replace my book" : busy ? "Working…" : "Load a demo week"}
              variant={confirm === "demo" ? "danger" : "primary"}
              disabled={busy}
              onPress={() => void loadDemo()}
            />
          </View>
        </Card>
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Sample receipt</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            Runs the same scan pipeline on the Copper Tap receipt in this project. Subtotal $39.00, tip $8.00.
          </Text>
          <View className="mt-4">
            <Button label="Scan the sample" icon="scan-outline" variant="secondary" onPress={() => router.push("/scan?sample=1")} />
          </View>
        </Card>
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Receipt reading</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            Engine preference: {preference}. Web reads the photo in the browser with Tesseract. iOS uses Apple Vision in a development build, and Tesseract in Expo Go. Nothing on the receipt is uploaded unless you set a cloud endpoint.
          </Text>
          <Text className="mt-2 font-outfit text-sm text-mute">
            {cloud ? "A cloud endpoint is configured as a fallback." : "No cloud endpoint is configured."}
          </Text>
        </Card>
        <Card>
          <Text className="font-fraunces text-2xl text-ink">{synced ? "Clear the book" : "Clear this device"}</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            {synced ? "Deletes shifts, checks, and receipt photos on this device and in your account." : "Deletes shifts, checks, and receipt photos stored here."}
          </Text>
          <View className="mt-4">
            <Button
              label={confirm === "clear" ? "Delete everything" : "Clear all data"}
              variant="danger"
              disabled={busy}
              onPress={() => void clearAll()}
            />
          </View>
        </Card>
        {note ? <Text className="font-outfit text-sm text-mute">{note}</Text> : null}
      </View>
    </Screen>
  );
}

function syncSummary(sync: { mode: "cloud" | "local-only"; pending: number; lastSyncedAt: string | null; heldCount: number }): string {
  if (sync.mode === "local-only") {
    return "Cloud sync is off until EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY are set. The book stays on this device.";
  }
  if (sync.pending > 0) {
    const noun = sync.pending === 1 ? "change is" : "changes are";
    return `${sync.pending} ${noun} saved on this device and will upload when you're back online.`;
  }
  if (sync.heldCount > 0) {
    return "Some of this device's shifts and checks stay here until you upload them.";
  }
  if (sync.lastSyncedAt) {
    return `Synced ${new Date(sync.lastSyncedAt).toLocaleString()}.`;
  }
  return "This book syncs to your account.";
}
