import type { ReactNode } from "react";
import { Text, View } from "react-native";

import { Screen } from "@/components/ui";

export function AuthScaffold({
  title,
  subtitle,
  children,
  footer,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Screen bottomInset>
      <View className="pt-6">
        <Text className="font-outfit-medium text-xs uppercase tracking-widest text-copper">Till</Text>
        <Text className="mt-2 font-fraunces text-5xl text-ink">{title}</Text>
        <Text className="mt-3 font-outfit text-base leading-6 text-mute">{subtitle}</Text>
        <View className="mt-8 gap-4">{children}</View>
        {footer ? <View className="mt-6">{footer}</View> : null}
      </View>
    </Screen>
  );
}
