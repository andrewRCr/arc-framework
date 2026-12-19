/** exercise the singleton's fresh review and landing after a Candidate-era interruption */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { encodePrePublicationReplayV2 } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { createCandidateAttestation, createCandidateSubjectSnapshot, serializeCandidateManagedRecord } from
  "../../src/lib/work-unit/candidate-attestation.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { localPrepareRequest } from "../helpers/review-protocol.js";
import { attestRead, installReviewScenarioHost, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { readStoreRecord, seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";

const identity = SlugSchema.parse("test-user");
const slug = "example";
const branch = "feat/example";
const repository = "owner/repo";
const next = ["review", "pre-publication", slug];
const routing = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };

async function checkout() {
  const cwd = await createTempRepo("arc-singleton-redo-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${repository}.git`;
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"),
    "branch.base: main\narchive.cadence: manual\nstorage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\n");
  await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await writeFile(join(cwd, ".gitignore"), ".arc/user/\n.arc/system/.internal/\n");
  await runGit("add", ".");
  await runGit("commit", "-m", "Configure review and checks");
  await runGit("init", "--bare", "--initial-branch=main", origin);
  await runGit("remote", "add", "origin", url);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("push", "origin", "main");
  await runGit("switch", "-c", branch);
  await seedProjectIdentity(cwd, identity);
  const { meta } = await seedWorkUnit(cwd, slug, {
    identity, branch, bind: cwd,
    content: `${makeMetaFixture(slug, { state: "Active", owner: identity, branch, workClass: "Light", priority: "P2",
      taskList: "tasks-example.md", lastCompleted: "verification", nextAction: "verification complete", design: ["spec-example.md"] })}\n## Completion Notes\n\nAdded the example.\n`,
    taskList: verificationTaskList("x") + "\n## Success Criteria\n\n- [x] The example exists.\n",
    records: [{ kind: "work-item/spec", content: "# Example\n" }],
  });
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "src", "example.ts"), "export const example = true;\n");
  await runGit("add", "src/example.ts");
  await runGit("commit", "-m", "Implement example");
  const host = await installReviewScenarioHost({ directory: join(cwd, ".git", "scenario-host"),
    origin, branch, repository, pull: 42 });
  const cli = (args: string[]) => runArc(args, cwd, { env: host.env });
  const review = (args: string[], request: unknown) => runArcWithStdin(["review", ...args, "-"], cwd,
    JSON.stringify(request), { env: host.env });
  const changeSet = join(cwd, ".git", "change-set.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routing }));
  return { cwd, runGit, owner: meta.reference.owner, host, cli, review, changeSet };
}

async function seedOlderReview(cwd: string, owner: OwnerIdentity) {
  const exec = makeGitExec(cwd);
  const { family, projectId } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review records");
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId: await projectId() });
  const subject = createCandidateSubjectSnapshot([]);
  const attestation = createCandidateAttestation({ workUnit: slug, subject, baseRevision: target.headSha,
    attestedBy: identity, attestedAt: "2026-10-01T12:00:00Z", verificationEvidenceRef: "test://verified" });
  const candidateRef = recordReferences["review/candidate"](owner);
  const candidate = serializeCandidateManagedRecord({ schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    subject, attestation, transitions: [], lineageAttestations: [] });
  const { candidateId } = attestation;
  const candidateSubjectDigest = subject.subjectDigest;
  const token = encodePrePublicationReplayV2({ candidateId, candidateSubjectDigest, selfReview: "settled" });
  const action = { kind: "continue-pre-publication-review",
    command: `arc ${next.join(" ")} --resume ${token}`, interactionText: "Resume the saved review." };
  await seedStore(cwd, identity, [{ reference: candidateRef, content: candidate },
    { reference: recordReferences["review/integration-boundary"](owner), content: JSON.stringify({
      schemaVersion: 2, mode: "pre-publication-review", workUnit: slug, candidateId, candidateSubjectDigest,
      reservation: null, locus: "candidate-review-pending", nextAction: action,
      postAttestContinuation: { reviewedHead: target.headSha, nextAction: action },
    }) }]);
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target, lineage: { kind: "candidate", candidateId },
    vehicle: { kind: "work-unit", identity: slug } }));
  await family.ports.outcomes.create(prior);
  return { token, target, candidateRef, candidate: await readStoreRecord(cwd, identity, candidateRef),
    prior: () => family.ports.outcomes.read(prior.attemptId) };
}

it("redoes an interrupted singleton review and lands while its older records remain readable", async () => {
  const f = await checkout();
  const old = await seedOlderReview(f.cwd, f.owner);
  const oldOutcome = await old.prior();
  expect(oldOutcome).not.toBeNull();
  const publish = () => f.cli(["publish", slug, "--action", "open the pull request", "--json"]);
  const refused = readResult(await publish(), 1);
  expect(refused).toMatchObject({ status: "rejected", remedy: { argv: ["arc", ...next] } });

  const redo = readResult(await f.cli([...next, "--resume", old.token]), 0);
  expect(redo).toMatchObject({ schemaVersion: 3, locus: "review-pending",
    nextAction: { kind: "continue-review", interactionText: expect.stringContaining("author self-review") } });
  expect(redo).not.toHaveProperty("candidateId");
  expect(readResult(await f.cli(redo.nextAction.command.split(" ").slice(1)), 0)).toMatchObject({ schemaVersion: 3 });
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", headSha: old.target.headSha, diffBaseSha: old.target.diffBaseSha } }), 0);
  const prepared = await prepareRead(f.review, { ...localPrepareRequest(), routingFacts: routing,
    launch: { schemaVersion: 1, sizing, purpose: "follow-up", criteriaReaderUnavailable: true,
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] },
  }, "complete");
  await attestRead(f.review, prepared, "fresh-singleton");
  expect(readResult(await f.cli([...next, "--self-review", "settled", "--change-set", f.changeSet]), 0))
    .toMatchObject({ schemaVersion: 3, locus: "publication-ready" });
  expect(readResult(await publish(), 0)).toMatchObject({ status: "published" });
  await f.runGit("push", "-u", "origin", branch);
  await f.host.open();
  const checkpoint = readResult(await f.cli(["integrate", "checkpoint", slug]), 0);
  expect(checkpoint, JSON.stringify(checkpoint)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  expect(readResult(await f.cli(["integrate", "merge", slug, "--checkpoint", checkpoint.payload.checkpointHandle]), 0))
    .toMatchObject({ state: "merged" });
  expect(await readStoreRecord(f.cwd, identity, old.candidateRef)).toEqual(old.candidate);
  expect(await old.prior()).toEqual(oldOutcome);
}, 120_000);
