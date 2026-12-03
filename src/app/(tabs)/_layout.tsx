import { Ionicons } from "@expo/vector-icons";
import { Tabs, type BottomTabBarProps } from "expo-router/js-tabs";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { cx } from "@/components/ui";

const TABS = [
  { name: "index", label: "Today", icon: "wallet-outline", active: "wallet" },
  { name: "shifts", label: "Shifts", icon: "time-outline", active: "time" },
  { name: "summary", label: "Summary", icon: "bar-chart-outline", active: "bar-chart" },
] as const;

function TillTabBar({ state, navigateToTab }: BottomTabBarProps) {
  return (
    <View className="bg-paper-deep">
      <View className="w-full max-w-lg self-center border-t border-line bg-paper">
        <SafeAreaView edges={["bottom"]}>
          <View className="flex-row px-2 pt-1">
            {state.routes.map((route, index) => {
              const tab = TABS.find((item) => item.name === route.name);
              if (!tab) return null;
              const focused = state.index === index;
              return (
                <Pressable
                  key={route.key}
                  accessibilityRole="button"
                  accessibilityState={{ selected: focused }}
                  accessibilityLabel={tab.label}
                  onPress={() => {
                    if (!focused) navigateToTab(route.key);
                  }}
                  className="flex-1 items-center py-2"
                >
                  <Ionicons name={focused ? tab.active : tab.icon} size={22} color={focused ? "#C65D32" : "#74695C"} />
                  <Text className={cx("mt-1 font-outfit-medium text-xs", focused ? "text-copper" : "text-mute")}>{tab.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </SafeAreaView>
      </View>
    </View>
  );
}

export default function TabLayout() {
  return (
    <Tabs tabBar={(props) => <TillTabBar {...props} />} screenOptions={{ headerShown: false }}>
      <Tabs.Screen name="index" options={{ title: "Today" }} />
      <Tabs.Screen name="shifts" options={{ title: "Shifts" }} />
      <Tabs.Screen name="summary" options={{ title: "Summary" }} />
    </Tabs>
  );
}
