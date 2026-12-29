/**
 * the judgments a landing's printed review steps ask the caller to supply, and the session's own acts between them.
 *
 * a printed continuation names what the caller adds at each `supply` path: the evaluator's result, the author's
 * proposal and report, the Owner's approval, a fix's check, a merge method. `follow` runs each printed command in turn
 * with those values, and lets a case act where a session acts unprompted: commit an approved fix, or wait for a
 * pull-request reviewer to deliver.
 *
 * @module
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect } from "vitest";
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { cleanCriteriaValues, cleanResult, namedCommand, type LandingDriver, type Printed } from "./landing-driver.js";
import type { Continuation } from "./review-continuation-walk.js";
import type { LocalPreparePayload } from "./review-protocol.js";

/** the Owner's approval, as an ask's reply carries it */
export const ownerApproval = { approvedBy: "test-user", approvedAt: "2026-12-24T10:00:00Z" };
/** the one finding a local evaluator reports, on the change's first line */
export const localFinding = { findingId: "default-value", severity: "minor" as const };

/** an evaluator's result for a prepared read that reports one finding at a path */
export function findingsResult(prepared: LocalPreparePayload, runId: string, path: string,
  severity: "minor" | "major" = localFinding.severity) {
  return { ...cleanResult(prepared, runId), result: "findings", disclosure: evaluatorDisclosure(),
    findings: [{ findingId: localFinding.findingId, severity, locus: `${path}:1`, evidenceUrlOrId: `review:${localFinding.findingId}` }] };
}

/** the author's proposal to fix each finding, verified at its source */
export function fixProposal(findingIds: readonly string[], path: string, severity: "minor" | "major") {
  return { severityGatingPolicy: { minorGating: "record-only" }, findings: findingIds.map(findingId => ({ findingId,
    sourceVerification: "verified", verifiedSeverity: severity, disposition: "fix", title: "Correct the default",
    issue: "The default should be false.", rationale: "The checked source confirms the wrong default.",
    recommendation: "Set the default to false.", verificationRefs: [path], openQuestions: [] })) };
}

/** the finding identities and grade a printed result reports, from a hosted verdict or the attested local finding */
function reportedFindings(result: Printed, local: "minor" | "major"): { ids: string[]; severity: "minor" | "major" } {
  const hosted = result.findings as { findingId: string; severity: string }[] | undefined;
  if (Array.isArray(hosted) && hosted.length > 0) {
    return { ids: hosted.map(entry => entry.findingId), severity: hosted.some(entry => entry.severity !== "minor") ? "major" : "minor" };
  }
  return { ids: [localFinding.findingId], severity: local };
}

/** the author's proposal and report for the findings a result names, as `review respond` takes them */
export function responseFor(result: Printed, path: string, local: "minor" | "major" = localFinding.severity):
{ proposal: unknown; report: unknown } {
  const { ids, severity } = reportedFindings(result, local);
  const proposal = fixProposal(ids, path, severity);
  return { proposal, report: (withReviewReport({ proposal }) as { report: unknown }).report };
}

/** the merge method `arc review merge-method resolve` validates for the checkout */
export async function validatedMergeMethod(d: LandingDriver) {
  const resolved = await d.cli(["review", "merge-method", "resolve"]);
  expect(resolved.exitCode, resolved.stdout + resolved.stderr).toBe(0);
  const { method, policyFingerprint } = JSON.parse(resolved.stdout) as { method: string; policyFingerprint: string };
  return { method, policyFingerprint };
}

/** what a case's reads return, and what its Owner and author add */
export interface ReadScript {
  /** the evaluator's result for each prepared local read, in order; clean once the list runs out */
  local: ("clean" | "findings")[];
  /** the grade of what a local read finds, minor unless the case says major */
  severity?: "minor" | "major";
  /** the path the change's finding and fix touch */
  path: string;
  /** the change set's routing judgments, as the review's entry was composed from */
  routingFacts: object;
  /** the launch the next read takes, sized at the head */
  launch(): Promise<object>;
  /** the session's judgment that the configured local reader cannot run, where a response asks for it */
  localCodeReaderUnavailable?: true;
  /** whether the Owner's reply to a disposition ask takes the complete pass past the ceiling that the ask offers */
  takesPassPastCeiling?: true;
}

/** the grant a supplied member's own description spells out */
function offeredGrant(command: Continuation | undefined, path: string): Record<string, unknown> {
  const { detail = "" } = command?.supply?.find(entry => entry.path.join(".") === path) ?? {};
  return JSON.parse(detail.slice(detail.indexOf("{"), detail.lastIndexOf("}") + 1)) as Record<string, unknown>;
}

/**
 * the values a printed command asks the caller to supply, read from the result that names it.
 *
 * @param d - The landing's driver.
 * @param script - What the reads return.
 * @returns A function from a printed result to the values its command takes.
 */
export function suppliedValues(d: LandingDriver, script: ReadScript) {
  let prepared = 0;
  /** each local read the evaluator answered, by its operation and outcome, which the lane's progress names */
  const reads: { operationId: string; outcome: "clean" | "findings" }[] = [];
  const values = async (result: Printed): Promise<Record<string, unknown>> => {
    const command = namedCommand(result);
    const paths = (command?.supply ?? []).map(entry => entry.path.join("."));
    // a criteria read's result takes its rubric, pass, stop reason and report string together
    const supplied: Record<string, unknown> = paths.includes("rubric") ? cleanCriteriaValues() : {};
    // one launch is sized once, however many of its members the command asks for
    let sized: Promise<object> | undefined;
    const launched = () => sized ??= script.launch();
    for (const path of paths.filter(entry => !Object.hasOwn(supplied, entry))) {
      if (path === "evaluatorIdentity") supplied[path] = "reviewer-1";
      else if (path === "routingFacts") supplied[path] = script.routingFacts;
      else if (path === "launch") supplied[path] = await launched();
      // a prepared read carries its launch beneath it, and a launch entered on its own takes the members itself
      else if (/^(?:launch\.)?(?:marks|sizedAt)$/u.test(path)) {
        const launch = await launched() as { marks: unknown; sizedAt: unknown };
        supplied[path] = path.endsWith("marks") ? launch.marks : launch.sizedAt;
      }
      else if (path === "coverageAdmission") {
        const { choices } = (result.payload as { coverageSelectionAction: { choices: { requestedCoverage: string }[] } })
          .coverageSelectionAction;
        supplied[path] = choices.find(choice => choice.requestedCoverage === "complete");
      } else if (path === "result") {
        const payload = result.payload as LocalPreparePayload;
        const outcome = script.local[prepared] ?? "clean";
        prepared += 1;
        reads.push({ operationId: payload.operationId, outcome });
        supplied[path] = outcome === "clean" ? cleanResult(payload, `read-${String(prepared)}`)
          : findingsResult(payload, `read-${String(prepared)}`, script.path, script.severity);
      } else if (path === "criteria.record") supplied[path] = cleanCriteriaValues();
      else if (path === "criteria.dispositions") supplied[path] = [];
      else if (/^(?:launch\.)?localCodeReaderUnavailable$/u.test(path)) supplied[path] = script.localCodeReaderUnavailable;
      else if (path === "proposal" || path === "report") Object.assign(supplied, responseFor(result, script.path, script.severity));
      else if (path === "reply.groupIds") {
        supplied[path] = (result.payload as { ask: { groups: { groupId: string }[] } }).ask.groups.map(group => group.groupId);
      } else if (path === "reply.approval") supplied[path] = ownerApproval;
      // no fix these cases make after publication changes a shipped outcome or adds a deferral
      else if (path === "reply.postPublicationFixAnswers") {
        supplied[path] = (result.payload as { postPublicationFixQuestions: { read: string; findingId: string }[] })
          .postPublicationFixQuestions.map(({ read, findingId }) => ({ read, findingId, shippedOutcomeChanged: false, addsDeferral: false }));
      }
      // the ask names the Owner's grant whole, and the Owner takes it only where the case says so
      else if (path === "reply.policyRequest.ceilingOverride" || path === "reply.conditionalNextPassAuthorization") {
        const grant = script.takesPassPastCeiling === true ? offeredGrant(command, path) : undefined;
        supplied[path] = path.endsWith("ceilingOverride") || grant === undefined ? grant : { authorizedBy: ownerApproval.approvedBy, ...grant };
      } else if (path === "verifiedFix.checkResult") {
        const { oldHeadSha } = (result.payload as { fixAuthorization: { oldHeadSha: string } }).fixAuthorization;
        const checked = await d.cli(["check", "new-head", "--from", oldHeadSha, "--json"]);
        expect(checked.exitCode, checked.stdout + checked.stderr).toBe(0);
        supplied[path] = JSON.parse(checked.stdout);
      } else if (path === "mergeMethod") supplied[path] = await validatedMergeMethod(d);
      else if (path.startsWith("approval.")) supplied[path] = ownerApproval[path === "approval.approvedBy" ? "approvedBy" : "approvedAt"];
      else if (path === "judgment.covers") supplied[path] = "The review this head still owes.";
      else if (path === "judgment.reason") supplied[path] = "No reader can run here; the Owner accepts the review risk.";
      else throw new Error(`The walk supplies nothing at ${path}: ${JSON.stringify(command)}`);
    }
    return supplied;
  };
  return Object.assign(values, { reads });
}

/**
 * run the commands each result names, in fresh processes, until a result names none or the case stops at one.
 *
 * @param d - The landing's driver.
 * @param start - The result whose command runs first.
 * @param options - The supplied values; the session's own act before a step, which may return `stop` to end the walk
 *   at that result, or the result it reached by running the step itself; and the most steps the walk may take.
 * @returns The last result the walk reached.
 */
export async function follow(d: LandingDriver, start: Printed, options: {
  values(result: Printed): Promise<Record<string, unknown>>;
  before?(result: Printed): Promise<"stop" | Printed | undefined>;
  limit?: number;
}): Promise<Printed> {
  let current = start;
  for (let step = 0; step < (options.limit ?? 24); step += 1) {
    if (namedCommand(current) === undefined) return current;
    const acted = await options.before?.(current);
    if (acted === "stop") return current;
    // a session's act that ran the step itself hands back the result it reached
    const next = acted ?? await d.next(current, await options.values(current));
    if (next === undefined) return current;
    current = next;
  }
  throw new Error(`The walk did not end within its limit: ${JSON.stringify(d.arms)}`);
}

/**
 * a pull-request reviewer whose every request is answered once the case delivers it, clean or with one finding at the
 * pull request's head; every other host read passes to the host beneath.
 *
 * @param directory - Where the reviewer's `gh` is written.
 * @param below - The directory of the `gh` it passes other reads to, and that host's `PATH`.
 * @param target - The repository and pull request it answers for.
 * @returns The environment that puts the reviewer first, and the delivery of its latest review.
 */
export async function installPassReviewer(directory: string, below: { directory: string; env: { PATH: string } },
  target: { repository: string; pull: number }) {
  await mkdir(directory, { recursive: true });
  const pull = `repos/${target.repository}/pulls/${String(target.pull)}`;
  const issue = `repos/${target.repository}/issues/${String(target.pull)}/comments`;
  const url = `https://github.com/${target.repository}/pull/${String(target.pull)}`;
  const deliveries = join(directory, "deliveries.json");
  const requests = join(directory, "requests.json");
  const host = join(below.directory, "gh");
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2);
const print = value => console.log(JSON.stringify(value));
// each request and its answer is a minute after the one before, so every answer follows the request it answers
const at = (request, second) => new Date(Date.UTC(2026, 11, 24, 10, request, second)).toISOString().replace(".000Z", "Z");
const delivered = fs.existsSync(${JSON.stringify(deliveries)}) ? JSON.parse(fs.readFileSync(${JSON.stringify(deliveries)}, "utf8")) : [];
const sent = fs.existsSync(${JSON.stringify(requests)}) ? JSON.parse(fs.readFileSync(${JSON.stringify(requests)}, "utf8")) : [];
const rabbit = entry => sent[entry.request]?.body.startsWith("@coderabbitai");
const bot = { user: { id: 199175422 }, performed_via_github_app: { id: 1144995 } };
if (args[0] === "api" && args[1] === "user") print({ id: 123 });
else if (args[0] === "api" && args[1] === ${JSON.stringify(issue)} && args.includes("POST")) {
  const sequence = sent.length;
  const body = args.find(arg => arg.startsWith("body="))?.slice(5);
  const comment = { node_id: "request-comment-" + sequence, html_url: ${JSON.stringify(url)} + "#issuecomment-" + (100 + sequence),
    body, user: { id: 123 }, created_at: at(sequence, 0), updated_at: at(sequence, 0) };
  fs.writeFileSync(${JSON.stringify(requests)}, JSON.stringify([...sent, comment]));
  print(comment);
}
else if (args[0] === "api" && args[1] === ${JSON.stringify(`${issue}?per_page=100`)}) {
  print([[...sent, ...delivered.filter(entry => entry.finding === undefined && !rabbit(entry)).map(entry => ({ ...bot, node_id: "review-receipt-" + entry.request,
    html_url: ${JSON.stringify(url)} + "#issuecomment-" + (500 + entry.request),
    body: "Codex Review: Did not find any major issues\\nReviewed commit: " + entry.head,
    created_at: at(entry.request, 30), updated_at: at(entry.request, 30) }))]]);
}
else if (args[0] === "api" && args[1] === ${JSON.stringify(`${pull}/reviews?per_page=100`)}) {
  const approvals = delivered.filter(entry => rabbit(entry) && entry.finding === undefined).map(entry => ({
    user: { id: 136622811 }, node_id: "review-receipt-" + entry.request,
    html_url: ${JSON.stringify(url)} + "#pullrequestreview-" + (500 + entry.request), state: "APPROVED",
    commit_id: entry.head, submitted_at: at(entry.request, 30), body: "Actionable comments posted: 0",
  }));
  print([[...approvals, ...delivered.filter(entry => entry.finding !== undefined).map(entry => ({ ...bot, node_id: "review-finding-" + entry.request,
    html_url: ${JSON.stringify(url)} + "#pullrequestreview-" + (700 + entry.request), state: "COMMENTED", commit_id: entry.head,
    submitted_at: at(entry.request, 30), body: ["<!-- codex-code-review-finding:v1 -->", "### 💡 Codex Review",
      "https://github.com/${target.repository}/blob/" + entry.head + "/" + entry.finding + "#L1",
      "**<sub><sub>![" + entry.priority + " Badge](https://img.shields.io/badge/" + entry.priority + "-orange)</sub></sub> Verify the default**",
      "The default changes the public result."].join("\\n") }))]]);
}
else if (args[0] === "api" && args[1]?.includes("/check-runs?filter=all")) print([{ check_runs: [] }]);
else if (args[0] === "api" && args[1]?.includes("/statuses?per_page")) print([[]]);
else if (args[0] === "api" && args[1] === "graphql" && args.some(arg => arg.startsWith("query=") && arg.includes("pullRequest(")))
  print({ data: { repository: { pullRequest: { reviewDecision: null,
  reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } }, latestOpinionatedReviews: { nodes: [] } } } } });
else require(${JSON.stringify(host)});
`;
  await writeFile(join(directory, "gh"), script, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(directory, "gh.cjs"), script);
    await writeFile(join(directory, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  const requestCount = () => readFile(requests, "utf8").then(bytes => (JSON.parse(bytes) as unknown[]).length, () => 0);
  return {
    env: { PATH: `${directory}${delimiter}${below.env.PATH}` },
    /** the requests the reviewer has taken */
    requests: requestCount,
    /** the reviewer answers its latest request at a head, clean or with one finding on a path, major unless the case grades it P2 */
    async deliver(head: string, finding?: string, priority: "P1" | "P2" = "P1") {
      const count = await requestCount();
      const entries = await readFile(deliveries, "utf8").then(text => JSON.parse(text) as object[], (): object[] => []);
      const remaining = entries.filter(entry => !("request" in entry) || entry.request !== count - 1);
      await writeFile(deliveries, JSON.stringify([...remaining, { request: count - 1, head, ...(finding === undefined ? {} : { finding, priority }) }]));
    },
  };
}
