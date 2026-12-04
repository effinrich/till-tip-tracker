import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AppState, Text, View } from "react-native";

import type { WeekStartsOn } from "@/data/dates";
import { openLocalStore } from "@/data/openRepository";
import type { LocalStore } from "@/data/localStore";
import type { TillRepository } from "@/data/repository";
import { createSyncedRepository, type SyncSnapshot, type SyncedRepository } from "@/data/sync/syncedRepository";
import { supabaseConfig } from "@/data/supabase/config";
import { asTillSupabase, createSupabaseBook } from "@/data/supabase/book";
import { createClerkSupabaseClient } from "@/data/supabase/client";
import { OcrBridge } from "@/ocr/OcrBridge";

export type SyncInfo = {
  mode: "cloud" | "local-only";
  pending: number;
  heldCount: number;
  offerUpload: boolean;
  lastError: string | null;
  lastSyncedAt: string | null;
  flush: () => Promise<void>;
  acceptUpload: () => Promise<void>;
  declineUpload: () => Promise<void>;
  uploadHeld: () => Promise<void>;
};

type Ready = {
  repo: TillRepository;
  revision: number;
  run: <T>(task: (repo: TillRepository) => Promise<T>) => Promise<T>;
  sync: SyncInfo;
  weekStartsOn: WeekStartsOn;
  setWeekStartsOn: (value: WeekStartsOn) => Promise<void>;
};

type DatabaseState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; repo: TillRepository; cloud: SyncedRepository | null };

const DatabaseContext = createContext<Ready | null>(null);

const localSync = (flush: () => Promise<void> = async () => undefined): SyncInfo => ({
  mode: "local-only",
  pending: 0,
  heldCount: 0,
  offerUpload: false,
  lastError: null,
  lastSyncedAt: null,
  flush,
  acceptUpload: async () => undefined,
  declineUpload: async () => undefined,
  uploadHeld: async () => undefined,
});

export function DatabaseProvider({
  userId,
  getToken,
  children,
}: {
  userId: string;
  getToken: () => Promise<string | null>;
  children: ReactNode;
}) {
  const getTokenRef = useRef(getToken);
  useEffect(() => {
    getTokenRef.current = getToken;
  }, [getToken]);
  const [state, setState] = useState<DatabaseState>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const [syncSnapshot, setSyncSnapshot] = useState<SyncSnapshot | null>(null);
  const [weekStartsOn, setWeekStartsOnState] = useState<WeekStartsOn>(0);
  const storeRef = useRef<LocalStore | null>(null);

  useEffect(() => {
    let active = true;
    openLocalStore()
      .then(async (store) => {
        storeRef.current = store;
        const week = await store.getWeekStartsOn(userId);
        if (active) setWeekStartsOnState(week);
        await store.adoptLegacy(userId);
        const local = store.repoFor(userId);
        const config = supabaseConfig();
        if (!config) {
          if (active) setState({ status: "ready", repo: local, cloud: null });
          return;
        }
        const client = createClerkSupabaseClient(config.url, config.anonKey, () => getTokenRef.current());
        const cloud = createSyncedRepository(local, createSupabaseBook(asTillSupabase(client), userId), store.syncStore, userId, {
          onStatus: (snapshot) => {
            if (active) setSyncSnapshot(snapshot);
          },
          onChange: () => {
            if (active) setRevision((value) => value + 1);
          },
        });
        await Promise.race([cloud.start(), new Promise((resolve) => setTimeout(resolve, 12_000))]);
        if (!active) return;
        setSyncSnapshot(cloud.status());
        setState({ status: "ready", repo: cloud, cloud });
      })
      .catch((error: unknown) => {
        if (!active) return;
        const message = error instanceof Error ? error.message : "The till could not be opened.";
        setState({ status: "error", message });
      });
    return () => {
      active = false;
    };
  }, [userId]);

  const cloud = state.status === "ready" ? state.cloud : null;

  useEffect(() => {
    if (!cloud) return;
    const syncNow = () => {
      void cloud.flush();
    };
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") syncNow();
    });
    const target = globalThis as { addEventListener?: (type: string, listener: () => void) => void; removeEventListener?: (type: string, listener: () => void) => void };
    target.addEventListener?.("focus", syncNow);
    return () => {
      subscription.remove();
      target.removeEventListener?.("focus", syncNow);
    };
  }, [cloud]);

  const setWeekStartsOn = useCallback(
    async (value: WeekStartsOn) => {
      setWeekStartsOnState(value);
      await storeRef.current?.setWeekStartsOn(userId, value);
    },
    [userId],
  );

  const run = useCallback(
    async <T,>(task: (repo: TillRepository) => Promise<T>) => {
      if (state.status !== "ready") throw new Error("The till is still opening.");
      const result = await task(state.repo);
      setRevision((value) => value + 1);
      if (state.cloud) void state.cloud.flush();
      return result;
    },
    [state],
  );

  const sync = useMemo<SyncInfo>(() => {
    if (!cloud || !syncSnapshot) return localSync();
    return {
      ...syncSnapshot,
      flush: () => cloud.flush(),
      acceptUpload: () => cloud.acceptUpload(),
      declineUpload: () => cloud.declineUpload(),
      uploadHeld: () => cloud.uploadHeld(),
    };
  }, [cloud, syncSnapshot]);

  const value = useMemo<Ready | null>(() => {
    if (state.status !== "ready") return null;
    return { repo: state.repo, revision, run, sync, weekStartsOn, setWeekStartsOn };
  }, [state, revision, run, sync, weekStartsOn, setWeekStartsOn]);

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

  return (
    <DatabaseContext.Provider value={value}>
      <View className="flex-1">
        <OcrBridge />
        {children}
      </View>
    </DatabaseContext.Provider>
  );
}

export function useDatabase(): Ready {
  const value = useContext(DatabaseContext);
  if (!value) throw new Error("useDatabase must be used within DatabaseProvider");
  return value;
}
