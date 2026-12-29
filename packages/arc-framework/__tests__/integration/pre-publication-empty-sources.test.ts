/** Candidate pre-publication with an empty configured source list. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleReviewLocalPrepare, handleReviewPrePublication, handleReviewResolve } from "../../src/handlers/review.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { projectCandidateReviewResumeBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { PrePublicationReviewEnvelopeSchema } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { encodePrePublicationReplay } from "../../src/scripts/review-gate/policy/pre-publication-replay.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { runHandlerAt } from "../helpers/handler.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";

useInRepoStoreForEach();

const name = "example";
const branch = `feat/${name}`;
const repository = "owner/repository";
const hostedSources = ["codex-pr", "coderabbit-pr", "delegated-agent"];
const routingFacts = {
  contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary",
};
const changeSet = { changeSetState: "known", ...routingFacts };

async function candidate(sources: readonly string[]) {
  const root = await createTempRepoCore({ prefix: "arc-pre-publication-empty-sources-", identity: "andrew" });
  onTestFinished(() => removeGitBackedDir(root));
  const checkoutExec = makeGitExec(root);
  const exec: GitExec = (command, args, options) => {
    if (command !== "gh") return checkoutExec(command, args, options);
    const [group, verb] = args;
    if (group === "repo" && verb === "view") return Promise.resolve({ stdout: JSON.stringify({ nameWithOwner: repository }), stderr: "" });
    if (group === "pr" && verb === "list") return Promise.resolve({ stdout: "[]", stderr: "" });
    return Promise.reject(new Error(`Unexpected host invocation: ${args.join(" ")}`));
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd: root })).stdout.trim();
  await mkdir(join(root, ".arc/system"), { recursive: true });
  // keep the config outside the reviewed subject so changing it leaves the Candidate current
  await writeFile(join(root, ".git/info/exclude"), ".arc/system/arc-config.yml\n", { flag: "a" });
  const setSources = (newSources: readonly string[]) => writeFile(join(root, ".arc/system/arc-config.yml"),
    `branch.base: main\nreview.standard_sources: [${newSources.join(", ")}]\n`);
  await setSources(sources);
  const origin = "https://github.com/owner/repository.git";
  const remote = join(root, ".git/origin.git");
  await git("init", "--bare", remote);
  await git("config", `url.${remote}.insteadOf`, origin);
  await git("remote", "add", "origin", origin);
  await writeFile(join(root, "source.ts"), "export const value = 0;\n");
  await git("add", "source.ts");
  await git("commit", "-m", "Create base");
  await git("push", "origin", "main");
  await git("switch", "-c", branch);
  await mkdir(join(root, ".arc/active"), { recursive: true });
  await writeFile(join(root, ".arc/active/meta-example.md"), makeMetaFixture(name, {
    owner: "andrew", branch, workClass: "Light", taskList: "tasks-example.md", lastCompleted: "verification",
  }));
  await writeFile(join(root, ".arc/active/tasks-example.md"), "# Task List: Example\n\n### `[x]` **1.1 Verification**\n");
  await writeFile(join(root, "source.ts"), "export const value = 1;\n");
  await git("add", ".");
  await git("commit", "-m", "Write design");
  const attested = await runHandlerAt(root, () => handleAttest(name, { json: true }));
  expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
  await git("commit", "-m", "Record Candidate");
  const headSha = await git("rev-parse", "HEAD");
  const prePublication = async (options: Parameters<typeof handleReviewPrePublication>[1] = {
    selfReview: "settled", changeSet: "-",
  }) => {
    const result = await runHandlerAt(root, () => handleReviewPrePublication(name, options,
      { readText: async () => JSON.stringify(changeSet) }, undefined, { exec }));
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    return PrePublicationReviewEnvelopeSchema.parse(JSON.parse(result.stdout));
  };
  return { root, exec, headSha, setSources, prePublication };
}

async function reservedCandidate() {
  const fixture = await candidate(hostedSources);
  const ready = await fixture.prePublication();
  expect(ready).toMatchObject({
    locus: "candidate-publish-ready", target: { headSha: fixture.headSha }, reservation: { sources: hostedSources },
  });
  if (ready.reservation === null) throw new Error("Expected a hosted reservation");
  await fixture.setSources([]);
  return { ...fixture, ready, reservation: ready.reservation };
}

async function pendingBoundary(fixture: Awaited<ReturnType<typeof reservedCandidate>>) {
  const { root, ready, reservation, headSha } = fixture;
  const { version } = await readSubmissionBoundaryVersioned(root, name);
  const candidateSubjectDigest = ready.candidateSubjectDigest;
  const resume = encodePrePublicationReplay({ candidateId: ready.candidateId, candidateSubjectDigest,
    selfReview: "settled", changeSet });
  const nextAction = {
    kind: "continue-pre-publication-review",
    command: `arc review pre-publication ${name} --resume ${resume}`,
    interactionText: "Resume pre-publication review after verification.",
  } as const;
  await writeSubmissionBoundary(root, projectCandidateReviewResumeBoundary({
    workUnit: name, candidateId: ready.candidateId, candidateSubjectDigest, reservation,
    postAttestContinuation: { reviewedHead: headSha, nextAction, projectionDisposition: "keep-staged-until-publication" },
  }), version);
  return resume;
}

it("resolves a forced standard source from live settings on a Candidate with a hosted reservation", async () => {
  const { root, exec, headSha, reservation } = await reservedCandidate();
  const result = await runHandlerAt(root, () => handleReviewResolve("-", {
    readText: async () => JSON.stringify({
      schemaVersion: 1, lane: "standard", frontlineActive: false,
      target: { repository, pullRequest: null, headSha },
      standardReview: reservation.obligation, completedPasses: 0, attempts: [],
      invocation: { mode: "force", sourceId: "codex-pr" },
    }),
  }, undefined, { exec }));
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "no-op" });
});

it("readies a Candidate with a retained local attempt and no reservation when standard review is off", async () => {
  const { root, exec, headSha, setSources, prePublication } = await candidate(["delegated-agent"]);
  const preparation = await runHandlerAt(root, () => handleReviewLocalPrepare("-", {
    readText: async () => JSON.stringify({ schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts }),
    prepare: input => prepareLocalReview(input, createLocalPrepareDependencies({ cwd: root, exec })),
  }));
  expect(preparation.exitCode, preparation.stdout + preparation.stderr).toBe(0);
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(JSON.parse(preparation.stdout));
  if (prepared.state !== "ready") throw new Error(`Expected a local review: ${JSON.stringify(prepared)}`);
  await inProcessReview.attest(root, localReviewResult(prepared.payload, "candidate-review", []));
  await setSources([]);
  expect(await prePublication()).toMatchObject({
    locus: "candidate-publish-ready", target: { headSha }, reservation: null,
  });
});

it("keeps the hosted reservation's source order when recomposing a pending Candidate boundary", async () => {
  const fixture = await reservedCandidate();
  const resume = await pendingBoundary(fixture);
  expect(await fixture.prePublication({ resume })).toMatchObject({
    locus: "candidate-publish-ready", target: { headSha: fixture.headSha }, reservation: { sources: hostedSources },
  });
});

it("replays stored readiness without a target and resolves the target on recomposition", async () => {
  const fixture = await reservedCandidate();
  expect(await fixture.prePublication({})).toMatchObject({
    locus: "candidate-publish-ready", candidateId: fixture.ready.candidateId, target: null, reservation: fixture.reservation,
  });
  const resume = await pendingBoundary(fixture);
  expect(await fixture.prePublication({ resume })).toMatchObject({
    locus: "candidate-publish-ready", candidateId: fixture.ready.candidateId, target: fixture.ready.target,
  });
});
