/** exercise the singleton's fresh review and landing after a Candidate-era interruption */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { encodePrePublicationReplayV2 } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { attestRead, installReviewScenarioHost, olderCandidate, prepareRead, readResult, watchCandidate } from "../helpers/review-closure-e2e.js";
import { readStoreRecord, seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const identity = SlugSchema.parse("test-user");
const slug = "example";
const branch = "feat/example";
const repository = "owner/repo";
const next = ["review", "pre-publication", slug];
const routing = { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" };

async function checkout(ceiling: number) {
  const cwd = await createTempRepo("arc-singleton-redo-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${repository}.git`;
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"),
    `branch.base: main\narchive.cadence: manual\nstorage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: ${ceiling}\n`);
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
  const changeSet = join(cwd, ".git", "change-set.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routing }));
  return { cwd, runGit, owner: meta.reference.owner, host, changeSet };
}

async function seedOlderReview(cwd: string, owner: OwnerIdentity) {
  const exec = makeGitExec(cwd);
  const { family, projectId, store } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review records");
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId: await projectId() });
  const { reference: candidateRef, content: candidate, candidateId, candidateSubjectDigest } = olderCandidate(owner, identity, target.headSha);
  const token = encodePrePublicationReplayV2({ candidateId, candidateSubjectDigest, selfReview: "settled" });
  const action = { kind: "continue-pre-publication-review",
    command: `arc ${next.join(" ")} --resume ${token}`, interactionText: "Resume the saved review." };
  const boundaryRef = recordReferences["review/integration-boundary"](owner);
  await seedStore(cwd, identity, [{ reference: candidateRef, content: candidate }, { reference: boundaryRef, content: JSON.stringify({
    schemaVersion: 2, mode: "pre-publication-review", workUnit: slug, candidateId, candidateSubjectDigest,
    reservation: null, locus: "candidate-review-pending", nextAction: action,
    postAttestContinuation: { reviewedHead: target.headSha, nextAction: action },
  }) }]);
  const savedState = await store.version();
  if (savedState.status !== "ok") throw new Error(JSON.stringify(savedState));
  const savedBoundary = () => store.read({ reference: boundaryRef, asOf: savedState.result });
  const boundary = await savedBoundary();
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target, lineage: { kind: "candidate", candidateId },
    vehicle: { kind: "work-unit", identity: slug } }));
  await family.ports.outcomes.create(prior);
  return { token, target, candidateRef, candidate: await readStoreRecord(cwd, identity, candidateRef), boundary, savedBoundary,
    prior: () => family.ports.outcomes.read(prior.attemptId) };
}

it.each([false, true])("lands a singleton from real local review (retained Candidate history: %s)", async retained => {
  const f = await checkout(retained ? 5 : 1);
  const old = retained ? await seedOlderReview(f.cwd, f.owner) : undefined;
  const candidateRef = recordReferences["review/candidate"](f.owner);
  const { store } = createReviewCompositionContext({ cwd: f.cwd, exec: makeGitExec(f.cwd), workItem: f.owner });
  const before = await store.read({ reference: candidateRef });
  expect(before).toMatchObject(retained ? { status: "ok" } : { status: "refused", refusal: { code: "not-found" } });
  const oldOutcome = await old?.prior();
  if (old) expect(oldOutcome).not.toBeNull();
  const guard = await watchCandidate(join(f.cwd, ".git"));
  const env = { ...f.host.env, ...guard.env };
  const cli = async (args: string[]) => guard.check(args, await runArc(args, f.cwd, { env }));
  const review = async (args: string[], request: unknown) => {
    const argv = ["review", ...withResultJson(args), "-"];
    return guard.check(argv, await runArcWithStdin(argv, f.cwd, JSON.stringify(request), { env }));
  };
  const publish = () => cli(["publish", slug, "--action", "open the pull request", "--json"]);
  if (old) {
    expect((await cli(["status", "--json"])).exitCode).toBe(0);
    expect(readResult(await cli(["review", "status", "--work-unit", slug, "--json"]), 1))
      .toMatchObject({ remedy: { argv: ["arc", ...next] } });
    const refused = readResult(await publish(), 1);
    expect(refused).toMatchObject({ status: "rejected", remedy: { argv: ["arc", ...next] } });
    const redo = readResult(await cli([...next, "--resume", old.token, "--json"]), 0);
    expect(redo).toMatchObject({ schemaVersion: 3, locus: "review-pending", state: "closure-open", nextAction: "finish-review",
      continuation: { invariant: expect.stringContaining("author self-review") } });
    expect(redo).not.toHaveProperty("candidateId");
    expect(readResult(await cli(withResultJson(redo.continuation.argv.slice(1))), 0)).toMatchObject({ schemaVersion: 3 });
  }
  const sizing = readResult(await review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", headSha: await f.runGit("rev-parse", "HEAD"),
      diffBaseSha: await f.runGit("rev-parse", "refs/remotes/origin/main") } }), 0);
  const prepared = await prepareRead(review, { ...localPrepareRequest(), routingFacts: routing,
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true,
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/example.ts", deviation: null }] },
  }, "complete");
  await attestRead(review, prepared, "fresh-singleton");
  const launches = await listReviewLaunches(store, f.owner);
  expect(launches).toHaveLength(1);
  expect(readResult(await cli([...next, "--self-review", "settled", "--change-set", f.changeSet, "--json"]), 0))
    .toMatchObject({ schemaVersion: 3, locus: "publication-ready" });
  expect(readResult(await publish(), 0)).toMatchObject({ status: "published" });
  await f.runGit("push", "-u", "origin", branch);
  await f.host.open();
  expect(readResult(await publish(), 0)).toMatchObject({ status: "unchanged" });
  const checkpoint = readResult(await cli(["integrate", "checkpoint", slug, "--json"]), 0);
  expect(checkpoint, JSON.stringify(checkpoint)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  expect(readResult(await cli(["integrate", "merge", slug, "--checkpoint", checkpoint.payload.checkpointHandle, "--json"]), 0))
    .toMatchObject({ state: "merged" });
  if (old) {
    expect((await readStoreRecord(f.cwd, identity, old.candidateRef)).content).toBe(old.candidate.content);
    expect(await old.prior()).toEqual(oldOutcome);
    expect(old.boundary).toMatchObject({ status: "ok" });
    expect(await old.savedBoundary()).toEqual(old.boundary);
  } else {
    expect(await store.read({ reference: candidateRef })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await listReviewLaunches(store, f.owner)).toEqual(launches);
  }
}, timeLimit("derived147790ms"));
