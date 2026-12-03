import { useState } from "react";
import { Text, View } from "react-native";

import { Button, Card } from "@/components/ui";
import { useDatabase } from "@/data/DatabaseProvider";

export function UploadOffer() {
  const { sync } = useDatabase();
  const [busy, setBusy] = useState<"upload" | "keep" | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!sync.offerUpload) return null;

  async function choose(next: "upload" | "keep") {
    setBusy(next);
    setError(null);
    try {
      if (next === "upload") await sync.acceptUpload();
      else await sync.declineUpload();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not update your book.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <View className="absolute inset-x-0 bottom-0 px-4 pb-4" pointerEvents="box-none">
      <View className="w-full max-w-lg self-center">
        <Card className="shadow-sm">
          <Text className="font-fraunces text-2xl text-ink">Upload the book on this device?</Text>
          <Text className="mt-2 font-outfit text-base leading-6 text-mute">
            Shifts and checks saved on this phone are not in your account yet. Upload them so they follow you, or keep them only on this device.
          </Text>
          {error ? <Text className="mt-3 font-outfit text-sm text-danger">{error}</Text> : null}
          <View className="mt-4 gap-3">
            <Button label={busy === "upload" ? "Uploading…" : "Upload to my account"} disabled={busy !== null} onPress={() => void choose("upload")} />
            <Button
              label={busy === "keep" ? "Saving…" : "Keep on this device"}
              variant="secondary"
              disabled={busy !== null}
              onPress={() => void choose("keep")}
            />
          </View>
        </Card>
      </View>
    </View>
  );
}
