import { Ionicons } from "@expo/vector-icons";
import { cssInterop } from "nativewind";
import type { ComponentProps, ReactNode } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

cssInterop(SafeAreaView, { className: "style" });

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}

export function Screen({
  children,
  footer,
  bottomInset = false,
}: {
  children: ReactNode;
  footer?: ReactNode;
  bottomInset?: boolean;
}) {
  return (
    <View className="flex-1 bg-paper-deep">
      <SafeAreaView className="w-full max-w-lg flex-1 self-center bg-paper" edges={bottomInset ? ["top", "bottom"] : ["top"]}>
        <ScrollView className="flex-1" keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View className="px-5 pb-8 pt-4">{children}</View>
        </ScrollView>
        {footer ? <View className="px-5 pb-3">{footer}</View> : null}
      </SafeAreaView>
    </View>
  );
}

export function Header({
  eyebrow,
  title,
  right,
}: {
  eyebrow?: string;
  title: string;
  right?: ReactNode;
}) {
  return (
    <View className="mb-5 flex-row items-end justify-between">
      <View className="flex-1 pr-3">
        {eyebrow ? <Text className="mb-1 font-outfit-medium text-xs uppercase tracking-widest text-mute">{eyebrow}</Text> : null}
        <Text className="font-fraunces text-4xl text-ink">{title}</Text>
      </View>
      {right}
    </View>
  );
}

export function IconButton({
  label,
  name,
  onPress,
}: {
  label: string;
  name: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      className="h-11 w-11 items-center justify-center rounded-full border border-line bg-card active:opacity-70"
    >
      <Ionicons name={name} size={20} color="#1C1712" />
    </Pressable>
  );
}

const BUTTONS = {
  primary: { button: "bg-copper", text: "text-card" },
  secondary: { button: "border border-line bg-card", text: "text-ink" },
  ghost: { button: "bg-transparent", text: "text-ink" },
  danger: { button: "bg-danger-soft", text: "text-danger" },
} as const;

export function Button({
  label,
  onPress,
  variant = "primary",
  disabled = false,
  icon,
}: {
  label: string;
  onPress: () => void;
  variant?: keyof typeof BUTTONS;
  disabled?: boolean;
  icon?: keyof typeof Ionicons.glyphMap;
}) {
  const tone = BUTTONS[variant];
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      className={cx("min-h-12 flex-row items-center justify-center gap-2 rounded-2xl px-4 py-3 active:opacity-80", tone.button, disabled && "opacity-50")}
    >
      {icon ? <Ionicons name={icon} size={18} color={variant === "primary" ? "#FFFCF7" : variant === "danger" ? "#9C3B32" : "#1C1712"} /> : null}
      <Text className={cx("font-outfit-semibold text-base", tone.text)}>{label}</Text>
    </Pressable>
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <View className={cx("rounded-3xl border border-line bg-card p-4", className)}>{children}</View>;
}

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline = false,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize,
  autoComplete,
}: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  multiline?: boolean;
  secureTextEntry?: boolean;
  keyboardType?: ComponentProps<typeof TextInput>["keyboardType"];
  autoCapitalize?: ComponentProps<typeof TextInput>["autoCapitalize"];
  autoComplete?: ComponentProps<typeof TextInput>["autoComplete"];
}) {
  return (
    <View>
      <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">{label}</Text>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor="#74695C"
        multiline={multiline}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        autoComplete={autoComplete}
        className={cx("rounded-2xl border border-line bg-card px-4 py-3 font-outfit text-base text-ink", multiline && "min-h-24")}
      />
    </View>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { id: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <View className="flex-row rounded-2xl bg-paper-deep p-1">
      {options.map((option) => {
        const selected = option.id === value;
        return (
          <Pressable
            key={option.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onChange(option.id)}
            className={cx("flex-1 items-center rounded-xl py-2", selected && "bg-card")}
          >
            <Text className={cx("font-outfit-medium text-sm", selected ? "text-ink" : "text-mute")}>{option.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export function EmptyState({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <Card className="items-start">
      <View className="mb-3 h-1 w-8 rounded-full bg-copper" />
      <Text className="font-fraunces text-2xl text-ink">{title}</Text>
      <Text className="mt-2 font-outfit text-base leading-6 text-mute">{body}</Text>
      {children ? <View className="mt-4 w-full gap-3">{children}</View> : null}
    </Card>
  );
}
