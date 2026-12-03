import { useSignIn } from "@clerk/expo";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { clerkErrorMessage } from "@/auth/clerkError";
import { useSocialSignIn } from "@/auth/useSocialSignIn";
import { AuthScaffold } from "@/components/AuthScaffold";
import { SocialButtons } from "@/components/SocialButtons";
import { Button, Field, Segmented } from "@/components/ui";

type Mode = "password" | "code";
type Step = "form" | "code" | "mfa";

export default function SignInScreen() {
  const { signIn } = useSignIn();
  const social = useSocialSignIn();
  const [mode, setMode] = useState<Mode>("password");
  const [step, setStep] = useState<Step>("form");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function switchMode(next: Mode) {
    setMode(next);
    setStep("form");
    setCode("");
    setError(null);
    social.clearError();
    void signIn.reset();
  }

  async function finish() {
    if (signIn.status === "needs_second_factor" || signIn.status === "needs_client_trust") {
      const { error: sendError } = await signIn.mfa.sendEmailCode();
      if (sendError) {
        setError(clerkErrorMessage(sendError, "Could not send a verification code."));
        return;
      }
      setStep("mfa");
      return;
    }
    if (signIn.isTransferable) {
      setError("No account uses that email yet. Create one instead.");
      return;
    }
    if (signIn.status !== "complete") {
      setError("Sign-in needs another step. In Clerk, enable email, password, and email code.");
      return;
    }
    const { error: finalError } = await signIn.finalize();
    if (finalError) setError(clerkErrorMessage(finalError, "Could not finish signing in."));
  }

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      if (step === "mfa") {
        const { error: verifyError } = await signIn.mfa.verifyEmailCode({ code: code.trim() });
        if (verifyError) {
          setError(clerkErrorMessage(verifyError, "That code didn't work."));
          return;
        }
        await finish();
        return;
      }
      if (mode === "code" && step === "form") {
        const { error: sendError } = await signIn.emailCode.sendCode({ emailAddress: email.trim() });
        if (sendError) {
          setError(clerkErrorMessage(sendError, "Could not send a code."));
          return;
        }
        setStep("code");
        return;
      }
      if (mode === "code") {
        const { error: verifyError } = await signIn.emailCode.verifyCode({ code: code.trim() });
        if (verifyError) {
          setError(clerkErrorMessage(verifyError, "That code didn't work."));
          return;
        }
        await finish();
        return;
      }
      const { error: passwordError } = await signIn.password({ emailAddress: email.trim(), password });
      if (passwordError) {
        setError(clerkErrorMessage(passwordError, "Could not sign in."));
        return;
      }
      await finish();
    } finally {
      setBusy(false);
    }
  }

  const shownError = error ?? social.error;
  const title = step === "form" ? "Sign in" : "Check your email";
  const subtitle =
    step === "form"
      ? "Your shifts and checks stay with your account, and on this phone when you're offline."
      : `Enter the code sent to ${email.trim() || "your email"}.`;

  return (
    <AuthScaffold
      title={title}
      subtitle={subtitle}
      footer={
        <Pressable accessibilityRole="button" onPress={() => router.push("/sign-up")} className="items-center py-2">
          <Text className="font-outfit text-base text-mute">
            New here? <Text className="font-outfit-semibold text-ink">Create an account</Text>
          </Text>
        </Pressable>
      }
    >
      {step === "form" ? (
        <Segmented
          value={mode}
          onChange={switchMode}
          options={[
            { id: "password", label: "Password" },
            { id: "code", label: "Email code" },
          ]}
        />
      ) : null}
      {step === "form" ? (
        <Field
          label="Email"
          value={email}
          onChangeText={setEmail}
          placeholder="you@restaurant.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoComplete="email"
        />
      ) : null}
      {step === "form" && mode === "password" ? (
        <Field label="Password" value={password} onChangeText={setPassword} placeholder="Password" secureTextEntry autoComplete="password" />
      ) : null}
      {step !== "form" ? (
        <Field label="Code" value={code} onChangeText={setCode} placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" />
      ) : null}
      {shownError ? <Text className="font-outfit text-sm text-danger">{shownError}</Text> : null}
      <Button
        label={busy ? "Working…" : step === "form" && mode === "code" ? "Email me a code" : "Sign in"}
        disabled={busy || social.busy !== null}
        onPress={() => void submit()}
      />
      {step === "form" ? (
        <View>
          <SocialButtons busy={social.busy} onPress={(provider) => void social.start(provider)} />
        </View>
      ) : (
        <Button label="Use a different email" variant="ghost" onPress={() => switchMode(mode)} />
      )}
      <View nativeID="clerk-captcha" />
    </AuthScaffold>
  );
}
