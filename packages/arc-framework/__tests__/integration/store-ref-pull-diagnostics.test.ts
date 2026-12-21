import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { join } from "node:path";
import { expect, it } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { createRefStore, RecordReferenceSchema, type PullResult, type StoreResult } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success } from "../helpers/store/suite-tools.js";

const channel = "arc:store:pull";
const owner = { type: "person", name: "andrew" };
const provenance = { verb: "edit", lifecycleAction: "save" };
const personal = "refs/arc/user/andrew/personal";
const claims = "refs/arc/user/andrew/claims";

async function observePull(pull: () => Promise<StoreResult<PullResult>>) {
  const events: unknown[] = [];
  const record = (event: unknown) => { events.push(event); };
  subscribe(channel, record);
  try {
    return { result: success(await pull()), events };
  } finally {
    unsubscribe(channel, record);
  }
}

it("publishes every incoming ref and no notices when the tips already match", async () => {
  const h = await refSyncFixture();
  const document = RecordReferenceSchema.parse({ kind: "personal/document", key: "note.md", owner });
  const claim = RecordReferenceSchema.parse({ kind: "claims/groom", key: "draft", owner });
  success(await h.a.store.write({ action: "put", reference: document, expected: null, content: "Note.\n", provenance }));
  success(await h.a.store.write({ action: "put", reference: claim, expected: null, content: "{}", provenance }));
  await h.a.git(["push", h.remoteName, `${personal}:${personal}`, `${claims}:${claims}`]);
  success(await h.b.store.pull());

  const { events, result } = await observePull(() => h.b.store.pull());
  expect(result.pulls).toEqual([expect.objectContaining({ remote: h.remoteName, status: "noop", notices: [] })]);
  expect(events).toEqual([{ remote: h.remoteName, incomingRefs: [claims, personal], notices: [], session: null }]);
});

it("publishes a lifecycle-held incoming ref and the notice that explains the hold", async () => {
  const h = await refSyncFixture();
  const quarter = ArchiveQuarterSchema.parse("2026-q4");
  const archive = `refs/arc/archive/${quarter}`;
  const item = async (name: string) => success(await h.a.store.write({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name } }),
    content: makeMetaFixture(name), placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "activate" } }));
  const archived = await item("archived-item");
  const current = success(await h.a.store.read({ reference: archived.reference }));
  success(await h.a.store.write({ action: "put", reference: current.reference, expected: current.version, content: current.content,
    placement: { kind: "completed", quarter }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const live = await item("held-item");
  const ref = expandStoredPath(live.reference).ref;
  await h.a.git(["push", h.remoteName, `${ref}:${ref}`, `${archive}:${archive}`]);
  success(await h.b.store.pull());
  const retained = (await h.b.git(["rev-parse", ref])).stdout;
  const before = success(await h.a.store.read({ reference: live.reference }));
  success(await h.a.store.write({ action: "put", reference: before.reference, expected: before.version,
    content: `${before.content}\nIncoming edit.\n`, placement: before.placement, provenance }));
  const incoming = (await h.a.git(["rev-parse", ref])).stdout;
  await h.a.git(["push", h.remoteName, `${ref}:${ref}`]);
  await h.b.git(["config", "fetch.unpackLimit", "100000"]);
  const store = createRefStore({ ...h.b.ports, exec: async (command, args, options) => {
    const result = await h.b.ports.exec(command, args, options);
    if (args.includes("fetch")) await removeLooseObject(h.b.root, incoming.trim());
    return result;
  } });

  const { events, result } = await observePull(() => store.pull());
  expect((await h.b.git(["rev-parse", ref])).stdout).toBe(retained);
  const notices = result.pulls.flatMap(pull => pull.notices);
  expect(notices).toEqual([expect.objectContaining({ kind: "namespace-corrupt", ref,
    condition: expect.stringContaining("required to establish lifecycle history") })]);
  expect(events).toEqual([{ remote: h.remoteName, incomingRefs: [archive, ref], notices, session: null }]);
});

it("publishes nothing when the state fetch fails", async () => {
  const h = await refSyncFixture();
  const reference = RecordReferenceSchema.parse({ kind: "personal/document", key: "note.md", owner });
  success(await h.a.store.write({ action: "put", reference, expected: null, content: "Note.\n", provenance }));
  await h.a.git(["push", h.remoteName, `${personal}:${personal}`]);
  success(await h.b.store.pull());
  await h.b.git(["remote", "set-url", h.remoteName, join(h.origin, "missing.git")]);

  const { events, result } = await observePull(() => h.b.store.pull());
  expect(result.pulls).toEqual([expect.objectContaining({ remote: h.remoteName, role: "state", status: "failed",
    failure: expect.objectContaining({ code: "unreachable" }) })]);
  expect(events).toEqual([]);
});

it("publishes a fetch notice when the remote rewrites an observed ref", async () => {
  const h = await refSyncFixture();
  const reference = RecordReferenceSchema.parse({ kind: "personal/document", key: "note.md", owner });
  success(await h.a.store.write({ action: "put", reference, expected: null, content: "First.\n", provenance }));
  const first = (await h.a.git(["rev-parse", personal])).stdout;
  const before = success(await h.a.store.read({ reference }));
  success(await h.a.store.write({ action: "put", reference, expected: before.version, content: "Second.\n", provenance }));
  await h.a.git(["push", h.remoteName, `${personal}:${personal}`]);
  success(await h.b.store.pull());
  await h.a.git(["push", "--force", h.remoteName, `${first}:${personal}`]);

  const { events, result } = await observePull(() => h.b.store.pull());
  const notices = result.pulls.flatMap(pull => pull.notices);
  expect(notices).toEqual([expect.objectContaining({ kind: "history-diverged", ref: personal, remote: first })]);
  expect(events).toEqual([{ remote: h.remoteName, incomingRefs: [personal], notices, session: null }]);
});
