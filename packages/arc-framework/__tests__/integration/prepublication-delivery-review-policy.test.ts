import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { handleDeliveryExecution, type DeliveryExecutionCommand } from "../../src/handlers/delivery-execution.js";
import { AttestCommandInputSchema, attestCandidateWithReviewBoundary } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleReviewChunkingResolve, handleReviewPrePublication } from "../../src/handlers/review.js";
import { buildPrePublicationResumeCommand } from "../../src/handlers/review-pre-publication-replay.js";
import type { DeliveryEligibilitySnapshot } from "../../src/lib/delivery/eligibility.js";
import { RepositoryDeliveryPlanStore } from "../../src/lib/delivery/local-stores.js";
import { DeliveryPlanV1Codec } from "../../src/lib/delivery/plan.js";
import type { DeliveryResidueLocator } from "../../src/lib/delivery/residue-reaping.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { readSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { ReviewChunkingResolveEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { createStandardReviewReservation, projectCandidateReviewResumeBoundary } from
  "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { PrePublicationReviewEnvelopeSchema } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { selectReviewSources } from "../../src/scripts/review-gate/policy/review-source-eligibility.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { deliveryStackPlanForWorkUnitFixture } from "../fixtures/delivery-plan.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { timeLimit } from "../helpers/time-limit.js";

const WORK_UNIT = "example";
const TOP_BRANCH = "topic/example";
const PROJECT_ID = "123e4567-e89b-42d3-a456-426614174099";
const DELIVERY_TEST_TIMEOUT = timeLimit("derived43790ms");
const HOSTED_FIRST = ["codex-pr", "delegated-agent"];
const WHOLE_TARGET = { standard: { scopeMode: "whole-target" } } as const;

function commandOutput(input?: unknown) {
  let output = "";
  let exitCode = 0;
  return {
    io: {
      readText: async () => JSON.stringify(input),
      write: (text: string) => { output += text; },
      setExitCode: (code: number) => { exitCode = code; },
    },
    result: () => ({ exitCode, body: JSON.parse(output) as unknown }),
  };
}

async function privateDelivery(sources?: readonly string[]) {
  const { native, reference, origin, cleanup } = await createReviewRepositoryHarness();
  onTestFinished(cleanup);
  const { cwd } = native;
  const git = async (...args: string[]) => (await native.exec("git", args, { cwd })).stdout.trim();
  const exec: GitExec = async (file, args, options) => {
    if (file !== "gh") return native.exec(file, args, options);
    if (args[0] === "pr" && args[1] === "list") return { stdout: "[]", stderr: "" };
    throw new Error(`Unexpected host request: ${args.join(" ")}`);
  };
  const invocation = { ...native, exec };
  await git("config", "arc.identity", "andrew");
  await git("config", `url.${origin}.insteadOf`, "https://github.com/owner/repo.git");
  await git("remote", "set-url", "origin", "https://github.com/owner/repo.git");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  const config = join(cwd, ".arc/system/arc-config.yml");
  const writeSources = (list?: readonly string[]) => writeFile(config, "branch.base: main\n"
    + (list === undefined ? "" : `review.standard_sources: [${list.join(", ")}]\n`));
  await writeSources(sources);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure the repository");
  await git("push", "origin", "main");
  await git("switch", "-c", TOP_BRANCH);
  const heads: string[] = [];
  for (const member of [1, 2]) {
    const path = `member-${member}.ts`;
    await writeFile(join(cwd, path), `export const member${member} = true;\n`);
    await git("add", path);
    await git("commit", "-m", `Implement member ${member}`);
    heads.push(await git("rev-parse", "HEAD"));
  }
  await reference.seedProject(PROJECT_ID);
  const meta = await reference.seedMeta(WORK_UNIT, {
    owner: "andrew", branch: null, workClass: "Light", taskList: `tasks-${WORK_UNIT}.md`,
  },
    { kind: "active" }, { branches: [{ repository: PROJECT_ID, ref: TOP_BRANCH, linkedAs: "adopted", excluded: [] }] });
  const owner = meta.reference.owner;
  await reference.seed(recordReferences["work-item/task-list"](owner),
    "# Task List\n\n## **Phase 1:** Build\n\n### `[x]` **1.1 Implement members**\n");
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: "2026-10-20T18:00:00Z",
    createdFor: boundWorkUnitSubject(meta) });
  const attestCandidate = async () => {
    const collected = await collectGitCandidateSubject({ cwd, name: WORK_UNIT, baseBranch: "main", exec });
    if (collected.status !== "collected") throw new Error(collected.detail);
    const { subject, revision } = collected.target;
    const attestation = createCandidateAttestation({ workUnit: WORK_UNIT, subject, baseRevision: revision,
      attestedBy: "andrew", attestedAt: "2026-10-20T18:00:00Z", verificationEvidenceRef: "test://verified" });
    await reference.seedCandidate(owner, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
      subject, attestation, transitions: [], lineageAttestations: [] });
    return attestation;
  };
  const candidate = await attestCandidate();
  const changeSourcesAndAttest = async (list: readonly string[]) => {
    await writeSources(list);
    await git("add", config);
    await git("commit", "-m", "Change standard review sources");
    await git("diff", "--check", "main", "HEAD");
    const io = { ...createUserIOContext(), exec };
    let output = "";
    const originalExitCode = process.exitCode;
    const stdout = vi.spyOn(process.stdout, "write").mockImplementation(chunk => {
      output += String(chunk);
      return true;
    });
    try {
      await attestCandidateWithReviewBoundary({ ...invocation, identity: "andrew", io, workItem: owner },
        AttestCommandInputSchema.parse({ name: WORK_UNIT, json: true, newRoot: true }));
    } finally {
      stdout.mockRestore();
      process.exitCode = originalExitCode;
    }
    expect(JSON.parse(output) as unknown, output).toMatchObject({ status: "attested", operation: "re-root" });
  };

  const plan = deliveryStackPlanForWorkUnitFixture(WORK_UNIT);
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  const planStore = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  await expect(planStore.publishCurrent(plan.planId, plan, null)).resolves.toMatchObject({ status: "ok" });
  const runDelivery = async (verb: DeliveryExecutionCommand, input: unknown) => {
    const command = commandOutput(input);
    await handleDeliveryExecution(verb, { input: "-" }, undefined, command.io, invocation);
    const { body, exitCode } = command.result();
    expect(exitCode, JSON.stringify(body)).toBe(0);
    return body;
  };
  let authored = false;
  const authorMembers = async () => {
    const located = await runDelivery("authoring-locate", { planId: plan.planId });
    expect(located).toMatchObject({ status: "located", planId: plan.planId });
    const { locators } = located as { locators: readonly DeliveryResidueLocator[] };
    for (const [index, locator] of locators.entries()) {
      const head = index === locators.length - 1 ? await git("rev-parse", "HEAD") : heads[index]!;
      await git("update-ref", locator.candidateRef, head);
      if (authored) {
        await git("-C", locator.gatePath, "checkout", "--detach", head);
      } else {
        await mkdir(dirname(locator.gatePath), { recursive: true });
        await git("worktree", "add", "--detach", locator.gatePath, head);
      }
    }
    authored = true;
    return locators;
  };
  const prepareMembers = async (scope: "whole-target" | "chunked") => {
    const locators = await authorMembers();
    let diffBaseSha = await git("rev-parse", "main");
    for (const locator of locators) {
      const headSha = await git("rev-parse", locator.candidateRef);
      const target = { kind: "delivery-member", baseRef: "main", diffBaseSha, headSha };
      const command = commandOutput({ schemaVersion: 1, target, scopeSelection: { mode: scope, target } });
      await handleReviewChunkingResolve("-", { ...command.io, resolveRoot: () => cwd }, undefined, invocation);
      const { body, exitCode } = command.result();
      expect(exitCode, JSON.stringify(body)).toBe(0);
      const sized = ReviewChunkingResolveEnvelopeSchema.parse(body);
      expect(["disabled", "below-threshold", "scope-selected"], JSON.stringify(body)).toContain(sized.state);
      diffBaseSha = headSha;
    }
    const prepared = await runDelivery("eligibility-prepare", {
      plan, protectedBaseRef: "refs/heads/main", topRef: `refs/heads/${TOP_BRANCH}`, lifecyclePaths: [],
      candidates: locators.map(({ deliverableId, candidateRef }) => ({ deliverableId, ref: candidateRef })),
    });
    expect(prepared).toMatchObject({ status: "prepared" });
    const { snapshot } = prepared as { snapshot: DeliveryEligibilitySnapshot };
    const gateResults = await Promise.all(snapshot.members.map(async ({ deliverableId, head, tree }, index) => {
      const { gatePath } = locators[index]!;
      expect(await git("-C", gatePath, "rev-parse", "HEAD")).toBe(head);
      expect(await git("-C", gatePath, "rev-parse", "HEAD^{tree}")).toBe(tree);
      const base = snapshot.members[index - 1]?.head ?? snapshot.chainBase.head;
      await git("-C", gatePath, "diff", "--check", base, head);
      return { deliverableId, head, tree, status: "passed" };
    }));
    expect(await runDelivery("eligibility-close", { snapshot, gateResults })).toMatchObject({ status: "eligible" });
    return snapshot;
  };
  const review = async (options: Parameters<typeof handleReviewPrePublication>[1] = {}, lanes?: unknown) => {
    const command = commandOutput(lanes);
    await handleReviewPrePublication(WORK_UNIT, options, { ...command.io, resolveRoot: () => cwd },
      undefined, invocation);
    return command.result();
  };
  const { family } = createReviewCompositionContext({ ...invocation, workItem: owner });
  return { reference, owner, candidate, plan, heads, git, authorMembers, prepareMembers, review, changeSourcesAndAttest,
    readBoundary: () => readSubmissionBoundaryVersioned(cwd, WORK_UNIT, { store: reference.store, owner }),
    readOperations: () => family.ports.inFlight.readOperationSnapshot() };
}

it("refuses local review of a private member with both settings in the remedy", async () => {
  const delivery = await privateDelivery();
  await delivery.authorMembers();
  const before = await delivery.reference.store.version();

  const { body, exitCode } = await delivery.review({ selfReview: "settled" });

  expect(body).toMatchObject({
    error: { code: "delivery-member-local-review" },
    remedy: { argv: ["arc", "review", "pre-publication", WORK_UNIT] },
  });
  expect(exitCode).toBe(1);
  const { remedy } = body as { remedy: { text: string } };
  expect(remedy.text).toContain("review.standard_sources");
  expect(remedy.text).toMatch(/\[\].*any review scope/u);
  expect(remedy.text).toMatch(/hosted source.*ahead of `?delegated-agent`?.*whole-target/u);
  expect(remedy.text).toMatch(/prepare the members again/iu);
  expect(await delivery.reference.store.version()).toEqual(before);
  expect(await delivery.readOperations()).toEqual({ status: "complete", records: [] });
}, DELIVERY_TEST_TIMEOUT);

it("stops for author review before refusing local review of the private member", async () => {
  const delivery = await privateDelivery();
  await delivery.authorMembers();

  const pending = await delivery.review();
  expect(pending).toMatchObject({
    exitCode: 0,
    body: {
      locus: "candidate-review-pending",
      target: { kind: "delivery-member" },
      policy: null,
      nextAction: { kind: "run-self-review" },
    },
  });

  const { nextAction } = pending.body as { nextAction: { command: string } };
  const resume = nextAction.command.split(" ").at(-1);
  if (resume === undefined) throw new Error("Expected an author-review continuation");
  expect(await delivery.review({ resume })).toMatchObject({
    exitCode: 1,
    body: { error: { code: "delivery-member-local-review" } },
  });
}, DELIVERY_TEST_TIMEOUT);

it("carries a hosted reservation into private member review under the default setting", async () => {
  const delivery = await privateDelivery();
  await delivery.authorMembers();
  const { candidateId, subjectDigest: candidateSubjectDigest } = delivery.candidate;
  const reviewedHead = await delivery.git("rev-parse", "HEAD");
  const reservation = createStandardReviewReservation({
    candidateId,
    sourceId: "codex-pr",
    sources: HOSTED_FIRST,
    target: { kind: "delivery", repository: "owner/repo", planId: delivery.plan.planId, workUnitId: WORK_UNIT },
    obligation: projectStandardReviewObligation(resolveReviewRouting({}).decision),
  });
  const command = buildPrePublicationResumeCommand({
    schemaVersion: 2,
    workUnit: WORK_UNIT,
    candidateId,
    candidateSubjectDigest,
    judgment: { selfReview: "settled", lanes: WHOLE_TARGET, changeSet: undefined },
    replaySelfReview: "settled",
    replayLanes: WHOLE_TARGET,
  });
  await delivery.reference.seedBoundary(delivery.owner, projectCandidateReviewResumeBoundary({
    workUnit: WORK_UNIT,
    candidateId,
    candidateSubjectDigest,
    reservation,
    postAttestContinuation: {
      reviewedHead,
      nextAction: { kind: "continue-pre-publication-review", command, interactionText: "Resume pre-publication." },
    },
  }, 2));

  expect(await delivery.review()).toMatchObject({
    exitCode: 0,
    body: {
      locus: "candidate-publish-ready",
      target: { kind: "delivery-member", diffBaseSha: delivery.heads[0], headSha: reviewedHead },
      reservation,
    },
  });
}, DELIVERY_TEST_TIMEOUT);

it("reserves hosted review for a prepared private member and keeps the source for material fixes", async () => {
  const delivery = await privateDelivery(HOSTED_FIRST);
  const snapshot = await delivery.prepareMembers("whole-target");
  const [first, selected] = snapshot.members;
  if (first === undefined || selected === undefined) throw new Error("Expected two prepared members");

  const { body, exitCode } = await delivery.review({ selfReview: "settled", lanes: "-" }, WHOLE_TARGET);
  expect(exitCode, JSON.stringify(body)).toBe(0);
  const ready = PrePublicationReviewEnvelopeSchema.parse(body);
  const reservationTarget = { kind: "delivery", repository: "owner/repo", planId: delivery.plan.planId, workUnitId: WORK_UNIT };
  expect(ready).toMatchObject({
    locus: "candidate-publish-ready",
    target: { kind: "delivery-member", diffBaseSha: first.head, headSha: selected.head, headTree: selected.tree },
    responseBinding: { deliveryMember: { deliverableId: selected.deliverableId } },
    reservation: { target: reservationTarget },
  });
  const { boundary } = await delivery.readBoundary();
  expect(boundary).toMatchObject({ locus: "candidate-publish-ready", reservation: ready.reservation });
  if (boundary?.reservation == null) throw new Error("Expected a stored hosted reservation");
  expect(boundary.reservation.sources).toEqual(HOSTED_FIRST);
  expect(selectReviewSources({
    sources: boundary.reservation.sources,
    nextPassContext: { completePasses: 1, convergence: "unconverged", responseDue: false, incremental: null },
  })).toMatchObject({ sources: ["delegated-agent"], refusal: null });
}, DELIVERY_TEST_TIMEOUT);

it("makes a re-prepared private member publish-ready under chunked scope after standard review is turned off", async () => {
  const delivery = await privateDelivery();
  const previous = await delivery.prepareMembers("chunked");
  const lanes = { standard: { scopeMode: "chunked" } };
  const review = () => delivery.review({ selfReview: "settled", lanes: "-" }, lanes);
  expect(await review()).toMatchObject({
    exitCode: 1,
    body: { error: { code: "delivery-member-local-review" } },
  });

  await delivery.changeSourcesAndAttest([]);
  const refreshed = await delivery.prepareMembers("chunked");
  const [first, selected] = refreshed.members;
  if (first === undefined || selected === undefined) throw new Error("Expected two refreshed members");
  expect(refreshed.top.head).not.toBe(previous.top.head);
  expect(selected.head).toBe(refreshed.top.head);

  expect(await review()).toMatchObject({
    exitCode: 0,
    body: {
      locus: "candidate-publish-ready",
      target: { kind: "delivery-member", diffBaseSha: first.head, headSha: selected.head, headTree: selected.tree },
      reservation: null,
    },
  });
  expect((await delivery.readBoundary()).boundary).toMatchObject({ locus: "candidate-publish-ready", reservation: null });
}, DELIVERY_TEST_TIMEOUT);
