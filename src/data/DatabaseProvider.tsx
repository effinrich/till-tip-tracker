import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { Text, View } from "react-native";

import { openRepository } from "@/data/openRepository";
import type { TillRepository } from "@/data/repository";

type Ready = {
  repo: TillRepository;
  revision: number;
  run: <T>(task: (repo: TillRepository) => Promise<T>) => Promise<T>;
};

type DatabaseState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; repo: TillRepository };

const DatabaseContext = createContext<Ready | null>(null);

export function DatabaseProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<DatabaseState>({ status: "loading" });
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    openRepository()
      .then((repo) => {
        if (active) setState({ status: "ready", repo });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "The till could not be opened.";
        setState({ status: "error", message });
      });
    return () => {
      active = false;
    };
  }, []);

  const run = useCallback(
    async <T,>(task: (repo: TillRepository) => Promise<T>) => {
      if (state.status !== "ready") throw new Error("The till is still opening.");
      const result = await task(state.repo);
      setRevision((value) => value + 1);
      return result;
    },
    [state],
  );

  const value = useMemo<Ready | null>(() => {
    if (state.status !== "ready") return null;
    return { repo: state.repo, revision, run };
  }, [state, revision, run]);

  if (state.status === "loading") {
    return (
      <View className="flex-1 items-center justify-center bg-paper px-8">
        <Text className="font-fraunces text-4xl text-ink">Till</Text>
        <Text className="mt-3 font-outfit text-base text-mute">Opening your book…</Text>
      </View>
    );
  }

  if (state.status === "error" || !value) {
    return (
      <View className="flex-1 items-center justify-center bg-paper px-8">
        <Text className="font-fraunces text-3xl text-ink">Could not open Till</Text>
        <Text className="mt-3 text-center font-outfit text-base text-mute">
          {state.status === "error" ? state.message : "Try restarting the app."}
        </Text>
      </View>
    );
  }

  return <DatabaseContext.Provider value={value}>{children}</DatabaseContext.Provider>;
}

export function useDatabase(): Ready {
  const value = useContext(DatabaseContext);
  if (!value) throw new Error("useDatabase must be used within DatabaseProvider");
  return value;
}
