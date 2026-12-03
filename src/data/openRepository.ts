import * as SQLite from "expo-sqlite";
import { Platform } from "react-native";

import { createLocalRepository } from "@/data/localRepository";
import type { TillRepository } from "@/data/repository";
import { createSqliteRepository, migrate } from "@/data/sqliteRepository";

export async function openRepository(): Promise<TillRepository> {
  try {
    const db = await SQLite.openDatabaseAsync("till.db");
    await migrate(db);
    await db.getFirstAsync("SELECT 1 AS ok");
    return createSqliteRepository(db);
  } catch (error) {
    if (Platform.OS !== "web") throw error;
    const storage = typeof globalThis.localStorage === "undefined" ? null : globalThis.localStorage;
    return createLocalRepository(storage);
  }
}
