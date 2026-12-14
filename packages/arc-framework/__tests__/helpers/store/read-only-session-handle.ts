/** Fail a composing test even when a probe catches a rejected store write. */
import { afterEach } from "vitest";
import type { StoreHandle } from "../../../src/lib/store/create.js";

export function failOnSessionWrites(): (handle: StoreHandle) => StoreHandle {
  const attempts: string[] = [];
  const refuse = (operation: string) => (): never => {
    attempts.push(operation);
    throw new Error(`The session tried to write through its store handle (${operation}).`);
  };
  afterEach(() => {
    const writes = attempts.splice(0);
    if (writes.length > 0) throw new Error(`The session tried to write through its store handle: ${writes.join(", ")}.`);
  });
  // Keep the pulls that synchronize session entry or fetch saved history.
  return handle => ({
    ...handle,
    store: {
      ...handle.store,
      write: refuse("write"),
      batch: refuse("batch"),
      push: refuse("push"),
      maintain: refuse("maintain"),
    },
    sync: { ...handle.sync, maintain: refuse("sync.maintain") },
  });
}
