import { describe, expect, it } from "vitest";

import { clerkErrorMessage } from "@/auth/clerkError";

describe("clerkErrorMessage", () => {
  it("prefers the user-facing long message", () => {
    expect(clerkErrorMessage({ message: "dev", longMessage: "That code is wrong." }, "fallback")).toBe("That code is wrong.");
    expect(clerkErrorMessage({ errors: [{ longMessage: "Password is too short." }] }, "fallback")).toBe("Password is too short.");
    expect(clerkErrorMessage(new Error("Network"), "fallback")).toBe("Network");
    expect(clerkErrorMessage(null, "fallback")).toBe("fallback");
  });
});
