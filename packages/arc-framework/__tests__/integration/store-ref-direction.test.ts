/** the project's direction document in the ref store: one record on a ref of its own, whose items the store identifies */
import { describe, expect, it } from "vitest";
import { createRefStore, createStore, createStoreHandle, withRefReadSession } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { createKindRegistry } from "../../src/lib/store/registry.js";
import { OwnerIdentitySchema, recordReferences, type RecordVersion, type StoreRecord, type WriteCheck } from "../../src/lib/store/index.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { retryEndedItemHistory } from "../../src/lib/store/history-retry.js";
import { createProjectionReadMemo, type ProjectionSource } from "../../src/lib/store/projection/record-source.js";
import { withFanOut } from "../../src/lib/store/projection/with-fan-out.js";
import type { RefStorePorts } from "../../src/lib/store/ports.js";
import type { Store } from "../../src/lib/store/contract.js";
import { makeGitExec } from "../helpers/integration.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { removalRecord } from "../helpers/store/removal-writes.js";
import { seed, success, testProvenance, update } from "../helpers/store/suite-tools.js";

const REF = "refs/arc/project/direction";
const INBOX = "## Inbox\n\n### **Concern**\n- _Created:_ `2026-01-01`\n- _Id:_ `12345678`\n\nProse\n";
const DOCUMENT = "# Direction: the project's order\n\n## Ready by spring\n\n### A shared inbox\n\n- _Work:_ `shared-inbox`\n\n## No outcome\n\n### Tidy the help\n";

async function fixture(check?: WriteCheck) {
  const registry = createKindRegistry(PRODUCTION_REGISTRATIONS);
  const f = await createRefFixture(check ? { ...registry, "project-vector/direction": { ...registry["project-vector/direction"], check } } : registry), git = makeGitExec(f.root);
  const project = await seed(f, f.reference("project-registry/identity"));
  const document = await seed(f, f.reference("project-vector/direction"), DOCUMENT);
  const lines = async (...args: string[]) => (await git("git", args)).stdout.split("\n").filter(Boolean);
  return { ...f, project, document, lines };
}

const titles = ({ fields }: StoreRecord) => (fields as { entries: { title: string; id?: string }[] }).entries;

describe("the project's direction document", () => {
  it("is written and read back on a ref of its own, owned by the project, with an ID for every item", async () => {
    const f = await fixture();
    expect(f.document.reference).toEqual(recordReferences["project-vector/direction"](f.project.reference.owner));
    expect(titles(f.document)).toMatchObject([{ title: "Ready by spring" }, { title: "A shared inbox" }, { title: "Tidy the help" }]
      .map(item => ({ ...item, id: expect.stringMatching(/^[0-9a-f]{8}$/u) })));
    expect(await f.lines("ls-tree", "--name-only", REF)).toEqual(["DIRECTION.PROJECT.md", "metadata-direction.json"]);
    expect(await f.lines("for-each-ref", "--format=%(refname)", "refs/arc/project/")).toEqual([REF, "refs/arc/project/registry"]);
  });

  it("takes a write over the version it was read at, and keeps both versions", async () => {
    const f = await fixture(), changed = f.document.content.replace("Tidy the help", "Tidy the command help");
    success(await f.store.write(update(f, f.document, changed)));
    expect(success(await f.store.read({ reference: f.document.reference })).content).toBe(changed);
    expect(success(await f.store.history({ reference: f.document.reference })).map(({ content }) => content)).toEqual([changed, f.document.content]);
  });

  it("refuses a second creation and a removal over an older version, and leaves the document", async () => {
    const f = await fixture(), changed = f.document.content.replace("Tidy the help", "Tidy the command help");
    success(await f.store.write(update(f, f.document, changed)));
    const refused = { status: "refused", refusal: { code: "version-conflict", records: [f.document.reference] } };
    expect(await f.store.write({ ...update(f, f.document, DOCUMENT), expected: null })).toMatchObject(refused);
    expect(await f.store.write({ action: "remove", reference: f.document.reference, expected: f.document.version, provenance: testProvenance })).toMatchObject(refused);
    expect(success(await f.store.read({ reference: f.document.reference })).content).toBe(changed);
  });

  it("is listed as this project's own, by a reader and by the check of a write, and as no other project's", async () => {
    const seen: unknown[] = [], other = { type: "project", name: "project", uid: "00000000-0000-4000-8000-000000000099" } as const;
    const f = await fixture(async ({ before, after }) => {
      for (const view of [before, after]) seen.push(await view.list({ family: "project-vector" }), await view.list({ family: "project-vector", owner: OwnerIdentitySchema.parse(other) }));
      return [];
    });
    const listed = { status: "ok", result: { status: "complete", missed: false, diagnostics: [], records: [{ reference: f.document.reference }] } };
    const refused = { status: "refused", refusal: { code: "identity-mismatch", expected: { kind: "project-vector/direction", owner: other } } };
    expect(await f.store.list({ family: "project-vector" })).toMatchObject(listed);
    expect(await f.store.list({ family: "project-vector", owner: OwnerIdentitySchema.parse(other) })).toMatchObject(refused);
    seen.length = 0;
    success(await f.store.write(update(f, f.document, f.document.content.replace("Tidy the help", "Tidy the command help"))));
    expect(seen).toMatchObject([listed, refused, listed, refused]);
  });

  it("refuses a value that does not fit its field, naming the item and the field", async () => {
    const f = await fixture();
    expect(await f.store.write(update(f, f.document, f.document.content.replace("`shared-inbox`", "shared-inbox")))).toMatchObject({ status: "refused",
      refusal: { code: "record-malformed", reference: f.document.reference, condition: expect.stringMatching(/A shared inbox|Ready by spring.*Work/u) } });
  });

  it("keeps the reason an item left with the write that removes it", async () => {
    const f = await fixture(), { reference, version } = f.document, item = titles(f.document)[2];
    if (item?.id === undefined) throw new Error("Expected an item with an ID");
    const removal = removalRecord(reference, item.id, { title: item.title, kind: "done", reason: "It shipped" });
    success(await f.store.batch({ writes: [{ action: "put", reference, expected: version, content: f.document.content.slice(0, f.document.content.indexOf("### Tidy")) }],
      provenance: { verb: "entry-remove", lifecycleAction: "remove", removals: [removal] } }));
    expect(success(await f.store.history({ reference }))[0]?.provenance).toMatchObject({ removals: [removal] });
  });

  describe("beside the state token", () => {
    it("is no part of it, so a token is one value with and without the document", async () => {
      const f = await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS));
      await seed(f, f.reference("project-registry/identity"));
      const before = await f.settle(), document = await seed(f, f.reference("project-vector/direction"), DOCUMENT);
      expect(await f.settle()).toBe(before);
      success(await f.store.write(update(f, document, document.content.replace("Tidy the help", "Tidy the command help"))));
      expect(await f.settle()).toBe(before);
      await seed(f, f.reference("project-inbox/inbox"), INBOX);
      expect(await f.settle()).not.toBe(before);
    });

    it("has its tip read with the token, from one listing, through every store that passes the token on", async () => {
      const f = await fixture(), version = await f.settle(), [tip] = await f.lines("rev-parse", REF);
      const expected = { status: "ok", result: { version, documents: [{ kind: "project-vector/direction", owner: "project", tip }] } };
      const ports = createDefaultStorePorts({ checkoutRoot: f.root, exec: makeGitExec(f.root) }), plain = createStore(ports), handle = createStoreHandle(ports);
      try {
        const stores: ProjectionSource[] = [f.store, plain, handle.store, retryEndedItemHistory(plain, () => undefined), createProjectionReadMemo(f.store),
          withFanOut(createRefStore(f.ports), { capture: () => null, report: cause => { throw cause; } })];
        for (const store of stores) expect(await store.versionWithDocuments?.()).toEqual(expected);
        expect(await withRefReadSession(f.ports, session => session.versionWithDocuments?.() ?? Promise.reject(new Error("Expected the read")))).toEqual(expected);
      } finally { await handle.close(); }
      const processes = async (step: (store: Store) => Promise<unknown>) => {
        const run: string[] = [], ports: RefStorePorts = { ...f.ports,
          exec: (command, args, options) => { run.push(args.join(" ")); return f.ports.exec(command, args, options); },
          rawExec: (args, options) => { run.push(args.join(" ")); return f.ports.rawExec(args, options); } };
        await step(createRefStore(ports));
        return run.sort();
      };
      const alone = await processes(store => store.version());
      expect(alone.filter(args => args.includes("for-each-ref"))).toHaveLength(1);
      expect(await processes(async store => store.versionWithDocuments?.())).toEqual(alone);
    });

    it("has no tip where no document is stored", async () => {
      const f = await createRefFixture(createKindRegistry(PRODUCTION_REGISTRATIONS));
      expect(await f.store.versionWithDocuments?.()).toEqual({ status: "ok", result: { version: await f.settle(), documents: [] } });
    });

    it("is never named by what changed between two of them", async () => {
      const f = await fixture(), from = await f.settle();
      success(await f.store.write(update(f, f.document, f.document.content.replace("Tidy the help", "Tidy the command help"))));
      const inbox = await seed(f, f.reference("project-inbox/inbox"), INBOX), to = await f.settle();
      expect(success(await f.store.changes({ from, to })).map(({ reference }) => reference)).toEqual([inbox.reference]);
    });

    it("is refused at one, alone and in a listing, and the remedy is to read the document as it stands", async () => {
      const f = await fixture(), asOf = await f.settle(), { reference } = f.document;
      const refused = { status: "refused", refusal: { code: "unsupported", class: "recoverable", case: "uncovered-state-version",
        condition: "A saved state does not cover a direction document.", remedy: { text: "Read the document as it stands instead." } } };
      expect(await f.store.read({ reference, asOf })).toEqual(refused);
      expect(await f.store.list({ family: "project-vector", asOf })).toEqual(refused);
      expect(success(await f.store.read({ reference }))).toEqual(f.document);
      expect(success(await f.store.list({ family: "project-vector" }))).toEqual({ status: "complete", records: [f.document], diagnostics: [], missed: false });
    });

    it("is still seen by the check of a write to it, before the write and after it", async () => {
      const seen: unknown[] = [];
      const f = await fixture(async ({ reference, before, after }) => {
        for (const view of [before, after]) seen.push(await view.read({ reference }), await view.list({ family: "project-vector", kind: "project-vector/direction" }));
        return [];
      });
      const changed = f.document.content.replace("Tidy the help", "Tidy the command help");
      seen.length = 0;
      success(await f.store.write(update(f, f.document, changed)));
      expect(seen).toMatchObject([f.document.content, changed].flatMap(content => [{ status: "ok", result: { content } },
        { status: "ok", result: { status: "complete", records: [{ content }] } }]));
    });

    it.each(["added", "moved"] as const)("still shows a command that the store moved when a pull brings the document %s", async change => {
      const h = await refSyncFixture(), owner = OwnerIdentitySchema.parse({ type: "project", name: "project" });
      const put = async (content: string, expected: RecordVersion | null) => success(await h.a.store.write({ action: "put", content, expected, provenance: testProvenance,
        reference: recordReferences["project-vector/direction"](owner) }));
      const publish = async () => { success(await h.a.store.push()); };
      await publish();
      success(await h.b.store.pull());
      if (change === "moved") {
        await put(DOCUMENT, null);
        await publish();
        success(await h.b.store.pull());
      }
      const handle = createStoreHandle(createDefaultStorePorts({ checkoutRoot: h.b.root, exec: h.b.exec }));
      try {
        const version = success(await handle.store.version());
        const held = await h.a.store.read({ reference: recordReferences["project-vector/direction"](owner) });
        await put("## No outcome\n\n### Another item\n", held.status === "ok" ? held.result.version : null);
        await publish();
        expect(await handle.store.pull()).toMatchObject({ status: "refused", refusal: { code: "store-moved" } });
        expect(success(await h.b.store.version())).toBe(version);
      } finally { await handle.close(); }
    });
  });

  describe("a write from an older version of it", () => {
    /** the document with the last list's item first under the outcome, and a reason for the outcome */
    const reordered = (content: string) => {
      const at = content.indexOf("### A shared inbox"), last = content.indexOf("## No outcome"), item = content.slice(content.indexOf("### Tidy the help"));
      return `${content.slice(0, at)}- _Why here:_ The deadline.\n\n${item.trimEnd()}\n\n${content.slice(at, last)}## No outcome\n`;
    };

    it("merges item by item, so a move, an edit of the item that moved and an edit of its outcome all hold", async () => {
      const f = await fixture(), { reference } = f.document;
      success(await f.store.write(update(f, f.document, reordered(f.document.content))));
      const written = success(await f.store.write(update(f, f.document, f.document.content.replace("### Tidy the help", "### Tidy the command help"))));
      const stored = success(await f.store.read({ reference }));
      expect(written).toMatchObject({ version: stored.version, conflicts: [] });
      expect(stored).toMatchObject({ conflicts: [], content: reordered(f.document.content).replace("### Tidy the help", "### Tidy the command help") });
      expect(titles(stored).map(({ title }) => title)).toEqual(["Ready by spring", "Tidy the command help", "A shared inbox"]);
    });

    it("stores a conflict on the document's own ref when both writes changed one item, and keeps what else each changed", async () => {
      const f = await fixture(), { reference, content } = f.document, item = titles(f.document)[2];
      success(await f.store.write(update(f, f.document, reordered(content).replace("### Tidy the help", "### Tidy the command help"))));
      const written = success(await f.store.write(update(f, f.document, content.replace("### Tidy the help", "### Tidy all help").replace("`shared-inbox`", "`shared-inbox-model`"))));
      const stored = success(await f.store.read({ reference })), [conflict] = stored.conflicts;
      if (conflict === undefined) throw new Error("Expected a stored conflict");
      expect(written).toMatchObject({ version: stored.version, conflicts: [conflict] });
      expect(stored.content).toBe(reordered(content).replace("### Tidy the help", "### Tidy the command help").replace("`shared-inbox`", "`shared-inbox-model`"));
      expect(conflict).toMatchObject({ kind: "project-vector/conflict-record", owner: reference.owner });
      expect(JSON.parse(success(await f.store.read({ reference: conflict })).content)).toMatchObject({ record: reference, location: { kind: "entry", id: item?.id },
        current: { content: expect.stringContaining("### Tidy the command help\n") }, incoming: { content: expect.stringContaining("### Tidy all help\n") } });
      expect(await f.lines("for-each-ref", "--format=%(refname)", "refs/arc/project/")).toEqual([REF, "refs/arc/project/registry"]);
      const settled = success(await f.store.write({ ...update(f, stored, stored.content.replace("### Tidy the command help", "### Tidy every help")), resolves: [conflict] }));
      expect(settled.conflicts).toEqual([]);
      expect(success(await f.store.read({ reference }))).toMatchObject({ conflicts: [], content: expect.stringContaining("### Tidy every help\n") });
    });
  });
});
