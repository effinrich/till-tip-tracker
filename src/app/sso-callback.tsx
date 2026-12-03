import { HandleSSOCallback } from "@clerk/react";
import { router, type Href } from "expo-router";
import * as WebBrowser from "expo-web-browser";
import { useEffect } from "react";
import { Platform, Text, View } from "react-native";

WebBrowser.maybeCompleteAuthSession();

export default function SsoCallbackScreen() {
  if (Platform.OS === "web") return <WebSsoCallback />;
  return <NativeSsoCallback />;
}

function NativeSsoCallback() {
  useEffect(() => {
    WebBrowser.maybeCompleteAuthSession();
  }, []);
  return (
    <View className="flex-1 items-center justify-center bg-paper px-8">
      <Text className="font-fraunces text-4xl text-ink">Till</Text>
      <Text className="mt-3 font-outfit text-base text-mute">Finishing sign-in…</Text>
    </View>
  );
}

function WebSsoCallback() {
  return (
    <View className="flex-1 items-center justify-center bg-paper px-8">
      <Text className="font-fraunces text-4xl text-ink">Till</Text>
      <Text className="mt-3 font-outfit text-base text-mute">Finishing sign-in…</Text>
      <HandleSSOCallback
        navigateToApp={({ decorateUrl }: { decorateUrl: (url: string) => string }) => go(decorateUrl("/"))}
        navigateToSignIn={() => router.replace("/sign-in")}
        navigateToSignUp={() => router.replace("/sign-up")}
      />
    </View>
  );
}

function go(url: string) {
  if (url.startsWith("http")) {
    const location = (globalThis as { location?: { assign?: (next: string) => void } }).location;
    location?.assign?.(url);
    return;
  }
  router.replace(url as Href);
}
