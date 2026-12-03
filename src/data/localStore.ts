import type { TillRepository } from "@/data/repository";
import type { SyncStore } from "@/data/sync/state";
import type { TillSnapshot } from "@/data/types";

/**
 * One device's on-disk book, partitioned by Clerk user id.
 * Rows saved before accounts exist have a null owner until the first sign-in claims them.
 */
export type LocalStore = {
  repoFor(userId: string): TillRepository;
  adoptLegacy(userId: string): Promise<TillSnapshot>;
  syncStore: SyncStore;
};
