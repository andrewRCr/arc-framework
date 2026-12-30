/** recover one reply after each of its independent review writes */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { criteriaFinding } from "../fixtures/review-report-input.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createProductionSchemaRegistry } from "../../src/production-schema-registry.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { listAdversarialPasses } from "../../src/scripts/review-gate/runtime/adversarial-record-command.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { hostedCheckout, identity as hostedIdentity, requestResult } from "../helpers/hosted-admission-e2e.js";
import { makeGitExec } from "../helpers/integration.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { approveScenarioFindings, attestRead, installReviewScenarioHost, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { launchSizing, continuation, localPrepareRequest, type ReductionFindingsPayload } from "../helpers/review-protocol.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArcNoTty, runArcWithStdin } from "./helpers.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { bindReviewFixRound, parseReviewFixRound } from "../../src/scripts/review-gate/core/review-fix-round.js";
import { reviewReportIdentity, withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "shared-ask";
const branch = `feat/${slug}`;
const repository = "owner/repo";
const identity = SlugSchema.parse("test-user");
const reviewed = "src/report.ts";
const interruptedExit = 87;
const caseLimitMs = timeLimit("derived332526ms");

/** a design unit's checkout: unpublished, with its pull request open at the head, or claimed for publication at an unpushed head */
async function checkout(standardSources = "delegated-agent", publication: "none" | "open" | "claimed" = "none", ceiling = 4) {
  const cwd = await createTempRepo("arc-shared-ask-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await writeFile(join(system, "arc-config.yml"), "branch.base: main\nbranch.protection: full\narchive.cadence: manual\n"
    + `storage.track_design_docs: none\nreview.standard_sources: [${standardSources}]\nreview.standard_max_passes: ${ceiling}\n`);
  await writeFile(join(system, "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${repository}.git`;
  await runGit("config", "arc.identity", identity);
  await runGit("init", "--bare", "--initial-branch=main", origin);
  await runGit("remote", "add", "origin", url);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("add", ".");
  await runGit("commit", "-m", "Configure review and checks");
  await runGit("push", "origin", "main");
  const diffBaseSha = await runGit("rev-parse", "origin/main");
  await runGit("switch", "-c", branch);
  await seedProjectIdentity(cwd, identity);
  const { meta } = await seedWorkUnit(cwd, slug, { identity, branch, bind: cwd, meta: {
    owner: identity, branch, design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`,
    workClass: "Light", priority: "P2", lastCompleted: "verification", nextAction: "verification complete",
    ...(publication === "claimed" ? { state: "Integrating" as const } : {}),
  }, taskList: "# Tasks\n\n## Success Criteria\n\n- [x] Keep the report stable.\n",
  records: [{ kind: "work-item/spec", content: "# Report\n\nThe report stays stable.\n" }] });
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, reviewed), "export const report = true;\n");
  await runGit("add", reviewed);
  await runGit("commit", "-m", "Implement the report");
  const headSha = await runGit("rev-parse", "HEAD");
  const host = await installReviewScenarioHost({ directory: join(cwd, ".git", "scenario-host"), origin, branch, repository, pull: 42 });
  if (publication === "open") {
    await runGit("push", "-u", "origin", branch);
    await host.open();
  }
  const cli = (args: string[], request?: unknown, env?: NodeJS.ProcessEnv) => {
    const argv = ["--skip-projection", ...args];
    const options = { env: { ...host.env, ...env } };
    return request === undefined ? runArcNoTty(argv, cwd, options) : runArcWithStdin(argv, cwd, JSON.stringify(request), options);
  };
  const review = (args: string[], request: unknown, env?: NodeJS.ProcessEnv) => cli(["review", ...withResultJson(args), "-"], request, env);
  const owner = meta.reference.owner;
  const { family, store } = createReviewCompositionContext({ cwd, exec: makeGitExec(cwd), workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected native review state");
  return { cwd, git: runGit, cli, review, owner, store, ports: family.ports, diffBaseSha, headSha };
}

type Fixture = Awaited<ReturnType<typeof checkout>>;
type Read = "criteria" | "code";
const finding = { findingId: "report F1", severity: "minor" as const, locus: `${reviewed}:1`, evidenceUrlOrId: "review:report-F1" };

function readerBarrier() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

async function codeAndCriteria(f: Fixture, first: Read,
  codeFinding: Omit<typeof finding, "severity"> & { severity: "minor" | "major" } = finding,
  criteriaFindingId = "coverage:F1", reviewRisk = "sensitive") {
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha: f.headSha } }), 0);
  const request = localPrepareRequest();
  const prepared = await prepareRead(f.review, { ...request, routingFacts: { ...request.routingFacts, reviewRisk },
    launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up",
      marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: reviewed, deviation: null }] } }, "complete");
  const launch = (await listReviewLaunches(f.store, f.owner)).at(-1)?.value;
  expect(launch).toMatchObject({ criteriaRead: { diffBaseSha: f.diffBaseSha }, codeRead: { kind: "local" } });
  if (launch === undefined) throw new Error("Expected the launch to name both reads");
  const started = { code: readerBarrier(), criteria: readerBarrier() };
  const finish = { code: readerBarrier(), criteria: readerBarrier() };
  const arrived: Read[] = [];
  async function run<T>(read: Read, result: () => Promise<T>): Promise<T> {
    started[read].release();
    await Promise.all([started.code.promise, started.criteria.promise]);
    await finish[read].promise;
    const output = await result();
    arrived.push(read);
    return output;
  }
  const { rubric, pass, report } = adversarialPassFixture("criteria");
  const findings = first === "criteria" ? [] : [criteriaFinding(criteriaFindingId, "Exercise the missing condition.")];
  const code = run("code", () => attestRead(f.review, prepared, "code-findings", [codeFinding]));
  const criteria = run("criteria", () => Promise.resolve({
    launchId: launch.id, findings, record: { rubric, pass, report, stopReason: null },
  }));
  await Promise.all([started.code.promise, started.criteria.promise]);
  expect(arrived).toEqual([]);
  finish[first].release();
  await (first === "code" ? code : criteria);
  expect(arrived).toEqual([first]);
  finish[first === "code" ? "criteria" : "code"].release();
  const [, criteriaProposal] = await Promise.all([code, criteria]);
  const reduced = readResult(await f.review(["reduce"], { schemaVersion: 1, ...continuation(prepared) }), 0) as {
    payload: ReductionFindingsPayload;
  };
  const { responseSource: source } = reduced.payload;
  return { criteria: criteriaProposal, source };
}

async function interruptedWrite(cwd: string, recordKind: string): Promise<NodeJS.ProcessEnv> {
  const preload = join(cwd, ".git", "interrupt-approval.cjs");
  await writeFile(preload, `
const { registerHooks } = require("node:module");
const target = "function createRefBackend(ports) {";
function afterWrite(store, kind) {
  const write = store.write.bind(store);
  store.write = async input => {
    const result = await write(input);
    if (input.reference.kind === kind && result.status === "ok") {
      process.exitCode = ${interruptedExit};
      throw new Error("Interrupted after " + kind);
    }
    return result;
  };
  return store;
}
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith("/dist/cli.js")) return loaded;
    const source = Buffer.from(loaded.source).toString("utf8");
    if (source.split(target).length !== 2) throw new Error("Cannot interrupt the ref backend");
    const kind = process.env.ARC_TEST_INTERRUPT_REVIEW_WRITE;
    return { ...loaded, source: source.replace(target, () =>
      "function createRefBackend(ports) { return (" + afterWrite.toString()
        + ")(createObservedRefBackend(ports), " + JSON.stringify(kind) + "); }\\nfunction createObservedRefBackend(ports) {") };
  },
});
`);
  return { NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(preload)}`,
    ARC_TEST_INTERRUPT_REVIEW_WRITE: recordKind };
}

function jointProposal(source: ReductionFindingsPayload["responseSource"] | { kind: "hosted"; attemptRef: string },
  criteria: Awaited<ReturnType<typeof codeAndCriteria>>["criteria"], grade: "minor" | "major" = "minor",
  { findingId, locus }: Pick<typeof finding, "findingId" | "locus"> = finding) {
  const findings = [{ findingId, sourceVerification: "verified", verifiedSeverity: grade,
    disposition: "fix", title: "Correct the report", issue: "The default is wrong.",
    rationale: "The source confirms the wrong default.", recommendation: "Correct the default.",
    verificationRefs: [locus], openQuestions: [] }];
  return { schemaVersion: 1, source, criteria, proposal: { severityGatingPolicy: { minorGating: "record-only" }, findings },
    report: { tags: [{ findingId, tag: "local-correction" }],
      fails: [{ findingId, fails: "Correctness and failure behavior" }],
      triggers: [{ findingId, class: "normal-use" }],
      successorRecommendation: "Read the repaired behavior.", reading: { kind: "baseline", rationale: "The first look finished." } },
  };
}

it.each([
  ["criteria", "delegated-agent"], ["code", "delegated-agent"], ["code", "codex-pr, delegated-agent"],
] as const)("recovers one joint reply when %s returns first with %s configured", async (first, sources) => {
  const f = await checkout(sources);
  const { criteria, source } = await codeAndCriteria(f, first);
  const request = jointProposal(source, criteria);
  const onlyCode = await f.review(["respond"], { ...request, criteria: undefined });
  expect(readResult(onlyCode, 1)).toMatchObject({ error: { message: expect.stringContaining(criteria.launchId) } });
  const printed = readResult(await f.review(["respond"], request), 0);
  const firstCall = printedRespond(printed);
  if (firstCall.state !== "awaiting-approval" || firstCall.payload.ask === undefined) throw new Error("Expected a single ask");
  expect(printed).toMatchObject({ continuation: { awaits: "owner-decision", reference: { value: firstCall.payload.ask.reference } } });
  expect(firstCall.payload.dispositionReportText).toContain(`**Criteria read** · ${criteria.findings.length}`);
  expect(firstCall.payload.dispositionReportText).toContain("1 minor");
  expect(firstCall.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  const { reference, revision, groups } = firstCall.payload.ask;
  const policyRequest = await responsePolicyRequest(f.cwd, source);
  const approved = { ...request, reply: { action: "approve", reference, revision, groupIds: groups.map(group => group.groupId),
    approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" }, policyRequest } };
  const criteriaRecords = () => listAdversarialPasses(f.store, f.owner, "criteria");
  for (const kind of ["review/adversarial-pass", "review/evidence"]) {
    const stopped = await f.review(["respond"], approved, await interruptedWrite(f.cwd, kind));
    expect(stopped.exitCode, stopped.stdout + stopped.stderr).not.toBe(0);
    expect(stopped.stdout + stopped.stderr).toContain(`Interrupted after ${kind}`);
    expect(await criteriaRecords()).toHaveLength(1);
    expect(await f.git("rev-parse", "HEAD")).toBe(f.headSha);
  }
  const released = readResult(await f.review(["respond"], approved), 0);
  const release = printedRespond(released);
  if (release.state !== "ready-to-fix" || release.payload.dispositions === undefined) throw new Error("Expected a single fix release");
  expect(release.payload.criteriaRecord?.key.number).toBe(1);
  expect(release.payload.criteriaFixFindingIds ?? []).toEqual(criteria.findings.map(row => row.findingId));
  const resumed = printedRespond(readResult(await f.review(["respond"], approved), 0));
  expect(resumed).toEqual(release);
  expect(await criteriaRecords()).toHaveLength(1);
  expect(await f.ports.evidence.list()).toMatchObject({ status: "complete", records: [expect.objectContaining({
    value: expect.objectContaining({ dispositionSet: release.payload.dispositions.dispositionSet }),
  })] });
  await writeFile(join(f.cwd, reviewed), "export const report = false;\n");
  if (release.payload.criteriaFixFindingIds !== undefined) {
    await writeFile(join(f.cwd, "src", "report-check.ts"),
      "import assert from 'node:assert/strict';\nimport { report } from './report.js';\nassert.equal(report, false);\n");
  }
  await f.git("add", "src");
  await f.git("commit", "-m", "Apply the approved repair round");
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", f.headSha, "--json"]), 0);
  const advanced = readResult(await f.cli(withResultJson(released.continuation.argv.slice(1)),
    { ...released.continuation.stdin, verifiedFix: { checkResult } }), 0);
  expect(advanced).toMatchObject({ state: "singleton-advanced" });
  if (sources.includes("codex-pr")) {
    const lost = readResult(await f.cli(withResultJson(released.continuation.argv.slice(1)),
      { ...released.continuation.stdin, verifiedFix: { checkResult }, localCodeReaderUnavailable: true }), 0);
    expect(lost).toMatchObject({
      continuation: { choiceCondition: "If the Owner accepts a stop." },
      retry: { choiceCondition: "If the Owner takes the complete hosted pass.", stdin: { localCodeReaderUnavailable: true } },
    });
    const { argv, stdin } = lost.continuation;
    expect(readResult(await f.cli(withResultJson(argv.slice(1)), stdin), 0)).toMatchObject({
      state: "offered", payload: { offer: { fixes: expect.arrayContaining([
        expect.objectContaining({ kind: "code", findingIds: [finding.findingId] }),
        { kind: "criteria", pass: 1, findingIds: criteria.findings.map(row => row.findingId) },
      ]) } },
    });
  }
  if (release.payload.criteriaFixFindingIds !== undefined) {
    const pass = release.payload.criteriaRecord?.key.number;
    const headSha = await f.git("rev-parse", "HEAD");
    expect(advanced).toMatchObject({ continuation: { argv: ["arc", "review", "launch", "-"],
      stdin: { fixRound: release.payload.fixRound } },
    retry: { argv: ["arc", "review", "resolve", "-"], stdin: { target: { headSha } } } });
    expect(advanced.continuation.invariant).not.toContain("no code read is owed");
    const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
      target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha } }), 0);
    const criteriaFixWitness = { pass, findingIds: release.payload.criteriaFixFindingIds };
    const { argv, stdin, supply } = advanced.continuation;
    const marks = supply.some((member: { path: string[] }) => member.path.join(".") === "marks")
      ? { marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "src/report-check.ts", deviation: null }] } : {};
    const launched = readResult(await f.cli(withResultJson(argv.slice(1)), { ...stdin, ...launchSizing(sizing), ...marks }), 0);
    expect(launched).toMatchObject({ state: "recorded", payload: { launch: {
      binding: { singleton: { headSha } }, criteriaFixWitness, criteriaRead: { fixesOf: pass },
    } } });
    expect(launched.payload.launch).not.toHaveProperty("owedCodeRead");
    const rechecked = readResult(await f.cli(withResultJson(advanced.retry.argv.slice(1)), advanced.retry.stdin), 0);
    expect(rechecked.closure.blockers).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "criteria-fix-read-owed" }),
      expect.objectContaining({ kind: "code-fix-read-owed", laterRead: { kind: "local", source: "delegated-agent" } }),
    ]));
    expect(rechecked.closure.blockers).not.toEqual(expect.arrayContaining([expect.objectContaining({ kind: "criteria-fix-unperformed" })]));
  }
  expect(await f.git("rev-list", "--count", `${f.headSha}..HEAD`)).toBe("1");
}, caseLimitMs);

it.each(["open", "none"] as const)("releases the criteria fix and names the complete pass when publication is %s", async publication => {
  const f = await checkout(undefined, publication, 1);
  const { criteria, source } = await codeAndCriteria(f, "code", { ...finding, severity: "major" });
  const request = jointProposal(source, criteria, "major");
  const offered = readResult(await f.review(["respond"], request), 0);
  const { reference, revision } = offered.payload.ask;
  const change = { findingId: finding.findingId, read: "code", disposition: "reject" };
  const revised = readResult(await f.review(["respond"], { ...request, reply: { action: "revise", reference, revision, change } }), 0);
  expect.soft(revised.payload.provisionalPassAssessment.laneOffer.completePass.authorizationCommand)
    .toContain("arc review pre-publication with standard.additionalPassAuthorization");
  expect.soft(revised.payload.dispositionReportText).toContain("Run another complete review past the limit.");
  const approval = revised.continuation;
  const replies = publication === "open"
    ? [{ read: "criteria", findingId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: true }] : [];
  const approve = () => f.cli(withResultJson(approval.argv.slice(1)), { ...approval.stdin, reply: {
    ...approval.stdin.reply, groupIds: revised.payload.ask.groups.map((group: { groupId: string }) => group.groupId),
    approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" },
    policyRequest: approval.stdin.reply.policyRequest ?? undefined,
    ...(replies.length === 0 ? {} : { postPublicationFixAnswers: replies }),
  } });
  const release = readResult(await approve(), 0);
  const { fixRound } = release.payload;
  expect(release).toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix", payload: {
    criteriaRecord: { key: { number: 1 } }, ...(replies.length === 0 ? {} : { postPublicationFixAnswers: replies }),
    commitMessage: expect.stringContaining("Criteria pass 1:\n- coverage:F1: criteria / fix"),
  }, continuation: { argv: ["arc", "review", "launch", "-"], stdin: { fixRound } } });
  expect(parseReviewFixRound(fixRound)).toEqual({ repositoryId: expect.any(String), owner: f.owner,
    criteria: { pass: 1, findingIds: ["coverage:F1"] },
    ...(replies.length === 0 ? {} : { answers: replies.map(({ findingId: fixId, shippedOutcomeChanged, addsDeferral }) =>
      ({ fixId, shippedOutcomeChanged, addsDeferral })) }) });
  expect(readResult(await approve(), 0)).toEqual(release);
  expect(await f.ports.evidence.list()).toMatchObject({ status: "complete", records: [{ value: {
    dispositionSet: { findings: [{ findingId: finding.findingId, disposition: "reject" }] },
  } }] });
  const checkPath = "src/report-check.ts";
  await writeFile(join(f.cwd, checkPath), "export const checked = true;\n");
  await f.git("add", checkPath);
  const message = join(f.cwd, ".git", "FIX_MESSAGE");
  await writeFile(message, `${release.payload.commitMessage}\n`);
  await f.git("commit", "-F", message);
  const headSha = await f.git("rev-parse", "HEAD");
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha } }), 0);
  const marks = [{ locus: "Success Criteria > 1", state: "[x]", evidence: checkPath, deviation: null }];
  const launched = readResult(await f.cli(withResultJson(release.continuation.argv.slice(1)), {
    ...release.continuation.stdin, ...launchSizing(sizing), marks,
  }), 0);
  expect(launched).toMatchObject({ state: "recorded", payload: { launch: { criteriaRead: { fixesOf: 1 },
    ...(publication === "open" ? { postPublicationFixes: [{ fixId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: true }] } : {}),
  } } });
  if (publication === "none") await authorizePassAfterFix(f, headSha,
    { launchId: launched.payload.launch.id, marks, ...launchSizing(sizing) });
}, caseLimitMs);

async function authorizePassAfterFix(f: Fixture, headSha: string,
  { launchId, ...launch }: ReturnType<typeof launchSizing> & { launchId: string; marks: object[] }) {
  const changeSet = join(f.cwd, ".git", "change-set.json");
  const lanes = join(f.cwd, ".git", "lanes.json");
  const result = join(f.cwd, ".git", "returned-read.json");
  const { rubric, report } = adversarialPassFixture("criteria");
  const standard = { scopeMode: "whole-target" };
  await Promise.all([
    writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" })),
    writeFile(lanes, JSON.stringify({ standard })),
    writeFile(result, JSON.stringify({ schemaVersion: 1, launchId, rubric, report, pass: { number: 2, cap: 2 },
      stopReason: "converged", overCapApproval: null })),
  ]);
  const argv = ["review", "pre-publication", slug, "--self-review", "settled", "--change-set", changeSet, "--lanes", lanes, "--json"];
  const open = readResult(await f.cli([...argv, "--criteria-result", result]), 1);
  expect(open).toMatchObject({ closure: { blockers: [{ kind: "code-read-owed", headSha }] },
    remedy: { argv: ["arc", "review", "local", "prepare", "-"] } });
  const prepared = await prepareRead(f.review, {
    ...open.remedy.stdin, evaluatorIdentity: localPrepareRequest().evaluatorIdentity, launch: { ...open.remedy.stdin.launch, ...launch },
  }, "incremental");
  await attestRead(f.review, prepared, "fixed-head-difference");
  const progress = await f.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.();
  if (progress === undefined) throw new Error("Expected launched pass progress");
  expect(progress.completePasses).toBe(1);
  await writeFile(lanes, JSON.stringify({ standard: { ...standard, additionalPassAuthorization: {
    headSha, precedingProducerId: prepared.operationId, completedPasses: progress.completedPasses, nextPass: progress.next,
  } } }));
  const authorized = readResult(await f.cli([...argv, "--criteria-result", result]), 0);
  expect(authorized).toMatchObject({ closure: { blockers: expect.arrayContaining([
    expect.objectContaining({ kind: "additional-pass-owed", headSha }),
  ]) } });
  await writeFile(lanes, JSON.stringify({ standard }));
  const resumed = readResult(await f.cli(argv), 0);
  expect(resumed.closure.blockers).toEqual(authorized.closure.blockers);
}

it("requires a distinct answer for each published repair and carries the answers through the verified fix", async () => {
  const f = await checkout(undefined, "open");
  const { criteria, source } = await codeAndCriteria(f, "code", finding, finding.findingId);
  const request = jointProposal(source, criteria);
  const refused = readResult(await f.review(["respond"], request), 1);
  expect(refused.error.message).toContain("Give the criteria finding its own ID in criteria.findings and propose again.");
  expect(refused.remedy).toMatchObject({ argv: ["arc", "review", "respond", "-"], stdin: request });
  expect(await listAdversarialPasses(f.store, f.owner, "criteria")).toEqual([]);
  expect(await f.ports.evidence.list()).toMatchObject({ status: "complete", records: [] });

  const criteriaId = "coverage:repair";
  const repaired = { ...request, criteria: {
    ...criteria, findings: criteria.findings.map(row => ({ ...row, findingId: criteriaId })),
  } };
  const offer = printedRespond(readResult(await f.review(["respond"], repaired), 0));
  if (offer.state !== "awaiting-approval" || offer.payload.ask === undefined) throw new Error("Expected a single ask");
  const questions = [{ read: "criteria", findingId: criteriaId }, { read: "code", findingId: finding.findingId }] as const;
  expect(offer.payload.postPublicationFixQuestions).toEqual(questions);
  const policyRequest = await responsePolicyRequest(f.cwd, source);
  const { reference, revision, groups } = offer.payload.ask;
  const release = printedRespond(readResult(await f.review(["respond"], { ...repaired, reply: {
    action: "approve", reference, revision, groupIds: groups.map(group => group.groupId),
    approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" }, policyRequest,
    postPublicationFixAnswers: questions.map(question => ({
      ...question, shippedOutcomeChanged: question.read === "code", addsDeferral: false,
    })),
  } }), 0));
  if (release.state !== "ready-to-fix" || release.payload.fixRound === undefined) throw new Error("Expected both fixes");
  expect(release.payload).toMatchObject({ fixAuthorization: { authorizedFindingIds: [finding.findingId] } });
  expect(parseReviewFixRound(release.payload.fixRound)).toMatchObject({
    code: { dispositionSetId: expect.any(String) }, criteria: { findingIds: [criteriaId] },
    answers: [{ fixId: criteriaId, shippedOutcomeChanged: false }, { fixId: finding.findingId, shippedOutcomeChanged: true }],
  });
  await writeFile(join(f.cwd, reviewed), "export const report = false;\n");
  await f.git("commit", "-am", "Apply the approved repairs");
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", f.headSha, "--json"]), 0);
  const verifiedFix = { checkResult };
  const refusedFix = readResult(await f.review(["respond"], {
    schemaVersion: 1, source, dispositions: release.payload.dispositions, policyRequest, verifiedFix,
  }), 1);
  expect(refusedFix.error.message).toContain("fixRound");
  expect(refusedFix.error.message).toContain(release.payload.dispositions?.dispositionSet.dispositionSetId);
  expect(refusedFix.remedy).toMatchObject({ argv: ["arc", "review", "respond", "-"], stdin: { schemaVersion: 1, verifiedFix },
    text: expect.stringContaining("Add the fixRound printed for that approval") });
  expect(readResult(await f.review(["respond"], { ...refusedFix.remedy.stdin, fixRound: release.payload.fixRound }), 0))
    .toMatchObject({ state: "singleton-advanced", payload: { fixRound: release.payload.fixRound } });
}, caseLimitMs);

it("offers both fixes with a shared finding ID before publication", async () => {
  const f = await checkout();
  const { criteria, source } = await codeAndCriteria(f, "code", finding, finding.findingId);
  const offer = readResult(await f.review(["respond"], jointProposal(source, criteria)), 0);
  expect(offer.state).toBe("awaiting-approval");
  expect(offer.payload).not.toHaveProperty("postPublicationFixQuestions");
}, caseLimitMs);

it("shows the local code read and release steps when only the criteria findings are fixed", async () => {
  const f = await checkout(undefined, "claimed", 1);
  await f.git("config", "arc.commitInterlock", "on-workflow");
  await f.git("config", "arc.pushInterlock", "on-workflow");
  const { criteria, source } = await codeAndCriteria(f, "code", { ...finding, severity: "major" }, undefined, "routine");
  const request = jointProposal(source, criteria, "major");
  const ask = readResult(await f.review(["respond"], { ...request,
    proposal: { ...request.proposal, findings: request.proposal.findings.map(item => ({ ...item, disposition: "defer" })) },
    report: { ...request.report, tags: [] },
  }), 0);
  expect.soft(ask.payload.provisionalPassAssessment).toMatchObject({ capPosition: "at-ceiling",
    proposedSignal: { confirmedFindingCount: 1, maxConfirmedSeverity: "major", materialFix: false },
    laneOffer: { major: 1, critical: 0, closeOnLocalFixReads: true } });
  const report = ask.payload.dispositionReportText;
  expect.soft(ask.payload.provisionalPassAssessment.fixReader).toMatchObject({ kind: "local", source: "delegated-agent" });
  expect.soft(report).toContain("After the fix: a bounded criteria read and a short local code read by the delegated agent.");
  expect.soft(report).not.toContain("where the fixed-head comparison calls for a read");
  expect.soft(report).toContain("Close the lane if the local fix reads are clean.");
  expect.soft(report).toMatch(/Approve: .*commit → push\?$/);
}, caseLimitMs);

it("keeps the offered base tip for a mixed stop after the base advances and the reply resumes", async () => {
  const f = await checkout();
  const { criteria, source } = await codeAndCriteria(f, "code");
  const request = jointProposal(source, criteria, "major");
  const refused = readResult(await f.review(["respond"], { schemaVersion: 1, source: { kind: "criteria", ...criteria } }), 1);
  expect(refused).toMatchObject({ error: { message: expect.stringContaining("also has findings") } });
  const first = readResult(await f.review(["respond"], request), 0);
  const launch = (await listReviewLaunches(f.store, f.owner)).at(-1)?.value;
  if (launch === undefined || !("criteria" in launch)) throw new Error("Expected criteria at the review launch");
  const unconfirmed = launch.criteria.map(({ locus, headingPath, ordinal, digest }) => ({ locus, headingPath, ordinal, digest }));
  expect(unconfirmed).toHaveLength(1);
  expect(first).toMatchObject({ state: "awaiting-approval", payload: {
    stopPreview: { offer: { pair: { headSha: f.headSha, diffBaseSha: f.diffBaseSha } },
      criteriaFixFindingIds: ["coverage:F1"], disclosure: { laterHostedFindings: "excluded", anotherCompletePass: "available",
        fixTerms: expect.stringContaining("Required gates still run.") } }, stopUnconfirmedCriteria: unconfirmed,
    dispositionReportText: expect.stringContaining("Or stop here: accept the change with its fixes unread and 1 success criterion unconfirmed."),
  } });
  const { revision, groups } = first.payload.ask;
  const policyRequest = await responsePolicyRequest(f.cwd, source);
  const originalStop = first.payload.stopPreview.offer;
  const nextTip = await f.git("commit-tree", `${originalStop.baseTipSha}^{tree}`, "-p", originalStop.baseTipSha, "-m", "Advance the base");
  await f.git("push", "origin", `${nextTip}:main`);
  const reply = { ...first.continuation.stdin, reply: { ...first.continuation.stdin.reply,
    groupIds: groups.map((group: { groupId: string }) => group.groupId),
    approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" }, policyRequest } };
  const fresh = readResult(await f.review(["respond"], request), 0);
  expect(fresh.payload.stopPreview.offer.baseTipSha).toBe(nextTip);
  expect(fresh.payload.ask.revision).not.toBe(revision);
  const wrongTip = readResult(await f.review(["respond"], { ...reply, reply: { ...reply.reply,
    stopOfferReference: fresh.continuation.stdin.reply.stopOfferReference } }), 1);
  expect(wrongTip.error.message).toContain("Reissue the current proposal without reply");
  expect(await listAdversarialPasses(f.store, f.owner, "criteria")).toHaveLength(0);
  const interrupted = await f.review(["respond"], reply, await interruptedWrite(f.cwd, "review/adversarial-pass"));
  expect(interrupted.exitCode).not.toBe(0);
  expect(interrupted.stdout + interrupted.stderr).toContain("Interrupted after review/adversarial-pass");
  expect(await listAdversarialPasses(f.store, f.owner, "criteria")).toHaveLength(1);
  const approved = readResult(await f.review(["respond"], reply), 0);
  expect(approved).toMatchObject({ state: "ready-to-fix", payload: { stopOffer: { state: "offered", payload: { offer: {
    pair: originalStop.pair, baseTipSha: originalStop.baseTipSha,
    fixes: [{ kind: "code", findingIds: [finding.findingId] }, { kind: "criteria", pass: 1, findingIds: ["coverage:F1"] }],
  } } } } });
  const accepted = readResult(await f.review(["stop"], { schemaVersion: 1, action: "accept", offerReference: approved.payload.stopOffer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The code and criteria fix reads.", reason: "Accept both readings as unconfirmed." } }), 0);
  expect(accepted).toMatchObject({ state: "owner-accepted", payload: {
    decision: { choice: { offer: { baseTipSha: originalStop.baseTipSha } } }, acceptedRisk: {
    unconfirmedCriteria: first.payload.stopUnconfirmedCriteria,
    fixes: approved.payload.stopOffer.payload.offer.fixes,
  } } });
  expect(await listAdversarialPasses(f.store, f.owner, "criteria")).toHaveLength(1);
}, caseLimitMs);

it("asks what a criteria fix changes once the design unit is published, at a head its pull request does not show", async () => {
  const f = await checkout("", "claimed");
  const ask = readResult(await f.review(["respond"], await criteriaOnlyLook(f, "skipped")), 0);
  expect(ask, JSON.stringify(ask)).toMatchObject({ state: "awaiting-approval",
    payload: { postPublicationFixQuestions: [{ read: "criteria", findingId: "coverage:F1" }] } });
  expect(ask.continuation.supply).toContainEqual(expect.objectContaining({ path: ["reply", "postPublicationFixAnswers"] }));
}, caseLimitMs);

it.each(["clean", "skipped", "reader lost"] as const)("launches an approved fix round (code read: %s)", async code => {
  const f = await checkout(code === "skipped" ? "" : "codex-pr, delegated-agent", "open");
  const look = await criteriaOnlyLook(f, code === "skipped" ? code : "clean");
  const request = code === "reader lost" ? { ...look, localCodeReaderUnavailable: true } : look;
  const ask = readResult(await f.review(["respond"], request), 0);
  const reader = ask.payload.criteriaFixRead.code;
  expect(reader === null ? null : { kind: reader.kind, source: reader.source ?? reader.sources[0] }).toEqual({ clean: { kind: "local", source: "delegated-agent" }, skipped: null,
    "reader lost": { kind: "hosted", source: "codex-pr" } }[code]);
  expect(ask.payload.postPublicationFixQuestions).toEqual([{ read: "criteria", findingId: "coverage:F1" }]);
  const { reference, revision } = ask.payload.ask;
  const release = readResult(await f.review(["respond"], { ...request, reply: { action: "approve", reference, revision,
    groupIds: ["coverage"], approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" },
    postPublicationFixAnswers: [{ read: "criteria", findingId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: true }],
  } }), 0);
  const { fixRound, commitMessage } = release.payload as { fixRound: string; commitMessage: string };
  expect(release).toMatchObject({ state: "ready-to-fix", continuation: { argv: ["arc", "review", "launch", "-"],
    stdin: { schemaVersion: 1, purpose: "follow-up", fixRound }, supply: [{ path: ["sizedAt"] },
      { path: ["marks"], detail: expect.stringContaining("Otherwise an empty list") }],
    reference: { value: fixRound } } });
  expect(commitMessage).toMatch(/^fix: apply 1 approved review fix\n\nCriteria pass 1:\n- coverage:F1: criteria \/ fix\n\nContext: tasks-shared-ask\.md \(code review\)$/u);
  await writeFile(join(f.cwd, "src", "report-check.ts"), "export const checked = true;\n");
  await f.git("add", "src");
  const file = join(f.cwd, ".git", "FIX_MESSAGE");
  await writeFile(file, `${commitMessage}\n`);
  expect((await f.cli(["check", "commit-msg", file])).exitCode).toBe(0);
  await f.git("commit", "-F", file);
  const headSha = await f.git("rev-parse", "HEAD");
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha } }), 0);
  // respond records no criteria fix, so the round sent there names its launch as the remedy
  const respondRefused = readResult(await f.review(["respond"], { schemaVersion: 1, fixRound }), 1);
  expect(respondRefused, JSON.stringify(respondRefused)).toMatchObject({
    error: { message: expect.stringContaining("releases only criteria fixes") },
    remedy: { argv: ["arc", "review", "launch", "-"] },
  });
  const launchInput = { ...release.continuation.stdin, ...launchSizing(sizing), marks: [] };
  const launchArgv = withResultJson(release.continuation.argv.slice(1));
  const launched = readResult(await f.cli(launchArgv, launchInput), 0);
  expect("owedCodeRead" in launched.payload.launch, "expected a hosted read only where the local reader is lost").toBe(code === "reader lost");
  if (code === "clean") expect(release.continuation.stdin).toMatchObject({ codeSource: "delegated-agent" });
  expect(respondRefused.remedy.stdin).toEqual(release.continuation.stdin);
  // a reader lost only after the approval is carried too, so the launch brings the choice of another back to the Owner
  if (code === "clean") {
    expect(readResult(await f.review(["respond"], { schemaVersion: 1, fixRound, localCodeReaderUnavailable: true }), 1))
      .toMatchObject({ remedy: { stdin: { codeSource: "delegated-agent", localCodeReaderUnavailable: true } } });
  }
  // the fix changed no criterion, so the launch keeps the earlier mark
  expect(launched, JSON.stringify(launched)).toMatchObject({ state: "recorded", payload: { launch: {
    criteriaMarking: "re-mark-after-read", criteria: [{ state: "[x]", evidence: reviewed }],
    binding: { singleton: { headSha } }, criteriaFixWitness: { pass: 1, findingIds: ["coverage:F1"] }, criteriaRead: { fixesOf: 1 },
    postPublicationFixes: [{ fixId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: true }],
  } } });
  expect(launched.payload.design).toMatchObject([{ part: "spec", version: expect.any(String), content: expect.any(String) }]);
  const replay = readResult(await f.cli(launchArgv, launchInput), 0);
  expect(replay).toMatchObject({ state: "recorded", payload: {
    launch: { id: launched.payload.launch.id }, design: launched.payload.design,
  } });
}, caseLimitMs);

it("prints the criteria read handed off by a launch in text mode", async () => {
  const f = await checkout();
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha: f.headSha } }), 0);
  const result = await f.cli(["review", "launch", "-"], { schemaVersion: 1, ...launchSizing(sizing), purpose: "criteria-walk",
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: reviewed, deviation: null }] });
  expect(result.exitCode, result.stderr).toBe(0);
  expect((await listReviewLaunches(f.store, f.owner)).at(-1)?.value).toHaveProperty("criteriaRead");
  expect.soft(result.stdout).toContain("criteria read");
  expect(result.stdout).not.toMatch(/Nothing is left to run|Next: none/u);
}, caseLimitMs);

async function criteriaOnlyLook(f: Fixture, code: "clean" | "skipped") {
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha: f.headSha } }), 0);
  const launch = { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up",
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: reviewed, deviation: null }] };
  let prepared: Awaited<ReturnType<typeof prepareRead>> | undefined;
  if (code === "clean") {
    const local = localPrepareRequest();
    prepared = await prepareRead(f.review, { ...local, routingFacts: { ...local.routingFacts, reviewRisk: "sensitive" },
      launch }, "complete");
  } else {
    expect(readResult(await f.review(["launch"], launch), 0)).toMatchObject({ state: "recorded" });
  }
  const launched = (await listReviewLaunches(f.store, f.owner)).at(-1)?.value;
  if (launched === undefined || !("criteriaRead" in launched)) throw new Error("Expected an admitted criteria read");
  const { rubric, pass, report } = adversarialPassFixture("criteria");
  const request = {
    schemaVersion: 1, source: { kind: "criteria", launchId: launched.id,
      findings: [criteriaFinding("coverage:F1", "Exercise the missing condition.")],
      record: { rubric, pass, report, stopReason: null } },
    groups: [{ groupId: "coverage", read: "criteria", title: "Coverage", findingIds: ["coverage:F1"] }],
  };
  if (prepared !== undefined) {
    const refused = readResult(await f.review(["respond"], request), 1);
    expect(refused).toMatchObject({ error: { message: expect.stringContaining("is still pending") } });
    await attestRead(f.review, prepared, "clean-code-sibling");
  }
  return request;
}

it.each(["clean", "skipped"] as const)("uses the criteria read as the ask source with a %s code sibling", async code => {
  const f = await checkout(code === "clean" ? "delegated-agent" : "");
  const request = await criteriaOnlyLook(f, code);
  const publicSchema = await f.cli(["review", "respond", "--schema"]);
  expect(publicSchema.exitCode, publicSchema.stdout + publicSchema.stderr).toBe(0);
  const ask = readResult(await f.review(["respond"], request), 0);
  expect(ask).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval", payload: {
    criteria: { launchId: request.source.launchId, findings: request.source.findings },
    ask: { groups: [{ groupId: "coverage", read: "criteria", readId: request.source.launchId,
      findings: [{ findingId: "coverage:F1", label: "coverage:F1" }] }] },
    dispositionReportText: expect.stringContaining("**Criteria read** · 1 finding"),
    criteriaFixRead: { criteria: "bounded", code: code === "clean" ? { kind: "local", source: "delegated-agent" } : null },
    passBudget: { completePasses: code === "clean" ? 1 : 0, ceiling: 4 },
  } });
  expect(ask.payload.dispositionReportText).toContain(code === "clean" ? "**Code read** · 0 findings" : "**Code read** · skipped");
  const codeFixRead = code === "clean" ? "a short local code read by the delegated agent" : "no code read";
  expect(ask.payload.dispositionReportText).toContain(
    `**Decisions**\n\n**Recommended: Read the fixes.**\n\n- After the fix: a bounded criteria read and ${codeFixRead}.`);
  expect(ask.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  const written = readResult(await f.review(["respond"], { ...request, writeUps: ["coverage"] }), 0);
  expect(written).toMatchObject({ state: "write-ups-rendered", nextAction: "none" });
  expect(written.payload.writeUpText).toMatch(/^### coverage:F1 — [\s\S]*\*\*Action:\*\* Exercise the missing condition\./u);
  expect(ask.payload.dispositionReportText).toContain(written.payload.writeUpText);
  const long = { ...request, groups: undefined, source: { ...request.source,
    findings: Array.from({ length: 26 }, (_, index) => criteriaFinding(`C${index + 1}`, "Leave it.", { disposition: "reject", trigger: "contrived" })) } };
  const { dispositionReportText: tables } = readResult(await f.review(["respond"], long), 0).payload;
  expect(tables.match(/^\| C\d+ \| /gmu)).toHaveLength(26);
  expect(tables).not.toMatch(/^### /mu);
  expect(tables).toContain("This look has 26 findings, so their write-ups are left out. Ask for any of them by number, or all of them.\n\n");
  expect(tables).toContain("**Decisions**\n\n**Recommended: Approve these answers.** None asks for a fix, so no fix needs a read.");
  const { reference, revision } = ask.payload.ask;
  const change = { read: "criteria", findingId: "coverage:F1", disposition: "fix", recommendation: "Add the direct coverage check." };
  const edit = readResult(await f.review(["respond"], { ...request, reply: { action: "revise", reference, revision, change } }), 0);
  expect(edit.payload.ask).toMatchObject({ reference, edits: [change] });
  expect(edit.payload.ask.revision).not.toBe(revision);
  const edited = { ...request, edits: edit.payload.ask.edits };
  const reply = { action: "approve", reference, revision, groupIds: ["coverage"],
    approval: { approvedBy: identity, approvedAt: "2026-11-01T18:00:00Z" } };
  const stale = readResult(await f.review(["respond"], { ...edited, reply }), 1);
  expect(stale).toMatchObject({ error: { message: expect.stringContaining(revision) },
    remedy: { argv: ["arc", "review", "respond", "-"], stdin: edited } });
  expect(await listAdversarialPasses(f.store, f.owner, "criteria")).toHaveLength(0);
  const reissued = readResult(await f.cli(withResultJson(stale.remedy.argv.slice(1)), stale.remedy.stdin), 0);
  expect(reissued).toEqual(edit);
  const approved = { ...edited, reply: { ...reply, revision: reissued.payload.ask.revision } };
  const interrupted = await f.review(["respond"], approved, await interruptedWrite(f.cwd, "review/adversarial-pass"));
  expect(interrupted.exitCode).not.toBe(0);
  expect(interrupted.stdout + interrupted.stderr).toContain("Interrupted after review/adversarial-pass");
  const records = await listAdversarialPasses(f.store, f.owner, "criteria");
  expect(records).toMatchObject([{ pass: { launchId: request.source.launchId, dispositions: [
    { findingId: "coverage:F1", action: "fix", account: expect.stringContaining(change.recommendation) },
  ] } }]);
  const release = readResult(await f.review(["respond"], approved), 0);
  expect(release).toMatchObject({ state: "ready-to-fix", nextAction: "apply-fix", payload: {
    criteriaRecord: { key: records[0]?.key, version: records[0]?.version }, criteriaFixFindingIds: ["coverage:F1"],
  } });
  expect(readResult(await f.review(["respond"], approved), 0)).toEqual(release);
  expect(await listAdversarialPasses(f.store, f.owner, "criteria")).toEqual(records);
  expect(await f.ports.evidence.list()).toMatchObject({ status: "complete", records: [] });
}, caseLimitMs);

it("keeps the offered base tip for a criteria stop when the fix needs a complete hosted read", async () => {
  const f = await hostedCheckout(undefined, 1, "singleton");
  const requested = requestResult(await f.request({ launch: await f.launchInput() }));
  await f.deliverReceipt({});
  expect(readResult(await f.awaitReview(requested.action), 0)).toMatchObject({ state: "clean" });
  const launch = (await f.launches()).at(-1)?.value;
  if (launch === undefined || !("criteria" in launch)) throw new Error("Expected the joined criteria launch");
  const { rubric, pass, report } = adversarialPassFixture("criteria");
  const request = { schemaVersion: 1, source: { kind: "criteria", launchId: launch.id,
    findings: [criteriaFinding("coverage:F1", "Exercise the missing condition.")],
    record: { rubric, pass, report, stopReason: null } } };
  const ask = readResult(await f.respond(request), 0);
  expect(ask).toMatchObject({ state: "awaiting-approval", payload: {
    passBudget: { completePasses: 1, ceiling: 1 },
    criteriaFixRead: { criteria: "bounded", code: { kind: "hosted", sources: ["codex-pr"], coverage: "complete" } },
    laneOffer: { critical: 0, major: 0, acceptedStop: true,
      completePass: { sources: ["codex-pr"], ceilingOverrideRequired: true,
        authorizationCommand: "arc review status --additional-pass once the pull request is open" } },
    stopPreview: { offer: { pair: { headSha: f.headSha, diffBaseSha: f.mergeBase } }, criteriaFixFindingIds: ["coverage:F1"] },
    dispositionReportText: expect.stringContaining("Run another complete review past the limit."),
  } });
  const originalStop = ask.payload.stopPreview.offer;
  expect(ask.payload.dispositionReportText).toContain(
    "After the fix: a bounded criteria read and a complete pull-request review by Codex past the limit.");
  expect(ask.payload.dispositionReportText).toContain(
    `The stop is measured from ${originalStop.baseRef} at ${f.mergeBase.slice(0, 8)}, relies on the session's record of what the fixes changed, and excludes later pull-request findings.`);
  await f.advanceBase();
  const approved = readResult(await f.respond({ ...ask.continuation.stdin, reply: { ...ask.continuation.stdin.reply, groupIds: ["criteria"],
    approval: { approvedBy: hostedIdentity, approvedAt: "2026-11-01T18:00:00Z" },
    postPublicationFixAnswers: [{ read: "criteria", findingId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: false }],
  } }), 0);
  expect(approved).toMatchObject({ state: "ready-to-fix", payload: { ask: { revision: ask.payload.ask.revision },
    fixRound: expect.any(String), stopOffer: { payload: { offer: {
    pair: originalStop.pair, baseTipSha: originalStop.baseTipSha, fixes: [{ kind: "criteria", pass: 1, findingIds: ["coverage:F1"] }],
  } } } } });
  // the stop takes the reply's answers from the round, where no launch follows the fix
  const accept = { schemaVersion: 1, action: "accept", offerReference: approved.payload.stopOffer.payload.offerReference, fixRound: approved.payload.fixRound,
    judgment: { mode: "owner-accepted", covers: "The criteria and code reads after the fix.", reason: "Accept the unconfirmed criterion." } };
  const round = parseReviewFixRound(approved.payload.fixRound);
  const otherFixes = bindReviewFixRound({ ...round, criteria: { pass: 2, findingIds: ["coverage:F1"] } });
  const mismatched = readResult(await f.stop({ ...accept, fixRound: otherFixes }), 1);
  expect(mismatched.error.message).toContain("The fix round names fixes or an owner this stop's offer does not.");
  expect(mismatched.remedy.text).toContain("with that round's fixRound");
  const differing = readResult(await f.stop({ ...accept, judgment: { ...accept.judgment,
    postPublicationFixes: [{ fixId: "coverage:F1", shippedOutcomeChanged: true, addsDeferral: false }] } }), 1);
  expect(differing.error.message).toContain("The judgment's postPublicationFixes differ from the fix round's answers.");
  expect(differing.remedy.text).toContain("Leave the answers to the fix round");
  // each remedy is the acceptance with the release's own round and no answers of its own
  const accepted = readResult(await f.stop(accept), 0);
  expect(accepted).toMatchObject({ state: "owner-accepted", payload: { acceptedRisk: {
    unconfirmedCriteria: ask.payload.stopUnconfirmedCriteria,
  } } });
  expect(accepted.payload.decision.choice.postPublicationFixes)
    .toEqual([{ fixId: "coverage:F1", shippedOutcomeChanged: false, addsDeferral: false }]);
  expect(readResult(await f.stop(accept), 0)).toEqual(accepted);
}, caseLimitMs);

it("joins hosted and criteria findings from the same launch in one question", async () => {
  const f = await hostedCheckout(undefined, 4, "singleton");
  const requested = requestResult(await f.request({ launch: await f.launchInput() }));
  await f.deliverReceipt({ finding: true });
  const hosted = readResult(await f.awaitReview(requested.action), 0);
  expect(hosted).toMatchObject({ state: "findings", responseSourceRef: expect.any(String) });
  const codeFinding = hosted.findings[0];
  const launch = (await f.launches()).at(-1)?.value;
  expect(launch).toMatchObject({ criteriaRead: expect.any(Object) });
  if (launch === undefined) throw new Error("Expected the joined launch");
  const { rubric, pass, report } = adversarialPassFixture("criteria");
  const criteria = { launchId: launch.id, record: { rubric, pass, report, stopReason: null },
    findings: [criteriaFinding("missing-coverage", "Exercise the missing case.")] };
  const criteriaOnly = readResult(await f.respond({ schemaVersion: 1, source: { kind: "criteria", ...criteria } }), 1);
  expect(criteriaOnly.error.message).toContain("joint proposal");
  const proposal = jointProposal({ kind: "hosted", attemptRef: hosted.responseSourceRef }, criteria, "major", codeFinding);
  const ask = readResult(await f.respond(proposal), 0);
  expect(ask).toMatchObject({ state: "awaiting-approval", payload: { ask: { groups: [
    { read: "code", findings: [{ findingId: codeFinding.findingId }] },
    { read: "criteria", readId: launch.id, findings: [{ findingId: "missing-coverage" }] },
  ] }, postPublicationFixQuestions: expect.arrayContaining([{ read: "code", findingId: codeFinding.findingId }]) } });
  expect(ask.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  expect(ask.payload.dispositionReportText).toContain("Code F1: Does this fix change a shipped outcome or add a deferral?");
  const release = readResult(await f.respond({ ...ask.continuation.stdin, reply: {
    ...ask.continuation.stdin.reply, groupIds: ["code", "criteria"],
    approval: { approvedBy: hostedIdentity, approvedAt: "2026-11-01T18:00:00Z" },
    postPublicationFixAnswers: ask.payload.postPublicationFixQuestions.map((question: object) =>
      ({ ...question, shippedOutcomeChanged: false, addsDeferral: false })),
  } }), 0);
  expect(release).toMatchObject({ state: "ready-to-fix", payload: {
    criteriaRecord: { key: { number: 1 } }, fixAuthorization: { authorizedFindingIds: [codeFinding.findingId] },
  } });
}, caseLimitMs);

async function pendingRepairRead(f: Fixture) {
  const request = localPrepareRequest();
  const prepare = async (headSha: string, coverage: "complete" | "incremental") => {
    const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
      target: { kind: "change-set", baseRef: "main", diffBaseSha: f.diffBaseSha, headSha } }), 0);
    let prepareRequest: unknown;
    const prepared = await prepareRead((args, input) => {
      prepareRequest = input;
      return f.review(args, input);
    }, { ...request, routingFacts: { ...request.routingFacts, reviewRisk: "sensitive" },
      launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true,
        marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: reviewed, deviation: null }] } }, coverage);
    return { prepared, prepareRequest };
  };
  const { prepared: original } = await prepare(f.headSha, "complete");
  await attestRead(f.review, original, "initial-findings", [finding]);
  const approved = await approveScenarioFindings(f, original, identity, [{
    findingId: finding.findingId, verificationRefs: [finding.locus], verifiedSeverity: "minor", disposition: "fix",
  }]);
  await writeFile(join(f.cwd, reviewed), "export const report = false;\n");
  await f.git("add", reviewed);
  await f.git("commit", "-m", "Apply the repair");
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", f.headSha, "--json"]), 0);
  expect(readResult(await f.review(["respond"], { ...approved.request, verifiedFix: { checkResult } }), 0))
    .toMatchObject({ state: "singleton-advanced" });
  return prepare(await f.git("rev-parse", "HEAD"), "incremental");
}

it.each(["accept", "rerun"] as const)("can %s an exact separation failure in the fix read after reopening the ask", async action => {
  const f = await checkout();
  const { prepared, prepareRequest } = await pendingRepairRead(f);
  const independent = localReviewResult(prepared, "independent-repair-check", []);
  const refusal = { ...localReviewResult(prepared, "exposed-repair-check", [],
    evaluatorDisclosure({ given: [{ kind: "author-conclusions", note: "The repair covers the branch." }] })), ...continuation(prepared) };
  const stopped = readResult(await f.review(["local", "attest"], refusal), 0);
  expect(stopped).toMatchObject({ state: "separation-failure", nextAction: "accept-or-rerun" });
  const pendingLocalAttestation = { ...refusal, schemaVersion: 1 };
  const request = { schemaVersion: 1, pendingLocalAttestation };
  const publicSchema = await f.cli(["review", "respond", "--schema"]);
  expect(publicSchema.exitCode, publicSchema.stdout + publicSchema.stderr).toBe(0);
  expect(publicSchema.stdout.includes('"pendingLocalAttestation"'), "expected the separation request in the public schema").toBe(true);
  const registry = createProductionSchemaRegistry();
  const publicResult = registry.get("review-respond-envelope");
  if (publicResult === undefined) throw new Error("Expected the registered Respond envelope");
  if (action === "rerun") {
    const ordinary = await f.review(["respond"], { schemaVersion: 1,
      pendingLocalAttestation: { ...independent, ...continuation(prepared) } });
    expect(readResult(ordinary, 1)).toMatchObject({ error: { message: expect.stringContaining("can be attested") } });
    expect(await f.ports.outcomes.read(prepared.operationId)).toBeNull();
  }
  // the attestation's printed continuation is the response request composed here; the response embeds the bare stop
  const { continuation: answer, ...stop } = stopped;
  expect(answer).toMatchObject({ argv: ["arc", "review", "respond", "-"], stdin: request });
  const first = readResult(await f.review(["respond"], request), 0);
  expect(first).toMatchObject({ state: "separation-failure", nextAction: "accept-or-rerun",
    payload: { stop, dispositionReportText: expect.stringContaining(stopped.payload.disclosureLine) },
    continuation: { awaits: "owner-decision", reference: { value: first.payload.ask.reference } } });
  expect(first.payload.dispositionReportText).not.toMatch(reviewReportIdentity);
  expect(first.payload.dispositionReportText).toContain("Accept this result or rerun the review with an independent evaluator.");
  expect(publicResult.parse(first)).toEqual(first);
  const resumed = readResult(await f.review(["respond"], request), 0);
  expect(resumed).toEqual(first);
  const { reference, revision } = resumed.payload.ask;
  const reply = { action, reference, revision, ...(action === "accept" ? {
    acceptedBy: identity, acceptedAt: "2026-11-01T18:00:00Z",
  } : { prepareRequest }) };
  const result = readResult(await f.review(["respond"], { ...request, separationReply: reply }), 0);
  expect(publicResult.parse(result)).toEqual(result);
  if (action === "accept") {
    expect(result).toMatchObject({ state: "local-result-accepted", nextAction: "reduce" });
  } else {
    expect(result).toMatchObject({ state: "rerun-local-review", nextAction: "prepare-local-review" });
    expect(readResult(await f.review(["local", "prepare"], result.payload.prepareInput), 0))
      .toMatchObject({ state: "ready", nextAction: "launch-review", payload: { operationId: prepared.operationId } });
    expect(readResult(await f.review(["local", "attest"], { ...independent, ...continuation(prepared) }), 0))
      .toMatchObject({ state: "attested-current", nextAction: "reduce" });
  }
  expect(readResult(await f.review(["reduce"], { schemaVersion: 1, ...continuation(prepared) }), 0))
    .toMatchObject({ state: "advisory-complete" });
}, caseLimitMs);
