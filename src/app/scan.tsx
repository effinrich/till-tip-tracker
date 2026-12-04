import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Image, Platform, Text, View } from "react-native";

import { CategoryEditor, TipOutLinesEditor } from "@/components/TipOutEditor";
import { DateStepper, TimeStepper } from "@/components/Pickers";
import { MoneyField } from "@/components/Money";
import { TipForm } from "@/components/TipForm";
import { applyParse, blankTip, valuesToEntry, type TipFormValues } from "@/components/tipValues";
import { Button, Field, Header, IconButton, Screen } from "@/components/ui";
import { activeShift } from "@/data/calculations";
import { localDateString, toIso } from "@/data/dates";
import { useDatabase } from "@/data/DatabaseProvider";
import { useShifts } from "@/data/useTill";
import { nudge } from "@/feedback";
import { engineLabel } from "@/ocr/config";
import { describeParse, parseReceiptText } from "@/ocr/parseReceipt";
import { parseShiftReview, type ParsedShiftReview } from "@/ocr/parseShiftReview";
import { pickReceipt } from "@/ocr/pickImage";
import { prepareReceipt } from "@/ocr/prepareImage";
import { recognizeImage } from "@/ocr/recognize";
import { sampleReceiptUri } from "@/ocr/sample";
import type { CategorySaleInput, TipOutInput } from "@/data/types";

type Phase = "choose" | "reading" | "review" | "shift";

type ShiftReviewDraft = {
  date: string;
  startMinutes: number;
  endMinutes: number | null;
  venue: string;
  cashTipCents: number;
  cardTipCents: number;
  netSalesCents: number | null;
  grossSalesCents: number | null;
  categories: CategorySaleInput[];
  tipOuts: TipOutInput[];
  receiptBase64: string;
  ocrText: string;
};

export default function ScanScreen() {
  const params = useLocalSearchParams<{ sample?: string }>();
  const sample = params.sample === "1";
  const shifts = useShifts() ?? [];
  const { run } = useDatabase();
  const [phase, setPhase] = useState<Phase>(sample || Platform.OS !== "web" ? "reading" : "choose");
  const [preview, setPreview] = useState<string | null>(null);
  const [values, setValues] = useState<TipFormValues>(() => blankTip());
  const [review, setReview] = useState<ShiftReviewDraft | null>(null);
  const [shiftChosen, setShiftChosen] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const started = useRef(false);
  const openId = activeShift(shifts, new Date())?.id ?? null;
  const form = !shiftChosen && openId ? { ...values, shiftId: openId } : values;

  const read = useCallback(async (source: "camera" | "library" | "sample") => {
    setError(null);
    setPhase("reading");
    try {
      const uri = source === "sample" ? await sampleReceiptUri() : await pickReceipt(source);
      if (!uri) {
        setPhase("choose");
        return;
      }
      setPreview(uri);
      const image = await prepareReceipt(uri);
      setPreview(`data:image/jpeg;base64,${image.base64}`);
      try {
        const recognition = await recognizeImage(image);
        const shiftReview = parseShiftReview(recognition.text);
        if (shiftReview) {
          setReview(reviewDraft(shiftReview, image.base64, recognition.text));
          setMessage(`Read a Toast shift review with ${engineLabel(recognition.engine, Platform.OS)}. Confirm the tips, sales, and tip-out before saving.`);
          setPhase("shift");
          return;
        }
        const parsed = parseReceiptText(recognition.text);
        setValues((current) => applyParse(current, parsed, image.base64, recognition.text));
        setMessage(`${describeParse(parsed)} Read with ${engineLabel(recognition.engine, Platform.OS)}.`);
      } catch (ocrError) {
        setValues((current) => ({ ...current, receiptBase64: image.base64 }));
        setMessage(ocrError instanceof Error ? `${ocrError.message} The photo is saved with the check.` : "Enter the amounts yourself. The photo is saved with the check.");
      }
      setPhase("review");
    } catch (readError) {
      setError(readError instanceof Error ? readError.message : "Could not open the camera.");
      setPhase("choose");
    }
  }, []);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const source = sample ? "sample" : Platform.OS === "web" ? null : "camera";
    if (!source) return;
    const timer = setTimeout(() => {
      void read(source);
    }, 0);
    return () => clearTimeout(timer);
  }, [read, sample]);

  async function saveShift() {
    if (!review) return;
    setSaving(true);
    setError(null);
    try {
      const saved = await run(async (repo) => {
        const shift = await repo.createShift({
          date: review.date,
          startMinutes: review.startMinutes,
          endMinutes: review.endMinutes,
          role: "server",
          venue: review.venue,
          notes: "Shift review",
          netSalesCents: review.netSalesCents && review.netSalesCents > 0 ? review.netSalesCents : null,
          grossSalesCents: review.grossSalesCents && review.grossSalesCents > 0 ? review.grossSalesCents : null,
          categorySales: review.categories.filter((sale) => sale.category.trim()),
          tipOuts: review.tipOuts,
        });
        await repo.createEntry({
          shiftId: shift.id,
          occurredAt: toIso(review.date, review.endMinutes ?? review.startMinutes),
          salesCents: review.netSalesCents ?? 0,
          cashTipCents: review.cashTipCents,
          cardTipCents: review.cardTipCents,
          notes: "Shift review",
          ocrText: review.ocrText,
          receiptBase64: review.receiptBase64,
        });
        return shift;
      });
      await nudge();
      router.replace(`/shift/${saved.id}`);
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the shift review.");
      setSaving(false);
    }
  }

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await run((repo) => repo.createEntry(valuesToEntry(form)));
      await nudge();
      router.replace("/");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Could not save the check.");
      setSaving(false);
    }
  }

  return (
    <Screen bottomInset>
      <Header
        eyebrow="Scan"
        title={phase === "shift" ? "Shift review" : phase === "review" ? "Confirm tip" : "Receipt"}
        right={<IconButton label="Close" name="close" onPress={() => (router.canGoBack() ? router.back() : router.replace("/"))} />}
      />
      {phase === "reading" ? (
        <View className="gap-4">
          {preview ? <Image source={{ uri: preview }} resizeMode="contain" className="h-72 w-full rounded-3xl bg-card" /> : null}
          <Text className="font-fraunces text-3xl text-ink">Reading the receipt…</Text>
          <Text className="font-outfit text-base leading-6 text-mute">
            The first read downloads the English model. The photo stays on this device.
          </Text>
        </View>
      ) : null}
      {phase === "choose" ? (
        <View className="gap-3">
          <Text className="mb-2 font-outfit text-base leading-6 text-mute">
            Point the camera at the bill. Till fills in the sales and the tip, and you confirm before anything is saved.
          </Text>
          {error ? <Text className="font-outfit text-sm text-danger">{error}</Text> : null}
          <Button label="Take photo" icon="camera-outline" onPress={() => void read("camera")} />
          <Button label="Photo library" icon="images-outline" variant="secondary" onPress={() => void read("library")} />
          <Button label="Try the sample receipt" variant="ghost" onPress={() => void read("sample")} />
        </View>
      ) : null}
      {phase === "shift" && review ? (
        <View className="gap-5">
          {message ? <Text className="font-outfit text-sm leading-5 text-ink">{message}</Text> : null}
          <Field label="Venue" value={review.venue} onChangeText={(venue) => setReview({ ...review, venue })} placeholder="Restaurant" />
          <View className="flex-row gap-3">
            <DateStepper label="Date" value={review.date} onChange={(date) => setReview({ ...review, date })} />
            <TimeStepper label="Start" minutes={review.startMinutes} onChange={(startMinutes) => setReview({ ...review, startMinutes })} />
          </View>
          <TimeStepper
            label="End"
            minutes={review.endMinutes ?? review.startMinutes}
            max={36 * 60}
            onChange={(endMinutes) => setReview({ ...review, endMinutes })}
          />
          <View className="flex-row gap-3">
            <MoneyField label="Cash tips" cents={review.cashTipCents} onChangeCents={(cashTipCents) => setReview({ ...review, cashTipCents })} />
            <MoneyField label="Non-cash tips" cents={review.cardTipCents} onChangeCents={(cardTipCents) => setReview({ ...review, cardTipCents })} />
          </View>
          <View className="flex-row gap-3">
            <MoneyField
              label="Net sales"
              cents={review.netSalesCents ?? 0}
              onChangeCents={(cents) => setReview({ ...review, netSalesCents: cents > 0 ? cents : null })}
            />
            <MoneyField
              label="Gross sales"
              cents={review.grossSalesCents ?? 0}
              onChangeCents={(cents) => setReview({ ...review, grossSalesCents: cents > 0 ? cents : null })}
            />
          </View>
          <CategoryEditor sales={review.categories} onChange={(categories) => setReview({ ...review, categories })} />
          <TipOutLinesEditor lines={review.tipOuts} sales={review.categories} onChange={(tipOuts) => setReview({ ...review, tipOuts })} />
          {error ? <Text className="font-outfit text-sm text-danger">{error}</Text> : null}
          <Button label={saving ? "Saving…" : "Save shift review"} disabled={saving} onPress={() => void saveShift()} />
        </View>
      ) : null}
      {phase === "review" ? (
        <View>
          <TipForm
            values={form}
            shifts={shifts}
            onChange={(next) => {
              setShiftChosen(true);
              setValues(next);
            }}
            onAttach={(source) => void read(source)}
            onClearReceipt={() => setValues((current) => ({ ...current, receiptBase64: null, ocrText: null }))}
            message={message}
            error={error}
            busy={false}
          />
          <View className="mt-6">
            <Button label={saving ? "Saving…" : "Save tip"} disabled={saving} onPress={() => void save()} />
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

function reviewDraft(parsed: ParsedShiftReview, base64: string, text: string): ShiftReviewDraft {
  const now = new Date();
  return {
    date: parsed.date ?? localDateString(now),
    startMinutes: parsed.startMinutes ?? now.getHours() * 60 + now.getMinutes(),
    endMinutes: parsed.endMinutes,
    venue: parsed.venue ?? "",
    cashTipCents: parsed.cashTipCents ?? 0,
    cardTipCents: parsed.cardTipCents ?? parsed.totalTipCents ?? 0,
    netSalesCents: parsed.netSalesCents,
    grossSalesCents: parsed.grossSalesCents,
    categories: parsed.categories.map((sale) => ({
      category: sale.category,
      quantity: sale.quantity,
      salesCents: sale.salesCents,
    })),
    tipOuts: parsed.tipOuts.map((line, index) => ({
      role: line.role,
      label: line.label,
      kind: "percent" as const,
      percentBps: line.percentBps ?? 0,
      categories: line.categories,
      basisCents: line.basisCents ?? 0,
      amountCents: line.amountCents,
      sortOrder: index,
    })),
    receiptBase64: base64,
    ocrText: text,
  };
}
