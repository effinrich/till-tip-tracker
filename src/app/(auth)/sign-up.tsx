import { useSignUp } from "@clerk/expo";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { clerkErrorMessage } from "@/auth/clerkError";
import { useSocialSignIn } from "@/auth/useSocialSignIn";
import { AuthScaffold } from "@/components/AuthScaffold";
import { SocialButtons } from "@/components/SocialButtons";
import { Button, Field } from "@/components/ui";

type Step = "form" | "code" | "more";

export default function SignUpScreen() {
  const { signUp } = useSignUp();
  const social = useSocialSignIn();
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const needsFirst = signUp.missingFields.some((field) => field === "first_name");
  const needsLast = signUp.missingFields.some((field) => field === "last_name");
  const needsLegal = signUp.missingFields.some((field) => field === "legal_accepted");

  async function finish() {
    if (signUp.status === "missing_requirements") {
      setStep("more");
      return;
    }
    if (signUp.status !== "complete") {
      const missing = signUp.missingFields.join(", ");
      setError(missing ? `Clerk still needs ${missing}.` : `Could not finish creating the account (${signUp.status}).`);
      return;
    }
    const { error: finalError } = await signUp.finalize();
    if (finalError) setError(clerkErrorMessage(finalError, "Could not finish creating the account."));
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (step === "form") {
        const { error: passwordError } = await signUp.password({ emailAddress: email.trim(), password });
        if (passwordError) {
          setError(clerkErrorMessage(passwordError, "Could not create that account."));
          return;
        }
        const { error: sendError } = await signUp.verifications.sendEmailCode();
        if (sendError) {
          setError(clerkErrorMessage(sendError, "Could not send a code."));
          return;
        }
        setStep("code");
        return;
      }
      if (step === "code") {
        const { error: verifyError } = await signUp.verifications.verifyEmailCode({ code: code.trim() });
        if (verifyError) {
          setError(clerkErrorMessage(verifyError, "That code didn't work."));
          return;
        }
        await finish();
        return;
      }
      const { error: updateError } = await signUp.update({
        ...(needsFirst ? { firstName: firstName.trim() } : {}),
        ...(needsLast ? { lastName: lastName.trim() } : {}),
        ...(needsLegal ? { legalAccepted: true } : {}),
      });
      if (updateError) {
        setError(clerkErrorMessage(updateError, "Could not save those details."));
        return;
      }
      await finish();
    } finally {
      setBusy(false);
    }
  }

  const shownError = error ?? social.error;

  return (
    <AuthScaffold
      title={step === "form" ? "Create an account" : step === "code" ? "Check your email" : "One more thing"}
      subtitle={
        step === "code"
          ? `Enter the code sent to ${email.trim() || "your email"}.`
          : "Email and a password. Google and Apple work too, once they're turned on in Clerk."
      }
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.push("/sign-in")} className="items-center py-2">
          <Text className="font-outfit text-base text-mute">
            Already have an account? <Text className="font-outfit-semibold text-ink">Sign in</Text>
          </Text>
        </Pressable>
      }
    >
      {step === "form" ? (
        <>
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            placeholder="you@restaurant.com"
            keyboardType="email-address"
            autoCapitalize="none"
            autoComplete="email"
          />
          <Field label="Password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry autoComplete="new-password" />
        </>
      ) : null}
      {step === "code" ? (
        <Field label="Code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" />
      ) : null}
      {step === "more" && needsFirst ? <Field label="First name" value={firstName} onChangeText={setFirstName} autoComplete="given-name" /> : null}
      {step === "more" && needsLast ? <Field label="Last name" value={lastName} onChangeText={setLastName} autoComplete="family-name" /> : null}
      {step === "more" && needsLegal ? (
        <Text className="font-outfit text-sm leading-5 text-mute">Continuing accepts the terms configured for this Clerk application.</Text>
      ) : null}
      {shownError ? <Text className="font-outfit text-sm text-danger">{shownError}</Text> : null}
      <Button
        label={busy ? "Working…" : step === "form" ? "Create account" : "Continue"}
        disabled={busy || social.busy !== null}
        onPress={() => void submit()}
      />
      {step === "form" ? <SocialButtons busy={social.busy} onPress={(provider) => void social.start(provider)} /> : null}
      <View nativeID="clerk-captcha" />
    </AuthScaffold>
  );
}
