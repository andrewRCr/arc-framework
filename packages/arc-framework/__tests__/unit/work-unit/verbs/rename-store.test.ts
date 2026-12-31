import { boundHolderLookup } from "../../../helpers/store/bound-checkout.js";
/** Renames preserve one UID and change only the records in the transform's authority. */
import { createClashDouble } from "../../../helpers/store/clash-double.js";
import { expect, it } from "vitest";
import { runStoreRename } from "../../../../src/lib/work-unit/verbs/rename-store.js";
import { prepareStoreRename, readStoreRenameSubject, submitStoreRename } from "../../../../src/lib/store/lifecycle-rename.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import { createLifecycleHarness, lifecycleSuccess } from "../../../helpers/store/lifecycle-harness.js";
import { entryText } from "../../../helpers/direction-document.js";
import { breakAfterAct, savedDirection, saveDirection } from "../../../helpers/direction-states.js";
import { recordReferences, OwnerIdentitySchema, sameReference } from "../../../../src/lib/store/identity.js";
import { scriptGitExec } from "../../../helpers/git-exec-fake.js";
import { recordKey } from "../../../helpers/store/model.js";
import { SlugSchema, ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { writeMetaPause, writeMetaCohort } from "../../../../src/lib/store/kinds/meta/writers.js";
import type { LocusPorts } from "../../../../src/lib/work-unit/locus-ports.js";
import { StoreRecordSchema } from "../../../../src/lib/store/read.js";
import { HistoryRefSchema, StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
const locusPorts: LocusPorts = { checkMarkerExclusivity: async () => ({ kind: "clear" }), findHoldingCheckout: async () => ({ kind: "none" as const }), writeAnchoredMarker: async () => ({ kind: "unadmitted" }) };
it("refuses a changed caller primary even when acquisition sees the newer version", async () => {
  const h = createLifecycleHarness(), primary = await h.seedMeta("source", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "provisional" });
  const git = scriptGitExec([]);
  const result = await runStoreRename({ store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts,
    onPreparedAdvisories: async () => { lifecycleSuccess(await h.store.write({ action: "put", reference: primary.reference, expected: primary.version,
      placement: { kind: "backlog", commitment: "provisional" }, content: primary.content, provenance: { verb: "edit", lifecycleAction: "edit" } })); } },
  { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference })).reference.owner.name).toBe("source"); expect(git.calls).toEqual([]);
});
it("rewrites the cohort member and exact artifact references in the same batch as its member", async () => {
  const h = createLifecycleHarness();
  const cohort = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "group" })),
    "# Cohort: group\n\n**Purpose:** Group work.\n\n## Members\n\n### `source`\n\n_Exposes:_ See `spec-source.md`.\n");
  const primary = await h.seedMeta("source", { cohort: "group" });
  const git = scriptGitExec([]);
  expect(await runStoreRename({ store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const document = lifecycleSuccess(await h.store.read({ reference: cohort.reference }));
  expect(document.content).toContain("### `target`"); expect(document.content).toContain("`spec-target.md`");
  const primaryHistory = lifecycleSuccess(await h.store.history({ reference: primary.reference }));
  const cohortHistory = lifecycleSuccess(await h.store.history({ reference: cohort.reference }));
  const primaryProvenance = primaryHistory[0]?.provenance;
  if (primaryProvenance === undefined || !("batchId" in primaryProvenance)) throw new Error("Missing batch provenance");
  expect(cohortHistory[0]?.provenance).toMatchObject({ batchId: primaryProvenance.batchId });
});
async function nestedCohortFixture() {
  const h = createLifecycleHarness();
  const parent = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "parent" })),
    "# Cohort: `parent`\n\n**Purpose:** Parent work.\n\n## Members\n\n### `source`\n");
  const child = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "child" })),
    "# Cohort: `child`\n\n**Parent:** `parent`\n\n**Purpose:** Child work.\n\n## Members\n\n### `source`\n");
  const primary = await h.seedMeta("source", { cohort: "parent/child" });
  return { ...h, parent, child, primary };
}
it("rewrites only the leaf membership document in a nested cohort", async () => {
  const h = await nestedCohortFixture();
  expect(await runStoreRename({ store: h.store, cwd: "/repo", exec: scriptGitExec([]).exec, baseBranch: "main", locusPorts },
    { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(lifecycleSuccess(await h.store.read({ reference: h.parent.reference }))).toEqual(h.parent);
  expect(lifecycleSuccess(await h.store.read({ reference: h.child.reference })).content).toContain("### `target`");
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).reference.owner.name).toBe("target");
});
it("refuses a changed parent observation before applying a nested member rename", async () => {
  const h = await nestedCohortFixture();
  const subject = lifecycleSuccess(await readStoreRenameSubject(h.store, { primary: h.primary, operand: "source", targetSlug: "target" }));
  const prepared = lifecycleSuccess(await prepareStoreRename(h.store, subject, "target"));
  lifecycleSuccess(await h.store.write({ ...recordPut(h.parent, { content: h.parent.content + "\nParent edit.\n" }),
    provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const parent = lifecycleSuccess(await h.store.read({ reference: h.parent.reference })), before = lifecycleSuccess(await h.store.version());
  expect(await submitStoreRename(h.store, prepared))
    .toMatchObject({ status: "refused", refusal: { code: "version-conflict", records: [h.parent.reference] } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference }))).toEqual(h.primary);
  expect(lifecycleSuccess(await h.store.read({ reference: h.child.reference }))).toEqual(h.child);
  expect(lifecycleSuccess(await h.store.read({ reference: h.parent.reference }))).toEqual(parent);
});
it.each([null, "other-group"])("refuses stale heading authority when a namesake joins from %s", async priorCohort => {
  const h = createLifecycleHarness();
  const cohort = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "group" })),
    "# Cohort: `group`\n\n**Purpose:** Group work.\n\n## Members\n\n### `source`\n");
  if (priorCohort !== null) await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: priorCohort })),
    "# Cohort: `other-group`\n\n**Purpose:** Other work.\n");
  const primary = await h.seedMeta("source", { cohort: "group" }), other = await h.seedMeta("other", { cohort: priorCohort });
  const store = createClashDouble(h.store, { slug: "source", holders: [primary.reference, other.reference] });
  const subject = lifecycleSuccess(await readStoreRenameSubject(store, { primary, operand: "source", targetSlug: "target" }));
  const prepared = lifecycleSuccess(await prepareStoreRename(store, subject, "target"));
  lifecycleSuccess(await h.store.write({ ...recordPut(other, { content: writeMetaCohort(other.content, "group") }),
    provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const changed = lifecycleSuccess(await h.store.read({ reference: other.reference })), before = lifecycleSuccess(await h.store.version());
  expect(await submitStoreRename(store, prepared))
    .toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toEqual(primary);
  expect(lifecycleSuccess(await h.store.read({ reference: cohort.reference }))).toEqual(cohort);
  const fresh = lifecycleSuccess(await prepareStoreRename(store, subject, "target"));
  expect(fresh.report.memberHeadings).toEqual([{ document: cohort.reference, line: 7, replacement: "### `target`" }]);
  // The double ties the name for the verb's reads only. Admission re-plans over the store itself, which holds no
  // namesake, so it refuses the batch the tie produced; the native arriving-namesake case lands one from a real tie.
  expect(await submitStoreRename(store, fresh)).toMatchObject({ status: "refused", refusal: { rule: "rename.preparation" } });
  expect(lifecycleSuccess(await h.store.read({ reference: cohort.reference }))).toEqual(cohort);
  expect(lifecycleSuccess(await h.store.read({ reference: other.reference }))).toEqual(changed);
});
it("guards the cohort resolution used by another heading candidate", async () => {
  const h = createLifecycleHarness();
  const cohort = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "group" })),
    "# Cohort: `group`\n\n**Purpose:** Group work.\n\n## Members\n\n### `source`\n");
  const provider = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "other-group" })),
    "# Cohort: `other-group`\n\n**Purpose:** Other work.\n");
  const primary = await h.seedMeta("source", { cohort: "group" }), other = await h.seedMeta("other", { cohort: "other-group" });
  const store = createClashDouble(h.store, { slug: "source", holders: [primary.reference, other.reference] });
  const subject = lifecycleSuccess(await readStoreRenameSubject(store, { primary, operand: "source", targetSlug: "target" }));
  const prepared = lifecycleSuccess(await prepareStoreRename(store, subject, "target"));
  lifecycleSuccess(await h.store.write({ ...recordPut(provider, { content: provider.content + "\nNew context.\n" }),
    provenance: { verb: "edit", lifecycleAction: "edit" } }));
  const before = lifecycleSuccess(await h.store.version());
  expect(await submitStoreRename(store, prepared))
    .toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toEqual(primary);
  expect(lifecycleSuccess(await h.store.read({ reference: cohort.reference }))).toEqual(cohort);
});
it("refuses an occupied target or incomplete inventory before invoking any physical adapter", async () => {
  const h = createLifecycleHarness(); const primary = await h.seedMeta("source"), holder = await h.seedMeta("target");
  const git = scriptGitExec([]), ctx = { store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts };
  const result = await runStoreRename(ctx, { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", refusal: { code: "record-malformed", rule: "lifecycle.rename",
    condition: expect.stringContaining("live design unit 'target'"), remedy: { text: expect.stringMatching(/choose another name/iu) } } });
  if (holder.reference.owner.type !== "work-item" || holder.reference.owner.uid === undefined) throw new Error("Expected holder UID");
  expect(JSON.stringify(result)).toContain(holder.reference.owner.uid);
  const saved = h.store.state.records.get(recordKey(primary.reference)); if (saved === undefined) throw new Error("Missing fixture record");
  saved.content = "Malformed metadata";
  expect(await runStoreRename(ctx, { operand: "source", targetSlug: "unused" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("source") });
  expect(git.calls).toEqual([]);
});

it("names the current holder when the rename target is its former slug", async () => {
  const h = createLifecycleHarness(), source = await h.seedMeta("source"), holder = await h.seedMeta("target");
  const git = scriptGitExec([]), ctx = { store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts };
  expect(await runStoreRename(ctx, { operand: "target", targetSlug: "current-holder" })).toMatchObject({ status: "renamed" });
  const before = lifecycleSuccess(await h.store.version());
  const result = await runStoreRename(ctx, { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", refusal: { rule: "lifecycle.rename",
    condition: expect.stringContaining("live design unit 'current-holder'"), remedy: { text: "Choose another name." } } });
  if (holder.reference.owner.type !== "work-item" || holder.reference.owner.uid === undefined) throw new Error("Expected holder UID");
  expect(JSON.stringify(result)).toContain(holder.reference.owner.uid);
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
  expect(lifecycleSuccess(await h.store.read({ reference: source.reference }))).toEqual(source);
  expect(git.calls).toEqual([]);
});

it("renders every tied target holder as rename admission instead of a clash repair", async () => {
  const h = createLifecycleHarness(); await h.seedMeta("source");
  const holder = await h.seedMeta("target");
  const cohort = await h.seed(recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name: "target" })),
    "# Cohort: `target`\n\n**Purpose:** Coordinate.\n");
  const git = scriptGitExec([]), before = lifecycleSuccess(await h.store.version());
  const result = await runStoreRename({ store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts },
    { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", refusal: { code: "record-malformed", rule: "lifecycle.rename",
    remedy: { text: expect.stringMatching(/choose another name/iu) } } });
  for (const record of [holder, cohort]) {
    const owner = record.reference.owner;
    if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected target UID");
    expect(JSON.stringify(result)).toContain(owner.uid);
  }
  expect(JSON.stringify(result)).toContain("design unit"); expect(JSON.stringify(result)).toContain("cohort");
  expect(JSON.stringify(result)).not.toContain("arc rename");
  expect(lifecycleSuccess(await h.store.version())).toBe(before); expect(git.calls).toEqual([]);
});

it("admits current-name continuation and a return to the same owner's former name", async () => {
  const h = createLifecycleHarness(), primary = await h.seedMeta("source", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "provisional" });
  const git = scriptGitExec([]), ctx = { store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts };
  expect(await runStoreRename(ctx, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const current = lifecycleSuccess(await h.store.read({ reference: primary.reference }));
  expect(await runStoreRename(ctx, { operand: "target", targetSlug: "target" })).toMatchObject({ status: "renamed", recordBatch: "existing" });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toEqual(current);
  expect(await runStoreRename(ctx, { operand: "target", targetSlug: "source" })).toMatchObject({ status: "renamed", recordBatch: "applied" });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference })).reference.owner).toEqual(primary.reference.owner);
  expect(git.calls).toEqual([]);
});

it("refuses a conflicted current-name continuation and completes after the holder is repaired", async () => {
  const h = createLifecycleHarness(), primary = await h.seedMeta("source", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "provisional" });
  const git = scriptGitExec([]), ctx = { store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts };
  expect(await runStoreRename(ctx, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const current = lifecycleSuccess(await h.store.read({ reference: primary.reference }));
  const conflict = recordReferences["work-item/conflict-record"](current.reference.owner, "unresolved");
  const read = h.store.read.bind(h.store); let conflicted = true;
  h.store.read = async input => {
    const result = await read(input);
    return result.status === "ok" && conflicted && sameReference(result.result.reference, current.reference)
      ? { status: "ok", result: StoreRecordSchema.parse({ ...result.result, conflicts: [conflict] }) } : result;
  };
  const before = lifecycleSuccess(await h.store.version()), result = await runStoreRename(ctx, { operand: "target", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", refusal: { rule: "lifecycle.rename",
    condition: expect.stringContaining(JSON.stringify(conflict)), remedy: { text: expect.stringContaining("retry rename") } } });
  expect(JSON.stringify(result)).not.toContain("retry creation"); expect(lifecycleSuccess(await h.store.version())).toBe(before);
  conflicted = false;
  expect(await runStoreRename(ctx, { operand: "target", targetSlug: "target" })).toMatchObject({ status: "renamed", recordBatch: "existing" });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toEqual(current); expect(git.calls).toEqual([]);
});
it.each(["target", "renamed-source"])("renames a paused work unit's group once while in-flight dependents keep the old alias (%s)", async target => {
  const h = createLifecycleHarness();
  const original = await h.seedMeta("source", { taskList: "tasks-source.md" });
  lifecycleSuccess(await h.store.write({ action: "put", reference: original.reference, expected: original.version, placement: { kind: "active" },
    content: writeMetaPause(original.content, { pausedBy: SlugSchema.parse("test-user"), since: "2026-10-14T00:00:00Z", reason: "Wait.", waitsOn: null, resumeNotes: null, open: false }), provenance: { verb: "pause", lifecycleAction: "pause" } }));
  const primary = lifecycleSuccess(await h.store.read({ reference: original.reference }));
  const tasks = await h.seed(recordReferences["work-item/task-list"](primary.reference.owner), "# Task List: source\n\n## **Phase 1:** Build\n\n### `[ ]` **1.1 Build**\n\nRead `spec-source.md`.\n");
  const stub = await h.seedMeta("waiting", { state: "Planning", currentWorkflow: null, dependsOn: ["source"] }, { kind: "backlog", commitment: "provisional" });
  const live = await h.seedMeta("live", { dependsOn: ["source"] });
  const integrating = await h.seedMeta("integrating", { state: "Integrating", currentWorkflow: "integrate-work-unit", dependsOn: ["source"] });
  const git = scriptGitExec([]);
  const result = await runStoreRename({ store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts }, { operand: "source", targetSlug: target });
  expect(result).toMatchObject({ status: "renamed", shape: "in-place", pendingIntegration: false, advisories: [expect.stringContaining("integrating")] });
  const renamed = lifecycleSuccess(await h.store.read({ reference: primary.reference }));
  expect(renamed.reference.owner.name).toBe(target); expect(renamed.fields).toMatchObject({ taskList: `tasks-${target}.md`, pause: expect.objectContaining({ reason: "Wait." }) });
  expect(lifecycleSuccess(await h.store.lookup({ kind: "slug", slug: SlugSchema.parse("source") })).reference).toEqual(renamed.reference);
  expect(lifecycleSuccess(await h.store.read({ reference: tasks.reference })).content).toContain(`# Task List: ${target}`);
  expect(lifecycleSuccess(await h.store.read({ reference: tasks.reference })).content).toContain(`\`spec-${target}.md\``);
  expect(lifecycleSuccess(await h.store.read({ reference: stub.reference })).fields).toMatchObject({ dependsOn: [target] });
  expect(lifecycleSuccess(await h.store.read({ reference: live.reference }))).toEqual(live);
  expect(lifecycleSuccess(await h.store.read({ reference: integrating.reference }))).toEqual(integrating);
  const latest = lifecycleSuccess(await h.store.history({ reference: renamed.reference }))[0];
  const stubLatest = lifecycleSuccess(await h.store.history({ reference: stub.reference }))[0];
  expect(latest?.provenance).toMatchObject({ verb: "rename", batchId: expect.any(String) });
  expect(stubLatest?.provenance).toMatchObject({ verb: "rename", batchId: (latest?.provenance as { batchId?: string }).batchId });
  expect(git.calls).toEqual([]);
});
it.each([null, `sha256:${"c".repeat(64)}` as const])("renames an archived owner retaining Candidate %s and its assigned archive number", async (candidateId) => {
  const h = createLifecycleHarness(); const primary = await h.seedMeta("source", { state: "Shipped", currentWorkflow: null, candidateId }, { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") });
  const git = scriptGitExec([]);
  expect(await runStoreRename({ store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toMatchObject({ reference: { owner: { name: "target" } }, placement: primary.placement, fields: { candidateId } });
  expect(git.calls).toEqual([]);
});

it("renames a stub without a branch switch or second change request", async () => {
  const h = createLifecycleHarness(); const primary = await h.seedMeta("source", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "provisional" });
  const git = scriptGitExec([]);
  expect(await runStoreRename({ store: h.store, cwd: "/transient", exec: git.exec, baseBranch: "main", locusPorts }, { operand: "source", targetSlug: "target" }))
    .toMatchObject({ status: "renamed", shape: "stub", pendingIntegration: false,
      reference: { ...primary.reference, owner: { ...primary.reference.owner, name: "target" } } });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toMatchObject({ reference: { owner: { name: "target" } }, placement: primary.placement });
  expect(git.calls).toEqual([]);
});
it.each([false, true])("refuses a fresh same-name request without a prior rename, uid=%s", async byUid => {
  const h = createLifecycleHarness(), primary = await h.seedMeta("source"), git = scriptGitExec([]);
  const owner = primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected work-unit UID");
  expect(await runStoreRename({ store: h.store, cwd: "/repo", exec: git.exec, baseBranch: "main", locusPorts },
    { operand: byUid ? owner.uid : owner.name, targetSlug: owner.name }))
    .toMatchObject({ status: "rejected", reason: expect.stringContaining("distinct source and target") });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference }))).toEqual(primary);
  expect(git.calls).toEqual([]);
});
it("renames a name-keyed research companion's self title and artifact references", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("source", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "provisional" });
  const research = await h.seed(recordReferences["work-item/companion"](primary.reference.owner, "research"),
    "# Research: source\n\nRead `spec-source.md` using `--plan source`.\n");
  const git = scriptGitExec([]);
  expect(await runStoreRename({ store: h.store, cwd: "/transient", exec: git.exec, baseBranch: "main", locusPorts },
    { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const renamed = lifecycleSuccess(await h.store.read({ reference: research.reference }));
  expect(renamed.content).toBe("# Research: target\n\nRead `spec-target.md` using `--plan target`.\n");
  expect(renamed.reference).toEqual({ ...research.reference, owner: { ...research.reference.owner, name: "target" } });
});
async function branchFixture(linkedAs: "created" | "adopted" = "created", failPush = false, detached = false) {
  const h = createLifecycleHarness(), sha = "1".repeat(40), refs = new Set(["feat/source"]);
  const link = { repository: "repo", ref: "feat/source", linkedAs, excluded: [{ repository: "repo", sha: "a".repeat(40) }] };
  const primary = await h.seedMeta("source", detached ? { state: "Planning", currentWorkflow: "draft-design" } : {}, { kind: "active" }, { branches: [link] });
  let remotePresent = true;
  const git = scriptGitExec([
    { match: ["remote"], responses: [{ stdout: "origin" }] },
    { match: ["symbolic-ref", "--quiet", "HEAD"], responses: detached ? [{ failure: { exitCode: 1, stderr: "detached" } }] : [() => ({ stdout: `refs/heads/${[...refs][0] ?? ""}\n` })] },
    { match: ["ls-remote", "--heads", "origin", "refs/heads/feat/source"], responses: [() => ({ stdout: remotePresent ? `${sha}\trefs/heads/feat/source` : "" })] },
    { match: ["ls-remote", "--heads", "origin", "refs/heads/feat/target"], responses: [{ stdout: `${sha}\trefs/heads/feat/target` }] },
    { match: { prefix: ["for-each-ref", "--format=%(refname)"] }, responses: [(call) => ({ stdout: call.args.slice(2).filter((ref) => refs.has(ref.replace("refs/heads/", ""))).join("\n") })] },
    { match: { prefix: ["for-each-ref", "--format=%(upstream)"] }, responses: [{ stdout: "" }] },
    { match: { prefix: ["branch", "-m"] }, responses: [(call) => { const from = call.args[2], to = call.args[3]; if (from === undefined || to === undefined) throw new Error("Missing rename operands"); refs.delete(from); refs.add(to); return { stdout: "" }; }] },
    { match: ["push", "-u", "origin", "feat/target"], responses: failPush ? [{ failure: { exitCode: 128, stderr: "offline" } }, { stdout: "" }] : [{ stdout: "" }] },
    { match: ["push", "origin", `--force-with-lease=refs/heads/feat/source:${sha}`, ":refs/heads/feat/source"], responses: [() => { remotePresent = false; return { stdout: "" }; }] },
  ]);
  return { ...h, primary, link, refs, git, ctx: { store: h.store, exec: git.exec, cwd: "/repo", baseBranch: "main", projectId: async () => "repo", locusPorts } };
}
it.each([
  { fault: "refusal", failPush: false }, { fault: "refusal", failPush: true },
  { fault: "exception", failPush: false }, { fault: "exception", failPush: true },
])("keeps a landed rename after a tie-lookup $fault, failed publication=$failPush", async ({ fault, failPush }) => {
  const h = await branchFixture("created", failPush), batch = h.store.batch.bind(h.store), lookup = h.store.lookup.bind(h.store);
  const before = lifecycleSuccess(await h.store.history({ reference: h.primary.reference }));
  const unavailable = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable",
    condition: "Tie lookup is unavailable.", remedy: { text: "Restore tie evidence.", argv: ["arc", "status", "--json"] },
    historyRefs: [HistoryRefSchema.parse("refs/arc/history/cohort/33333333-3333-4333-8333-333333333333")] });
  let landed = false, broken = true;
  h.store.batch = async input => { const result = await batch(input); if (result.status === "ok") landed = true; return result; };
  h.store.lookup = async input => {
    if (landed && broken && input.kind === "slug" && input.slug === "source") {
      if (fault === "exception") throw new Error("Tie lookup threw.");
      return { status: "refused", refusal: unavailable };
    }
    return lookup(input);
  };
  h.store.pull = async () => { throw new Error("A diagnostic must not start history recovery."); };
  const result = await runStoreRename(h.ctx, { operand: "source", targetSlug: "target" });
  const detail = fault === "exception" ? "Tie lookup threw." : "Tie lookup is unavailable.";
  if (failPush) expect(result).toMatchObject({ status: "partial", reason: expect.stringContaining(detail),
    remedy: { argv: ["arc", "rename", "source", "target"] } });
  else expect(result).toMatchObject({ status: "renamed", remote: { status: "renamed" },
    advisories: [expect.stringContaining(detail)] });
  const renamed = lifecycleSuccess(await h.store.read({ reference: h.primary.reference }));
  expect(renamed.reference.owner.name).toBe("target"); expect(h.refs).toEqual(new Set(["feat/target"]));
  const history = lifecycleSuccess(await h.store.history({ reference: h.primary.reference }));
  expect(history).toHaveLength(before.length + 1);
  broken = false;
  expect(await runStoreRename(h.ctx, { operand: "target", targetSlug: "target" }))
    .toMatchObject({ status: "renamed", recordBatch: "existing", advisories: [] });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference }))).toEqual(renamed);
  expect(lifecycleSuccess(await h.store.history({ reference: h.primary.reference }))).toEqual(history);
});
it("renames a detached Planning holder through its final qualified work link", async () => {
  const h = await branchFixture("created", false, true);
  expect(await runStoreRename({ ...h.ctx, locusPorts: { ...locusPorts, findHoldingCheckout: boundHolderLookup(h.primary, () => "/holder/source") },
    renameCheckout: async () => ({ report: { checkout: { kind: "renamed", checkoutPath: "/holder/target", markerGeneration: "renamed" } }, rollback: async () => {} }) },
  { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(h.refs).toEqual(new Set(["feat/target"]));
});
/** a settled checkout's receipt, with the rollback a test observes */
function settledReceipt(rollback: () => Promise<void> = async () => {}) {
  return { report: { checkout: { kind: "renamed" as const, checkoutPath: "/holder/target", markerGeneration: "settled" } }, rollback };
}
async function landedCatchUp() {
  const h = await branchFixture();
  const holder = { ...h.ctx, locusPorts: { ...locusPorts, findHoldingCheckout: boundHolderLookup(h.primary, () => "/holder/source") },
    renameCheckout: async () => ({ report: { checkout: { kind: "renamed" as const, checkoutPath: "/holder/target", markerGeneration: "renamed" } },
      rollback: async () => {} }) };
  expect(await runStoreRename(holder, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  const renamed = lifecycleSuccess(await h.store.read({ reference: h.primary.reference }));
  // the holder is now on a branch named for the former name, which a retained link still names, so a replay catches up
  lifecycleSuccess(await h.store.write({ action: "put", reference: renamed.reference, expected: renamed.version,
    content: renamed.content, placement: { kind: "active" },
    links: { branches: [...(renamed.links?.branches ?? []), { ...h.link, excluded: [] }] },
    provenance: { verb: "test", lifecycleAction: "advance-version" } }));
  h.refs.clear(); h.refs.add("feat/source");
  return { h, holder, history: lifecycleSuccess(await h.store.history({ reference: h.primary.reference })), calls: h.git.calls.length };
}
it("refuses a replay's landed move before catching up a branch or writing the record", async () => {
  const { h, holder, history, calls } = await landedCatchUp();
  const condition = "Checkout move settlement refused: the checkout holds branch 'feat/other', not the recorded branch 'feat/source'";

  expect(await runStoreRename({ ...holder, readCheckoutMove: async () => ({ landed: true,
    settle: async () => { throw new Error(condition); } }) },
    { operand: "source", targetSlug: "target" })).toMatchObject({ status: "rejected", reason: expect.stringContaining(condition) });
  expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(h.git.calls.slice(calls).some((call) => call.args[0] === "branch")).toBe(false);
  expect(lifecycleSuccess(await h.store.history({ reference: h.primary.reference }))).toEqual(history);
});
it("refuses a replay before its recorded move lands, keeping the branch that move names and the record", async () => {
  const { h, holder, history, calls } = await landedCatchUp();
  const readings: unknown[] = [];

  expect(await runStoreRename({ ...holder, readCheckoutMove: async (request) => { readings.push(request); return { landed: false, to: "/holder/target" }; } },
  { operand: "source", targetSlug: "target" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("has not landed"),
    remedy: { text: expect.stringContaining("git worktree move -f -f '/holder/source' '/holder/target'") } });
  expect(readings).toEqual([{ checkoutPath: "/holder/source", sourceSlug: "source", targetSlug: "target" }]);
  expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(h.git.calls.slice(calls).some((call) => call.args[0] === "branch")).toBe(false);
  expect(lifecycleSuccess(await h.store.history({ reference: h.primary.reference }))).toEqual(history);
});
it("settles a replay's landed move while its checkout still holds the recorded branch, then catches the branch up", async () => {
  const { h, holder } = await landedCatchUp();
  const heldAtSettlement: string[][] = [];
  let readings = 0;

  expect(await runStoreRename({ ...holder, readCheckoutMove: async () => {
    readings += 1;
    return { landed: true, settle: async () => { heldAtSettlement.push([...h.refs]); return settledReceipt(); } };
  } }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(readings).toBe(1);
  expect(heldAtSettlement).toEqual([["feat/source"]]);
  expect(h.refs).toEqual(new Set(["feat/target"]));
});
it("rolls a replay's settlement back with its branch catch-up when the record write is refused", async () => {
  const { h, holder, history } = await landedCatchUp();
  const undone: string[][] = [];
  h.store.batch = async () => ({ status: "refused", refusal: { code: "version-conflict", class: "recoverable",
    records: [h.primary.reference], condition: "The record changed.", remedy: { text: "Retry the rename." } } });

  expect(await runStoreRename({ ...holder, readCheckoutMove: async () => ({ landed: true,
    settle: async () => settledReceipt(async () => { undone.push([...h.refs]); }) }) },
  { operand: "source", targetSlug: "target" })).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
  expect(undone).toEqual([["feat/source"]]);
  expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(lifecycleSuccess(await h.store.history({ reference: h.primary.reference }))).toEqual(history);
});
it("rolls back a replay's settlement that fails after its marker write, before catching up the branch", async () => {
  const { h, holder, history } = await landedCatchUp();
  const undone: string[][] = [];
  const failure = "Checkout marker changed after its rename transaction.";

  expect(await runStoreRename({ ...holder, readCheckoutMove: async () => ({ landed: true, settle: async (onPrepared) => {
    onPrepared(settledReceipt(async () => { undone.push([...h.refs]); }));
    throw new Error(failure);
  } }) }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "rejected", reason: expect.stringContaining(failure) });
  expect(undone).toEqual([["feat/source"]]);
  expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(lifecycleSuccess(await h.store.history({ reference: h.primary.reference }))).toEqual(history);
});
it("a refused batch never reverses a local branch that this invocation found already renamed", async () => {
  const h = await branchFixture(); h.refs.delete("feat/source"); h.refs.add("feat/target");
  let raced = false;
  const exec: typeof h.git.exec = async (command, args, options) => {
    const result = await h.git.exec(command, args, options);
    if (!raced && args[0] === "for-each-ref" && args[1] === "--format=%(refname)") {
      raced = true; lifecycleSuccess(await h.store.write({ action: "put", reference: h.primary.reference, expected: h.primary.version,
        content: h.primary.content, placement: { kind: "active" }, provenance: { verb: "race", lifecycleAction: "advance-version" } }));
    }
    return result;
  };
  expect(await runStoreRename({ ...h.ctx, exec }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
  expect(h.refs).toEqual(new Set(["feat/target"])); expect(h.git.calls.some((call) => call.args[0] === "branch")).toBe(false);
});
it("rolls back a successful local rename when the mutator's later upstream read fails", async () => {
  const h = await branchFixture(); let failed = false;
  const exec: typeof h.git.exec = async (command, args, options) => {
    if (!failed && args[1] === "--format=%(upstream)") { failed = true; throw new Error("Upstream inspection failed"); }
    return h.git.exec(command, args, options);
  };
  expect(await runStoreRename({ ...h.ctx, exec }, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "rejected", reason: expect.stringContaining("Upstream inspection failed") });
  expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).version).toBe(h.primary.version);
});
it("renames a created linked branch before its batch and carries exclusions to its replacement link", async () => {
  const h = await branchFixture();
  expect(await runStoreRename(h.ctx, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed", remote: { status: "renamed" } });
  const renamed = lifecycleSuccess(await h.store.read({ reference: h.primary.reference }));
  expect(renamed.links?.branches).toEqual([{ ...h.link, ref: "feat/target" }]);
  expect(h.refs).toEqual(new Set(["feat/target"]));
  expect(h.git.calls.map((call) => call.args)).toContainEqual(["branch", "-m", "feat/source", "feat/target"]);
});
it("keeps an adopted branch outside ARC forms and reports it without changing its link", async () => {
  const h = createLifecycleHarness(); const link = { repository: "repo", ref: "user/investigation", linkedAs: "adopted" as const, excluded: [] };
  const primary = await h.seedMeta("source", {}, { kind: "active" }, { branches: [link] }); const git = scriptGitExec([]);
  expect(await runStoreRename({ store: h.store, exec: git.exec, cwd: "/repo", baseBranch: "main", projectId: async () => "repo", locusPorts },
    { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed", report: { keptBranches: [{ branch: "user/investigation", reason: "other-link" }] } });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference })).links?.branches).toEqual([link]); expect(git.calls).toEqual([]);
});
it("renames an adopted ARC-form link, publishes its new name, and keeps the person's old remote ref", async () => {
  const h = await branchFixture("adopted");
  expect(await runStoreRename(h.ctx, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed", report: { keptBranches: [{ branch: "feat/source", reason: "adopted" }] }, remote: { status: "retained", oldBranch: "feat/source" } });
  expect(h.git.calls.some((call) => call.args.some((arg) => arg.startsWith(":refs/heads/")))).toBe(false);
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).links?.branches).toEqual([{ ...h.link, ref: "feat/target" }]);
});
it.each([false, true])("a failed remote leg does not keep the new name out of the project's order, and says beside its own reason what did: %s", async isBroken => {
  const h = await branchFixture("created", true), entry = entryText("a0000001", "Named", ["source"]);
  await saveDirection(h.store, () => entry);
  const result = await runStoreRename({ ...h.ctx, store: isBroken ? breakAfterAct(h.store, "batch") : h.store }, { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "partial", remedy: { argv: ["arc", "rename", "source", "target"] } });
  const lines = (result.status === "partial" ? result.reason : "").split("\n").filter(line => line.includes("direction document"));
  expect(lines).toEqual(isBroken ? [expect.stringMatching(/^The project's direction document was not updated\. .*`arc rename \S+ target`/u)] : []);
  expect(await savedDirection(h.store)).toBe(isBroken ? entry : entry.replace("`source`", "`target`"));
});
it("a failed remote leg leaves the record renamed and its typed rerun finishes only the post-batch legs", async () => {
  const h = await branchFixture("created", true);
  const extra = { repository: "repo", ref: "chore/earlier", linkedAs: "created" as const, excluded: [] };
  lifecycleSuccess(await h.store.write({ action: "put", reference: h.primary.reference, expected: h.primary.version,
    content: h.primary.content, placement: h.primary.placement, links: { branches: [extra, h.link] }, provenance: { verb: "link", lifecycleAction: "link" } }));
  const report = { references: [], memberHeadings: [], formerSlugTies: [], keptBranches: [{ branch: extra.ref, reason: "other-link" }] };
  expect(await runStoreRename(h.ctx, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "partial", report, remedy: { argv: ["arc", "rename", "source", "target"] } });
  const renamed = lifecycleSuccess(await h.store.read({ reference: h.primary.reference })); expect(renamed.reference.owner.name).toBe("target");
  const operations = h.git.calls.filter((call) => call.args[0] === "branch").length;
  expect(await runStoreRename(h.ctx, { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed", recordBatch: "existing",
    report: { ...report, keptBranches: [...report.keptBranches, { branch: "feat/source", reason: "continuation" }] } });
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).version).toBe(renamed.version);
  expect(h.git.calls.filter((call) => call.args[0] === "branch")).toHaveLength(operations);
});
it("a changed acquired record refuses the batch and rolls back branch, marker, and checkout name", async () => {
  const h = await branchFixture(); let marker = "source", checkoutPath = "/holder/source";
  const held: LocusPorts = { ...locusPorts, findHoldingCheckout: boundHolderLookup(h.primary, () => checkoutPath) };
  const result = await runStoreRename({ ...h.ctx, locusPorts: held, renameCheckout: async (request) => {
    marker = request.targetSlug; checkoutPath = "/holder/target";
    lifecycleSuccess(await h.store.write({ action: "put", reference: h.primary.reference, expected: h.primary.version, content: h.primary.content, placement: { kind: "active" }, provenance: { verb: "race", lifecycleAction: "advance-version" } }));
    return { report: { checkout: { kind: "renamed", checkoutPath, markerGeneration: "changed" } },
      rollback: async () => { marker = "source"; checkoutPath = "/holder/source"; } };
  } }, { operand: "source", targetSlug: "target" });
  expect(result).toMatchObject({ status: "rejected", refusal: { code: "version-conflict" } });
  expect(marker).toBe("source"); expect(checkoutPath).toBe("/holder/source"); expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).reference.owner.name).toBe("source");
  expect(h.git.calls.some((call) => call.args[0] === "push")).toBe(false);
});

it("retains failed checkout compensation and retries only after its owner repairs it", async () => {
  const h = await branchFixture();
  const owner = h.primary.reference.owner;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected work-unit UID");
  const operand = owner.uid.toUpperCase();
  let repaired = false, marker = "source", checkoutPath = "/holder/source";
  const ctx = { ...h.ctx, locusPorts: { ...locusPorts, findHoldingCheckout: boundHolderLookup(h.primary, () => checkoutPath) },
    renameCheckout: async () => {
      marker = repaired ? "target" : "concurrent-owner"; checkoutPath = "/holder/target";
      if (!repaired) lifecycleSuccess(await h.store.write({ action: "put", reference: h.primary.reference,
        expected: h.primary.version, content: h.primary.content, placement: { kind: "active" },
        provenance: { verb: "race", lifecycleAction: "advance-version" } }));
      return { report: { checkout: { kind: "renamed" as const, checkoutPath, markerGeneration: marker } },
        rollback: async () => { if (!repaired) throw Error("marker generation changed"); marker = "source"; checkoutPath = "/holder/source"; } };
    } };
  const request = { operand, targetSlug: "target" };
  const result = await runStoreRename(ctx, request);
  expect(result).toMatchObject({ status: "rejected", recovery: { kind: "rollback",
    failures: [{ step: "checkout-rename", reason: expect.stringContaining("marker generation changed") }],
    retryAfterRepair: [["arc", "rename", operand, "target"]],
  } });
  expect(result.status === "rejected" && result.reason).toContain("Retry only after");
  expect(marker).toBe("concurrent-owner"); expect(checkoutPath).toBe("/holder/target");
  expect(h.refs).toEqual(new Set(["feat/source"]));
  expect(lifecycleSuccess(await h.store.read({ reference: h.primary.reference })).reference.owner.name).toBe("source");
  marker = "source"; checkoutPath = "/holder/source"; repaired = true;
  expect(await runStoreRename(ctx, request)).toMatchObject({ status: "renamed" });
  expect(marker).toBe("target"); expect(h.refs).toEqual(new Set(["feat/target"]));
});

it("renames its selected group while unrelated backlog entries clash on a slug", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("source");
  const first = await h.seedMeta("first", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" });
  const second = await h.seedMeta("second", { state: "Planning", currentWorkflow: null }, { kind: "backlog", commitment: "planned" });
  const store = createClashDouble(h.store, { slug: "clashed", holders: [first.reference, second.reference] });
  expect(await runStoreRename({ store, cwd: "/repo", exec: scriptGitExec([]).exec, baseBranch: "main", locusPorts },
    { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(lifecycleSuccess(await h.store.read({ reference: primary.reference })).reference.owner.name).toBe("target");
  expect(lifecycleSuccess(await h.store.read({ reference: first.reference }))).toMatchObject({ reference: first.reference, content: first.content, fields: first.fields, placement: first.placement });
  expect(lifecycleSuccess(await h.store.read({ reference: second.reference }))).toMatchObject({ reference: second.reference, content: second.content, fields: second.fields, placement: second.placement });
});

it("acquires a rename subject's group after a mid-verb name clash", async () => {
  const h = createLifecycleHarness();
  const primary = await h.seedMeta("source"), other = await h.seedMeta("other");
  const notes = await h.seed(recordReferences["work-item/notes"](primary.reference.owner), "# Notes\n\nRead `spec-source.md`.\n");
  const store = createClashDouble(h.store, { slug: "source", holders: [primary.reference, other.reference], mode: "mid-verb" });
  expect(await runStoreRename({ store, cwd: "/repo", exec: scriptGitExec([]).exec, baseBranch: "main", locusPorts },
    { operand: "source", targetSlug: "target" })).toMatchObject({ status: "renamed" });
  expect(lifecycleSuccess(await h.store.read({ reference: notes.reference })).content).toContain("`spec-target.md`");
  expect(lifecycleSuccess(await h.store.read({ reference: other.reference }))).toEqual(other);
});
