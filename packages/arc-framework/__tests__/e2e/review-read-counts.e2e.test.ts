/** Run review and landing from linked worktrees and count their Git observations */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createExecaGitExec } from "../../src/lib/git/process-executor.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import { DeliveryStateV1Schema } from "../../src/lib/delivery/schema.js";
import { deliveryStackPlanForWorkUnitFixture } from "../fixtures/delivery-plan.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { writeCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createStandardReviewReservation, projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-store-ports.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { attestRead, installReviewScenarioHost, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { reviewTrace } from "../helpers/review-trace.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { branch as errandBranch, claimId, identity, seedHostedErrand, slug as errandSlug } from "../helpers/hosted-admission-e2e.js";
import { git, runArcNoTty, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const repository = "owner/repo";
const pullRequest = 42;
const stackTip = { branch: "delivery/counted-unit/second", pull: 43 };
const singletonSlug = "counted-unit";
const landingLimit = process.platform === "win32" ? timeLimit("derived498789ms") : timeLimit("derived147790ms");
const cliLimit = process.platform === "win32" ? timeLimit("derived147790ms") : timeLimit("derived43790ms");

async function checkout(kind: "singleton" | "errand" | "member") {
  const slug = kind === "errand" ? errandSlug : singletonSlug;
  const branch = kind === "errand" ? errandBranch : `feat/${slug}`;
  const { sibling: cwd, primary, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const runGit = (...args: string[]) => git(cwd, args);
  const url = `https://github.com/${repository}.git`;
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\narchive.cadence: manual\nbranch.protection: full\n"
    + "storage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 8\n");
  await writeFile(join(system, "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await runGit("config", "arc.identity", identity);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("remote", "set-url", "origin", url);
  await runGit("add", ".");
  await runGit("commit", "-m", "Configure the review");
  await runGit("push", "origin", "HEAD:main");
  await runGit("fetch", "origin", "main");
  const base = await runGit("rev-parse", "origin/main");
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, "src", "change.ts"), "export const reviewed = true;\n");
  await runGit("add", "src/change.ts");
  await runGit("commit", "-m", "Add the reviewed contribution");
  const head = await runGit("rev-parse", "HEAD");
  const location = join(primary, ".git", "scenario-host");
  const host = await installReviewScenarioHost({ directory: location, origin, branch, repository, pull: pullRequest, ...(kind === "member" ? { stackTip } : {}) });
  const traced = await reviewTrace();
  const cli = (args: string[], input?: unknown, needsCommon = true, pulledListings = 0) => traced(args.join(" "), needsCommon,
    environment => {
      const options = { timeout: cliLimit, env: { ...host.env, ...environment } };
      // projection leases have their own live read and write protocol
      const argv = ["--skip-projection", ...args];
      return input === undefined ? runArcNoTty(argv, cwd, options)
        : runArcWithStdin(argv, cwd, JSON.stringify(input), options);
    }, pulledListings);
  const open = async () => { await runGit("push", "-u", "origin", branch); await host.open(); };
  return { cwd, branch, slug, base, head, cli, open, location };
}

type Checkout = Awaited<ReturnType<typeof checkout>>;

async function concludeLocal(f: Checkout, marks: unknown[]) {
  const sizing = readResult(await f.cli(["review", "changeset", "resolve", "-"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: f.head },
  }, false), 0);
  const review = (args: string[], input: unknown) => f.cli(["review", ...withResultJson(args), "-"], input);
  const request = localPrepareRequest();
  const pending = await prepareRead(review, { ...request, routingFacts: { ...request.routingFacts, reviewRisk: "sensitive" },
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true, marks } }, "complete");
  await attestRead(review, pending, `clean-${f.slug}`);
}

async function configureSingleton(f: Checkout, branch = f.branch) {
  await seedProjectIdentity(f.cwd, identity);
  const { meta } = await seedWorkUnit(f.cwd, f.slug, { identity, branch, bind: f.cwd,
    content: `${makeMetaFixture(f.slug, { owner: identity, branch, workClass: "Light", priority: "P2",
      design: [`spec-${f.slug}.md`], taskList: `tasks-${f.slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded reviewed content.\n`,
    taskList: verificationTaskList("x").replace("## **Phase", "## Success Criteria\n\n- [x] Add the contribution.\n\n## **Phase"),
    records: [{ kind: "work-item/spec", content: "# Counted design unit\n" }],
  });
  const changeSet = join(f.location, "change-set.json");
  const lanes = join(f.location, "lanes.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  return { changeSet, lanes, owner: meta.reference.owner };
}

it("bounds Git and store reads through a singleton landing", async () => {
  const f = await checkout("singleton");
  const { changeSet, lanes } = await configureSingleton(f);
  await git(f.cwd, ["config", "user.name", identity]);
  await git(f.cwd, ["config", "--unset", "arc.identity"]);
  await concludeLocal(f, [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/change.ts", deviation: null }]);
  const ready = await f.cli(["review", "pre-publication", f.slug, "--self-review", "settled", "--change-set", changeSet, "--lanes", lanes, "--json"]);
  expect(readResult(ready, 0)).toMatchObject({ locus: "publication-ready" });
  const publish = ["publish", f.slug, "--action", "open the PR", "--json"];
  expect(readResult(await f.cli(publish), 0)).toMatchObject({ status: "published" });
  await f.open();
  expect(readResult(await f.cli(publish), 0)).toMatchObject({ status: "unchanged" });
  const checkpoint = readResult(await f.cli(["integrate", "checkpoint", f.slug, "--json"]), 0);
  expect(checkpoint).toMatchObject({ state: "ready" });
  expect(readResult(await f.cli(["integrate", "merge", f.slug, "--checkpoint", checkpoint.payload.checkpointHandle, "--json"]), 0))
    .toMatchObject({ state: "merged" });
}, landingLimit);

it("bounds Git and store reads through an Errand landing", async () => {
  const f = await checkout("errand");
  await seedHostedErrand(f.cwd);
  await f.open();
  await concludeLocal(f, []);
  const target = { repository, pullRequest, headSha: f.head };
  const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
    rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
  for (const errandAct of ["push", "merge"]) {
    expect(readResult(await f.cli(["review", "resolve", "-", "--json"], { schemaVersion: 1, errandAct, lane: "standard",
      frontlineActive: false, standardReview, completedPasses: 0, attempts: [], target }), 0)).toMatchObject({ state: "act-ready" });
  }
  const status = await f.cli(["review", "status", "--target", JSON.stringify({ repository, headSha: f.head, headRef: f.branch }), "--json"]);
  expect(readResult(status, 0)).toMatchObject({ target: { headSha: f.head } });
  const { method, policyFingerprint } = readResult(await f.cli(["review", "merge-method", "resolve"], undefined, false), 0);
  // the merge closes the landed generation, whose identity read first pulls the store: the pull observes the ref layout,
  // and the read session it ends reopens, two listings the merge's snapshot cannot serve
  expect(readResult(await f.cli(["errand", "merge", f.slug, "-", "--json"], { schemaVersion: 1,
    identity: { slug: f.slug, claimId, branch: f.branch, generation: `errand-v1/${f.slug}/${claimId}` },
    approvedTarget: { ...target, baseRef: "main", headRef: f.branch },
    lane: "reviewed", mergeMethod: { method, policyFingerprint },
  }, true, 2), 0)).toMatchObject({ state: "merged" });
}, landingLimit);

async function seedStack(f: Checkout, owner: Awaited<ReturnType<typeof configureSingleton>>["owner"]) {
  const plan = deliveryStackPlanForWorkUnitFixture(f.slug);
  const baseTree = await git(f.cwd, ["rev-parse", `${f.base}^{tree}`]);
  const firstTree = await git(f.cwd, ["rev-parse", `${f.head}^{tree}`]);
  const secondBranch = stackTip.branch;
  await git(f.cwd, ["switch", "-c", secondBranch]);
  await writeFile(join(f.cwd, "src", "follow-up.ts"), "export const followUp = true;\n");
  await git(f.cwd, ["add", "src/follow-up.ts"]);
  await git(f.cwd, ["commit", "-m", "Add the second stack member"]);
  const secondHead = await git(f.cwd, ["rev-parse", "HEAD"]);
  const secondTree = await git(f.cwd, ["rev-parse", "HEAD^{tree}"]);
  const state = DeliveryStateV1Schema.parse({
    schemaVersion: 1, semanticsVersion: "delivery-state/v1", planId: plan.planId, workUnitId: plan.workUnitId,
    boundPlan: { planRevision: plan.planRevision, planDigest: plan.planDigest },
    target: { ref: "refs/heads/main", coordinates: { head: f.base, tree: baseTree } },
    members: [
      { deliverableId: plan.members[0]?.deliverableId, ref: `refs/heads/${f.branch}`, changeRequest: { providerId: "github", changeRequestId: String(pullRequest) },
        coordinates: { base: f.base, head: f.head, tree: firstTree } },
      { deliverableId: plan.members[1]?.deliverableId, ref: `refs/heads/${secondBranch}`, changeRequest: { providerId: "github", changeRequestId: String(stackTip.pull) },
        coordinates: { base: f.head, head: secondHead, tree: secondTree } },
    ],
    activeOperation: null, pendingReviewFixVerification: null,
  });
  const publisher = new RepositoryGitCommonStatePublisher(createExecaGitExec(), f.cwd);
  expect(await new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec).publishCurrent(plan.planId, plan, null))
    .toMatchObject({ status: "ok" });
  expect(await new RepositoryDeliveryStateStore(publisher).publish(plan.planId, state, 0)).toMatchObject({ status: "ok" });
  await seedStackAuthority(f, plan.planId, owner, secondBranch);
  await f.open();
  await git(f.cwd, ["push", "origin", secondBranch]);
  return { kind: "delivery-member", baseRef: "main", diffBaseSha: f.base, headSha: f.head };
}

async function seedStackAuthority(f: Checkout, planId: string,
  owner: Awaited<ReturnType<typeof configureSingleton>>["owner"], branch: string) {
  const exec = createExecaGitExec();
  const candidate = await collectGitCandidateSubject({ cwd: f.cwd, name: f.slug, baseBranch: "main", exec });
  if (candidate.status !== "collected") throw new Error(candidate.detail);
  const { subject, revision } = candidate.target;
  const attestation = createCandidateAttestation({ workUnit: f.slug, subject, baseRevision: revision,
    attestedBy: identity, attestedAt: "2026-10-20T18:00:00Z", verificationEvidenceRef: "test://verified" });
  const access = { owner, store: createStore(createDefaultStorePorts({ checkoutRoot: f.cwd, exec })) };
  await writeCandidateRecord(f.cwd, f.slug, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    attestation, subject, transitions: [], lineageAttestations: [] }, null, access);
  const reservation = createStandardReviewReservation({ candidateId: attestation.candidateId, sourceId: "delegated-agent",
    target: { kind: "delivery", repository, workUnitId: f.slug, planId },
    obligation: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest } });
  await writeSubmissionBoundary(f.cwd, projectPublicationBoundary({ workUnit: f.slug, branch,
    candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest, reservation, changeRequest: null, readinessBinding: null }, 2), null, access);
}

it("bounds Git and store reads through a stack member's review", async () => {
  const f = await checkout("member");
  const { owner } = await configureSingleton(f, stackTip.branch);
  const target = await seedStack(f, owner);
  const sized = readResult(await f.cli(["review", "changeset", "resolve", "-"], { schemaVersion: 1, target,
    scopeSelection: { mode: "whole-target", target },
  }, false), 0);
  expect(sized.payload.target).toMatchObject(target);
  const review = (args: string[], input: unknown) => f.cli(["review", ...withResultJson(args), "-"], input);
  const status = readResult(await f.cli(["review", "status", "--source", "delegated-agent", "--coverage", "complete",
    "--target", JSON.stringify({ repository, headSha: target.headSha, headRef: f.branch }), "--json"]), 0);
  expect(status, JSON.stringify(status)).toMatchObject({ nextAction: "review-local-prepare" });
  const pending = await prepareRead(review, { ...localPrepareRequest(), deliveryAdmission: status.action }, "complete");
  expect(pending.target).toMatchObject({ kind: "delivery-member", headSha: target.headSha });
  await attestRead(review, pending, "clean-stack-member");
}, landingLimit);
