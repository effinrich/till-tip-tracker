export type OutboxOp =
  | { kind: "upsert-shift"; shiftId: string }
  | { kind: "delete-shift"; shiftId: string }
  | { kind: "upsert-entry"; entryId: string }
  | { kind: "delete-entry"; entryId: string }
  | { kind: "upsert-pool"; poolId: string }
  | { kind: "replace-rules" }
  | { kind: "upsert-preferences" }
  | { kind: "replace-all" }
  | { kind: "clear-all" };

/**
 * Collapse the queue so the latest intent for each row wins.
 * A later edit after clear/replace becomes a full replace, which re-reads the local book at flush time.
 */
export function enqueue(outbox: OutboxOp[], op: OutboxOp): OutboxOp[] {
  if (op.kind === "replace-all" || op.kind === "clear-all") return [op];
  if (outbox.some((item) => item.kind === "replace-all" || item.kind === "clear-all")) {
    return [{ kind: "replace-all" }];
  }
  const id = recordId(op);
  return [...outbox.filter((item) => recordId(item) !== id), op];
}

export function recordId(op: OutboxOp): string | null {
  if (op.kind === "upsert-shift" || op.kind === "delete-shift") return `shift:${op.shiftId}`;
  if (op.kind === "upsert-entry" || op.kind === "delete-entry") return `entry:${op.entryId}`;
  if (op.kind === "upsert-pool") return `pool:${op.poolId}`;
  if (op.kind === "replace-rules") return "rules";
  if (op.kind === "upsert-preferences") return "preferences";
  return null;
}
