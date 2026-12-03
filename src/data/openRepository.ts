import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";

import type { LocalStore } from "@/data/localStore";
import { createMemoryBook } from "@/data/localRepository";
import { createSqliteLocalStore, migrate } from "@/data/sqliteRepository";

export async function openLocalStore(): Promise<LocalStore> {
  try {
    const db = await SQLite.openDatabaseAsync("till.db");
    await migrate(db);
    await db.getFirstAsync("SELECT 1 AS ok");
    return createSqliteLocalStore(db);
  } catch (error) {
    if (Platform.OS !== "web") throw error;
    const storage = typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
    return createMemoryBook(storage);
  }
}
