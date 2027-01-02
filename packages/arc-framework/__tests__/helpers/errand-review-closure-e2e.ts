/** a full Errand with an open pull request, and what its closure cases ask of each review and landing surface */
import { mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { branch, claimId, identity, pullRequest, repository, repositoryId, seedHostedErrand, slug, writeHostedBoundary
  } from "./hosted-admission-e2e.js";
import { makeGitExec } from "./integration.js";
import { setupWorktreeSiblings } from "./multi-clone.js";
import { attestRead, installReviewScenarioHost, prepareRead, olderCandidate, readResult, watchCandidate } from "./review-closure-e2e.js";
import { launchSizing, localPrepareRequest } from "./review-protocol.js";
import { withResultJson } from "./review-result-reading.js";
import { seedStore } from "./store/seed-store.js";
import { runArc, runArcWithStdin } from "../e2e/helpers.js";
import { seedLocalReviewLaunch } from "./store/review-launch.js";

// hosted Windows runs these about six times slower than Linux, whose slowest case takes 16 s
export const scenarioTimeout = 300_000;
export const adoptionTimeout = 360_000;
export const reviewedPath = "change.ts";
export const reviewRequest = { ...localPrepareRequest(), routingFacts: { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" } };
export const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
export const resolveArgv = ["review", "resolve", "-"];
export const mergeArgv = ["errand", "merge", slug, "-", "--json"];

export async function errand(withPriorReview = true, candidateHistory?: "absent" | "retained", checks?: object, incremental = false, ceiling = 8,
  config: { reviewOff?: boolean; extra?: string; sources?: string } = {}) {
  const { sibling: cwd, primary, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const url = `https://github.com/${repository}.git`;
  await git("config", "arc.identity", identity);
  await git("config", `url.${origin}.insteadOf`, url);
  await git("remote", "set-url", "origin", url);
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  const sources = config.sources ?? (config.reviewOff === true ? "" : candidateHistory === "retained" ? "delegated-agent, codex-pr" : "delegated-agent");
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"),
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${sources}]\nreview.standard_max_passes: ${ceiling}\n${config.extra ?? ""}`);
  if (checks !== undefined) await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({ checks }));
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await git("add", ".");
  await git("commit", "-m", "Configure full Errand review");
  await git("push", "origin", "HEAD:main");
  await git("fetch", "origin", "main");
  const base = await git("rev-parse", "refs/remotes/origin/main");
  await writeFile(join(cwd, reviewedPath), "export const value = true;\n");
  await git("add", reviewedPath);
  await git("commit", "-m", "Add reviewed content");
  const adopted = await git("rev-parse", "HEAD");
  await writeFile(join(cwd, "retained.ts"), "export const retained = true;\n");
  await git("add", "retained.ts");
  await git("commit", "-m", "Keep a separate contribution");
  await git("push", "origin", "HEAD");
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  const head = target.headSha;
  const owner = await seedHostedErrand(cwd);
  const { family, store } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review");
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: head },
  }));
  if (withPriorReview) {
    await family.ports.outcomes.create(prior);
    await seedLocalReviewLaunch(store, owner, prior);
  }
  const host = await installReviewScenarioHost({ directory: join(primary, ".git", "scenario-host"),
    origin, branch, repository, pull: pullRequest });
  await host.open();
  const candidate = recordReferences["review/candidate"](owner);
  if (candidateHistory === "retained") {
    const { reference, content } = olderCandidate(owner, identity, head);
    await seedStore(cwd, identity, [{ reference, content }]);
  }
  const guard = candidateHistory === undefined ? undefined : await watchCandidate(join(primary, ".git"));
  const cli = async (args: string[], stdin?: unknown, extraEnv?: NodeJS.ProcessEnv) => {
    const options = { timeout: 25_000, env: { ...host.env, ...extraEnv, ...guard?.env } };
    const result = await (stdin === undefined ? runArc(args, cwd, options)
      : runArcWithStdin(args, cwd, `${JSON.stringify(stdin)}\n`, options));
    return guard ? guard.check(args, result) : result;
  };
  const routing = incremental ? localPrepareRequest() : reviewRequest;
  return { cwd, primary, git, branch, base, head, adopted, prior, routing, host, cli, owner, hostedBin: join(primary, ".git", "hosted-review"),
    review: (args: string[], input: unknown) => cli(["review", ...withResultJson(args), "-"], input),
    point: () => readLatestReviewStartingPoint({ cwd, exec, store, owner, repositoryId, outcomes: family.ports.outcomes }),
    outcome: (id: string) => family.ports.outcomes.read(id),
    decisions: () => createReviewDecisionPort(store, owner).list(),
    dispositions: () => family.ports.dispositions.list(),
    launches: () => listReviewLaunches(store, owner),
    operations: () => family.ports.inFlight.readOperationSnapshot(),
    candidate: () => store.read({ reference: candidate }),
  };
}

export type Fixture = Awaited<ReturnType<typeof errand>>;
type Approved = Awaited<ReturnType<typeof approval>>;

export async function records(f: Fixture) {
  return { point: await f.point(), launches: await f.launches(), decisions: await f.decisions() };
}

export async function approval(f: Fixture, headSha = f.head) {
  const { method, policyFingerprint } = readResult(await f.cli(["review", "merge-method", "resolve"]), 0);
  return { schemaVersion: 1, identity: { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` },
    approvedTarget: { repository, pullRequest, baseRef: "main", headRef: branch, headSha },
    lane: "reviewed", mergeMethod: { method, policyFingerprint } };
}

export const merge = (f: Fixture, approved: Approved, refuse = false) => f.cli(mergeArgv, approved,
  refuse ? { ARC_TEST_HOST_REFUSAL: "1" } : undefined);

/** ask for one act at a head, check the result against what it should state, and return it */
export async function checkAct(f: Fixture, errandAct: "push" | "merge", headSha: string,
  expected: object | ((recheck: object) => object), env?: NodeJS.ProcessEnv) {
  const input = { schemaVersion: 1, errandAct, lane: "standard", frontlineActive: false, standardReview, completedPasses: 0,
    attempts: [], target: { repository, pullRequest, headSha } };
  const result = readResult(await f.cli([...resolveArgv, "--json"], input, env), 0);
  expect.soft(result, JSON.stringify(result)).toMatchObject({ errandAct,
    ...(typeof expected === "function" ? expected({ argv: ["arc", ...resolveArgv], stdin: input }) : expected) });
  return result;
}

export async function checkAsks(f: Fixture, headSha: string, closure: object, blocked: boolean | "held", env?: NodeJS.ProcessEnv) {
  for (const errandAct of ["push", "merge"] as const) {
    await checkAct(f, errandAct, headSha, recheck => blocked !== false
      ? { state: "closure-open", nextAction: "finish-review", closure,
        // a held pass names the whole read that runs it, and keeps the recheck to return through
        ...(blocked === "held" ? { continuation: { argv: ["arc", "review", "local", "prepare", "-"],
          stdin: { coverageAdmission: { requestedCoverage: "complete" } } }, retry: recheck } : { continuation: recheck }) }
      : { state: "act-ready", nextAction: errandAct === "push" ? "push" : "request-approval", closure }, env);
  }
}

export async function checkMergeBlocked(
  f: Fixture, approved: Approved, closure: object, observed?: Awaited<ReturnType<typeof merge>>,
) {
  const result = readResult(observed ?? await merge(f, approved), 0);
  expect(result, JSON.stringify(result)).toMatchObject({ state: "review-closure-open", nextAction: "retry", closure,
    continuation: { kind: "remedy", remedy: { argv: ["arc", ...mergeArgv], stdin: approved } },
  });
  expect(await f.host.merges()).toEqual([]);
  return result;
}

export async function checkReady(f: Fixture, approved: Approved, closure: object = { blockers: [], comparison: { kind: "carries" } }) {
  await checkAsks(f, approved.approvedTarget.headSha, closure, false);
  const result = readResult(await merge(f, approved, true), 0);
  expect(result, JSON.stringify(result)).toMatchObject({ state: "host-refused" });
  expect(await f.host.merges()).toEqual([]);
}

export async function finishMerge(f: Fixture, approved: Approved, facts: object = {}) {
  const merged = readResult(await merge(f, approved), 0);
  expect(merged).toMatchObject({ state: "merged", ...facts });
  expect(await f.host.merges()).toHaveLength(1);
  return merged;
}

export async function reviewErrandHead(f: Fixture) {
  const sizing = readResult(await f.review(["changeset", "resolve"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha: f.head },
  }), 0);
  const prepared = await prepareRead(f.review, { ...f.routing,
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] },
  }, "complete");
  await attestRead(f.review, prepared, "errand-before-base-adoption");
  expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.base, headSha: f.head } });
  return prepared;
}

export async function completeErrandHostedPass(f: Fixture, producerId: string) {
  expect((await f.cli(["status", "--json"])).exitCode).toBe(0);
  const target = { repository, pullRequest, headSha: f.head };
  const statusArgs = ["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha: f.head }), "--json"];
  expect(readResult(await f.cli(statusArgs), 0)).toMatchObject({ currentBaseOid: f.base });
  const grant = { target, lane: "standard", completedPasses: 1, nextPass: 2, basis: { kind: "producer", producerId } };
  const granted = readResult(await f.cli([
    ...statusArgs, "--source", "codex-pr", "--local-code-reader-unavailable", "--additional-pass", JSON.stringify(grant),
  ]), 0);
  expect(granted).toMatchObject({ routedObligation: { state: "review-required", action: {
    additionalPassAuthorization: { ...grant, decisionKey: expect.any(String) },
    launch: { schemaVersion: 1, purpose: "follow-up", marks: [], localCodeReaderUnavailable: true },
  } } });
  await mkdir(f.hostedBin);
  await writeHostedBoundary(f.hostedBin, f.head, f.base);
  const env = { PATH: `${f.hostedBin}${delimiter}${f.host.env.PATH}` };
  const request = readResult(await f.cli(["review", "hosted", "request", "-", "--json"], granted.routedObligation.action, env), 0);
  expect(request).toMatchObject({ state: "requested", handle: { admission: { logicalPass: 2, reviewTarget: { headSha: f.head } } } });
  // the acknowledged request finds the launch its admission wrote, after the looks before it
  const hosted = (await f.launches()).map(({ value }) => value).find(launch => launch.codeRead?.kind === "hosted");
  expect(request.baseMergesBetweenFixRounds, JSON.stringify(request.baseMergesBetweenFixRounds)).toMatchObject({
    producer: "arc review hosted request", status: "observed", launches: { current: hosted?.id } });
  await writeHostedBoundary(f.hostedBin, f.head, f.base, "main", { cwd: f.cwd });
  expect(readResult(await f.cli(["review", "hosted", "await", "-", "--json"], request.action, env), 0)).toMatchObject({
    state: "clean", completion: { kind: "starting-point" },
  });
  expect(readResult(await f.cli(statusArgs), 0)).toMatchObject({ routedObligation: { state: "settled" } });
}
