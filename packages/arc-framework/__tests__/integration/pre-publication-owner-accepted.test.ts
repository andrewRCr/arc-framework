/** An Owner's standard lane stop settles an attested Candidate and writes its review records. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { projectCandidateReviewBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import { runHandlerAt } from "../helpers/handler.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupMultiClone } from "../helpers/multi-clone.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedCriteriaWalk } from "../helpers/store/review-launch.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { seedWorkUnit, seededWorkUnitSubject } from "../helpers/store/seed-work-unit.js";
import { createProductionSchemaRegistry } from "../../src/production-schema-registry.js";
import { timeLimit } from "../helpers/time-limit.js";

vi.mock("../../src/lib/io-context.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/io-context.js")>();
  return { ...original, createGitExec: (...input: Parameters<typeof original.createGitExec>) => {
    const exec = original.createGitExec(...input);
    const withHost: typeof exec = (command, args, options) => command === "gh" && args[0] === "pr" && args[1] === "list"
      ? Promise.resolve({ stdout: "[]", stderr: "" }) : exec(command, args, options);
    return withHost;
  } };
});

const workUnit = SlugSchema.parse("example");
const identity = SlugSchema.parse("test-user");
const projectId = "123e4567-e89b-42d3-a456-426614174099";

async function stopFixture() {
  const { cloneB: cwd, origin, cleanup } = await setupMultiClone();
  onTestFinished(cleanup);
  const exec = makeGitExec(cwd);
  const git = (...args: string[]) => exec("git", args, { cwd });
  const hostUrl = "https://github.com/owner/repository.git";
  await git("config", `url.${origin}.insteadOf`, hostUrl);
  await git("remote", "set-url", "origin", hostUrl);
  await git("config", "arc.identity", identity);
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  const branch = "feat/example";
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "implementation.ts"), "export const value = true;\n");
  await git("add", "implementation.ts");
  await git("commit", "-m", "Implement example");

  await seedStore(cwd, identity, [projectIdentityRecord(projectId)]);
  const { meta } = await seedWorkUnit(cwd, workUnit, {
    identity, branch, bind: cwd, meta: { owner: identity, workClass: "Light", taskList: "tasks-example.md",
      design: ["spec-example.md"] },
    records: [{ kind: "work-item/spec", content: "# Example specification\n" }],
    taskList: "# Task List: Example\n\n## Success Criteria\n\n## **Phase 1:** Verification\n\n### `[x]` **1.1 Verify example**\n",
  });
  const owner = meta.reference.owner;
  const capture = await beginReviewRecordCapture(cwd, "owner-accepted-stop", `refs/arc/work/${seededWorkUnitSubject(meta).uid}`);
  const collected = await collectGitCandidateSubject({ cwd, name: workUnit, baseBranch: "main", exec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const { revision, subject } = collected.target;
  const attestation = createCandidateAttestation({ workUnit, subject, baseRevision: revision, attestedBy: identity,
    attestedAt: "2026-10-19T13:00:00Z", verificationEvidenceRef: "test://verified" });
  await seedStore(cwd, identity, [
    { reference: recordReferences["review/candidate"](owner), content: JSON.stringify({
      schemaVersion: 1, semanticsVersion: "candidate-attestation/v1", subject, attestation, transitions: [], lineageAttestations: [],
    }) },
    { reference: recordReferences["review/integration-boundary"](owner), content: JSON.stringify(projectCandidateReviewBoundary({
      workUnit, candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest,
    }, 2)) },
  ]);
  await capture.markSeeded();
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: cwd, backingRepository: async () => null }));
  return { cwd, owner, store, capture, attestation, exec };
}

it.each([undefined, "whole-target"] as const)("records a standard Owner-accepted stop with scope %s", async scopeMode => {
  const { cwd, owner, store, capture, exec } = await stopFixture();
  const stop = await acceptReviewStop(cwd, { exec, store, workItem: owner });
  const lanes = { standard: { scopeMode } };
  const stdin = vi.spyOn(process.stdin, Symbol.asyncIterator).mockImplementation(async function* () {
    yield Buffer.from(JSON.stringify(lanes));
    return undefined;
  });
  const invoke = (argv: string[]) => runHandlerAt(cwd, () => dispatchRegisteredCli(["--no-input", ...argv]));
  const result = await invoke(["review", "pre-publication", workUnit, "--lanes", "-", "--json"]).finally(() => stdin.mockRestore());
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const decisions = await createReviewDecisionPort(store, owner).list();
  if (decisions.status !== "complete") throw new Error(decisions.reason);
  expect(decisions.records.map(({ value }) => value)).toMatchObject([{ lane: "standard", choice: { kind: "accepted-stop" },
    decidedBy: identity, subject: { lineage: { kind: "head-bound", vehicleKind: "singleton" } } }]);
  const terminus = reviewDecisionKey(stop.decision);
  const pending = JSON.parse(result.stdout) as { continuation: { argv: string[] } };
  expect(pending).toMatchObject({ locus: "review-pending", state: "closure-open", nextAction: "finish-review",
    closure: { acceptedStop: { kind: "holds", decisionKey: terminus } } });
  const schema = createProductionSchemaRegistry().get("review-pre-publication-envelope");
  expect(schema?.parse(pending)).toEqual(pending);
  await seedCriteriaWalk(cwd, owner);
  const resumed = await invoke(withResultJson(pending.continuation.argv.slice(1)));
  expect(resumed.exitCode, resumed.stdout + resumed.stderr).toBe(0);
  const ready: unknown = JSON.parse(resumed.stdout);
  expect(ready).toMatchObject({ schemaVersion: 3, locus: "publication-ready" });
  expect(schema?.parse(ready)).toEqual(ready);
  expect((await readStoredSubmissionBoundaryVersioned(cwd, workUnit, { store, owner })).boundary)
    .toMatchObject({ schemaVersion: 3, locus: "publication-ready" });
  await capture.finish();
}, timeLimit("derived43790ms"));
