import { Text, View } from "react-native";

import { Card, Screen } from "@/components/ui";

const KEYS = [
  "EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY",
  "EXPO_PUBLIC_SUPABASE_URL",
  "EXPO_PUBLIC_SUPABASE_ANON_KEY",
];

export function MissingConfig() {
  return (
    <Screen bottomInset>
      <View className="pt-8">
        <Text className="font-outfit-medium text-xs uppercase tracking-widest text-copper">Till</Text>
        <Text className="mt-2 font-fraunces text-5xl text-ink">Add your keys</Text>
        <Text className="mt-3 font-outfit text-base leading-6 text-mute">
          Till signs servers in with Clerk and keeps the book in Supabase. Copy .env.example to .env and fill in the publishable keys. Nothing secret belongs in the app.
        </Text>
        <Card className="mt-8">
          {KEYS.map((key) => (
            <Text key={key} className="py-1 font-outfit text-sm text-ink">
              {key}
            </Text>
          ))}
          <Text className="mt-3 font-outfit text-sm leading-5 text-mute">
            The Supabase anon key can also be set as EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY. Restart the dev server after saving .env.
          </Text>
        </Card>
      </View>
    </Screen>
  );
}
