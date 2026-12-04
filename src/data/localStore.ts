import type { WeekStartsOn } from "@/data/dates";
import type { TillRepository } from "@/data/repository";
import type { SyncStore } from "@/data/sync/state";
import type { TillSnapshot } from "@/data/types";

/**
 * One device's on-disk book, partitioned by Clerk user id.
 * Rows saved before accounts exist have a null owner until the first sign-in claims them.
 * The work-week preference stays on the device and is not part of the synced book.
 */
export type LocalStore = {
  repoFor(userId: string): TillRepository;
  adoptLegacy(userId: string): Promise<TillSnapshot>;
  syncStore: SyncStore;
  getWeekStartsOn(userId: string): Promise<WeekStartsOn>;
  setWeekStartsOn(userId: string, value: WeekStartsOn): Promise<void>;
};
