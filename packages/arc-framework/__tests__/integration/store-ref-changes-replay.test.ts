/** A long change replay reads each captured metadata blob once and lets due timers run at every step of the replay. */
import { chmod, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import type * as Metadata from "../../src/lib/store/ref/metadata.js";
import type * as Snapshots from "../../src/lib/store/ref/history-snapshots.js";
import type * as Codec from "../../src/lib/store/ref/codec.js";
import type * as Receipts from "../../src/lib/store/ref/history-receipts.js";

type ReplayStep = "reference" | "state" | "event";

const metadataReads = vi.hoisted(() => ({ count: 0 }));
const replay = vi.hoisted(() => ({ step: "" as ReplayStep | "", calls: 0, fired: false, observed: false }));

// In an armed replay, the first call of the armed step schedules a timer, then holds the event loop past the replay's
// time slice without yielding; the very next call of that step reports whether the replay let the timer run first.
const holdThenObserve = vi.hoisted(() => (step: ReplayStep): void => {
  if (replay.step !== step) return;
  replay.calls += 1;
  if (replay.calls === 1) {
    setTimeout(() => { replay.fired = true; }, 0);
    const due = performance.now() + 60;
    while (performance.now() < due) { /* the timer comes due inside the replay */ }
  } else if (replay.calls === 2) replay.observed = replay.fired;
});

vi.mock("../../src/lib/store/ref/metadata.js", async importOriginal => {
  const original = await importOriginal<typeof Metadata>();
  const read = original.readRefMetadata as (...args: unknown[]) => Metadata.RefMetadataRead;
  return { ...original, readRefMetadata: ((...args: unknown[]) => {
    metadataReads.count += 1;
    return read(...args);
  }) as typeof original.readRefMetadata };
});

vi.mock("../../src/lib/store/ref/codec.js", async importOriginal => {
  const original = await importOriginal<typeof Codec>();
  return { ...original, decodeReference: ((...args: Parameters<typeof original.decodeReference>) => {
    holdThenObserve("reference");
    return original.decodeReference(...args);
  }) as typeof original.decodeReference };
});

vi.mock("../../src/lib/store/ref/history-snapshots.js", async importOriginal => {
  const original = await importOriginal<typeof Snapshots>();
  return { ...original, historicalState: (async (...args: Parameters<typeof original.historicalState>) => {
    holdThenObserve("state");
    return original.historicalState(...args);
  }) as typeof original.historicalState };
});

vi.mock("../../src/lib/store/ref/history-receipts.js", async importOriginal => {
  const original = await importOriginal<typeof Receipts>();
  return { ...original, withCreationReceipt: ((...args: Parameters<typeof original.withCreationReceipt>) => {
    holdThenObserve("event");
    return original.withCreationReceipt(...args);
  }) as typeof original.withCreationReceipt };
});

/** A personal ref holding `records` documents, then `rounds` commits that each change one of them. */
async function personalWindow(records: number, rounds: number) {
  const f = await createRefFixture();
  const documents = [];
  for (let index = 0; index < records; index += 1) {
    documents.push(await seed(f, f.reference("personal/document", `doc-${String(index)}`), `start ${String(index)}\n`));
  }
  const from = await f.settle();
  for (let round = 1; round <= rounds; round += 1) {
    const document = documents[round % records];
    if (document === undefined) throw new Error("expected a seeded document");
    const current = success(await f.store.read({ reference: document.reference }));
    success(await f.store.write(update(f, current, `round ${String(round)}\n`)));
  }
  return { f, from, to: await f.settle() };
}

/** Move a work item to the archive, or back to active work. */
async function place(f: Awaited<ReturnType<typeof createRefFixture>>, record: StoreRecord, archived: boolean): Promise<StoreRecord> {
  success(await f.store.write({ ...update(f, record, record.content),
    placement: archived ? { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } : { kind: "active" } }));
  return success(await f.store.read({ reference: record.reference }));
}

describe("change replay over a long window", () => {
  it("reads metadata a number of times that does not grow with the records in the window", async () => {
    const counts: number[] = [];
    for (const records of [4, 16]) {
      const { f, from, to } = await personalWindow(records, 6);
      metadataReads.count = 0;
      const changes = success(await f.store.changes({ from, to }));
      counts.push(metadataReads.count);
      expect(changes).toHaveLength(6);
    }
    expect(counts[1]).toBe(counts[0]);
  });

  it("refuses a window longer than the requested limit before reading it, and replays one within it", async () => {
    const { f, from, to } = await personalWindow(2, 6);
    metadataReads.count = 0;
    expect(await f.store.changes({ from, to, limit: 5 })).toMatchObject({ status: "refused",
      refusal: { code: "window-too-long", class: "recoverable", commits: 6, limit: 5 } });
    expect(metadataReads.count).toBe(0);
    expect(success(await f.store.changes({ from, to, limit: 6 }))).toHaveLength(6);
  });

  it("counts an item's edits up to its archive inside the window", async () => {
    const f = await createRefFixture();
    const primary = await seed(f, f.reference("work-item/record"));
    const from = await f.settle();
    let notes = await seed(f, recordReferences["work-item/notes"](primary.reference.owner), "note 0\n");
    for (let round = 1; round <= 4; round += 1) {
      success(await f.store.write(update(f, notes, `note ${String(round)}\n`)));
      notes = success(await f.store.read({ reference: notes.reference }));
    }
    await place(f, success(await f.store.read({ reference: primary.reference })), true);
    const to = await f.settle();
    expect(await f.store.changes({ from, to, limit: 2 })).toMatchObject({ status: "refused", refusal: { code: "window-too-long" } });
  });

  it("surfaces a failed count instead of replaying the window it was asked to bound", async () => {
    const { f, from, to } = await personalWindow(1, 2);
    const store = createRefStore({ ...f.ports, execInput: (args, input, options) => args.includes("--count")
      ? Promise.reject(makeGitProcessError({ command: "git", args, exitCode: 128, stderr: "fatal: out of memory\n" }))
      : f.ports.execInput(args, input, options) });
    metadataReads.count = 0;
    await expect(store.changes({ from, to, limit: 1 })).rejects.toMatchObject({ exitCode: 128, stderr: expect.stringContaining("out of memory") });
    expect(metadataReads.count).toBe(0);
  });

  it("leaves a commit the count cannot reach to the window read, which names the missing history", async () => {
    const { f, from, to } = await personalWindow(1, 4);
    const { stdout } = await f.ports.exec("git", ["rev-parse", "refs/arc/user/test-user/personal~2"], { cwd: f.root });
    const oid = stdout.trim();
    await rm(join(f.root, ".git", "objects", oid.slice(0, 2), oid.slice(2)));
    const unlimited = await f.store.changes({ from, to });
    expect(unlimited).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable",
      condition: expect.stringContaining("refs/arc/user/test-user/personal") } });
    expect(await f.store.changes({ from, to, limit: 1 })).toEqual(unlimited);
  });

  it.each([["saved", "~4"], ["current", ""]])("refuses a window whose %s end is damaged the same with and without a limit", async (_end, revision) => {
    const { f, from, to } = await personalWindow(1, 4);
    const { stdout } = await f.ports.exec("git", ["rev-parse", `refs/arc/user/test-user/personal${revision}`], { cwd: f.root });
    const oid = stdout.trim(), object = join(f.root, ".git", "objects", oid.slice(0, 2), oid.slice(2));
    await chmod(object, 0o644); await writeFile(object, "not an object");
    const unlimited = await f.store.changes({ from, to });
    expect(unlimited).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable" } });
    expect(await f.store.changes({ from, to, limit: 1 })).toEqual(unlimited);
  });

  it.each([
    { step: "state", shape: "many records, few revisions", records: 24, rounds: 6 },
    { step: "state", shape: "one record, many revisions", records: 1, rounds: 12 },
    { step: "reference", shape: "many records in each tree", records: 24, rounds: 6 },
    { step: "event", shape: "one record, many revisions", records: 1, rounds: 12 },
  ] as const)("lets a timer that came due during one $step step run before the next ($shape)", async ({ step, records, rounds }) => {
    const { f, from, to } = await personalWindow(records, rounds);
    Object.assign(replay, { step, calls: 0, fired: false, observed: false });
    try {
      expect(success(await f.store.changes({ from, to }))).toHaveLength(rounds);
    } finally { replay.step = ""; }
    expect(replay.observed).toBe(true);
  });
});
