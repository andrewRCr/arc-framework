/** a comparison over several closes reads each finished item's folder once for each state it compares, and parses its metadata once */
import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { expect, it, onTestFinished } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, type RecordReference } from "../../src/lib/store/identity.js";
import type { DecodeEvent, MetadataParseEvent } from "../../src/lib/store/diagnostics.js";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

const quarter = ArchiveQuarterSchema.parse("2026-q4");

async function finish(f: RefConformanceFixture, name: string): Promise<RecordReference> {
  const active = await seed(f, f.reference("work-item/meta", name));
  success(await f.store.write({ ...update(f, active, active.content), placement: { kind: "completed", quarter } }));
  return active.reference;
}

/** every version of an item's folder metadata that the quarter has held */
async function metadataVersions(f: RefConformanceFixture, { owner }: RecordReference): Promise<string[]> {
  const uid = "uid" in owner ? owner.uid : undefined;
  const { stdout } = await f.ports.exec("git", ["rev-list", "--objects", `refs/arc/archive/${quarter}`]);
  return stdout.split("\n").flatMap(line => line.endsWith(`/metadata-${String(uid)}.json`) ? [line.slice(0, line.indexOf(" "))] : []);
}

function observe<Event>(name: string, value: (event: Event) => string): string[] {
  const seen: string[] = [], listener = (event: unknown) => { seen.push(value(event as Event)); };
  subscribe(name, listener);
  onTestFinished(() => { unsubscribe(name, listener); });
  return seen;
}

const observeParses = () => observe<MetadataParseEvent>("arc:store:metadata-parse", ({ blobId }) => blobId);

it("parses an untouched item's metadata as often for four closes as for one, and decodes its folder once more for each further close", async () => {
  const f = await createRefFixture(), untouched = await finish(f, "untouched"), parsed = observeParses();
  const decoded = observe<DecodeEvent>("arc:store:decode", event => "key" in event ? event.key : "");
  const [blob] = await metadataVersions(f, untouched);
  const parses: number[] = [], decodes: number[] = [];
  for (const closes of [1, 4]) {
    const from = await f.settle();
    for (let close = 0; close < closes; close += 1) await finish(f, `closed-${String(closes)}-${String(close)}`);
    const to = await f.settle();
    parsed.length = decoded.length = 0;
    const changes = success(await f.store.changes({ from, to }));
    expect(new Set(changes.map(({ reference }) => reference.owner.name)).size).toBe(closes);
    parses.push(parsed.filter(each => each === blob).length);
    decodes.push(decoded.filter(key => key.includes("archive-folder") && key.includes(`"${String(blob)}"`)).length);
  }

  expect(parses[0]).toBeGreaterThan(0);
  expect(parses[1]).toBe(parses[0]);
  // a folder is tried as a work item's and as a cohort's
  expect((decodes[1] ?? 0) - (decodes[0] ?? 0)).toBe(2 * 3);
});

it("reads each version of a folder whose metadata changed between two closes", async () => {
  const f = await createRefFixture(), reference = await finish(f, "edited"), notes = recordReferences["work-item/notes"](reference.owner);
  const from = await f.settle(), parsed = observeParses();
  const first = success(await f.store.write({ action: "put", expected: null, reference: notes, content: "First.\n", provenance: { verb: "save", lifecycleAction: "save" } }));
  await finish(f, "closed-one");
  const edited = success(await f.store.read({ reference: first.reference }));
  success(await f.store.write(update(f, edited, "Second.\n")));
  await finish(f, "closed-two");
  const to = await f.settle(), versions = await metadataVersions(f, reference);
  parsed.length = 0;

  const changes = success(await f.store.changes({ from, to }));

  expect(changes.filter(change => change.reference.kind === "work-item/notes").map(({ content }) => content)).toEqual(["First.\n", "Second.\n"]);
  expect(versions).toHaveLength(3);
  expect(versions.filter(version => !parsed.includes(version))).toEqual([]);
});
