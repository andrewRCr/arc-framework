/** A long change replay reads each captured metadata blob once and lets timers run between records. */
import { describe, expect, it, vi } from "vitest";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";
import type * as Metadata from "../../src/lib/store/ref/metadata.js";
import type * as Snapshots from "../../src/lib/store/ref/history-snapshots.js";

const metadataReads = vi.hoisted(() => ({ count: 0 }));
const replay = vi.hoisted(() => ({ armed: false, ref: "", calls: 0, fired: false, observed: false }));

vi.mock("../../src/lib/store/ref/metadata.js", async importOriginal => {
  const original = await importOriginal<typeof Metadata>();
  const read = original.readRefMetadata as (...args: unknown[]) => Metadata.RefMetadataRead;
  return { ...original, readRefMetadata: ((...args: unknown[]) => {
    metadataReads.count += 1;
    return read(...args);
  }) as typeof original.readRefMetadata };
});

// The first record state read in an armed replay schedules a timer, then holds the event loop past the replay's time
// slice without yielding; a later read in the same window reports whether the replay let the timer run before it
// finished.
vi.mock("../../src/lib/store/ref/history-snapshots.js", async importOriginal => {
  const original = await importOriginal<typeof Snapshots>();
  return { ...original, historicalState: (async (...args: Parameters<typeof original.historicalState>) => {
    const [, , home] = args;
    if (replay.armed && replay.calls === 0) {
      replay.ref = home.ref;
      setTimeout(() => { replay.fired = true; }, 0);
      const due = performance.now() + 60;
      while (performance.now() < due) { /* the timer comes due inside the replay */ }
    } else if (replay.armed && home.ref === replay.ref && replay.fired) replay.observed = true;
    if (replay.armed) replay.calls += 1;
    return original.historicalState(...args);
  }) as typeof original.historicalState };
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

  it.each([
    { shape: "many records, few revisions", records: 24, rounds: 6 },
    { shape: "one record, many revisions", records: 1, rounds: 12 },
  ])("lets a timer that comes due during the replay run before the replay finishes ($shape)", async ({ records, rounds }) => {
    const { f, from, to } = await personalWindow(records, rounds);
    Object.assign(replay, { armed: true, ref: "", calls: 0, fired: false, observed: false });
    try {
      expect(success(await f.store.changes({ from, to }))).toHaveLength(rounds);
    } finally { replay.armed = false; }
    expect(replay.observed).toBe(true);
  });
});
