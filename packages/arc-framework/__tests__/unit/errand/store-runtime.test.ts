/** Store migration behavior through production store and runtime boundaries. */
import { SlugSchema, ArchiveQuarterSchema } from "../../../src/lib/kernel/index.js";
import { describe, expect, it, vi } from "vitest";
import { createLifecycleHarness, lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { readStoreErrand, transitionStoreErrand, transformStoreErrand } from "../../../src/lib/errand/store-runtime.js";
import { ordinaryErrandTransform, type PauseHeadEvidence } from "../../../src/lib/errand/identity-transitions.js";
import { createMemoryRemote } from "../../helpers/store/sync.js";
import { ReferenceBackend } from "../../helpers/store/reference-backend.js";
import { TransientIdentityRecordV3Schema } from "../../../src/lib/errand/identity-record.js";
import { OwnerIdentitySchema, recordReferences, sameReference } from "../../../src/lib/store/identity.js";
import type { Store } from "../../../src/lib/store/contract.js";
import type { StoreRecord } from "../../../src/lib/store/read.js";
import { createStoreSyncPort } from "../../../src/lib/store/operational-sync.js";
import { PullResultSchema } from "../../../src/lib/store/sync.js";
import { authorizeOrdinaryErrandResume } from "../../../src/lib/errand/open-runtime.js";
import { scriptGitExec } from "../../helpers/git-exec-fake.js";
import { linkOrdinaryErrandAtRuntime } from "../../../src/lib/errand/link-runtime.js";
const timestamp = "2026-10-14T00:00:00Z";
function record() {
  const parsed = TransientIdentityRecordV3Schema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "fix-it", claimId: "a".repeat(32),
    intent: "Fix it", branch: "chore/fix-it", createdAt: timestamp, updatedAt: timestamp, origin: "description", originEntry: null,
    state: "open", savedHead: null, changeRequest: null });
  if (parsed.kind !== "errand" || parsed.purpose !== "errand") throw new Error("Expected ordinary Errand");
  return parsed;
}
it("refuses idempotent late-link settlement when a genuine stale-write reread retains an unresolved primary conflict", async () => {
  const h = createLifecycleHarness(), options = { store: h.store, identity: "alice", projectId: async () => "repo" };
  const opened = await transitionStoreErrand(options, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected an ordinary Errand");
  const previous = opened.value, remote = createMemoryRemote(); h.store.context.publication.remote = remote;
  lifecycleSuccess(await h.store.push());
  const writer = new ReferenceBackend({ state: remote.state, registry: h.store.context.registry });
  const batch = h.store.batch.bind(h.store);
  const observed: { refusal?: string } = {};
  h.store.batch = async (input) => {
    const target = input.writes[0]; if (target?.action !== "put") throw new Error("Expected an identity put");
    const local = lifecycleSuccess(await h.store.read({ reference: target.reference }));
    const other = lifecycleSuccess(await writer.read({ reference: target.reference }));
    lifecycleSuccess(await h.store.write({ action: "put", reference: local.reference, expected: local.version,
      content: JSON.stringify({ ...previous, intent: "Competing concern" }), placement: { kind: "active" }, links: local.links,
      provenance: { verb: "save", lifecycleAction: "update" } }));
    lifecycleSuccess(await writer.write({ action: "put", reference: other.reference, expected: other.version,
      content: target.content, placement: target.placement, links: target.links, provenance: { verb: "errand-link", lifecycleAction: "update" } }));
    lifecycleSuccess(await h.store.push());
    const result = await batch(input);
    if (result.status === "refused") observed.refusal = result.refusal.code;
    return result;
  };
  const perform = () => linkOrdinaryErrandAtRuntime({ ...options, slug: previous.slug,
    inbox: { title: "personal:12345678", sourceDigest: `sha256:${"b".repeat(64)}`, executeBound: false }, updatedAt: "2026-10-15T00:00:00Z",
    exec: async () => { throw new Error("Unexpected Git"); }, execInput: async () => { throw new Error("Unexpected input"); } });
  const result = await perform();
  expect(observed.refusal).toBe("version-conflict");
  const found = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse(previous.slug) }));
  const disputed = lifecycleSuccess(await h.store.read({ reference: found.reference }));
  expect(disputed.conflicts.length).toBeGreaterThan(0);
  expect(result).toMatchObject({ outcome: "refused", recommendedPromptText: expect.stringMatching(/resolve.*retry/isu) });
  for (const reference of disputed.conflicts) expect(result.recommendedPromptText).toContain(JSON.stringify(reference));
  lifecycleSuccess(await h.store.write({ action: "put", reference: disputed.reference, expected: disputed.version,
    content: disputed.content, placement: { kind: "active" }, links: disputed.links, resolves: disputed.conflicts,
    provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect(await perform()).toMatchObject({ outcome: "idempotent" });
});

it.each(["read", "transition", "transform"] as const)("withholds %s authority for a conflicted Errand and continues after resolution", async operation => {
  const h = createLifecycleHarness(), options = { store: h.store, identity: "alice", projectId: async () => "project-id" };
  const opened = await transitionStoreErrand(options, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected an ordinary Errand");
  const previous = opened.value;
  const found = lifecycleSuccess(await h.store.lookup({ kind: "claim", claim: { kind: "errand", slug: previous.slug, claimId: previous.claimId } }));
  const initial = lifecycleSuccess(await h.store.read({ reference: found.reference }));
  const remote = createMemoryRemote(); h.store.context.publication.remote = remote;
  const writer = new ReferenceBackend({ state: remote.state, registry: h.store.context.registry });
  lifecycleSuccess(await writer.write({ action: "put", reference: initial.reference, expected: null, placement: { kind: "active" },
    content: JSON.stringify({ ...previous, intent: "Concurrent intent" }), links: initial.links,
    provenance: { verb: "errand-open", lifecycleAction: "create" } }));
  lifecycleSuccess(await h.store.push());
  const disputed = lifecycleSuccess(await h.store.read({ reference: initial.reference }));
  expect(disputed.conflicts.length).toBeGreaterThan(0);
  const selected = TransientIdentityRecordV3Schema.parse(JSON.parse(disputed.content));
  if (selected.kind !== "errand" || selected.purpose !== "errand") throw new Error("Expected an ordinary retained Errand side");
  const request = { kind: "link" as const, previous: selected, originEntry: "personal:12345678",
    originEntrySourceDigest: `sha256:${"b".repeat(64)}` as const, updatedAt: "2026-10-15T00:00:00Z" };
  const perform = () => operation === "read" ? readStoreErrand(options, previous.slug, previous.claimId)
    : operation === "transition" ? transitionStoreErrand(options, request)
      : transformStoreErrand(options, selected, ordinaryErrandTransform(request));
  const version = lifecycleSuccess(await h.store.version()), refused = await perform();
  expect(refused).toMatchObject({ kind: "refused" });
  if (refused.kind !== "refused") throw new Error("Expected conflicted Errand refusal");
  for (const conflict of disputed.conflicts) expect(refused.reason).toContain(JSON.stringify(conflict));
  expect(refused.reason).toMatch(/resolve.*retry/iu);
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
  expect(lifecycleSuccess(await h.store.read({ reference: disputed.reference }))).toEqual(disputed);
  lifecycleSuccess(await h.store.write({ action: "put", reference: disputed.reference, expected: disputed.version,
    content: disputed.content, placement: { kind: "active" }, links: disputed.links, resolves: disputed.conflicts,
    provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect(await perform()).toMatchObject({ kind: operation === "read" ? "ready" : "applied" });
});
it("creates an owned active Errand with its repository-qualified branch and companion in one batch", async () => {
  const h = createLifecycleHarness(), batch = vi.spyOn(h.store, "batch");
  const owner = OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" });
  const companion = { action: "put" as const, reference: recordReferences["work-item/description"](owner), expected: null, content: "Fix it" };
  const result = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id", companionWrites: [companion] },
    { kind: "create", record: record() });
  expect(result).toMatchObject({ kind: "applied", value: { owner: "alice" } });
  expect(batch).toHaveBeenCalledOnce(); expect(batch.mock.calls[0]![0].writes).toHaveLength(2);
  const found = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") }));
  expect(lifecycleSuccess(await h.store.read({ reference: found.reference }))).toMatchObject({ placement: { kind: "active" },
    links: { branches: [{ repository: "project-id", ref: "chore/fix-it", linkedAs: "created", excluded: [] }] } });
});
it("pulls before reading, refuses foreign and missing owners, and excludes completed Errands", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })),
    JSON.stringify({ ...record(), owner: "bob" }), { kind: "active" });
  const order: string[] = [];
  const original = h.store.lookup.bind(h.store); vi.spyOn(h.store, "lookup").mockImplementation(async (input) => { order.push("lookup"); return original(input); });
  const sync = createStoreSyncPort({ pull: async () => { order.push("pull"); return { status: "pulled" }; } });
  expect(await readStoreErrand({ store: h.store, identity: "alice", sync }, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("bob") });
  expect(order.slice(0, 2)).toEqual(["pull", "lookup"]);
  const changed = lifecycleSuccess(await h.store.write({ action: "put", reference: primary.reference, expected: primary.version,
    content: JSON.stringify(record()), placement: { kind: "active" }, provenance: { verb: "test", lifecycleAction: "update" } }));
  expect(await readStoreErrand({ store: h.store, identity: "alice" }, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("owner") });
  lifecycleSuccess(await h.store.write({ action: "put", reference: primary.reference, expected: changed.version!, content: JSON.stringify({ ...record(), owner: "alice" }),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "test", lifecycleAction: "complete" } }));
  expect(await readStoreErrand({ store: h.store, identity: "alice" }, "fix-it")).toEqual({ kind: "ready", record: null });
});
it("retires by exact claim at completed with its timestamp, and a rerun is idempotent", async () => {
  const h = createLifecycleHarness();
  const opened = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id" }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected open");
  const now = "2026-10-15T01:02:03Z";
  const options = { store: h.store, identity: "alice", now: () => now };
  const request = { kind: "retire" as const, previous: opened.value, reason: "abandon" as const, authorization: "local" as const };
  expect(await transitionStoreErrand(options, request)).toMatchObject({ kind: "applied", value: null });
  const found = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") }));
  const saved = lifecycleSuccess(await h.store.read({ reference: found.reference }));
  expect(saved.placement).toEqual({ kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  expect(JSON.parse(saved.content)).toMatchObject({ updatedAt: now, owner: "alice" });
  expect(await transitionStoreErrand(options, request)).toMatchObject({ kind: "idempotent", value: null });
});
it("refuses an invalid transition without writing", async () => {
  const h = createLifecycleHarness(), batch = vi.spyOn(h.store, "batch");
  const opened = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id" }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected open");
  batch.mockClear();
  expect(await transitionStoreErrand({ store: h.store, identity: "alice" }, { kind: "retire", previous: opened.value,
    reason: "abandon", lifecycle: { kind: "open" } as never })).toMatchObject({ kind: "refused" });
  expect(batch).not.toHaveBeenCalled();
});

it("treats a stale write already equal to its computed result as idempotent, and never recomputes a differing stale write", async () => {
  const h = createLifecycleHarness();
  const opened = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id" }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected open");
  const previous = opened.value;
  const batch = h.store.batch.bind(h.store);
  let attempts = 0;
  vi.spyOn(h.store, "batch").mockImplementation(async (input) => {
    attempts += 1;
    await batch(input);
    return { status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [input.writes[0]!.reference],
      condition: "Version moved", remedy: { text: "Read again" } } };
  });
  const request = { kind: "link" as const, previous, originEntry: "Captured entry", originEntrySourceDigest: `sha256:${"a".repeat(64)}` as const, updatedAt: "2026-10-15T00:00:00Z" };
  expect(await transitionStoreErrand({ store: h.store, identity: "alice" }, request)).toMatchObject({ kind: "idempotent" });
  expect(attempts).toBe(1);
  vi.restoreAllMocks();
  const changed = await readStoreErrand({ store: h.store, identity: "alice" }, "fix-it");
  if (changed.kind !== "ready" || changed.record?.kind !== "errand" || changed.record.purpose !== "errand") throw new Error("Expected linked Errand");
  vi.spyOn(h.store, "batch").mockImplementation(async (input) => ({ status: "refused", refusal: { code: "version-conflict", class: "recoverable", records: [input.writes[0]!.reference],
    condition: "Version moved", remedy: { text: "Read again" } } }));
  const retired = await transitionStoreErrand({ store: h.store, identity: "alice", now: () => "2026-10-16T00:00:00Z" },
    { kind: "retire", previous: changed.record, reason: "abandon", authorization: "local" });
  expect(retired).toMatchObject({ kind: "refused", reason: expect.stringContaining("changed") });
});

it("keeps create-only description companions out of the actual awaiting-merge resume transition", async () => {
  const h = createLifecycleHarness(), head = "b".repeat(40);
  const previous = { ...record(), owner: SlugSchema.parse("alice"), state: "awaiting-merge" as const, savedHead: null,
    changeRequest: { repositoryRef: "owner/repo", hostRef: "github.com", baseRef: "main", headRef: "chore/fix-it", headSha: head } };
  const primary = await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })), JSON.stringify(previous), { kind: "active" });
  const description = await h.seed(recordReferences["work-item/description"](primary.reference.owner), "## Description\n\n### **Original concern**\n- _Id:_ `12345678`\n");
  const companion = { action: "put" as const, reference: description.reference, expected: description.version,
    content: description.content + "\n### **Prematurely minted concern**\n- _Id:_ `87654321`\n" };
  const exec = scriptGitExec([
    { match: ["config", "--get", "remote.origin.url"], responses: [{ stdout: "git@github.com:owner/repo.git\n" }] },
    { command: "gh", match: { prefix: ["pr", "list"] }, responses: [{ stdout: JSON.stringify([{ number: 7, state: "OPEN", baseRefName: "main", headRefName: "chore/fix-it", headRefOid: head, reviewDecision: "CHANGES_REQUESTED" }]) }] },
  ]).exec;
  const authorization = await authorizeOrdinaryErrandResume(exec, "main", previous);
  if (authorization.kind !== "authorized") throw new Error(JSON.stringify(authorization));
  expect(await transitionStoreErrand({ store: h.store, identity: "alice", companionWrites: [companion] },
    { kind: "resume", previous, authorization: authorization.authorization, updatedAt: "2026-10-17T00:00:00Z" })).toMatchObject({ kind: "applied", value: { state: "open", claimId: previous.claimId } });
  expect(lifecycleSuccess(await h.store.read({ reference: description.reference }))).toEqual(description);
});

describe("what a resume writes beside the Errand's record", () => {
  const head = "b".repeat(40);
  /** an Errand that was left, with a second record that its resume can change, and a log of the batches that reach the store */
  async function leftErrand() {
    const h = createLifecycleHarness();
    const previous = { ...record(), owner: SlugSchema.parse("alice"), state: "paused" as const, savedHead: head, changeRequest: null };
    const primary = await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })), JSON.stringify(previous), { kind: "active" });
    const beside = await h.seed(recordReferences["work-item/description"](primary.reference.owner), "## Description\n\n### **Original concern**\n- _Id:_ `12345678`\n");
    const read = async () => lifecycleSuccess(await h.store.read({ reference: beside.reference }));
    const edit = async (content: string) => lifecycleSuccess(await h.store.write({ action: "put", reference: beside.reference, expected: (await read()).version, content, provenance: { verb: "test", lifecycleAction: "update" } }));
    /** change the second record over what it holds now */
    const plan = async () => { const { version, content, conflicts } = await read();
      return { writes: [{ action: "put" as const, reference: beside.reference, expected: version, content: `${content}\nResumed.\n` }], observations: [{ reference: beside.reference, expected: { version, conflicts } }] }; };
    const resume = (options: Partial<Parameters<typeof transitionStoreErrand>[0]>) => transitionStoreErrand({ store: h.store, identity: "alice", ...options },
      { kind: "resume", previous, authorization: { terminalHead: head, remoteBranchTip: head, savedHeadIsAncestor: true } as PauseHeadEvidence, updatedAt: "2026-10-17T00:00:00Z" });
    return { ...h, primary, read, edit, plan, resume, batch: vi.spyOn(h.store, "batch") };
  }
  const RESUMED = { kind: "applied", value: { state: "open" } };

  it("joins its one batch, planned from the record as the transaction read it", async () => {
    const left = await leftErrand(), asked: string[] = [];
    expect(await left.resume({ planResume: async primary => { asked.push(primary.version); return left.plan(); } })).toMatchObject(RESUMED);
    expect(asked).toEqual([left.primary.version]);
    expect(left.batch).toHaveBeenCalledTimes(1);
    expect(left.batch.mock.calls[0]?.[0].writes.map(({ reference }) => reference.kind)).toEqual(["work-item/record", "work-item/description"]);
    expect((await left.read()).content).toContain("Resumed.");
  });
  it("is planned again where only that other record changed meanwhile, over what it holds then", async () => {
    const left = await leftErrand();
    let edits = 0;
    const planned = await left.resume({ planResume: async () => { const plan = await left.plan(); if (edits++ === 0) await left.edit("## Description\n\n### **A late concern**\n- _Id:_ `87654321`\n"); return plan; } });
    expect(planned).toMatchObject(RESUMED);
    expect(edits).toBe(2);
    expect((await left.read()).content).toMatch(/A late concern[^]*Resumed\./u);
  });
  it("leaves the batch as it is without one, where it plans nothing", async () => {
    const [with_, without] = await Promise.all([leftErrand(), leftErrand()]);
    expect(await with_.resume({ planResume: async () => Promise.resolve(null) })).toMatchObject(RESUMED);
    expect(await without.resume({})).toMatchObject(RESUMED);
    const sent = (left: typeof with_) => left.batch.mock.calls.map(([{ writes, ...rest }]) => ({ ...rest, writes: writes.map(write => ({ ...write, reference: write.reference.kind, expected: null })) }));
    expect(sent(with_)).toEqual(sent(without));
    expect(sent(with_)[0]).not.toHaveProperty("observations");
  });
  it("is asked for by no other transition, nor by the undoing of a resume", async () => {
    const left = await leftErrand(), planResume = vi.fn(left.plan);
    const resumed = await left.resume({});
    if (resumed.kind !== "applied" || resumed.value === null) throw new Error("Expected a resume");
    expect(await transformStoreErrand({ store: left.store, identity: "alice", planResume }, resumed.value,
      records => ({ kind: "applied", records: new Map([...records, ["fix-it", { ...record(), owner: SlugSchema.parse("alice"), updatedAt: "2026-10-18T00:00:00Z" }]]), value: null }))).toMatchObject({ kind: "applied" });
    const open = await readStoreErrand({ store: left.store, identity: "alice" }, "fix-it");
    if (open.kind !== "ready" || open.record?.kind !== "errand" || open.record.purpose !== "errand") throw new Error("Expected an open Errand");
    expect(await transitionStoreErrand({ store: left.store, identity: "alice", planResume }, { kind: "retire", previous: open.record, reason: "abandon", authorization: "local" })).toMatchObject({ kind: "applied" });
    expect(planResume).not.toHaveBeenCalled();
  });
});

it("withholds Errand authority after an incomplete pull and continues after repair", async () => {
  const h = createLifecycleHarness();
  const opened = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id" }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected open");
  let complete = false;
  h.store.pull = async () => ({ status: "ok", result: complete ? { states: [], pulls: [] }
    : { states: [{ status: "move-incomplete", condition: "State was only partly pulled.", remedy: { text: "Repair the state remote." } }], pulls: [] } });
  const before = lifecycleSuccess(await h.store.version());
  expect(await readStoreErrand({ store: h.store, identity: "alice" }, "fix-it"))
    .toEqual({ kind: "refused", reason: "State was only partly pulled. Repair the state remote." });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  complete = true;
  expect(await readStoreErrand({ store: h.store, identity: "alice" }, "fix-it")).toMatchObject({ kind: "ready", record: opened.value });
});

it("proceeds past a lone failed read source and writes it beside the state pull's notices", async () => {
  const h = createLifecycleHarness();
  const opened = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id" }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected open");
  const repair = { text: "Reconnect the read source." };
  h.store.pull = async () => ({ status: "ok", result: { states: [], pulls: [
    { status: "pulled", remote: "origin", role: "state", families: ["work-item"], notices: [{ kind: "end-pending",
      item: OwnerIdentitySchema.parse({ type: "work-item", name: "alpha" }), ref: "refs/arc/work/11111111-1111-4111-8111-111111111111",
      condition: "Alpha's end remains pending.", remedy: { text: "Pull again to settle it." } }] },
    { status: "failed", remote: "upstream", role: "read", families: ["work-item"], notices: [],
      failure: { code: "unreachable", class: "recoverable", cause: "network", condition: "Upstream is offline.", remedy: repair } }] } });
  const written: string[] = [];
  expect(await readStoreErrand({ store: h.store, identity: "alice", writeNotice: line => written.push(line) }, "fix-it"))
    .toMatchObject({ kind: "ready", record: opened.value });
  expect(written).toEqual(["Read source upstream was not pulled: Upstream is offline. Reconnect the read source.",
    "Alpha's end remains pending. Pull again to settle it."]);
});

it("writes the notices a stopping pull already applied before withholding Errand authority", async () => {
  const h = createLifecycleHarness();
  const opened = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => "project-id" }, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected open");
  h.store.pull = async () => ({ status: "ok", result: { states: [], pulls: [{ status: "failed", remote: "origin", role: "state", families: ["work-item"],
    notices: [{ kind: "end-pending", item: OwnerIdentitySchema.parse({ type: "work-item", name: "alpha" }), ref: "refs/arc/work/11111111-1111-4111-8111-111111111111",
      condition: "Alpha's end remains pending.", remedy: { text: "Pull again to settle it." } }],
    failure: { code: "unreachable", class: "recoverable", cause: "timeout", condition: "Origin timed out.", remedy: { text: "Retry the pull." } } }] } });
  const written: string[] = [];
  expect(await readStoreErrand({ store: h.store, identity: "alice", writeNotice: line => written.push(line) }, "fix-it"))
    .toMatchObject({ kind: "refused" });
  expect(written).toEqual(["Alpha's end remains pending. Pull again to settle it."]);
});

it.each([false, true])("shows the designation question once while retaining the runtime policy: readFailure=%s", async readFailure => {
  const h = createLifecycleHarness(), written: string[] = [];
  h.store.pull = async () => ({ status: "ok", result: PullResultSchema.parse({ states: [{ status: "designation-needed", remote: "backup", choices: ["push", "read", "off"],
    remedy: { text: "Choose the backup role.", argv: ["arc", "store", "remote", "backup", "push"] } }],
    pulls: readFailure ? [{ status: "failed", remote: "upstream", role: "read", families: ["work-item"], notices: [],
      failure: { code: "unreachable", class: "recoverable", cause: "network", condition: "Upstream is offline.",
        remedy: { text: "Reconnect the read source." } } }] : [] }) });
  expect(await readStoreErrand({ store: h.store, identity: "alice", writeNotice: line => written.push(line) }, "missing"))
    .toEqual({ kind: "ready", record: null });
  expect(written).toEqual([...readFailure ? ["Read source upstream was not pulled: Upstream is offline. Reconnect the read source."] : [],
    "Remote backup needs a store designation. Choose the backup role. arc store remote backup push"]);
});
it("opens a new Errand over completed generations, reads a live one beside them, and keeps a live work unit's slug", async () => {
  const h = createLifecycleHarness(), options = { store: h.store, identity: "alice" }, opening = { ...options, opening: true };
  const quarter = ArchiveQuarterSchema.parse("2026-q4"), owner = OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" });
  const ended = [];
  for (const claimId of ["b".repeat(32), "c".repeat(32)]) ended.push(await h.seed(recordReferences["work-item/record"](owner),
    JSON.stringify({ ...record(), claimId, owner: "alice" }), { kind: "completed", quarter }));
  expect(await readStoreErrand(opening, "fix-it")).toEqual({ kind: "ready", record: null });
  // Close, abandon, leave and link read without opening, so the completed tie stays their refusal.
  expect(await readStoreErrand(options, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("ambiguous-match") });
  expect(await transitionStoreErrand({ ...options, projectId: async () => "repo" }, { kind: "create", record: record() }))
    .toMatchObject({ kind: "applied", value: { claimId: "a".repeat(32), owner: "alice" } });
  const live = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") })).reference;
  for (const generation of ended) expect(live.owner).not.toEqual(generation.reference.owner);
  expect(await readStoreErrand(options, "fix-it")).toMatchObject({ kind: "ready", record: { claimId: "a".repeat(32) } });
  await h.seedMeta("shipped", { state: "Shipped" }, { kind: "completed", quarter });
  expect(await readStoreErrand(opening, "shipped")).toEqual({ kind: "ready", record: null });
  expect(await readStoreErrand(options, "shipped")).toMatchObject({ kind: "refused",
    reason: expect.stringContaining("belongs to a design unit") });
  await h.seedMeta("held");
  expect(await readStoreErrand(options, "held")).toMatchObject({ kind: "refused",
    reason: expect.stringContaining("belongs to a design unit") });
});
it("keeps a conflicted generation's refusal, and a cohort's, when opening over a completed tie", async () => {
  const h = createLifecycleHarness(), opening = { store: h.store, identity: "alice", opening: true };
  const quarter = ArchiveQuarterSchema.parse("2026-q4"), owner = OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" });
  const ended = [];
  for (const claimId of ["b".repeat(32), "c".repeat(32)]) ended.push(await h.seed(recordReferences["work-item/record"](owner),
    JSON.stringify({ ...record(), claimId, owner: "alice" }), { kind: "completed", quarter }));
  const [first, second] = ended;
  if (first === undefined || second === undefined) throw new Error("Expected two completed generations");
  const read = h.store.read.bind(h.store);
  const conflicted = vi.spyOn(h.store, "read").mockImplementation(async input => {
    const result = await read(input);
    return result.status === "ok" && sameReference(result.result.reference, first.reference)
      ? { ...result, result: { ...result.result, conflicts: [second.reference] } } : result;
  });
  expect(await readStoreErrand(opening, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("unresolved conflicts") });
  conflicted.mockRestore();
  const cohort = recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "fix-it" }));
  vi.spyOn(h.store, "lookup").mockResolvedValue({ status: "refused", refusal: { code: "ambiguous-match", class: "recoverable",
    candidates: [first.reference, cohort], tie: { liveness: "completed", name: "current" },
    condition: "The lookup matches more than one record generation.", remedy: { text: "Name the intended owner by UID, then repeat the lookup." } } });
  expect(await readStoreErrand(opening, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("ambiguous-match") });
});
/** Record an open conflict on a generation, as a merge does. */
async function captureConflict(store: Store, saved: StoreRecord): Promise<void> {
  const { reference, content, version, formatVersion, placement, links } = saved;
  const body = { record: reference, location: { kind: "record" }, base: null,
    current: { value: { reference, content, version, formatVersion, placement, links }, label: { actor: "alice", time: timestamp } },
    incoming: { value: null, label: { actor: "bob", time: timestamp } } };
  lifecycleSuccess(await store.write({ action: "put", reference: recordReferences["work-item/conflict-record"](reference.owner, "review-conflict"),
    expected: null, content: JSON.stringify(body), provenance: { verb: "merge", lifecycleAction: "capture" } }));
}
it("keeps a conflicted Errand's refusal behind the shipped work unit a lookup selects, and a lone completed cohort's slug", async () => {
  const h = createLifecycleHarness(), options = { store: h.store, identity: "alice", projectId: async () => "repo" };
  const quarter = ArchiveQuarterSchema.parse("2026-q4"), owner = OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" });
  const ended = await h.seed(recordReferences["work-item/record"](owner), JSON.stringify({ ...record(), claimId: "b".repeat(32), owner: "alice" }),
    { kind: "completed", quarter });
  await h.seedMeta("fix-it", { state: "Shipped" }, { kind: "completed", quarter });
  expect(lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") })).reference.kind).toBe("work-item/meta");
  await captureConflict(h.store, ended);
  expect(await readStoreErrand({ ...options, opening: true }, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("unresolved conflicts") });
  expect(await transitionStoreErrand(options, { kind: "create", record: record() })).toMatchObject({ kind: "refused", reason: expect.stringContaining("unresolved conflicts") });
  const grouped = createLifecycleHarness();
  await grouped.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "fix-it" })),
    "# Cohort: fix-it\n\n**Purpose:** Coordinate work.\n", { kind: "completed", quarter });
  expect(await readStoreErrand({ ...options, store: grouped.store, opening: true }, "fix-it")).toMatchObject({ kind: "refused", reason: expect.stringContaining("belongs to a cohort") });
  expect(await transitionStoreErrand({ ...options, store: grouped.store }, { kind: "create", record: record() })).toMatchObject({ kind: "refused" });
});
it("observes every completed generation under the slug in the create batch, so a conflict after the read refuses it", async () => {
  const h = createLifecycleHarness(), quarter = ArchiveQuarterSchema.parse("2026-q4");
  const ended = await h.seed(recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "fix-it" })),
    JSON.stringify({ ...record(), claimId: "b".repeat(32), owner: "alice" }), { kind: "completed", quarter });
  const shipped = await h.seedMeta("fix-it", { state: "Shipped" }, { kind: "completed", quarter });
  const batch = vi.spyOn(h.store, "batch");
  // The create reads the project identity after its basis read, so the conflict lands between the read and the batch.
  const transition = await transitionStoreErrand({ store: h.store, identity: "alice", projectId: async () => {
    await captureConflict(h.store, ended);
    return "repo";
  } }, { kind: "create", record: record() });
  expect(batch.mock.calls[0]?.[0].observations?.map(({ reference }) => reference)).toEqual(expect.arrayContaining([ended.reference, shipped.reference]));
  expect(transition).toMatchObject({ kind: "refused" });
  expect(lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") })).reference.kind).toBe("work-item/meta");
});
it("links only the Errand generation its plan named, and refuses another one with no writes", async () => {
  const h = createLifecycleHarness(), options = { store: h.store, identity: "alice", projectId: async () => "repo" };
  const opened = await transitionStoreErrand(options, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected an ordinary Errand");
  const live = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") })).reference;
  if (!("uid" in live.owner) || live.owner.uid === undefined) throw new Error("Expected a stored generation");
  const link = (plannedGeneration: string) => linkOrdinaryErrandAtRuntime({ ...options, plannedGeneration, slug: "fix-it",
    inbox: { title: "personal:12345678", sourceDigest: `sha256:${"b".repeat(64)}`, executeBound: false }, updatedAt: "2026-10-15T00:00:00Z",
    exec: async () => { throw new Error("Unexpected Git"); }, execInput: async () => { throw new Error("Unexpected input"); } });
  const version = lifecycleSuccess(await h.store.version());
  const refused = await link("00000000-0000-4000-8000-0000000000ff");
  expect(refused).toMatchObject({ outcome: "refused" });
  expect(JSON.stringify(refused)).toContain("00000000-0000-4000-8000-0000000000ff");
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
  expect(await link(live.owner.uid)).toMatchObject({ outcome: "applied" });
});
it("reads only the live Errand generation a plan named, and leaves a gone one to its caller", async () => {
  const h = createLifecycleHarness(), options = { store: h.store, identity: "alice", projectId: async () => "repo" };
  const opened = await transitionStoreErrand(options, { kind: "create", record: record() });
  if (opened.kind !== "applied" || opened.value === null) throw new Error("Expected an ordinary Errand");
  const live = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") })).reference;
  if (!("uid" in live.owner) || live.owner.uid === undefined) throw new Error("Expected a stored generation");
  const other = "00000000-0000-4000-8000-0000000000ff";
  expect(await readStoreErrand({ ...options, plannedGeneration: live.owner.uid }, "fix-it")).toMatchObject({ kind: "ready", record: { slug: "fix-it" } });
  const refused = await readStoreErrand({ ...options, plannedGeneration: other }, "fix-it");
  expect(refused).toMatchObject({ kind: "refused" });
  expect(JSON.stringify(refused)).toContain(other);
  expect(await transitionStoreErrand(options, { kind: "retire", previous: opened.value, reason: "abandon", authorization: "local" }))
    .toMatchObject({ kind: "applied" });
  expect(await readStoreErrand({ ...options, plannedGeneration: other, opening: true }, "fix-it")).toEqual({ kind: "ready", record: null });
});

describe("what a retirement writes beside the Errand's record", () => {
  const OPTIONS = { identity: "alice", projectId: async () => Promise.resolve("repo") };
  async function openErrand() {
    const h = createLifecycleHarness(), created = await transitionStoreErrand({ ...OPTIONS, store: h.store }, { kind: "create", record: record() });
    if (created.kind !== "applied" || created.value === null) throw new Error(`Expected an open Errand: ${JSON.stringify(created)}`);
    const { owner } = lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("fix-it") })).reference;
    const beside = (name: string) => ({ writes: [{ action: "put" as const, reference: recordReferences["work-item/companion"](owner, name), expected: null, content: `${name}\n` }], observations: [] });
    return { ...h, open: created.value, beside, batch: vi.spyOn(h.store, "batch") };
  }

  it("joins the companions in the one batch", async () => {
    const h = await openErrand();
    expect(await transitionStoreErrand({ ...OPTIONS, store: h.store, planRetire: async () => Promise.resolve(h.beside("run")), planCompanions: async () => Promise.resolve({ status: "ok", result: h.beside("entry") }) },
      { kind: "retire", previous: h.open, reason: "abandon", authorization: "local" })).toMatchObject({ kind: "applied" });
    expect(h.batch.mock.calls.map(([{ writes }]) => writes.map(({ reference: { kind, key } }) => [kind, key]))).toEqual([[["work-item/record", undefined], ["work-item/companion", "entry"], ["work-item/companion", "run"]]]);
  });
  it("joins what undoing a fresh claim writes, and is asked for by no other change that is undone", async () => {
    const h = await openErrand(), planRetire = vi.fn(async () => Promise.resolve(h.beside("run")));
    const options = { ...OPTIONS, store: h.store, planRetire, planCompanions: async () => Promise.resolve({ status: "ok" as const, result: h.beside("entry") }) };
    expect(await transformStoreErrand(options, h.open, () => ({ kind: "applied", records: new Map([["fix-it", { ...h.open, intent: "Fix it." }]]), value: null }))).toMatchObject({ kind: "applied" });
    expect(planRetire).not.toHaveBeenCalled();
    h.batch.mockClear();
    const entry = h.beside("other");
    expect(await transformStoreErrand({ ...options, planCompanions: async () => Promise.resolve({ status: "ok", result: entry }) }, h.open, () => ({ kind: "applied", records: new Map(), value: null }), true)).toMatchObject({ kind: "applied" });
    expect(h.batch.mock.calls.map(([{ writes }]) => writes.map(({ reference: { kind, key } }) => [kind, key]))).toEqual([[["work-item/record", undefined], ["work-item/companion", "other"], ["work-item/companion", "run"]]]);
  });
  it("is asked for by no write before the retirement", async () => {
    const h = await openErrand(), planRetire = vi.fn(async () => Promise.resolve(h.beside("run")));
    const changeRequest = { repositoryRef: "owner/repo", hostRef: "github.com", baseRef: "main", headRef: "chore/fix-it", headSha: "b".repeat(40) };
    expect(await transitionStoreErrand({ ...OPTIONS, store: h.store, planRetire }, { kind: "await-merge", previous: h.open, changeRequest, configured: changeRequest, observed: changeRequest, updatedAt: "2026-10-18T00:00:00Z" })).toMatchObject({ kind: "applied" });
    expect(planRetire).not.toHaveBeenCalled();
    expect(h.batch.mock.calls.map(([{ writes }]) => writes.length)).toEqual([1]);
  });
});
