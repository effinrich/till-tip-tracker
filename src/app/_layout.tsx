import "../../global.css";

import { Fraunces_500Medium, Fraunces_600SemiBold } from "@expo-google-fonts/fraunces";
import { Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold } from "@expo-google-fonts/outfit";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useFonts } from "expo-font";
import { Text, View } from "react-native";

import { DatabaseProvider } from "@/data/DatabaseProvider";
import { OcrBridge } from "@/ocr/OcrBridge";

export default function RootLayout() {
  const [loaded] = useFonts({
    Fraunces_500Medium,
    Fraunces_600SemiBold,
    Outfit_400Regular,
    Outfit_500Medium,
    Outfit_600SemiBold,
  });

  if (!loaded) {
    return (
      <View className="flex-1 items-center justify-center bg-paper">
        <Text className="font-outfit text-base text-mute">Till</Text>
      </View>
    );
  }

  return (
    <DatabaseProvider>
      <StatusBar style="dark" />
      <View className="flex-1 bg-paper-deep">
        <OcrBridge />
        <Stack
          screenOptions={{
            headerShown: false,
            contentStyle: { backgroundColor: "#E7DFD2" },
          }}
        />
      </View>
    </DatabaseProvider>
  );
}
