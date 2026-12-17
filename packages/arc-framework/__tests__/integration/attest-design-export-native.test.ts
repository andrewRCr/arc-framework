/** Native attestation stages the design copy before publishing its stored Candidate. */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordKey } from "../helpers/store/model.js";
import { canonicalize } from "../../src/lib/kernel/index.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { AttestCommandInputSchema, attestCandidateWithReviewBoundary } from "../../src/handlers/lifecycle-delivery-review.js";
import { collectCandidateSubjectTarget } from "../helpers/candidate-subject.js";
import { AttestResultSchema } from "../../src/lib/work-unit/verbs/attest.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { resolveChangeRequest } from "../../src/scripts/review-gate/change-request.js";
import { createGhChangeRequestResolutionPort } from "../../src/scripts/review-gate/hosts/github/change-request.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { FrontlineReviewWorkError } from "../../src/lib/store/kinds/review/stored-frontline.js";
import { assertAttestableBoundary } from "../../src/lib/store/attest-publication.js";
import { prepareSubmissionBoundaryPut, readSubmissionBoundaryVersioned } from
  "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { parseIntegrationBoundaryLocus, createRunConvergenceVerificationAction } from
  "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { IntegrationBoundaryLocusV2Schema } from "../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { timeLimit } from "../helpers/time-limit.js";
import { frontlinePolicyBoundaryV1, frontlineResolverBoundaryV1, frontlineResolverBoundaryV2, frontlineRespondBoundaryV1,
  frontlineRespondBoundaryV2 } from
  "../fixtures/stored-frontline/boundaries-and-replay.js";

afterEach(() => { vi.restoreAllMocks(); process.exitCode = 0; });

async function fixture(options: { complete?: boolean; tracking?: "none" | "specs"; generation?: "branch" | "bound" } = {}) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    `branch.base: main\narchive.cadence: manual\nstorage.track_design_docs: ${options.tracking ?? "specs"}\n`);
  await exec("git", ["config", "arc.identity", "test-user"], { cwd });
  await exec("git", ["add", "."], { cwd });
  await exec("git", ["commit", "-m", "Configure fixture"], { cwd });
  await exec("git", ["switch", "-c", "topic/opaque"], { cwd });
  await writeFile(join(cwd, "example.ts"), "export const example = true;\n");
  await exec("git", ["add", "example.ts"], { cwd });
  await exec("git", ["commit", "-m", "Implement example"], { cwd });
  const projectId = "123e4567-e89b-42d3-a456-426614174099";
  await h.reference.seedProject(projectId);
  const primary = await h.reference.seedMeta("example", { branch: null, state: options.generation === undefined ? "Active" : "Shipped",
    taskList: "tasks-example.md", currentWorkflow: options.generation === undefined ? "process-task-loop" : null },
  options.generation === undefined ? { kind: "active" } : { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, {
    branches: options.generation === "bound" ? [] : [{ repository: projectId, ref: "topic/opaque", linkedAs: "adopted", excluded: [] }],
  });
  await h.reference.seed(recordReferences["work-item/task-list"](primary.reference.owner),
    `# Task List: example\n\n## **Phase 1:** Build\n\n### \`[${options.complete === false ? " " : "x"}]\` **1.1 Build**\n`);
  await h.reference.seed(recordReferences["work-item/spec"](primary.reference.owner), "# Stored specification\n");
  const io = createUserIOContext(); io.exec = exec;
  const chunks: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation(chunk => { chunks.push(String(chunk)); return true; });
  return { ...h, cwd, exec, primary, attest: async (json = true) => {
    chunks.length = 0;
    await attestCandidateWithReviewBoundary({ cwd, identity: "test-user", io, store: h.reference.store,
      ...(options.generation === "bound" ? { workItem: primary.reference.owner } : {}) },
      AttestCommandInputSchema.parse({ name: "example", json, newRoot: options.generation !== undefined }));
    return json ? JSON.parse(chunks.join("")) as unknown : chunks.join("");
  } };
}

type SavedFrontlineBoundary = typeof frontlineResolverBoundaryV1 | typeof frontlineResolverBoundaryV2
  | typeof frontlineRespondBoundaryV1 | typeof frontlineRespondBoundaryV2;
type SavedActionLocation = "direct action" | "post-attest continuation" | "convergence action";

async function attestWithSavedAction(saved: SavedFrontlineBoundary, location: SavedActionLocation, superseded = false) {
  const h = await fixture(), store = h.reference.store, { owner } = h.primary.reference;
  const first = AttestResultSchema.parse(await h.attest());
  if (first.status !== "attested") throw new Error("Expected an attested Candidate");
  const stored = await readSubmissionBoundaryVersioned(h.cwd, "example", { store, owner });
  const { schemaVersion, nextAction } = saved.expected;
  const postAttestContinuation = {
    reviewedHead: (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.cwd })).stdout.trim(), nextAction,
    ...(schemaVersion === 1 ? { projectionDisposition: "keep-staged-until-publication" as const } : {}),
  };
  const boundary = {
    ...saved.expected,
    ...(superseded ? {} : { candidateId: first.locus.candidateId, candidateSubjectDigest: first.locus.candidateSubjectDigest }),
    ...(location === "post-attest continuation" ? { locus: "candidate-review-pending", nextAction: {
      kind: "continue-pre-publication-review", command: "arc review pre-publication example", interactionText: "Resume review.",
    }, postAttestContinuation } : {}),
    ...(location === "convergence action" ? { locus: "candidate-convergence-verification-pending",
      nextAction: createRunConvergenceVerificationAction("example", "full", postAttestContinuation, schemaVersion) } : {}),
  };
  const parsed = schemaVersion === 1 ? parseIntegrationBoundaryLocus(boundary) : IntegrationBoundaryLocusV2Schema.parse(boundary);
  if (schemaVersion === 1) {
    // A retained version-one boundary predates the store's current write rules.
    const record = store.state.records.get(recordKey(recordReferences["review/integration-boundary"](owner)));
    if (record === undefined) throw new Error("Missing boundary record");
    record.content = canonicalize(parsed);
  } else {
    lifecycleSuccess(await store.write({ ...prepareSubmissionBoundaryPut(parsed, stored.version, owner),
      provenance: { verb: "seed-boundary", lifecycleAction: "edit" } }));
  }
  const path = resolveWorkUnitSpecExportPath("example");
  await h.exec("git", ["restore", "--staged", "--", path], { cwd: h.cwd });
  await writeFile(join(h.cwd, path), "# Local review copy\n");
  return { ...h, store, path, readBoundary: () => readSubmissionBoundaryVersioned(h.cwd, "example", { store, owner }) };
}

const savedFrontlineBoundaries = [
  ["resolver v1", frontlineResolverBoundaryV1], ["resolver v2", frontlineResolverBoundaryV2],
  ["response v1", frontlineRespondBoundaryV1], ["response v2", frontlineRespondBoundaryV2],
] as const;
const savedActionLocations = ["direct action", "post-attest continuation", "convergence action"] as const;

it.each(savedActionLocations.flatMap(location => savedFrontlineBoundaries.map(([name, saved]) =>
  [location, name, saved] as const)))("refuses a carried %s with a saved frontline %s before writing or staging",
  async (location, _name, saved) => {
    const h = await attestWithSavedAction(saved, location);
    const before = await h.store.version();
    const result = await h.attest();
    const error = new FrontlineReviewWorkError("unit");
    expect.soft(result).toMatchObject({ status: "rejected", reason: error.message,
      remedy: { invariant: error.message, text: error.remedy.text } });
    expect.soft(process.exitCode).toBe(1);
    expect.soft(await h.store.version()).toEqual(before);
    expect.soft(await readFile(join(h.cwd, h.path), "utf8")).toBe("# Local review copy\n");
    expect((await h.exec("git", ["diff", "--cached", "--name-only"], { cwd: h.cwd })).stdout).toBe("");
  }, timeLimit("interim30s"));

// A version-one boundary whose saved policy still owes the frontline lane an approval; its action is the plain resume.
const owingFrontlinePolicyV1 = { expected: { ...frontlinePolicyBoundaryV1.expected, policy: {
  schemaVersion: 1, mode: "review-resolve", diagnostics: [], state: "approval-required", nextAction: "obtain-ceiling-override",
  payload: { lane: "frontline", scope: "whole-target", consumedPass: false, attemptedSources: [], consequence: {
    target: { repository: "owner/repo", pullRequest: null, headSha: "c".repeat(40) }, lane: "frontline",
    exhaustedPassCount: 1, nextPass: 2 } } } } } as unknown as SavedFrontlineBoundary;

it("refuses a carried version-one policy that still owes the frontline lane before writing or staging", async () => {
  const h = await attestWithSavedAction(owingFrontlinePolicyV1, "direct action");
  const before = await h.store.version();
  const error = new FrontlineReviewWorkError("unit");
  expect.soft(await h.attest()).toMatchObject({ status: "rejected", reason: error.message,
    remedy: { invariant: error.message, text: error.remedy.text } });
  expect.soft(await h.store.version()).toEqual(before);
  expect.soft(await readFile(join(h.cwd, h.path), "utf8")).toBe("# Local review copy\n");
  expect((await h.exec("git", ["diff", "--cached", "--name-only"], { cwd: h.cwd })).stdout).toBe("");
}, timeLimit("interim30s"));

it("passes a carried version-one policy whose frontline lane was skipped", () => {
  const skipped = parseIntegrationBoundaryLocus(frontlinePolicyBoundaryV1.expected);
  expect(() => assertAttestableBoundary(skipped)).not.toThrow();
});

it.each(savedFrontlineBoundaries)("attests when the saved frontline %s belongs to a superseded boundary", async (_name, saved) => {
  const h = await attestWithSavedAction(saved, "direct action", true);
  expect(await h.attest()).toMatchObject({ status: "unchanged", designExport: { path: h.path, overwritten: true } });
  expect((await h.readBoundary()).boundary).toMatchObject({ locus: "candidate-review-pending", nextAction: { kind: "run-self-review" } });
}, timeLimit("interim30s"));

it.each([true, false])("reports replacement of a differing review copy on initial and unchanged attestation, json=%s", async json => {
  const h = await fixture(), path = ".arc/specs/example/spec-example.md";
  await mkdir(join(h.cwd, ".arc/specs/example"), { recursive: true });
  for (const status of ["attested", "unchanged"]) {
    await writeFile(join(h.cwd, path), "# Hand-edited review copy\n");
    const result = await h.attest(json);
    if (json) expect(AttestResultSchema.parse(result)).toMatchObject({ status, designExport: { path, overwritten: true } });
    else expect(result).toContain(`Replaced design review copy: ${path}`);
    expect(await readFile(join(h.cwd, path), "utf8")).toBe("# Stored specification\n");
    expect((await h.exec("git", ["show", `:${path}`], { cwd: h.cwd })).stdout).toBe("# Stored specification");
  }
  const matching = await h.attest(json);
  if (json) expect(AttestResultSchema.parse(matching)).not.toHaveProperty("designExport");
  else expect(matching).not.toContain("Replaced design review copy:");
}, timeLimit("interim30s"));

it.each([true, false])("reports an exported replacement when the Candidate batch refuses, json=%s", async json => {
  const h = await fixture(), path = ".arc/specs/example/spec-example.md", store = h.reference.store;
  await mkdir(join(h.cwd, ".arc/specs/example"), { recursive: true });
  await writeFile(join(h.cwd, path), "# Hand-edited review copy\n");
  const batch = store.batch.bind(store);
  let held = true;
  store.batch = async input => held && input.writes.some(write => write.reference.kind === "review/candidate")
    ? { status: "refused", refusal: { code: "lock-held", class: "recoverable", lock: "candidate-batch",
      condition: "Candidate batch is held.", remedy: { text: "Release the lock and retry attestation." } } }
    : batch(input);
  const rejected = await h.attest(json), notice = `Replaced design review copy: ${path}`;
  if (json) expect(rejected).toMatchObject({ status: "rejected", reason: expect.stringContaining(notice),
    refusal: { condition: "Candidate batch is held." } });
  else expect(rejected).toContain(notice);
  expect(await readFile(join(h.cwd, path), "utf8")).toBe("# Stored specification\n");
  expect((await h.exec("git", ["show", `:${path}`], { cwd: h.cwd })).stdout).toBe("# Stored specification");
  expect(await store.read({ reference: recordReferences["review/candidate"](h.primary.reference.owner) }))
    .toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  held = false;
  process.exitCode = 0;
  const retry = await h.attest(json);
  if (json) expect(retry).toMatchObject({ status: "attested" });
  else expect(retry).not.toContain(notice);
  expect(retry).not.toHaveProperty("designExport");
  expect((await h.exec("git", ["diff", "--cached", "--name-status", "HEAD", "--", path], { cwd: h.cwd })).stdout)
    .toBe(`A\t${path}`);
  expect(await store.read({ reference: recordReferences["review/candidate"](h.primary.reference.owner) })).toMatchObject({ status: "ok" });
}, timeLimit("interim30s"));

it.each(["branch", "bound"] as const)("attests the exact completed %s generation while a live work unit reuses its slug", async generation => {
  const h = await fixture({ generation, tracking: "none" });
  const live = await h.reference.seedMeta("example", { branch: null, taskList: "tasks-example.md" }, { kind: "active" });
  const tasks = await h.reference.seed(recordReferences["work-item/task-list"](live.reference.owner),
    "# Task List: example\n\n## **Phase 1:** New work\n\n### `[ ]` **1.1 New work**\n");
  expect(await h.attest()).toMatchObject({ status: "attested" });
  const store = h.reference.store;
  expect(lifecycleSuccess(await store.read({ reference: live.reference }))).toEqual(live);
  expect(lifecycleSuccess(await store.read({ reference: tasks.reference }))).toEqual(tasks);
  for (const kind of ["review/candidate", "review/integration-boundary"] as const) {
    expect(await store.read({ reference: recordReferences[kind](live.reference.owner) })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await store.read({ reference: recordReferences[kind](h.primary.reference.owner) })).toMatchObject({ status: "ok" });
  }
}, timeLimit("interim30s"));

it("refuses a task reopened after admission without partial attestation, then attests after closure", async () => {
  const h = await fixture({ tracking: "none" }), store = h.reference.store;
  expect(await h.attest()).toMatchObject({ status: "attested" });
  const references = [h.primary.reference, recordReferences["review/candidate"](h.primary.reference.owner),
    recordReferences["review/integration-boundary"](h.primary.reference.owner)];
  const baseline = await Promise.all(references.map(async reference => lifecycleSuccess(await store.read({ reference }))));
  const reference = recordReferences["work-item/task-list"](h.primary.reference.owner);
  const task = lifecycleSuccess(await store.read({ reference })), batch = store.batch.bind(store);
  let intervene = true;
  store.batch = async input => {
    if (intervene && input.writes.some(write => write.reference.kind === "review/candidate")) {
      intervene = false;
      lifecycleSuccess(await batch({ writes: [recordPut(task, { content: task.content.replace("[x]", "[ ]") })],
        provenance: { verb: "reopen-task", lifecycleAction: "edit" } }));
    }
    return batch(input);
  };
  expect(await h.attest()).toMatchObject({ status: "rejected", reason: expect.stringMatching(/version|observation/iu) });
  expect(await Promise.all(references.map(async reference => lifecycleSuccess(await store.read({ reference }))))).toEqual(baseline);
  const reopened = lifecycleSuccess(await store.read({ reference }));
  lifecycleSuccess(await store.write({ ...recordPut(reopened, { content: task.content }), provenance: { verb: "close-task", lifecycleAction: "edit" } }));
  process.exitCode = 0;
  expect(await h.attest()).toMatchObject({ status: "unchanged" });
}, timeLimit("interim30s"));

it("stages the stored spec before the Candidate write and preserves its subject digest", async () => {
  const h = await fixture(), path = ".arc/specs/example/spec-example.md";
  const before = await collectCandidateSubjectTarget({ cwd: h.cwd, name: "example", baseBranch: "main", exec: h.exec });
  let atWrite: string | undefined;
  const batch = h.reference.store.batch.bind(h.reference.store);
  h.reference.store.batch = async input => {
    atWrite = (await h.exec("git", ["show", `:${path}`], { cwd: h.cwd })).stdout;
    return batch(input);
  };
  const result = AttestResultSchema.parse(await h.attest());
  expect(result).toMatchObject({ status: "attested", metaPath: ".arc/active/meta-example.md" });
  expect(result).not.toHaveProperty("recordPath");
  expect(atWrite).toBe("# Stored specification");
  expect(await readFile(join(h.cwd, path), "utf8")).toBe("# Stored specification\n");
  expect((await collectCandidateSubjectTarget({ cwd: h.cwd, name: "example", baseBranch: "main", exec: h.exec }))
    .subject.subjectDigest).toBe(before.subject.subjectDigest);
}, timeLimit("interim30s"));

it.each(["refused", "disabled"] as const)("exports no copy when attestation is %s", async mode => {
  const h = await fixture(mode === "refused" ? { complete: false } : { tracking: "none" });
  const result = await h.attest();
  expect(result).toMatchObject({ status: mode === "refused" ? "rejected" : "attested" });
  await expect(readFile(join(h.cwd, ".arc/specs/example/spec-example.md"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  expect((await h.exec("git", ["diff", "--cached", "--name-only"], { cwd: h.cwd })).stdout).toBe("");
}, timeLimit("interim30s"));

it("stages an already matching untracked copy at attestation", async () => {
  const h = await fixture(), path = ".arc/specs/example/spec-example.md";
  await mkdir(join(h.cwd, ".arc/specs/example"), { recursive: true });
  await writeFile(join(h.cwd, path), "# Stored specification\n");
  expect(await h.attest()).toMatchObject({ status: "attested" });
  expect((await h.exec("git", ["show", `:${path}`], { cwd: h.cwd })).stdout).toBe("# Stored specification");
}, timeLimit("interim30s"));

it("cleans up a staged review re-export and resumes after the host observes the cleanup push", async () => {
  const h = await fixture({ generation: "branch" }), path = ".arc/specs/example/spec-example.md";
  const git = async (...args: string[]) => (await h.exec("git", args, { cwd: h.cwd })).stdout.trim();
  const headRef = "topic/opaque";
  expect(await h.attest()).toMatchObject({ status: "attested", designExport: { path } });
  await git("commit", "-m", "Export the review copy");
  await git("push", "origin", headRef);
  const exportHead = await git("rev-parse", "HEAD");
  await git("rm", "--", path);
  await git("commit", "-m", "Remove the review copy");
  const cleanupHead = await git("rev-parse", "HEAD");
  let hostHead = exportHead;
  const port = { ...createGhChangeRequestResolutionPort(h.exec, h.cwd), resolveRepository: async () => "owner/repo",
    listByHead: async () => [{ number: 42, url: "https://github.com/owner/repo/pull/42", state: "OPEN" as const,
      baseRefName: "main", headRefName: headRef, headRefOid: hostHead }] };
  const resolve = (headSha: string) => resolveChangeRequest({ headRef, headSha, baseRef: "main" }, port);
  expect(await resolve(exportHead)).toMatchObject({ state: "open", candidate: { headRefOid: exportHead } });
  expect(await git("ls-tree", "--name-only", exportHead, "--", path)).toBe(path);
  expect(await git("ls-tree", "--name-only", cleanupHead, "--", path)).toBe("");

  expect(await h.attest()).toMatchObject({ status: "unchanged", designExport: { path, overwritten: false } });
  expect(await git("diff", "--cached", "--diff-filter=A", "--name-only")).toBe(path);
  const workflow = await readFile(new URL("../../arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md", import.meta.url), "utf8");
  const step = workflow.split("### 10)")[1]?.split("### 11)")[0];
  const restore = step?.match(/`git (restore[^`]+)`/u)?.[1]?.replaceAll("{name}", "example");
  if (restore === undefined) throw new Error("Review-copy cleanup command is missing");
  await git(...restore.split(/\s+/u));
  expect(await git("diff", "--cached", "--name-only", "--", path)).toBe("");
  await git("push", "origin", headRef);

  expect(await resolve(exportHead)).toMatchObject({ state: "blocked", reason: "head-mismatch" });
  const pending = await resolve(cleanupHead);
  expect(pending).toMatchObject({ state: "ambiguous", headAhead: true, headPublished: true });
  if (pending.state !== "ambiguous" || pending.remedy === undefined) throw new Error("Host catch-up remedy is missing");
  hostHead = cleanupHead;
  const landed = await resolve(pending.remedy.argv.at(-1) ?? "");
  expect(landed).toMatchObject({ state: "open", candidate: { headRefOid: cleanupHead } });
  if (landed.state !== "open") throw new Error("The cleanup push has not resolved as open");
  expect(await git("ls-tree", "--name-only", landed.candidate.headRefOid, "--", path)).toBe("");
}, timeLimit("interim30s"));

it.each(["review/integration-boundary", "review/candidate", "work-item/spec", "work-item/task-list"] as const)(
  "refuses through attestation's typed refusal when the %s read refuses, and attests once repaired", async kind => {
    const h = await fixture();
    // A ref read whose record objects are missing refuses in this shape, naming the record and no command.
    const refusal = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [],
      condition: "The stored record's objects are missing.", remedy: { text: "Restore or fetch the missing record objects, then retry the read." } };
    const read = h.reference.store.read.bind(h.reference.store);
    let held = true;
    h.reference.store.read = async input => held && input.reference.kind === kind
      ? { status: "refused", refusal: { ...refusal, reference: input.reference } } : read(input);
    expect(await h.attest()).toMatchObject({ status: "rejected", reason: refusal.condition,
      remedy: { invariant: refusal.condition, text: expect.stringContaining(refusal.remedy.text) },
      refusal: { ...refusal, reference: recordReferences[kind](h.primary.reference.owner) } });
    expect(process.exitCode).toBe(1);
    held = false;
    process.exitCode = 0;
    expect(await h.attest()).toMatchObject({ status: "attested" });
  }, timeLimit("interim30s"));

it.each([undefined, "bound"] as const)("retains a task conflict's complete native refusal during repeated attestation, generation=%s", async generation => {
  const h = await fixture({ generation, tracking: "none" });
  expect(await h.attest()).toMatchObject({ status: "attested" });
  const store = h.reference.store, reference = recordReferences["work-item/task-list"](h.primary.reference.owner);
  const conflict = recordReferences["work-item/conflict-record"](h.primary.reference.owner, "task-conflict");
  const version = lifecycleSuccess(await store.version()), read = store.read.bind(store);
  let held = true;
  store.read = async input => {
    const result = await read(input);
    return held && input.reference.kind === "work-item/task-list" && result.status === "ok"
      ? { status: "ok", result: { ...result.result, conflicts: [conflict] } } : result;
  };
  expect(await h.attest()).toMatchObject({ status: "rejected", refusal: { code: "record-malformed", class: "recoverable",
    reference, rule: "attest.task-list-conflict", condition: expect.stringContaining(JSON.stringify(conflict)),
    remedy: { text: "Resolve the named conflict records, then retry." } } });
  expect(lifecycleSuccess(await store.version())).toBe(version);
  held = false; process.exitCode = 0;
  expect(await h.attest()).toMatchObject({ status: "unchanged" });
}, timeLimit("interim30s"));
