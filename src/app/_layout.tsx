import "../../global.css";

import { ClerkProvider, useAuth } from "@clerk/expo";
import { Fraunces_500Medium, Fraunces_600SemiBold } from "@expo-google-fonts/fraunces";
import { Outfit_400Regular, Outfit_500Medium, Outfit_600SemiBold } from "@expo-google-fonts/outfit";
import { Stack } from "expo-router";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { Text, View } from "react-native";

import { clerkPublishableKey } from "@/auth/config";
import { MissingConfig } from "@/auth/MissingConfig";
import { tokenCache } from "@/auth/tokenCache";
import { UploadOffer } from "@/components/UploadOffer";
import { DatabaseProvider } from "@/data/DatabaseProvider";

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

  const publishableKey = clerkPublishableKey();
  if (!publishableKey) return <MissingConfig />;

  return (
    <ClerkProvider publishableKey={publishableKey} tokenCache={tokenCache}>
      <StatusBar style="dark" />
      <RootShell />
    </ClerkProvider>
  );
}

function RootShell() {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  if (!isLoaded) {
    return (
      <View className="flex-1 items-center justify-center bg-paper">
        <Text className="font-outfit text-base text-mute">Till</Text>
      </View>
    );
  }

  const navigator = <RootNavigator signedIn={isSignedIn === true} />;
  if (!isSignedIn || !userId) return navigator;
  return (
    <DatabaseProvider userId={userId} getToken={async () => (await getToken()) ?? null}>
      {navigator}
      <UploadOffer />
    </DatabaseProvider>
  );
}

function RootNavigator({ signedIn }: { signedIn: boolean }) {
  return (
    <View className="flex-1 bg-paper-deep">
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: "#E7DFD2" },
        }}
      >
        <Stack.Protected guard={signedIn}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="log" />
          <Stack.Screen name="scan" />
          <Stack.Screen name="shift/new" />
          <Stack.Screen name="shift/[id]" />
          <Stack.Screen name="entry/[id]" />
        </Stack.Protected>
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="(auth)" />
        </Stack.Protected>
        <Stack.Screen name="sso-callback" />
      </Stack>
    </View>
  );
}
