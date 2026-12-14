import { describe, expect, it } from "vitest";
import { join } from "node:path";
import type { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { success } from "../helpers/store/suite-tools.js";

const provenance = { verb: "test-read", lifecycleAction: "update" };
const slug = SlugSchema.parse("alpha");
const byName = RecordReferenceSchema.parse({ owner: { type: "work-item", name: slug }, kind: "work-item/meta" });
const content = makeMetaFixture(slug);
const changed = content + "\nUpdated after the first version.\n";

async function fixture(layout: "default" | "separate") {
  const f = await createRefReadFixture();
  if (layout === "separate") await f.exec("git", ["config", "remote.origin.arc-state", "off"]);
  const gitDir = layout === "separate" ? join(f.root, ".git", "arc", "store") : undefined;
  const gitArgs = gitDir ? [`--git-dir=${gitDir}`] : [];
  const personal = RecordReferenceSchema.parse({ owner: { type: "person", name: "andrew" },
    kind: "personal/document", key: "scratch/notes.md" });
  success(await f.store.write({ action: "put", expected: null, reference: personal, content: "Personal notes\n", provenance }));
  const first = success(await f.store.write({ action: "put", expected: null, reference: byName,
    content, placement: { kind: "active" }, provenance }));
  const from = success(await f.store.version());
  if (!first.version) throw new Error("The seeded record has no version");
  const second = success(await f.store.write({ action: "put", expected: first.version, reference: first.reference,
    content: changed, placement: { kind: "active" }, provenance }));
  const to = success(await f.store.version());
  return { ...f, from, to, second, reference: first.reference, gitDir, gitArgs };
}

describe.each(["default", "separate"] as const)("session versions (%s)", (layout) => {
  it("acquires a saved manifest once for two listings", async () => {
    const f = await fixture(layout);
    const queried: string[] = [];
    const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
      if (args.includes("cat-file") && args.includes("--batch") && options?.input) {
        queried.push(...new TextDecoder().decode(options.input).trim().split("\n"));
      }
      return f.ports.rawExec(args, options);
    } };
    const input = { family: "work-item", asOf: f.from } as const;
    const original = await f.store.list(input);
    expect(success(original)).toMatchObject({ asOf: f.from, records: [{ content }] });
    await withRefReadSession(ports, async (store) => {
      const before = f.processes();
      expect(await store.list(input)).toEqual(original);
      expect(await store.list(input)).toEqual(original);
      expect(f.processes() - before).toBe(0);
    });
    expect(queried.filter(query => query === f.from)).toHaveLength(1);
  });

  it("lists the saved version after an unrelated manifest directory is lost and the reader reopens", async () => {
    const f = await fixture(layout);
    const directory = (await f.exec("git", [...f.gitArgs, "rev-parse", `${f.from}:user`])).stdout.trim();
    const bytes = (await f.ports.rawExec([...f.gitArgs, "cat-file", "tree", directory])).stdout;
    const input = { family: "work-item", asOf: f.from } as const;
    const original = await f.store.list(input);
    expect(success(original)).toMatchObject({ asOf: f.from, records: [{ content }] });
    let reader: GitBatchReadScope | undefined;
    const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
      reader = options?.batchReader ?? reader;
      return f.ports.rawExec(args, options);
    } };
    await withRefReadSession(ports, async (store) => {
      expect(await store.list(input)).toEqual(original);
      await removeLooseObject(f.root, directory, f.gitDir);
      if (!reader) throw new Error("The listing did not open a reader");
      await reader.reset();
      const before = f.processes();
      expect(await store.list(input)).toEqual(original);
      expect(f.processes() - before).toBe(1);
    });
    const refused = await f.store.list(input);
    expect(refused).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", stateVersion: f.from } });
    await withRefReadSession(f.ports, async (store) => {
      expect(await store.list(input)).toEqual(refused);
      await f.ports.rawExec([...f.gitArgs, "hash-object", "-t", "tree", "-w", "--stdin"], { input: bytes });
      expect(await store.list(input)).toEqual(original);
    });
  });

  it("uses the opening capture for a point read and listing naming its version", async () => {
    const f = await fixture(layout);
    const read = { reference: f.reference, asOf: f.to };
    const list = { family: "work-item", asOf: f.to } as const;
    const originalRead = await f.store.read(read);
    const originalList = await f.store.list(list);
    expect(success(originalRead).content).toBe(changed);
    expect(success(originalList)).toMatchObject({ asOf: f.to, records: [{ content: changed }] });
    const version = f.second.version;
    if (!version) throw new Error("The updated record has no version");
    await withRefReadSession(f.ports, async (store) => {
      expect(success(await store.version())).toBe(f.to);
      const latest = changed + "\nUpdated after opening.\n";
      success(await f.store.write({ action: "put", expected: version, reference: f.reference,
        content: latest, placement: { kind: "active" }, provenance }));
      expect(success(await f.store.read({ reference: f.reference })).content).toBe(latest);
      await removeLooseObject(f.root, f.to, f.gitDir);
      expect.soft(await store.read(read)).toEqual(originalRead);
      expect(await store.list(list)).toEqual(originalList);
    });
  });

  it("compares the requested interval like the live store with a fresh replay for each call", async () => {
    const f = await fixture(layout);
    const interval = { from: f.from, to: f.to, references: [byName], limit: 1 };
    const expected = await f.store.changes(interval);
    expect(success(expected).map(({ content }) => content)).toEqual([changed]);
    const excluded = { ...interval, references: [] };
    const empty = await f.store.changes(excluded);
    expect(success(empty)).toEqual([]);
    const events: DecodeEvent[] = [];
    const collect = (event: unknown) => events.push(event as DecodeEvent);
    decodeChannel.subscribe(collect);
    try {
      await withRefReadSession(f.ports, async (store) => {
        expect(await store.changes(excluded)).toEqual(empty);
        expect(await store.changes(interval)).toEqual(expected);
        const first = events.splice(0);
        expect(first.filter(event => "blobId" in event && event.session !== null).length).toBeGreaterThan(0);
        expect(await store.changes(interval)).toEqual(expected);
        expect(events).toEqual(first);
      });
    } finally {
      decodeChannel.unsubscribe(collect);
    }
  });

  it("reports the live store's refusals for a manifest held only in another repository", async () => {
    const f = await fixture(layout);
    const other = await createRefReadFixture();
    success(await other.store.write({ action: "put", expected: null, reference: byName,
      content: makeMetaFixture(slug) + "\nWritten in another repository.\n", placement: { kind: "active" }, provenance }));
    const asOf = success(await other.store.version());
    const read = { reference: byName, asOf };
    const list = { family: "work-item", asOf } as const;
    const changes = { from: asOf, to: f.to };
    const expected = await Promise.all([f.store.read(read), f.store.list(list), f.store.changes(changes)]);
    for (const result of expected) expect(result).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", stateVersion: asOf } });
    await withRefReadSession(f.ports, async (store) => {
      expect.soft(await store.read(read)).toEqual(expected[0]);
      expect.soft(await store.list(list)).toEqual(expected[1]);
      expect(await store.changes(changes)).toEqual(expected[2]);
    });
  });
});
