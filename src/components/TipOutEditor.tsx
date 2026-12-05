import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";

import { MoneyField } from "@/components/Money";
import { ChoiceChips } from "@/components/Pickers";
import { Field, cx } from "@/components/ui";
import { formatMoney } from "@/data/money";
import { amountFromBasis, categoryCoverage, formatPercentBps, matchedBasis, parsePercentBps, settleTipOut, splitCategories } from "@/data/tipOuts";
import { ROLES, type CategorySaleInput, type TipOutInput, type TipOutRuleInput } from "@/data/types";

export function CategoryEditor({
  sales,
  onChange,
}: {
  sales: CategorySaleInput[];
  onChange: (sales: CategorySaleInput[]) => void;
}) {
  return (
    <View className="gap-3">
      <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">Sales by category</Text>
      {sales.map((sale, index) => (
        <View key={sale.id ?? `category-${index}`} className="gap-2 rounded-2xl border border-line bg-card p-3">
          <Field label="Category" value={sale.category} onChangeText={(category) => updateSale(sales, index, { category }, onChange)} placeholder="Appetizers" />
          <MoneyField label="Net sales" cents={sale.salesCents} onChangeCents={(salesCents) => updateSale(sales, index, { salesCents }, onChange)} />
          <Pressable onPress={() => onChange(sales.filter((_, item) => item !== index))} className="self-start py-1">
            <Text className="font-outfit-medium text-sm text-danger">Remove</Text>
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() => onChange([...sales, { category: "", salesCents: 0 }])}
        className="self-start rounded-full border border-line bg-card px-3 py-2"
      >
        <Text className="font-outfit-medium text-sm text-ink">Add category</Text>
      </Pressable>
    </View>
  );
}

export function TipOutLinesEditor({
  lines,
  sales,
  onChange,
}: {
  lines: TipOutInput[];
  sales: CategorySaleInput[];
  onChange: (lines: TipOutInput[]) => void;
}) {
  const settled = lines.map((line) => settleTipOut(line, sales));
  return (
    <View className="gap-3">
      <Text className="font-outfit-medium text-xs uppercase tracking-widest text-mute">Tip-out</Text>
      {settled.map((line, index) => {
        const raw = lines[index];
        const coverage = raw ? categoryCoverage(raw.categories, sales) : "none";
        const categoryBasis = raw ? matchedBasis(raw.categories, sales) : null;
        const calculated = raw && coverage === "complete" && categoryBasis != null ? amountFromBasis(categoryBasis, raw.percentBps) : null;
        return (
          <View key={line.id ?? `line-${index}`} className="gap-3 rounded-2xl border border-line bg-card p-3">
            <View className="flex-row items-start justify-between gap-3">
              <View className="flex-1">
                <Text className="font-outfit-semibold text-base text-ink">{line.label || "Tip-out"}</Text>
                <Text className="mt-0.5 font-outfit text-sm text-mute">{lineSummary(line)}</Text>
              </View>
              <Text className="font-outfit-semibold text-base text-ink">{formatMoney(line.amountCents)}</Text>
            </View>
            <Field label="Name" value={lines[index]?.label ?? ""} onChangeText={(label) => patchLine(lines, index, { label }, onChange)} placeholder="Host" />
            <ChoiceChips options={[...ROLES]} value={line.role} onChange={(role) => patchLine(lines, index, { role }, onChange)} />
            <View className="flex-row gap-2">
              <KindChip label="Percent" selected={line.kind === "percent"} onPress={() => patchLine(lines, index, { kind: "percent" }, onChange)} />
              <KindChip label="Flat amount" selected={line.kind === "flat"} onPress={() => patchLine(lines, index, { kind: "flat", categories: [] }, onChange)} />
            </View>
            {line.kind === "percent" ? (
              <>
                <PercentField value={line.percentBps} onChange={(percentBps) => patchLine(lines, index, { percentBps }, onChange)} />
                <CategoryField categories={line.categories} onChange={(categories) => patchLine(lines, index, { categories }, onChange)} />
                {coverage === "complete" ? (
                  <Text className="font-outfit text-sm text-mute">Sales {formatMoney(line.basisCents)} from those categories.</Text>
                ) : (
                  <MoneyField label="Sales" cents={line.basisCents} onChangeCents={(basisCents) => patchLine(lines, index, { basisCents }, onChange)} />
                )}
                {calculated != null && line.amountCents !== calculated ? (
                  <Pressable onPress={() => patchLine(lines, index, { amountCents: calculated, basisCents: categoryBasis ?? 0 }, onChange)} className="self-start py-1">
                    <Text className="font-outfit-medium text-sm text-copper-dark">Use {formatMoney(calculated)} from category sales</Text>
                  </Pressable>
                ) : null}
                {coverage === "partial" && line.amountCents > 0 ? (
                  <Text className="font-outfit text-sm text-mute">Keeping the receipt amount until every category is filled in.</Text>
                ) : null}
              </>
            ) : (
              <MoneyField label="Amount" cents={line.amountCents} onChangeCents={(amountCents) => patchLine(lines, index, { amountCents }, onChange)} />
            )}
            <Pressable onPress={() => onChange(lines.filter((_, item) => item !== index))} className="self-start py-1">
              <Text className="font-outfit-medium text-sm text-danger">Remove</Text>
            </Pressable>
          </View>
        );
      })}
      <Pressable
        onPress={() =>
          onChange([
            ...lines,
            { role: "busser", label: "Busser", kind: "flat", percentBps: 0, categories: [], basisCents: 0, amountCents: 0, sortOrder: lines.length },
          ])
        }
        className="self-start rounded-full border border-line bg-card px-3 py-2"
      >
        <Text className="font-outfit-medium text-sm text-ink">Add a tip-out</Text>
      </Pressable>
    </View>
  );
}

export function RuleEditor({ rules, onChange }: { rules: TipOutRuleInput[]; onChange: (rules: TipOutRuleInput[]) => void }) {
  return (
    <View className="gap-3">
      {rules.map((rule, index) => (
        <View key={rule.id ?? `rule-${index}`} className="gap-3 rounded-2xl border border-line p-3">
          <Field label="Name" value={rule.label} onChangeText={(label) => patchRule(rules, index, { label }, onChange)} placeholder="Host" />
          <ChoiceChips options={[...ROLES]} value={rule.role} onChange={(role) => patchRule(rules, index, { role }, onChange)} />
          <View className="flex-row gap-2">
            <KindChip label="Percent" selected={rule.kind === "percent"} onPress={() => patchRule(rules, index, { kind: "percent" }, onChange)} />
            <KindChip label="Flat amount" selected={rule.kind === "flat"} onPress={() => patchRule(rules, index, { kind: "flat", categories: [] }, onChange)} />
          </View>
          {rule.kind === "percent" ? (
            <>
              <PercentField value={rule.percentBps} onChange={(percentBps) => patchRule(rules, index, { percentBps }, onChange)} />
              <CategoryField categories={rule.categories} onChange={(categories) => patchRule(rules, index, { categories }, onChange)} />
            </>
          ) : (
            <MoneyField label="Amount" cents={rule.flatCents} onChangeCents={(flatCents) => patchRule(rules, index, { flatCents }, onChange)} />
          )}
          <Pressable onPress={() => onChange(rules.filter((_, item) => item !== index))} className="self-start py-1">
            <Text className="font-outfit-medium text-sm text-danger">Remove</Text>
          </Pressable>
        </View>
      ))}
      <Pressable
        onPress={() =>
          onChange([
            ...rules,
            { role: "busser", label: "Busser", kind: "percent", percentBps: 100, categories: [], flatCents: 0, sortOrder: rules.length },
          ])
        }
        className="self-start rounded-full border border-line bg-card px-3 py-2"
      >
        <Text className="font-outfit-medium text-sm text-ink">Add a rule</Text>
      </Pressable>
    </View>
  );
}

function PercentField({ value, onChange }: { value: number; onChange: (percentBps: number) => void }) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(formatPercentBps(value));
  const shown = focused ? draft : formatPercentBps(value);
  return (
    <View>
      <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">Percent</Text>
      <View className="flex-row items-center rounded-2xl border border-line bg-card px-4">
        <TextInput
          accessibilityLabel="Percent"
          value={shown}
          onFocus={() => {
            setDraft(formatPercentBps(value));
            setFocused(true);
          }}
          onChangeText={(text) => {
            const cleaned = text.replace(/[^0-9.]/g, "");
            setDraft(cleaned);
            if (/^\d+(\.\d+)?$/.test(cleaned)) onChange(parsePercentBps(cleaned));
          }}
          onBlur={() => setFocused(false)}
          keyboardType="decimal-pad"
          placeholder="2"
          placeholderTextColor="#74695C"
          className="flex-1 py-3 font-outfit text-base text-ink"
        />
        <Text className="font-outfit text-base text-mute">%</Text>
      </View>
    </View>
  );
}

function CategoryField({ categories, onChange }: { categories: string[]; onChange: (categories: string[]) => void }) {
  const [focused, setFocused] = useState(false);
  const [draft, setDraft] = useState(categories.join(", "));
  const shown = focused ? draft : categories.join(", ");
  return (
    <View>
      <Text className="mb-2 font-outfit-medium text-xs uppercase tracking-widest text-mute">Categories</Text>
      <TextInput
        accessibilityLabel="Categories"
        value={shown}
        onFocus={() => {
          setDraft(categories.join(", "));
          setFocused(true);
        }}
        onChangeText={(value) => {
          setDraft(value);
          onChange(splitCategories(value));
        }}
        onBlur={() => setFocused(false)}
        placeholder="Appetizers, Entree, Salads, Sandwiches"
        placeholderTextColor="#74695C"
        className="rounded-2xl border border-line bg-card px-4 py-3 font-outfit text-base text-ink"
      />
    </View>
  );
}

function KindChip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className={cx("rounded-full border px-3 py-2", selected ? "border-ink bg-ink" : "border-line bg-paper")}>
      <Text className={cx("font-outfit-medium text-sm", selected ? "text-card" : "text-ink")}>{label}</Text>
    </Pressable>
  );
}

function lineSummary(line: TipOutInput): string {
  if (line.kind === "flat") return "Flat amount";
  const names = line.categories.length > 0 ? line.categories.join(", ") : "sales";
  return `${formatPercentBps(line.percentBps)}% of ${names}`;
}

function patchLine(lines: TipOutInput[], index: number, patch: Partial<TipOutInput>, onChange: (lines: TipOutInput[]) => void) {
  onChange(lines.map((line, item) => (item === index ? { ...line, ...patch } : line)));
}

function patchRule(rules: TipOutRuleInput[], index: number, patch: Partial<TipOutRuleInput>, onChange: (rules: TipOutRuleInput[]) => void) {
  onChange(rules.map((rule, item) => (item === index ? { ...rule, ...patch } : rule)));
}

function updateSale(sales: CategorySaleInput[], index: number, patch: Partial<CategorySaleInput>, onChange: (sales: CategorySaleInput[]) => void) {
  onChange(sales.map((sale, item) => (item === index ? { ...sale, ...patch } : sale)));
}
