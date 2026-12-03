import * as Haptics from "expo-haptics";
import { Platform } from "react-native";

export async function nudge(): Promise<void> {
  if (Platform.OS === "web") return;
  try {
    await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  } catch {
    // Haptics are missing in some clients.
  }
}
