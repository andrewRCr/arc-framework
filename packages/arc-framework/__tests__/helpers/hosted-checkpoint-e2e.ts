/** a published design unit viewed through the checkpoint and review commands */
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";
import { type hostedCheckout, pullRequest, repository, slug } from "./hosted-admission-e2e.js";
import { writeFakeProgram } from "./fake-program.js";
import { readResult } from "./review-closure-e2e.js";
import { withResultJson } from "./review-result-reading.js";
import { runArcWithStdin } from "../e2e/helpers.js";
import { githubBranchWithoutClassicRules } from "./github-branch-rules.js";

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
  ${JSON.stringify(`${api}/pulls/${pullRequest}`)}: () => ({ ...pull(), mergeable: true, mergeable_state: "clean", rebaseable: true,
    merge_commit_sha: ${JSON.stringify(merge)} }),
  ${JSON.stringify(`${api}/commits/${merge}`)}: () => { const { base, head } = pull(); return { parents: [{ sha: base.sha }, { sha: head.sha }] }; },
  ${JSON.stringify(`${api}/branches/main`)}: () => ({ protected: false }),
  ${JSON.stringify(`${api}/rules/branches/main?per_page=100`)}: () => [[]],
  graphql: () => args.includes("branch=main") ? ${JSON.stringify(githubBranchWithoutClassicRules)}
    : ({ data: { repository: { pullRequest: { reviewDecision: null, reviewThreads: { nodes: [], pageInfo },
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

const LAUNCH_ARGV = ["arc", "review", "launch", "-"];
export const CHECKPOINT_ARGV = ["arc", "integrate", "checkpoint", slug];

type Fixture = Awaited<ReturnType<typeof hostedCheckout>>;
type Run = (argv: readonly string[], stdin?: unknown) => ReturnType<typeof runArcWithStdin>;

/** run each command line as printed, in a fresh process, asking for its JSON result unless its reading is wanted */
export async function commandsAt(fixture: Fixture): Promise<Run & { reading: Run }> {
  const env = { PATH: await installCheckpointHost(fixture.bin), GIT_TERMINAL_PROMPT: "0" };
  const input = (stdin: unknown) => stdin === undefined ? "" : JSON.stringify(stdin);
  const run: Run = (argv, stdin) => runArcWithStdin(withResultJson(argv.slice(1)), fixture.cwd, input(stdin), { env });
  return Object.assign(run, { reading: ((argv, stdin) => runArcWithStdin(argv.slice(1), fixture.cwd, input(stdin), { env })) as Run });
}

/** the author's launch at the head, which owes the code read on the pull request */
export async function launchOwedRead(fixture: Fixture, run: Run, head = fixture.headSha, whole = false) {
  const launched = readResult(await run(LAUNCH_ARGV, { ...await fixture.launchInput(head), criteriaReaderUnavailable: true,
    ...(whole ? { scope: "whole-target", localCodeReaderUnavailable: true } : {}) }), 0);
  expect(launched, JSON.stringify(launched)).toMatchObject({ state: "recorded", payload: { launch: { owedCodeRead: {} } } });
  return launched.payload.launch as { id: string };
}
