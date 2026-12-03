import { useSSO } from "@clerk/expo/experimental";
import { useSignIn } from "@clerk/expo";
import { useState } from "react";
import { Platform } from "react-native";

import { clerkErrorMessage } from "@/auth/clerkError";

export type SocialProvider = "google" | "apple";

function webOrigin(): string {
  const location = (globalThis as { location?: { origin?: string } }).location;
  return location?.origin ?? "";
}

export function useSocialSignIn() {
  const { startSSOFlow } = useSSO();
  const { signIn } = useSignIn();
  const [busy, setBusy] = useState<SocialProvider | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function start(provider: SocialProvider) {
    setBusy(provider);
    setError(null);
    const strategy = provider === "google" ? "oauth_google" : "oauth_apple";
    try {
      if (Platform.OS === "web") {
        const origin = webOrigin();
        const { error: ssoError } = await signIn.sso({
          strategy,
          redirectUrl: `${origin}/`,
          redirectCallbackUrl: `${origin}/sso-callback`,
        });
        if (ssoError) setError(clerkErrorMessage(ssoError, "Could not open the sign-in window."));
        return;
      }
      const result = await startSSOFlow({ strategy });
      if (result.createdSessionId) return;
      const kind = result.authSessionResult?.type;
      if (kind === "cancel" || kind === "dismiss") return;
      setError("The sign-in window closed before it finished.");
    } catch (caught) {
      setError(clerkErrorMessage(caught, "Could not sign in."));
    } finally {
      setBusy(null);
    }
  }

  return { busy, error, start, clearError: () => setError(null) };
}
