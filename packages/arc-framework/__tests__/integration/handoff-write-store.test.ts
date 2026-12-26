/** Handoff writes use real checkout claims and one reference-backend mutation. */
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { lint } from "markdownlint/promise";
import { afterEach, expect, it, vi } from "vitest";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { createLifecycleHarness, lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { createGitExec } from "../../src/lib/io-context.js";
import { runHandoffWrite } from "../../src/lib/handoff/write.js";
import { runDerivedLocusStateProbe } from "../../src/handlers/derived-locus-state-probe.js";
import { deriveHandoffLocusPlan } from "../../src/lib/handoff/locus-plan.js";
import { runArchive } from "../../src/lib/work-unit/verbs/archive.js";
import { storeOnlyTransition } from "../helpers/store/fence-repository.js";
import { runActiveSessionInitStatus } from "../../src/commands/active/status.js";
import { HandoffWriteRequestSchema } from "../../src/lib/handoff/write-schema.js";
import { createStoreSyncPort, PullResultSchema } from "../../src/lib/store/operational-sync.js";
import { ParsedMetaRecordSchema } from "../../src/lib/active/meta-schema.js";
import { renderMetaFile, writeMetaNextAction, type MetaRenderOverrides } from "../../src/lib/store/kinds/meta/writers.js";
import { createMemoryRemote } from "../helpers/store/sync.js";
import { ReferenceBackend } from "../helpers/store/reference-backend.js";
import { handleHandoffWrite } from "../../src/handlers/handoff-write.js";
import { HandoffWriteResultSchema } from "../../src/lib/handoff/write-schema.js";
import type { StoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { StoreRefusalError } from "../../src/lib/store/refusal-error.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import type { Store } from "../../src/lib/store/contract.js";
const selected = vi.hoisted(() => ({ store: undefined as Store | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => selected.store ?? original.createStore(...args) };
});

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))); });
async function fixture(mark = true, fields: MetaRenderOverrides = {}) {
  const cwd = await mkdtemp(join(tmpdir(), "arc-handoff-write-")); roots.push(cwd);
  const git = createGitExec();
  const exec: typeof git = (command, args, options) => git(command, args, { ...options, cwd });
  await exec("git", ["init", "--initial-branch=main"]);
  await exec("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--allow-empty", "-m", "Initial"]);
  const h = createLifecycleHarness();
  const meta = await h.seedMeta("subject", fields);
  if (mark) await writeWorktreeMarker(cwd, { createdFor: boundWorkUnitSubject(meta), spawningIdentity: "test-user", spawnedByArc: false, createdAt: "2026-10-16T00:00:00Z" });
  return { ...h, cwd, exec, meta };
}
const request = { schemaVersion: 1 as const, sessionContext: "Whole context.\n\n##inside is prose", nextAction: "Continue the task", sessionType: "execution" as const };
function expectDatedContext(context: string | null, body: string): void {
  expect(context?.match(/^_Written \d{4}-\d{2}-\d{2}\._\n\n([\s\S]*)$/u)?.[1]).toBe(body);
}
it("admits optional session type while refusing both computed anchors as unknown fields", () => {
  expect(HandoffWriteRequestSchema.parse(request)).toEqual(request);
  expect(HandoffWriteRequestSchema.parse({ schemaVersion: 1, sessionContext: "", nextAction: "Continue" }).sessionType).toBeUndefined();
  for (const key of ["stateAtHandoff", "commitAtHandoff"]) expect(HandoffWriteRequestSchema.safeParse({ ...request, [key]: "forged" }).success).toBe(false);
});
it("lands five fields in one write at the observed state and real HEAD", async () => {
  const h = await fixture();
  const before = lifecycleSuccess(await h.store.version());
  const result = await runHandoffWrite({ ...h, request });
  expect(result).toMatchObject({ status: "written" });
  const meta = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  const fields = ParsedMetaRecordSchema.parse(meta.fields);
  expect(fields).toMatchObject({ stateAtHandoff: before,
    commitAtHandoff: (await h.exec("git", ["rev-parse", "HEAD"])).stdout.trim(), sessionType: "execution",
    nextAction: request.nextAction });
  expectDatedContext(fields.sessionContext, request.sessionContext);
  expect(lifecycleSuccess(await h.store.history({ reference: h.meta.reference }))).toHaveLength(2);
});
it("checks Markdown introduced by the handoff after writing the meta and before sync", async () => {
  const h = await fixture();
  const sessionContext = "###Blockers\n\nAwaiting review.";
  expect(await runHandoffWrite({ ...h, request: { ...request, sessionContext } })).toMatchObject({ status: "written" });
  const written = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  const findings = await lint({ strings: { before: h.meta.content, after: written.content },
    config: { default: false, MD018: true } });
  expect(findings.before).toEqual([]);
  expect(findings.after).toEqual([expect.objectContaining({ ruleNames: expect.arrayContaining(["MD018"]) })]);

  const base = "system/workflows/arc/session-lifecycle";
  for (const path of [`../../arc/${base}/session-handoff.template.md`, `../../../../.arc/${base}/session-handoff.md`]) {
    const workflow = await readFile(join(import.meta.dirname, path), "utf8");
    const active = workflow.split("## Active Design Unit Handoff Format")[1]?.split("## Sync")[0] ?? "";
    const afterWrite = active.split("arc handoff write -")[1];
    expect(afterWrite, "The handoff wrote ###Blockers (MD018) without a Markdown check on the written meta")
      .toMatch(/Markdown[\s\S]*written meta[\s\S]*correct[\s\S]*request[\s\S]*recheck[\s\S]*Sync/u);
  }

  const repaired = { ...request, sessionContext: "### Blockers\n\nAwaiting review." };
  expect(await runHandoffWrite({ ...h, request: repaired })).toMatchObject({ status: "written" });
  const settled = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  expect((await lint({ strings: { settled: settled.content }, config: { default: false, MD018: true } })).settled)
    .toEqual([]);
});
it("retains an unresolved blocker for resume orientation when the next handoff carries it forward", async () => {
  const h = await fixture();
  const blocker = "### Blockers\n\nWaiting for a design decision.";
  expect(await runHandoffWrite({ ...h, request: { ...request, sessionContext: blocker } }))
    .toMatchObject({ status: "written" });
  const previous = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  const previousContext = ParsedMetaRecordSchema.parse(previous.fields).sessionContext;
  expectDatedContext(previousContext, blocker);

  const sessionContext = `${previousContext}\n\n### Additional Context\n\nUse the current branch.`;
  expect(await runHandoffWrite({ ...h, request: { ...request, sessionContext } }))
    .toMatchObject({ status: "written" });
  const current = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  const fields = ParsedMetaRecordSchema.parse(current.fields);
  expect(fields.blockers).toBeNull();
  expectDatedContext(fields.sessionContext, blocker + "\n\n### Additional Context\n\nUse the current branch.");
});
it("writes an omitted Session Type as none", async () => {
  const h = await fixture();
  await runHandoffWrite({ ...h, request });
  const withoutType = { schemaVersion: request.schemaVersion, sessionContext: request.sessionContext, nextAction: request.nextAction };
  expect((await runHandoffWrite({ ...h, request: withoutType })).status).toBe("written");
  expect(ParsedMetaRecordSchema.parse(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).fields).sessionType).toBeNull();
});
it.each(["## Ends the section", "  ---  "])("refuses the boundary line %s without writing, then accepts repaired prose", async (line) => {
  const h = await fixture();
  const before = lifecycleSuccess(await h.store.version());
  const sync = createStoreSyncPort({ maintain: () => { throw new Error("Refused handoff must not maintain"); } });
  const result = await runHandoffWrite({ ...h, request: { ...request, sessionContext: `Safe\n${line}` }, sync });
  expect(result).toMatchObject({ status: "refused", refusal: { condition: expect.stringContaining(line) } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect((await runHandoffWrite({ ...h, request })).status).toBe("written");
});
it("preserves a refusing version's repair, then succeeds once that read is repaired", async () => {
  const h = await fixture();
  const store: Store = Object.create(h.store) as Store;
  store.version = () => Promise.resolve({ status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: "project",
    condition: "The project state is unreadable.", remedy: { text: "Restore the project state." } } });
  const result = await runHandoffWrite({ ...h, store, request });
  expect(result).toMatchObject({ status: "refused", refusal: { condition: "The project state is unreadable.", remedy: { text: "Restore the project state." } } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).content).toBe(h.meta.content);
  expect((await runHandoffWrite({ ...h, request })).status).toBe("written");
});
it("names the work-unit checkout when no current work unit is held, then succeeds there", async () => {
  const h = await fixture(false);
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "refused", refusal: { remedy: { text: expect.stringContaining("design unit's checkout") } } });
  await writeWorktreeMarker(h.cwd, { createdFor: boundWorkUnitSubject(h.meta), spawningIdentity: "test-user", spawnedByArc: false, createdAt: "2026-10-16T00:00:00Z" });
  expect((await runHandoffWrite({ ...h, request })).status).toBe("written");
});
const workspaceCopies = ["../../arc", "../../../../.arc"];
it("routes a held, archived work unit awaiting merge through handoff without rewriting its meta", async () => {
  const h = await fixture(true, { state: "Integrating", currentWorkflow: "integrate-work-unit" });
  await h.exec("git", ["switch", "-c", "work/subject"]);
  await writeFile(join(h.cwd, "subject.txt"), "Change awaiting merge\n");
  await h.exec("git", ["add", "subject.txt"]);
  await h.exec("git", ["-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "-m", "Subject change"]);
  const prUrl = "https://github.com/example/project/pull/12";
  const archive = await runArchive({
    executor: storeOnlyTransition(h.store, h.cwd), fs: { readdir: async () => [] }, clock: () => new Date(2026, 9, 14),
  }, { name: "subject", prUrl });
  expect(archive).toMatchObject({ status: "archived" });
  const archived = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  expect(archived).toMatchObject({ placement: { kind: "completed" }, fields: { state: "Shipped", prUrl } });

  const frame = await runDerivedLocusStateProbe({
    ...h, identity: "test-user", baseBranch: "main", projectId: async () => "project-1",
  });
  expect(frame.entering).toMatchObject({ kind: "selected", row: { lifecycleLocation: "completed" } });
  const plan = deriveHandoffLocusPlan(frame);
  expect(plan).toMatchObject({ kind: "release-work-unit", checkoutPath: h.cwd, sessionType: "integration" });
  const write = await runHandoffWrite({ ...h, request: {
    schemaVersion: 1, sessionContext: "Awaiting merge.", nextAction: "integrate-design-unit Step 10 — resume the merge gate",
  } });
  expect(write).toMatchObject({ status: "refused", refusal: { code: "no-current-work-unit" } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toEqual(archived);

  const workflow = await readFile(join(import.meta.dirname,
    "../../arc/system/workflows/arc/session-lifecycle/session-handoff.template.md"), "utf8");
  const archivedSection = workflow.split(/(?=^## )/mu)
    .find(section => section.startsWith("## Handing Off an Archived Unit Awaiting Merge"));
  expect(archivedSection, "The selected archived checkout gets no-current-work-unit; its handoff needs its own section.")
    .toBeDefined();
  expect(archivedSection?.replace(/\s+/gu, " ")).toMatch(
    /continue through \[Sync\]\(#sync\), \[Finalize Handoff State\]\(#finalize-handoff-state\), and \[Confirm Handoff\]\(#confirm-handoff\)/u);
});
it("routes a contributor with a local-only contribution through between-work-units handoff", async () => {
  const h = await fixture(false);
  const active = ".arc/user/test-user/active";
  await mkdir(join(h.cwd, active), { recursive: true });
  await writeFile(join(h.cwd, active, "meta-demo.md"), renderMetaFile("demo", { state: "Planning", owner: "test-user" }));
  const entry = await runActiveSessionInitStatus({ ...h, role: "contributor", identity: "test-user" });
  expect(entry).toMatchObject({ resolution: "single", path: `${active}/meta-demo.md` });
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({
    status: "refused", refusal: { code: "no-current-work-unit" },
  });
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).content).toBe(h.meta.content);

  for (const root of workspaceCopies) {
    const brief = await readFile(join(import.meta.dirname, root, "reference/agent-briefs/AGENT-BRIEF.CONTRIBUTOR.md"), "utf8");
    expect(brief, root).toMatch(/without a (?:bound|held) design unit[\s\S]*between-work-units/iu);
  }
});
it.each(workspaceCopies)("documents portable contributor handoff surfaces in %s", async (root) => {
  const readme = await readFile(join(import.meta.dirname, root, "user/README.md"), "utf8");
  expect(readme, "Personal planning guidance should lead to handoff without an owned work unit")
    .toMatch(/contributor[\s\S]*handoff between design units/iu);
  expect(readme).toMatch(/`scratch\/`[^\n]*portable|portable[^\n]*`scratch\/`/iu);

  const workflowFile = root === "../../arc" ? "session-handoff.template.md" : "session-handoff.md";
  const workflow = await readFile(join(import.meta.dirname, root, "system/workflows/arc/session-lifecycle", workflowFile), "utf8");
  const between = workflow.split("## Handoff Path Between Design Units")[1]?.split("## Active Design Unit Handoff Format")[0];
  expect(between).toMatch(/contributor[\s\S]*maintainer-owned design-unit records/iu);
});
it("maintains once after the landed write and reports only excessive measurements", async () => {
  const h = await fixture();
  let maintained = false;
  h.store.maintain = async () => {
    if (maintained) throw new Error("Duplicate maintenance"); maintained = true;
    expect(ParsedMetaRecordSchema.parse(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).fields).stateAtHandoff).not.toBeNull();
    return { status: "ok", result: { measurements: [{ ref: "refs/arc/project/inbox", commits: 2001, diskBytes: 51_000_000 }] } };
  };
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "written", maintenance: { growth: [{ commits: 2001, diskBytes: 51_000_000 }] } });
  expect(maintained).toBe(true);
});
it("reports maintenance failure after landing as success with a diagnostic", async () => {
  const h = await fixture();
  const sync = createStoreSyncPort({ maintain: () => Promise.reject(new Error("local maintenance failed")) });
  expect(await runHandoffWrite({ ...h, request, sync })).toMatchObject({ status: "written", diagnostics: [expect.stringContaining("local maintenance failed")] });
  expect(ParsedMetaRecordSchema.parse(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).fields).nextAction).toBe(request.nextAction);
});
it("refuses an unavailable HEAD without another write or maintenance and retries after repair", async () => {
  const h = await fixture();
  let maintained = 0;
  const sync = createStoreSyncPort({ maintain: async () => { maintained++; return { measurements: [] }; } });
  expect(await invokeHandoff(h, sync)).toMatchObject({ status: "written" });
  expect(maintained).toBe(1);
  const before = lifecycleSuccess(await h.store.version());
  await h.exec("git", ["symbolic-ref", "HEAD", "refs/heads/missing"]);
  expect(await invokeHandoff(h, sync)).toMatchObject({ status: "refused", refusal: { code: "git-head-unresolved",
    remedy: { text: expect.stringContaining("Repair HEAD") } } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect(maintained).toBe(1);
  await h.exec("git", ["symbolic-ref", "HEAD", "refs/heads/main"]);
  expect(await invokeHandoff(h, sync)).toMatchObject({ status: "written" });
  expect(maintained).toBe(2);
  expect(lifecycleSuccess(await h.store.version())).not.toBe(before);
});
it("refuses a synchronized meta conflict without another write or maintenance and retries after resolution", async () => {
  const h = await fixture();
  let maintained = 0;
  const sync = createStoreSyncPort({ maintain: async () => { maintained++; return { measurements: [] }; } });
  expect(await invokeHandoff(h, sync)).toMatchObject({ status: "written" });
  expect(maintained).toBe(1);
  const remote = createMemoryRemote(); h.store.context.publication.remote = remote;
  lifecycleSuccess(await h.store.push());
  const writer = new ReferenceBackend({ state: remote.state, registry: h.store.context.registry });
  const local = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  const other = lifecycleSuccess(await writer.read({ reference: h.meta.reference }));
  const provenance = { verb: "update", lifecycleAction: "update" };
  for (const [store, record, action] of [[h.store, local, "Local continuation"], [writer, other, "Remote continuation"]] as const) {
    lifecycleSuccess(await store.write({ action: "put", reference: record.reference, expected: record.version,
      content: writeMetaNextAction(record.content, action), placement: { kind: "active" }, provenance }));
  }
  lifecycleSuccess(await h.store.push());
  const disputed = lifecycleSuccess(await h.store.read({ reference: h.meta.reference }));
  expect(disputed.conflicts).toHaveLength(1);
  const before = lifecycleSuccess(await h.store.version());
  expect(await invokeHandoff(h, sync)).toMatchObject({ status: "refused", refusal: { code: "work-unit-unreadable",
    remedy: { text: expect.stringContaining("Resolve its meta conflicts") } } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect(lifecycleSuccess(await h.store.read({ reference: disputed.reference }))).toEqual(disputed);
  expect(maintained).toBe(1);
  lifecycleSuccess(await h.store.write({ action: "put", reference: disputed.reference, expected: disputed.version,
    resolves: disputed.conflicts, content: disputed.content, placement: { kind: "active" }, provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
  expect(await invokeHandoff(h, sync)).toMatchObject({ status: "written" });
  expect(maintained).toBe(2);
  const repaired = lifecycleSuccess(await h.store.read({ reference: disputed.reference }));
  expect(repaired.conflicts).toEqual([]);
  expect(ParsedMetaRecordSchema.parse(repaired.fields).nextAction).toBe(request.nextAction);
});
/** a second clone of the fixture's store, joined through one remote */
async function publishedPair() {
  const h = await fixture();
  const remote = createMemoryRemote(); h.store.context.publication.remote = remote;
  lifecycleSuccess(await h.store.push());
  return { h, remote, other: new ReferenceBackend({ state: remote.state, registry: h.store.context.registry }) };
}
it("takes in an archive made in another clone and refuses the handoff without touching the record", async () => {
  const { h, other } = await publishedPair();
  const archive = await runArchive({ executor: storeOnlyTransition(other, h.cwd), fs: { readdir: async () => [] }, clock: () => new Date(2026, 9, 14) },
    { name: "subject", prUrl: "https://github.com/example/project/pull/12" });
  expect(archive).toMatchObject({ status: "archived" });
  const archived = lifecycleSuccess(await other.read({ reference: h.meta.reference }));
  const refusal = { status: "refused", refusal: { code: "no-current-work-unit", condition: expect.stringMatching(/subject is archived.*Nothing was written/u),
    remedy: { text: expect.stringContaining("arc teardown subject") } } };
  expect(await runHandoffWrite({ ...h, request })).toMatchObject(refusal);
  expect(lifecycleSuccess(await h.store.read({ reference: h.meta.reference }))).toMatchObject({ content: archived.content, placement: archived.placement, conflicts: [] });
  // the second attempt finds the end already here, with nothing left to pull
  expect(await runHandoffWrite({ ...h, request })).toMatchObject(refusal);
});
it("names an archived unit by its ID for teardown once another clone has reused its name", async () => {
  const { h, other } = await publishedPair();
  expect(await runArchive({ executor: storeOnlyTransition(other, h.cwd), fs: { readdir: async () => [] }, clock: () => new Date(2026, 9, 14) },
    { name: "subject", prUrl: "https://github.com/example/project/pull/12" })).toMatchObject({ status: "archived" });
  const reused = lifecycleSuccess(await other.write({ action: "put", expected: null, placement: { kind: "active" }, content: h.meta.content,
    reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: "subject" })),
    provenance: { verb: "start", lifecycleAction: "create" } }));
  const { uid } = boundWorkUnitSubject(h.meta);
  expect(boundWorkUnitSubject(reused).uid).not.toBe(uid);
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "refused", refusal: { code: "no-current-work-unit",
    condition: expect.stringContaining("subject is archived"), remedy: { text: expect.stringMatching(new RegExp(`arc teardown ${uid}\\.$`, "u")) } } });
});
it("writes to neither unit when the checkout changes hands during the pull", async () => {
  const h = await fixture();
  const next = await h.seedMeta("successor");
  const sync = createStoreSyncPort({ pull: async () => {
    await writeWorktreeMarker(h.cwd, { createdFor: boundWorkUnitSubject(next), spawningIdentity: "test-user", spawnedByArc: false, createdAt: "2026-10-16T00:00:00Z" });
    return PullResultSchema.parse({ status: "noop" });
  } });
  const before = lifecycleSuccess(await h.store.version());
  expect(await runHandoffWrite({ ...h, request, sync })).toMatchObject({ status: "refused", refusal: { code: "no-current-work-unit",
    condition: expect.stringMatching(/from design unit subject to successor.*Nothing was written/u) } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
});
it("refuses once when the pull brings a newer handoff, then replaces it on the retry", async () => {
  const { h, other } = await publishedPair();
  expect(await runHandoffWrite({ ...h, store: other, request: { ...request, sessionContext: "Notes from the other clone." } })).toMatchObject({ status: "written" });
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "refused", refusal: { code: "newer-handoff",
    remedy: { text: expect.stringContaining("arc view meta") } } });
  const context = async () => ParsedMetaRecordSchema.parse(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).fields).sessionContext;
  expectDatedContext(await context(), "Notes from the other clone.");
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "written", diagnostics: [] });
  expectDatedContext(await context(), request.sessionContext);
});
it("writes over another clone's change that is not a handoff without stopping", async () => {
  const { h, other } = await publishedPair();
  const record = lifecycleSuccess(await other.read({ reference: h.meta.reference }));
  lifecycleSuccess(await other.write({ action: "put", reference: record.reference, expected: record.version, placement: { kind: "active" },
    content: writeMetaNextAction(record.content, "Changed elsewhere"), provenance: { verb: "update", lifecycleAction: "update" } }));
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "written", diagnostics: [] });
});
it("hands off while the remote is down and says it was not checked", async () => {
  const { h, remote } = await publishedPair();
  remote.condition = "down";
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "written", diagnostics: [expect.stringContaining("without checking the remote")] });
  remote.condition = "available";
  expect(await runHandoffWrite({ ...h, request })).toMatchObject({ status: "written", diagnostics: [] });
});
it.each([
  { pull: { status: "designation-needed", remote: "origin", choices: ["push", "off"], remedy: { text: "Choose the remote's role." } }, reason: "Choose the remote's role." },
  { pull: { status: "no-identity", remedy: { text: "Set an identity." } }, reason: "Set an identity." },
  { pull: { status: "incomplete", condition: "The remote state is damaged.", remedy: { text: "Repair it." } }, reason: "The remote state is damaged. Repair it." },
] as const)("hands off after a $pull.status pull and names why the remote went unchecked", async ({ pull, reason }) => {
  const h = await fixture();
  const sync = createStoreSyncPort({ pull: async () => PullResultSchema.parse(pull) });
  expect(await runHandoffWrite({ ...h, request, sync, writeNotice: () => undefined })).toMatchObject({ status: "written", diagnostics: [expect.stringContaining(reason)] });
});
it("hands off when the pull itself fails, and refuses when the store has moved", async () => {
  const h = await fixture();
  const failing = (error: Error) => createStoreSyncPort({ pull: () => Promise.reject(error) });
  expect(await runHandoffWrite({ ...h, request, sync: failing(new Error("git did not start")) }))
    .toMatchObject({ status: "written", diagnostics: [expect.stringContaining("git did not start")] });
  const before = lifecycleSuccess(await h.store.version());
  const refusal = { code: "store-moved", class: "recoverable", store: "elsewhere", condition: "The store moved.", remedy: { text: "Retry there." } } as const;
  expect(await runHandoffWrite({ ...h, request, sync: failing(new StoreRefusalError(refusal, true)) })).toEqual({ status: "refused", refusal });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
});
async function invokeHandoff(h: Awaited<ReturnType<typeof fixture>>, sync: StoreSyncPort) {
  const file = join(h.cwd, "handoff-request.json");
  await writeFile(file, JSON.stringify(request));
  const cwd = process.cwd(), exitCode = process.exitCode;
  let output = "";
  const capture = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => { output += String(chunk); return true; });
  process.chdir(h.cwd);
  try {
    await handleHandoffWrite(file, undefined, { store: h.store, sync });
    return HandoffWriteResultSchema.parse(JSON.parse(output));
  } finally { process.chdir(cwd); process.exitCode = exitCode; capture.mockRestore(); }
}
it("serves the request schema through the registered CLI", async () => {
  const h = await fixture();
  let output = "";
  const capture = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => { output += String(chunk); return true; });
  const cwd = process.cwd(); const exitCode = process.exitCode;
  selected.store = h.store; process.chdir(h.cwd);
  try {
    await dispatchRegisteredCli(["schema", "get", "handoff-write-request"]);
    const served = JSON.parse(output) as { status: string; schema: { properties: Record<string, unknown> } };
    expect(served.status).toBe("ok");
    expect(served.schema.properties).toHaveProperty("sessionContext");
    expect(served.schema.properties).not.toHaveProperty("stateAtHandoff");
  } finally { process.chdir(cwd); capture.mockRestore(); process.exitCode = exitCode; selected.store = undefined; }
});
it("dispatches a real file request through the registered handoff action into the selected store", async () => {
  const h = await fixture();
  const file = join(h.cwd, "request.json");
  await writeFile(file, JSON.stringify(request));
  const cwd = process.cwd(); const exitCode = process.exitCode;
  let output = "";
  const capture = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => { output += String(chunk); return true; });
  selected.store = h.store;
  process.chdir(h.cwd);
  try {
    await dispatchRegisteredCli(["handoff", "write", file]);
    expect(JSON.parse(output)).toMatchObject({ status: "written", maintenance: { growth: [], contention: null } });
    expect(ParsedMetaRecordSchema.parse(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).fields).nextAction).toBe(request.nextAction);
  } finally { process.chdir(cwd); process.exitCode = exitCode; capture.mockRestore(); selected.store = undefined; }
});
it("takes the versioned request from explicit standard input through the registered action", async () => {
  const h = await fixture();
  const cwd = process.cwd(); const exitCode = process.exitCode;
  const capture = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  const stdin = vi.spyOn(process.stdin, Symbol.asyncIterator).mockImplementation(async function* () { yield Buffer.from(JSON.stringify(request)); return undefined; });
  selected.store = h.store; process.chdir(h.cwd);
  try {
    await dispatchRegisteredCli(["handoff", "write", "-"]);
    expectDatedContext(ParsedMetaRecordSchema.parse(lifecycleSuccess(await h.store.read({ reference: h.meta.reference })).fields).sessionContext,
      request.sessionContext);
  } finally { process.chdir(cwd); process.exitCode = exitCode; capture.mockRestore(); stdin.mockRestore(); selected.store = undefined; }
});
it.each(["/absent/request.json", "-"])("refuses before the flip without reading %s or mutating state", async (file) => {
  const h = await fixture();
  const store: Store = Object.create(h.store) as Store;
  Object.defineProperty(store, "capabilities", { value: { stateOffBranch: false } });
  const before = lifecycleSuccess(await h.store.version());
  const cwd = process.cwd(); const exitCode = process.exitCode;
  let output = "";
  const capture = vi.spyOn(process.stdout, "write").mockImplementation((chunk) => { output += String(chunk); return true; });
  selected.store = store; process.chdir(h.cwd);
  try {
    await dispatchRegisteredCli(["handoff", "write", file]);
    const result = HandoffWriteResultSchema.parse(JSON.parse(output));
    expect(result).toMatchObject({ status: "refused", refusal: { code: "unsupported", class: "terminal", remedy: { text: expect.stringContaining("SESSION-NOTES") } } });
    expect(process.exitCode).toBe(1);
    expect(lifecycleSuccess(await h.store.version())).toBe(before);
  } finally { process.chdir(cwd); process.exitCode = exitCode; capture.mockRestore(); selected.store = undefined; }
});
