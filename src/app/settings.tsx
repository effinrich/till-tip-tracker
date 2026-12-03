import { router } from "expo-router";
import { useState } from "react";
import { Text, View } from "react-native";

import { useDatabase } from "@/data/DatabaseProvider";
import { buildDemo } from "@/data/seed";
import { cloudOcrConfig, ocrPreference } from "@/ocr/config";
import { Button, Card, Header, IconButton, Screen } from "@/components/ui";

export default function SettingsScreen() {
  const { run } = useDatabase();
  const [confirm, setConfirm] = useState<"demo" | "clear" | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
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

  return (
    <Screen bottomInset>
      <Header
        eyebrow="Till"
        title="Settings"
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      />
      <View className="gap-4">
        <Card>
          <Text className="font-fraunces text-2xl text-ink">Demo week</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            Replaces everything on this device with a week of shifts at The Copper Tap and Halden Room. Useful for clicking through the book.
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
          <Text className="font-fraunces text-2xl text-ink">Clear this device</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">Deletes shifts, checks, and receipt photos stored here.</Text>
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
