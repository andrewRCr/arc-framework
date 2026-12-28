/** a published hosted-only singleton's owed pull-request review runs from a printed command to its verdict */
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { branch, hostedCheckout, maxPasses, pullRequest, repository, slug } from "../helpers/hosted-admission-e2e.js";
import { writeFakeProgram } from "../helpers/fake-program.js";
import { readResult } from "../helpers/review-closure-e2e.js";
import { expectReading, withResultJson } from "../helpers/review-result-reading.js";
import { runArcWithStdin } from "./helpers.js";

/**
 * answer the merge-readiness reads a checkpoint makes and the pull request read publication makes, and pass every
 * hosted-review read on to the fixture's host, so one pull request serves both
 */
async function installCheckpointHost(fixtureBin: string): Promise<string> {
  const bin = await mkdtemp(join(tmpdir(), "arc-checkpoint-gh-"));
  onTestFinished(() => rm(bin, { recursive: true, force: true }));
  const api = `repos/${repository}`;
  const merge = "a".repeat(40);
  const body = `const { spawnSync } = require("node:child_process");
const args = process.argv.slice(2);
const fixture = (...argv) => spawnSync(process.execPath, [${JSON.stringify(join(fixtureBin, process.platform === "win32" ? "gh.cjs" : "gh"))}, ...argv],
  { encoding: "utf8" });
const pull = () => JSON.parse(fixture("api", ${JSON.stringify(`${api}/pulls/${pullRequest}`)}).stdout);
const path = args[0] === "api" ? args.slice(1).find(arg => !arg.startsWith("-")) : undefined;
const pageInfo = { hasNextPage: false, endCursor: null };
const answers = {
  ${JSON.stringify(api)}: () => ({ allow_merge_commit: true, allow_squash_merge: false, allow_rebase_merge: false }),
  ${JSON.stringify(`${api}/pulls/${pullRequest}`)}: () => ({ ...pull(), mergeable: true, mergeable_state: "clean",
    merge_commit_sha: ${JSON.stringify(merge)} }),
  ${JSON.stringify(`${api}/commits/${merge}`)}: () => { const { base, head } = pull(); return { parents: [{ sha: base.sha }, { sha: head.sha }] }; },
  ${JSON.stringify(`${api}/branches/main`)}: () => ({ protected: false }),
  ${JSON.stringify(`${api}/rules/branches/main?per_page=100`)}: () => [[]],
  graphql: () => ({ data: { repository: { pullRequest: { reviewDecision: null, reviewThreads: { nodes: [], pageInfo },
    latestOpinionatedReviews: { nodes: [] } } } } }),
};
const commitRead = path?.startsWith(${JSON.stringify(`${api}/commits/`)}) ? path.split("?")[0].split("/").at(-1) : undefined;
if (args[0] === "pr" && args[1] === "checks") console.log(JSON.stringify([{ name: "merge-ok", state: "SUCCESS", bucket: "pass" }]));
else if (args[0] === "pr" && args[1] === "view" && args[2] === ${JSON.stringify(String(pullRequest))}) {
  const [{ number, url, state }] = JSON.parse(fixture("pr", "list").stdout);
  console.log(JSON.stringify({ number, url, state, isDraft: false }));
}
else if (commitRead === "check-runs") console.log(JSON.stringify([{ check_runs: [] }]));
else if (commitRead === "statuses") console.log(JSON.stringify([[]]));
else if (path !== undefined && Object.hasOwn(answers, path)) console.log(JSON.stringify(answers[path]()));
else {
  const result = fixture(...args);
  process.stdout.write(result.stdout);
  process.stderr.write(result.stderr);
  process.exitCode = result.status ?? 1;
}
`;
  return writeFakeProgram(bin, "gh", { runtime: "node", body, basePath: process.env.PATH ?? "" });
}

const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"];
const LAUNCH_ARGV = ["arc", "review", "launch", "-"];
const CHECKPOINT_ARGV = ["arc", "integrate", "checkpoint", slug];
const FOLLOW_UP = { schemaVersion: 1, purpose: "follow-up", marks: [], scope: "whole-target" };

type Fixture = Awaited<ReturnType<typeof hostedCheckout>>;
type Run = (argv: readonly string[], stdin?: unknown) => ReturnType<typeof runArcWithStdin>;

/** run each command line as printed, in a fresh process, asking for its JSON result unless its reading is wanted */
async function commandsAt(fixture: Fixture): Promise<Run & { reading: Run }> {
  const env = { PATH: await installCheckpointHost(fixture.bin), GIT_TERMINAL_PROMPT: "0" };
  const input = (stdin: unknown) => stdin === undefined ? "" : JSON.stringify(stdin);
  const run: Run = (argv, stdin) => runArcWithStdin(withResultJson(argv.slice(1)), fixture.cwd, input(stdin), { env });
  return Object.assign(run, { reading: ((argv, stdin) => runArcWithStdin(argv.slice(1), fixture.cwd, input(stdin), { env })) as Run });
}

/** the author's launch at the head, which owes the code read on the pull request */
async function launchOwedRead(fixture: Fixture, run: Run, head = fixture.headSha, whole = false) {
  const launched = readResult(await run(LAUNCH_ARGV, { ...await fixture.launchInput(head), criteriaReaderUnavailable: true,
    ...(whole ? { scope: "whole-target", localCodeReaderUnavailable: true } : {}) }), 0);
  expect(launched, JSON.stringify(launched)).toMatchObject({ state: "recorded", payload: { launch: { owedCodeRead: {} } } });
  return launched.payload.launch as { id: string };
}

/** a printed request, its printed await once the review lands, and the checkpoint after the verdict */
async function requestToVerdict(fixture: Fixture, run: Run, printed: { argv: string[]; stdin: unknown }) {
  const requested = readResult(await run(printed.argv, printed.stdin), 0);
  expect(requested, JSON.stringify(requested)).toMatchObject({ state: "requested" });
  await fixture.deliverReceipt({});
  const verdict = readResult(await run(requested.continuation.argv, requested.continuation.stdin), 0);
  expect(verdict, JSON.stringify(verdict)).toMatchObject({ state: "clean" });
  return readResult(await run(CHECKPOINT_ARGV), 0);
}

const pastClosure = { state: "ready", nextAction: "request-approval", reviewFacts: { closure: { state: "closed" } } };

it.each([false, true])("runs publication's printed review of the owed read to its verdict (whole-target choice: %s)", async whole => {
  const fixture = await hostedCheckout(whole ? "base-drops-reviewed-change" : undefined, maxPasses, "singleton",
    whole ? "codex-pr, delegated-agent" : "codex-pr", whole ? 1 : undefined, false, true);
  const run = await commandsAt(fixture);
  await launchOwedRead(fixture, run, fixture.headSha, whole);
  const titles = await mkdtemp(join(tmpdir(), "arc-checkpoint-open-"));
  onTestFinished(() => rm(titles, { recursive: true, force: true }));
  await writeFile(join(titles, "title"), "Hosted admission\n");
  await writeFile(join(titles, "body"), "Body.\n");
  const opened = readResult(await run(["arc", "review", "change-request", "open", "--head-ref", branch, "--head-sha",
    fixture.headSha, "--title-file", join(titles, "title"), "--body-file", join(titles, "body"), "--source", "codex-pr"]), 0);
  expect(opened, JSON.stringify(opened)).toMatchObject({ state: "open", continuation: { argv: ["arc", "review", "status",
    "--target", JSON.stringify({ repository, headRef: branch, headSha: fixture.headSha }), "--source", "codex-pr"] } });

  const status = readResult(await run([...opened.continuation.argv, ...(whole ? ["--local-code-reader-unavailable"] : [])]), 0);
  expect(status, JSON.stringify(status)).toMatchObject({ nextAction: "review-hosted-request",
    action: { provider: "codex-pr", invocation: { mode: "force", sourceId: "codex-pr" }, launch: FOLLOW_UP } });
  const after = await requestToVerdict(fixture, run, { argv: HOSTED_REQUEST_ARGV, stdin: status.action });
  expect(after, JSON.stringify(after)).toMatchObject(pastClosure);
}, 120_000);

it.each([false, true])("runs the checkpoint's printed review of the owed read to its verdict (whole-target choice: %s)", async whole => {
  const fixture = await hostedCheckout(whole ? "base-drops-reviewed-change" : undefined, maxPasses, "singleton",
    whole ? "codex-pr, delegated-agent" : "codex-pr", whole ? 1 : undefined, false, true);
  const run = await commandsAt(fixture);
  const launch = await launchOwedRead(fixture, run, fixture.headSha, whole);

  const owed = readResult(await run(CHECKPOINT_ARGV), 0);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "blocked", reason: "review-closure-open",
    payload: { closure: { owedOnPullRequest: { launchId: launch.id }, blockers: [{ kind: "code-read-owed" }] } },
    remedy: { argv: HOSTED_REQUEST_ARGV, stdin: { schemaVersion: 1, target: { repository, pullRequest, headSha: fixture.headSha },
      provider: "codex-pr", coverage: "complete", launch: FOLLOW_UP } } });
  // the checkpoint is a read, so its reading is taken again without the flag and prints the same request
  const lines = expectReading(await run.reading(CHECKPOINT_ARGV), owed, 0, "checkpoint reading");
  expect(lines).toContain(`Run: printf '%s\\n' '${JSON.stringify(owed.remedy.stdin)}' | arc review hosted request -`);
  const { stdin, supply } = owed.remedy;
  expect(supply?.map(({ path }: { path: string[] }) => path) ?? [])
    .toEqual(whole ? [["launch", "localCodeReaderUnavailable"]] : []);
  const after = await requestToVerdict(fixture, run, { ...owed.remedy, stdin: whole
    ? { ...stdin, launch: { ...stdin.launch, localCodeReaderUnavailable: true } } : stdin });
  expect(after, JSON.stringify(after)).toMatchObject(pastClosure);
}, 120_000);

it("names no request for a read owed at an earlier head, where the follow-up needs its criteria marked again", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", undefined, false, true);
  const run = await commandsAt(fixture);
  await fixture.git("reset", "--hard", fixture.readTarget.headSha);
  await launchOwedRead(fixture, run, fixture.readTarget.headSha);
  await fixture.git("reset", "--hard", fixture.headSha);

  const owed = readResult(await run(CHECKPOINT_ARGV), 0);
  expect(owed, JSON.stringify(owed)).toMatchObject({ reason: "review-closure-open",
    payload: { closure: { owedOnPullRequest: { headSha: fixture.readTarget.headSha }, blockers: [{ kind: "code-read-owed" }] } },
    remedy: { argv: CHECKPOINT_ARGV } });
  const status = readResult(await run(["arc", "review", "status", "--target",
    JSON.stringify({ repository, headRef: branch, headSha: fixture.headSha }), "--source", "codex-pr"]), 0);
  expect(status, JSON.stringify(status)).toMatchObject({ nextAction: "review-hosted-request" });
  expect(status.action.launch).toMatchObject(FOLLOW_UP);
}, 120_000);
