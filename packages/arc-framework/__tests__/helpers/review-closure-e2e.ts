/** Shared protocol and GitHub fixtures for review closure through the packaged CLI */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { delimiter, dirname, join } from "node:path";
import { expect } from "vitest";
import { recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { createCandidateAttestation, createCandidateSubjectSnapshot, serializeCandidateManagedRecord } from
  "../../src/lib/work-unit/candidate-attestation.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import type { BaseMergesBetweenFixRounds } from "../../src/scripts/review-gate/core/fix-round-measure.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { continuation, localPrepareRequest, type LocalPreparePayload } from "./review-protocol.js";
import { printedRespond } from "./printed-respond.js";
import { githubBranchWithoutClassicRules, heldMerge, type MergeHold } from "./github-branch-rules.js";
import { stateDirectory, stateGit } from "./store-locus-inbox-fixture.js";
import { seedWorkUnit } from "./store/seed-work-unit.js";

/**
 * prepare the save another session makes while the host merges, and leave the state as it was before it
 * @param cwd - the repository's primary checkout
 * @returns the environment that has the GitHub double land the save inside its merge, and whether it did
 */
export async function saveDuringHostMerge(cwd: string, identity: string) {
  const state = await stateDirectory(cwd);
  const stateRefs = async () => new Map((await stateGit(cwd, ["for-each-ref", "--format=%(refname) %(objectname)", "refs/arc/"]))
    .split("\n").filter(Boolean).map(line => line.split(" ") as [string, string]));
  const before = await stateRefs();
  await seedWorkUnit(cwd, "another-session", { identity });
  const moved = [...await stateRefs()].filter(([ref, tip]) => before.get(ref) !== tip);
  expect(moved).not.toEqual([]);
  for (const [ref] of moved) {
    const tip = before.get(ref);
    await stateGit(cwd, ["update-ref", ...(tip === undefined ? ["-d", ref] : [ref, tip])]);
  }
  return {
    env: { ARC_TEST_HOST_OUTSIDE_SAVE: JSON.stringify({ state, updates: moved.map(([ref, tip]) => `update ${ref} ${tip}\n`).join("") }) },
    landed: async () => { const now = await stateRefs(); return moved.every(([ref]) => now.has(ref) && now.get(ref) !== before.get(ref)); },
  };
}

/** construct historical Candidate bytes for the exact stored owner */
export function olderCandidate(owner: OwnerIdentity, attestedBy: string, baseRevision: string) {
  const subject = createCandidateSubjectSnapshot([]);
  const attestation = createCandidateAttestation({ workUnit: owner.name, subject, baseRevision, attestedBy,
    attestedAt: "2026-10-01T12:00:00Z", verificationEvidenceRef: "test://verified" });
  const reference = recordReferences["review/candidate"](owner);
  const content = serializeCandidateManagedRecord({ schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    subject, attestation, transitions: [], lineageAttestations: [] });
  return { reference, content, candidateId: attestation.candidateId, candidateSubjectDigest: subject.subjectDigest };
}

/** what a test changes in the host's answers, each of which stays as it always was where it is left out */
export interface HostControls {
  /** the state of `CI`, which the base branch then requires by a rule of its own */
  check?: "SUCCESS" | "SKIPPED" | "PENDING";
  /** the merge methods the repository allows */
  methods?: readonly ("merge" | "rebase" | "squash")[];
  /** the command lines that the host refuses to answer, as a pattern */
  refuses?: string;
}
/** one thing the host was sent that changes the pull request, a merge with the head and the method it named */
export type SentToHost = { act: "ready" | "draft" } | { act: "merge"; head?: string; method?: string };

/**
 * install a GitHub double whose pull request and merge read real remote refs. its rollup names a passing check until
 * `reportRuns` sets the pull request's own runs, after which no required status check is configured or reported.
 */
export async function installReviewScenarioHost(input: {
  directory: string; origin: string; repository: string; branch: string; pull: number;
  stackTip?: { branch: string; pull: number };
}) {
  const { directory: bin, origin, repository, branch, pull, stackTip } = input;
  await mkdir(bin);
  const host = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const git = (...args) => execFileSync("git", ["--git-dir", ${JSON.stringify(origin)}, ...args], { encoding: "utf8" }).trim();
const args = process.argv.slice(2);
const command = args.slice(0, 2).join(" ");
const repository = ${JSON.stringify(repository)};
const branch = ${JSON.stringify(branch)};
const log = ${JSON.stringify(join(bin, "merge-calls"))};
const attempts = ${JSON.stringify(join(bin, "merge-attempts"))};
const merged = fs.existsSync(log) ? fs.readFileSync(log, "utf8").trim() : "";
const base = git("rev-parse", "refs/heads/main");
const hasPr = fs.existsSync(${JSON.stringify(join(bin, "open"))});
// a merged request keeps its head once its branch is deleted
const head = hasPr ? git("rev-parse", merged ? merged + "^2" : "refs/heads/" + branch) : "";
const testMerge = "a".repeat(40);
const url = "https://github.com/" + repository + "/pull/${pull}";
const closed = fs.existsSync(${JSON.stringify(join(bin, "closed"))});
const pr = { number: ${pull}, url, state: merged ? "MERGED" : closed ? "CLOSED" : "OPEN", baseRefName: "main", headRefName: branch,
  headRefOid: head };
const asked = args[args.indexOf("--json") + 1]?.split(",") ?? [];
if (asked.includes("mergeCommit")) Object.assign(pr, { mergeCommit: merged ? { oid: merged } : null, reviewDecision: "" });
const print = value => console.log(JSON.stringify(value));
const controlsFile = ${JSON.stringify(join(bin, "controls.json"))};
const controls = fs.existsSync(controlsFile) ? JSON.parse(fs.readFileSync(controlsFile, "utf8")) : {};
const allows = (method, usual) => controls.methods?.includes(method) ?? usual;
const requiredCheck = controls.check === undefined ? [] : [{ type: "required_status_checks",
  parameters: { required_status_checks: [{ context: "CI" }], strict_required_status_checks_policy: false } }];
const send = value => fs.appendFileSync(${JSON.stringify(join(bin, "sent"))}, JSON.stringify(value) + "\\n");
const field = name => args.find(arg => arg.startsWith(name + "="))?.slice(name.length + 1);
const stackTip = ${JSON.stringify(stackTip ?? null)};
const holdFile = ${JSON.stringify(join(bin, "hold.json"))};
const hold = fs.existsSync(holdFile) ? JSON.parse(fs.readFileSync(holdFile, "utf8")) : null;
const runsFile = ${JSON.stringify(join(bin, "runs.json"))};
const runs = fs.existsSync(runsFile) ? JSON.parse(fs.readFileSync(runsFile, "utf8")).map(run => ({
  id: 151, workflow_id: 73, name: "CI", run_number: 8, run_attempt: 1, event: "pull_request", status: "completed",
  conclusion: "success", head_sha: head, repository: { id: 49, full_name: repository },
  pull_requests: [{ number: ${pull}, head: { sha: head }, base: { repo: { id: 49 } } }], ...run,
})) : null;
if (controls.refuses !== undefined && new RegExp(controls.refuses, "u").test(args.join(" "))) {
  console.error("gh: Resource not accessible by personal access token (HTTP 403)");
  process.exitCode = 1;
}
else if (command === "repo view") print({ nameWithOwner: repository, defaultBranchRef: { name: "main" } });
else if (command === "pr ready" && args.includes("--undo") && process.env.ARC_TEST_HOST_REFUSE_HOLD === "1") {
  console.error("gh: Converting to a draft failed (HTTP 502)");
  process.exitCode = 1;
}
else if (command === "pr ready") {
  const draft = args.includes("--undo");
  send({ act: draft ? "draft" : "ready" });
  const next = draft ? hold : hold?.onReady ?? hold;
  if (next) fs.writeFileSync(holdFile, JSON.stringify({ ...next, pull: { ...next.pull, draft } }));
}
else if (command === "pr close") fs.writeFileSync(${JSON.stringify(join(bin, "closed"))}, "");
else if (command === "pr list") {
  const headFilter = args.includes("--head") ? args[args.indexOf("--head") + 1] : branch;
  const stateFilter = args.includes("--state") ? args[args.indexOf("--state") + 1] : "open";
  const matches = hasPr && branch === headFilter && (stateFilter === "all" || stateFilter === pr.state.toLowerCase());
  print(matches ? [asked.includes("isCrossRepository") ? { ...pr, isCrossRepository: false } : pr] : []);
}
else if (command === "pr view") print(hasPr ? { ...pr, isCrossRepository: false } : {});
else if (command === "pr checks" && runs === null) print([{ name: "CI", state: controls.check ?? "SUCCESS",
  bucket: { SKIPPED: "skipping", PENDING: "pending" }[controls.check] ?? "pass", link: "" }]);
else if (command === "pr checks" && args.includes("--required")) {
  console.error("no required checks reported on the '" + branch + "' branch");
  process.exitCode = 1;
}
else if (command === "pr checks") print(runs.map(run => ({ name: run.name, state: run.status === "completed"
  ? run.conclusion.toUpperCase() : "IN_PROGRESS", bucket: run.status !== "completed" ? "pending"
  : run.conclusion === "success" ? "pass" : "fail",
  link: "https://github.com/" + repository + "/actions/runs/" + run.id + "/job/" + (run.id + 1000) })));
else if (command === "api repos/" + repository) print({ allow_merge_commit: allows("merge", true),
  allow_squash_merge: allows("squash", false), allow_rebase_merge: allows("rebase", false) });
else if (command === "api repos/" + repository + "/branches/main") print({ protected: false });
else if (command === "api repos/" + repository + "/commits/" + testMerge) print({ parents: [{ sha: base }, { sha: head }] });
else if (command === "api repos/" + repository + "/pulls/${pull}") print({ number: ${pull}, state: merged || closed ? "closed" : "open",
  merged: Boolean(merged), draft: false, head: { ref: branch, sha: head, repo: { full_name: repository } },
  base: { ref: "main", sha: base, repo: { full_name: repository } }, merge_commit_sha: merged || testMerge, mergeable: true,
  mergeable_state: "clean", rebaseable: true, ...hold?.pull });
else if (stackTip && command === "api repos/" + repository + "/pulls/" + stackTip.pull) print({
  number: stackTip.pull, state: "open", merged: false, draft: false,
  head: { ref: stackTip.branch, sha: git("rev-parse", "refs/heads/" + stackTip.branch), repo: { full_name: repository } },
  base: { ref: branch, sha: head, repo: { full_name: repository } }, mergeable: true, mergeable_state: "clean", rebaseable: true,
});
else if (command === "api graphql" && args.includes("branch=main")) print(${JSON.stringify(githubBranchWithoutClassicRules)});
else if (hold && command === "api graphql" && args.some(arg => arg.includes("reviewThreads"))) print(hold.threads);
else if (hold && command === "api graphql" && args.some(arg => arg.includes("reviewDecision"))) print(hold.review);
else if (stackTip && command === "api graphql") print({ data: { repository: { pullRequest: { reviewDecision: null } } } });
else if (hold && command === "api --paginate" && args.includes("repos/" + repository + "/rules/branches/main?per_page=100"))
  print(hold.rulesets.map(rules => [...rules, ...requiredCheck]));
else if (command === "api --paginate" && args.includes("repos/" + repository + "/rules/branches/main?per_page=100"))
  print(process.env.ARC_TEST_BRANCH_LINEAR_HISTORY === "1" ? [[{ type: "required_linear_history" }, ...requiredCheck]] : [requiredCheck]);
else if (command === "api --paginate") print(runs !== null && args.some(arg => arg.includes("/actions/runs?"))
  ? [{ workflow_runs: runs }] : [[]]);
else if (command === "api repos/" + repository + "/pulls/${pull}/merge") {
  fs.appendFileSync(attempts, base + "\\n");
  send({ act: "merge", head: field("sha"), method: field("merge_method") });
  const nextBase = process.env.ARC_TEST_HOST_ADVANCE_BASE;
  if (nextBase) git("update-ref", "refs/heads/main", nextBase, base);
  if (nextBase || process.env.ARC_TEST_HOST_REFUSAL === "1") {
    console.error("gh: Merge refused (HTTP 405)");
    process.exit(1);
  }
  const tree = git("merge-tree", "--write-tree", base, head);
  const sha = git("-c", "user.name=Fixture", "-c", "user.email=fixture@example.test", "commit-tree", tree, "-p", base, "-p", head, "-m", "Merge pull request");
  git("update-ref", "refs/heads/main", sha, base);
  fs.appendFileSync(log, sha + "\\n");
  const save = JSON.parse(process.env.ARC_TEST_HOST_OUTSIDE_SAVE || "null");
  if (save) execFileSync("git", ["--git-dir", save.state, "update-ref", "--stdin"], { input: save.updates });
  print({ sha, merged: true, message: "merged" });
}
else { console.error("Unexpected host invocation:", ...args); process.exitCode = 1; }
`;
  await writeFile(join(bin, "gh"), host, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cjs"), host);
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  return {
    open: () => writeFile(join(bin, "open"), ""),
    /** set the pull request's own runs at its current head, where an empty list is a project whose runs never report */
    reportRuns: (runs: Record<string, unknown>[]) => writeFile(join(bin, "runs.json"), JSON.stringify(runs)),
    /** hold the merge as GitHub does, until the next hold replaces what it answers, or `onReady` does as the draft comes off */
    hold: (hold: MergeHold, onReady?: MergeHold) => writeFile(join(bin, "hold.json"),
      JSON.stringify({ ...heldMerge(hold), ...(onReady === undefined ? {} : { onReady: heldMerge(onReady) }) })),
    close: () => writeFile(join(bin, "closed"), ""),
    /** change what the host answers, until the next call replaces every change */
    control: (controls: HostControls) => writeFile(join(bin, "controls.json"), JSON.stringify(controls)),
    /** each release and return of the draft and each merge the host was sent, whether it took it or not, in order */
    sent: () => readFile(join(bin, "sent"), "utf8").then(value => value.trim().split("\n").map(line => JSON.parse(line) as SentToHost), () => []),
    attempts: () => readFile(join(bin, "merge-attempts"), "utf8").then(value => value.trim().split("\n"), () => []),
    merges: () => readFile(join(bin, "merge-calls"), "utf8").then(value => value.trim().split("\n"), () => []),
    env: { PATH: `${bin}${delimiter}${process.env.PATH ?? ""}`, GIT_TERMINAL_PROMPT: "0", FORCE_COLOR: undefined },
  };
}

type Result = { exitCode: number; stdout: string; stderr: string };
type Review = (args: string[], request: unknown) => Promise<Result>;

/** observe typed Candidate operations on the real ref backend in a subprocess */
export async function watchCandidate(directory: string) {
  const preload = join(directory, "watch-candidate.cjs");
  const log = join(directory, "candidate-access.log");
  const loadedMarker = join(directory, "candidate-observer-loaded");
  await writeFile(log, "");
  await writeFile(preload, `
const { registerHooks } = require("node:module");
const { writeFileSync } = require("node:fs");
const log = ${JSON.stringify(log)};
const target = "function createRefBackend(ports) {";
function wrap(store, log) {
  const { appendFileSync } = process.getBuiltinModule("node:fs");
  for (const method of ["read", "readMany", "list", "history", "changes", "write", "batch"]) {
    const operation = store[method];
    store[method] = async input => {
      const addresses = [input, input?.reference, ...input?.references ?? [],
        ...(input?.writes ?? []).map(write => write.reference),
        ...(input?.observations ?? []).map(observation => observation.reference)];
      if (addresses.some(address => address?.kind === "review/candidate")
        || (method === "list" && input?.family === "review" && input.kind === undefined)) {
        appendFileSync(log, method + " review/candidate\\n");
      }
      const result = await operation(input);
      if (method === "list" && result.result?.records?.some(record => record.reference.kind === "review/candidate")) {
        appendFileSync(log, "list returned review/candidate\\n");
      }
      return result;
    };
  }
  return store;
}
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith("/dist/cli.js")) return loaded;
    const source = Buffer.from(loaded.source).toString("utf8");
    if (source.split(target).length !== 2) throw new Error("Cannot observe the bundled ref backend");
    writeFileSync(${JSON.stringify(loadedMarker)}, "loaded");
    return { ...loaded, source: source.replace(target, () =>
      "function createRefBackend(ports) { return (" + wrap.toString() + ")(createObservedRefBackend(ports), " + JSON.stringify(log) + "); }\\n"
        + "function createObservedRefBackend(ports) {") };
  },
});
`);
  return {
    env: { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(preload)}` },
    check: async (argv: readonly string[], result: Result) => {
      expect(await readFile(loadedMarker, "utf8").catch(() => ""), result.stdout + result.stderr).toBe("loaded");
      await rm(loadedMarker);
      expect(await readFile(log, "utf8"), `arc ${argv.slice(0, 3).join(" ")} accessed review/candidate`).toBe("");
      expect(`${result.stdout}\n${result.stderr}`, `arc ${argv.slice(0, 3).join(" ")} printed a Candidate remedy`)
        .not.toMatch(/arc attest\b|arc candidate applicability resolve\b|"arc",\s*"attest"|"arc",\s*"candidate",\s*"applicability",\s*"resolve"|--(?:scope|new-root)(?![\w-])/u);
      return result;
    },
  };
}

export type OrderedInput = { trees: [string, string]; commits: [string, string]; conflictedPaths: string[] };
export type PreparedRead = LocalPreparePayload & { reviewerPayload: { readInput?: OrderedInput };
  baseMergesBetweenFixRounds?: BaseMergesBetweenFixRounds };

export function readResult(result: Result, exit?: number) {
  if (exit !== undefined) expect(result.exitCode, result.stdout + result.stderr).toBe(exit);
  expect(result.stdout, result.stderr).not.toBe("");
  return JSON.parse(result.stdout);
}

/** Follow local prepare's coverage offer when it needs an explicit selection. */
export async function prepareRead(
  review: Review, request: object, coverage: "incremental" | "complete", first?: Result,
): Promise<PreparedRead> {
  let prepared = readResult(first ?? await review(["local", "prepare"], request), 0);
  if (prepared.state === "coverage-required") {
    expect(prepared).toMatchObject({ nextAction: "select-coverage" });
    const admission = prepared.payload.coverageSelectionAction.choices.find(
      (choice: { requestedCoverage: string }) => choice.requestedCoverage === coverage,
    );
    expect(admission, JSON.stringify(prepared)).toBeDefined();
    prepared = readResult(await review(["local", "prepare"], { ...request, coverageAdmission: admission }), 0);
  }
  expect(prepared, JSON.stringify(prepared)).toMatchObject({ state: "ready", nextAction: "launch-review" });
  return prepared.payload;
}

type ScenarioFinding = {
  findingId: string;
  severity: "major" | "minor";
  locus: string;
  evidenceUrlOrId: string;
};

/** attest the reviewer payload at the exact admitted target */
export async function attestRead(review: Review, prepared: PreparedRead, runId: string, path?: string | readonly ScenarioFinding[],
  disclosure = evaluatorDisclosure()) {
  const { target, reviewerPayload } = prepared;
  const findings = typeof path !== "string" ? path ?? [] : [{
    findingId: "fix-value", severity: "major",
    locus: `${path}:1`, evidenceUrlOrId: "review:fix-value",
  }];
  const attested = readResult(await review(["local", "attest"], {
    schemaVersion: 1, ...continuation(prepared),
    result: { status: "complete", result: findings.length === 0 ? "clean" : "findings", findings, applicabilityId: null,
      disclosure, reviewRunId: runId,
      targetId: target.targetId, headSha: target.headSha, headTree: target.headTree,
      rubricVersion: reviewerPayload.guidance.rubricVersion, rubricDigest: reviewerPayload.guidance.rubricDigest,
      sourceDigest: reviewerPayload.sourceDigest, guidanceDigest: reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity },
  }), 0);
  expect(attested, JSON.stringify(attested)).toMatchObject({ state: "attested-current" });
  return attested;
}

/** Open another complete local look from a stored preceding producer. */
export function additionalRead(headSha: string, precedingProducerId: string) {
  return { ...localPrepareRequest(), policyJudgment: {
    additionalPassAuthorization: { headSha, precedingProducerId, completedPasses: 1, nextPass: 2 },
  } };
}

/** Approve the local finding and return the request used to record its performance. */
export async function approveScenarioFix(fixture: { cwd: string; review: Review; cli(args: string[]): Promise<Result> },
  prepared: PreparedRead, path: string, approvedBy: string) {
  const { request, dispositions, response } = await approveScenarioFinding(fixture, prepared, path, approvedBy, "fix");
  expect(response).toMatchObject({ state: "ready-to-fix" });
  return {
    term: { kind: "code", dispositionSetId: dispositions.dispositionSet.dispositionSetId, findingIds: ["fix-value"] },
    perform: async () => {
      const checkResult = readResult(await fixture.cli(["check", "new-head", "--from", prepared.target.headSha, "--json"]), 0);
      return fixture.review(["respond"], withReviewReport({ ...request, verifiedFix: { checkResult } }));
    },
  };
}

/** record the Owner's disposition of the scenario's verified local finding */
export async function approveScenarioFinding(fixture: { cwd: string; review: Review }, prepared: PreparedRead,
  path: string, approvedBy: string, disposition: "fix" | "reject" | "defer") {
  return approveScenarioFindings(fixture, prepared, approvedBy, [{
    findingId: "fix-value", verifiedSeverity: "major", verificationRefs: [path], disposition,
  }]);
}

/** answer a published fix's ask using the same approval and policy terms as the fixture's direct request */
export function approveScenarioResponse(offer: {
  continuation: { stdin: object };
  payload: { ask?: { reference: string; revision: string; groups: { groupId: string }[] };
    postPublicationFixQuestions?: readonly { read: string; findingId: string }[] };
}, request: { schemaVersion: number; source: unknown; dispositions: ReturnType<typeof approveDispositionState>; policyRequest: object;
  conditionalNextPassAuthorization?: object; supersedes?: object }): unknown {
  const { ask, postPublicationFixQuestions: questions } = offer.payload;
  if (ask === undefined || questions === undefined) return withReviewReport(request);
  const { approvedBy, approvedAt } = request.dispositions.approval;
  return { ...offer.continuation.stdin, reply: {
    action: "approve", reference: ask.reference, revision: ask.revision, groupIds: ask.groups.map(group => group.groupId),
    approval: { approvedBy, approvedAt }, policyRequest: request.policyRequest,
    conditionalNextPassAuthorization: request.conditionalNextPassAuthorization,
    postPublicationFixAnswers: questions.map(question => ({ ...question, shippedOutcomeChanged: false, addsDeferral: false })),
  } };
}

/** approve scenario findings with their own disposition and evidence references */
export async function approveScenarioFindings(fixture: { cwd: string; review: Review }, prepared: PreparedRead,
  approvedBy: string, findings: readonly { findingId: string; verifiedSeverity: "major" | "minor";
    verificationRefs: readonly string[]; disposition: "fix" | "reject" | "defer" }[]) {
  const { cwd, review } = fixture;
  const reduced = readResult(await review(["reduce"], { schemaVersion: 1, ...continuation(prepared) }), 0);
  expect(reduced, JSON.stringify(reduced)).toMatchObject({ state: "findings" });
  const source = reduced.payload.responseSource;
  const offered = readResult(await review(["respond"], withReviewReport({
    schemaVersion: 1, source, proposal: {
      severityGatingPolicy: { minorGating: "record-only" },
      findings: findings.map(finding => ({ ...finding, sourceVerification: "verified", title: "Correct the default",
        issue: "The value should be false.", rationale: "The checked source confirms the wrong default.",
        recommendation: "Set the default to false.", openQuestions: [] })),
    },
  })), 0);
  const proposed = printedRespond(offered);
  if (proposed.state !== "awaiting-approval") throw new Error(JSON.stringify(proposed));
  const dispositions = approveDispositionState({
    proposed: proposed.payload.proposal, approvedBy, approvedAt: "2026-10-19T12:00:00Z",
  });
  const policyRequest = await responsePolicyRequest(cwd, source);
  const request = { schemaVersion: 1, source, dispositions, policyRequest };
  const response = readResult(await review(["respond"], approveScenarioResponse(offered, request)), 0);
  return { request, dispositions, response, assessment: proposed.payload.provisionalPassAssessment };
}

export const stopReason = "Take the verified fix and accept the remaining review risk.";

/** Accept the CLI's exact offer with the approved fix included. */
export async function stopWithFix(review: Review, term: object) {
  const offer = readResult(await review(["stop"], { schemaVersion: 1, action: "offer",
    terms: { fixes: [term], withdrawals: [] },
  }), 0);
  const stop = readResult(await review(["stop"], { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", reason: stopReason, covers: "The follow-up code read." },
  }), 0);
  expect(stop).toMatchObject({ state: "owner-accepted", payload: { decision: { choice: {
    kind: "accepted-stop", offer: { fixes: [term] },
  } } } });
  return stop.payload;
}

/** push to the base as another clone does: this checkout's own record of the base stays where its last fetch left it */
async function pushFromElsewhere(git: (...args: string[]) => Promise<string>, tip: string, destination: string) {
  const tracking = `refs/remotes/origin/${destination}`;
  const seen = await git("rev-parse", "--verify", "--quiet", tracking).catch(() => undefined);
  await git("push", "origin", `${tip}:refs/heads/${destination}`);
  await (seen === undefined ? git("update-ref", "-d", tracking) : git("update-ref", tracking, seen));
}

/** Commit a path-disjoint edit on base or remove an adopted contribution. */
export async function moveReviewBase(fixture: {
  cwd: string; git: (...args: string[]) => Promise<string>; branch: string;
}, parent: string, remove?: string, destination = "main") {
  const { cwd, git, branch } = fixture;
  await git("switch", "--detach", parent);
  if (remove === undefined) {
    await writeFile(join(cwd, "base-note.txt"), "Unrelated base change.\n");
    await git("add", "base-note.txt");
    await git("commit", "-m", "Advance base outside the reviewed paths");
  } else {
    await git("rm", remove);
    await git("commit", "-m", "Remove adopted reviewed content");
  }
  const tip = await git("rev-parse", "HEAD");
  await pushFromElsewhere(git, tip, destination);
  await git("switch", branch);
  return tip;
}

/**
 * land one commit on the base for each path, and return the landed commits oldest first; a path the head holds lands
 * with the head's own content, so the head still merges cleanly with the moved base
 */
export async function landOnBase(fixture: Parameters<typeof moveReviewBase>[0], paths: readonly string[]) {
  const { cwd, git, branch } = fixture;
  const held = await Promise.all(paths.map(path => git("show", `HEAD:${path}`).then(text => `${text}\n`, () => undefined)));
  await git("switch", "--detach", "refs/remotes/origin/main");
  const landed: string[] = [];
  for (const [index, path] of paths.entries()) {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), held[index] ?? `export const landed = ${index + 1};\n`);
    await git("add", "--", path);
    await git("commit", "-m", `Land a change to ${path} on the base`);
    landed.push(await git("rev-parse", "HEAD"));
  }
  await git("push", "origin", "HEAD:refs/heads/main");
  await git("switch", branch);
  return landed;
}

/** revert a reviewed commit that was adopted into the base */
export async function revertAdoptedReview(fixture: Parameters<typeof moveReviewBase>[0], base: string,
  adopted: string, destination = "main") {
  const { git, branch } = fixture;
  await git("switch", "--detach", base);
  await git("revert", "--no-edit", adopted);
  const tip = await git("rev-parse", "HEAD");
  await pushFromElsewhere(git, tip, destination);
  await git("switch", branch);
  return tip;
}
