import { Text, View } from "react-native";

import type { SocialProvider } from "@/auth/useSocialSignIn";
import { Button } from "@/components/ui";

export function SocialButtons({
  busy,
  onPress,
}: {
  busy: SocialProvider | null;
  onPress: (provider: SocialProvider) => void;
}) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-3">
        <View className="h-px flex-1 bg-line" />
        <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">or</Text>
        <View className="h-px flex-1 bg-line" />
      </View>
      <Button
        label={busy === "google" ? "Opening Google…" : "Continue with Google"}
        icon="logo-google"
        variant="secondary"
        disabled={busy !== null}
        onPress={() => onPress("google")}
      />
      <Button
        label={busy === "apple" ? "Opening Apple…" : "Continue with Apple"}
        icon="logo-apple"
        variant="secondary"
        disabled={busy !== null}
        onPress={() => onPress("apple")}
      />
    </View>
  );
}
