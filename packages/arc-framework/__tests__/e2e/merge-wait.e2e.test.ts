/** wait on one pull request's checks and on its merge through the built CLI, with a scripted GitHub */
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { installMergeWaitHost, type MergeWaitScene } from "../helpers/github-merge-wait-host.js";
import { publishedTarget } from "../helpers/github-published-checks.js";
import { expectReading } from "../helpers/review-result-reading.js";
import { git, runArcNoTty } from "./helpers.js";

const { repository, pullRequest, headSha } = publishedTarget;
const wait = ["arc", "review", "checks", "await", "--repository", repository, "--pull-request", String(pullRequest), "--head-sha", headSha];
const bounds = ["--timeout-ms", "1000", "--poll-interval-ms", "200"];
const base = { schemaVersion: 1, mode: "review-checks-await", repository, pullRequest, headSha };
// each wait took under two seconds on a shared Linux runner; the limits allow more than ten times that
const cliLimit = process.platform === "win32" ? 60_000 : 30_000;
const caseLimit = process.platform === "win32" ? 240_000 : 120_000;

type Printed = Record<string, unknown> & { continuation?: { argv: string[] }; remedy?: { argv: string[] } };

/** the command a result prints, which a test runs as printed */
function printedCommand({ continuation, remedy }: Printed): string[] {
  const argv = (continuation ?? remedy)?.argv;
  if (argv === undefined) throw new Error("Expected the result to print a command.");
  return argv;
}

/** a pull request outside any project, with the command a session runs to wait on it */
async function waiting(scene: MergeWaitScene) {
  const directory = await mkdtemp(join(tmpdir(), "arc-merge-wait-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const host = await installMergeWaitHost(join(directory, "bin"), scene);
  const read = async (argv: readonly string[]) => runArcNoTty(argv.slice(1), directory,
    { timeout: cliLimit, env: { ...host.env, TMPDIR: directory, TEMP: directory, TMP: directory } });
  const run = async (argv: readonly string[], exit = 0) => {
    const { stdout, stderr, exitCode } = await read([...argv, "--json"]);
    expect(exitCode, stdout + stderr).toBe(exit);
    return JSON.parse(stdout) as Printed;
  };
  return { directory, host, read, run };
}

/** requests in an order of their own: each is written as its process starts, and two of them start together */
function inAnyOrder(requests: readonly (readonly string[])[]): string[] {
  return requests.map((request) => request.join(" ")).sort();
}

it("reports the checks alone, by the same requests as before, where the call does not wait for a merge", async () => {
  const f = await waiting({ verdict: "held", run: "passed", required: true, reviewRequired: true });
  expect(await f.run(wait)).toEqual({ ...base, state: "green", nextAction: "complete", checks: [
    { name: "test", state: "green", witness: { ...publishedTarget, event: "pull_request", runId: 151, workflowId: 73, attempt: 1 } },
  ] });
  const pull = ["api", `repos/${repository}/pulls/${String(pullRequest)}`];
  expect(inAnyOrder(await f.host.requests())).toEqual(inAnyOrder([
    ["repo", "view", "--json", "nameWithOwner"],
    pull,
    ["pr", "checks", String(pullRequest), "--repo", repository, "--required", "--json", "name,state,bucket,link"],
    ["api", "--paginate", "--slurp", `repos/${repository}/actions/runs?head_sha=${headSha}&per_page=100`],
    pull,
    ["api", `repos/${repository}/branches/main`],
    ["api", "--paginate", "--slurp", `repos/${repository}/rules/branches/main?per_page=100`],
    pull,
    pull,
  ]));
}, caseLimit);

const passing: MergeWaitScene = { verdict: "allowed", run: "passed", required: true, reviewRequired: false };
const settledAllowed = { ...base, state: "settled", nextAction: "complete", verdict: "allowed", findings: [] };

it.each<{ name: string; scene: MergeWaitScene; atLimit: object }>([
  { name: "a required check still runs", scene: { ...passing, verdict: "held", run: "running" },
    atLimit: { state: "pending", nextAction: "await", checks: [{ name: "test", state: "pending" }],
      detail: expect.stringContaining("test is unfinished") } },
  { name: "the pull request's own run still goes on a branch that names no check", scene: { ...passing, run: "running", required: false },
    atLimit: { state: "pending", nextAction: "await", checks: [{ name: "CI", state: "pending" }],
      detail: expect.stringContaining("CI is unfinished") } },
  { name: "the host cannot be read", scene: { ...passing, verdict: "unreadable" },
    atLimit: { state: "unavailable", nextAction: "retry", cause: "provider", detail: expect.stringContaining("HTTP 403") } },
])("waits for a merge until its limit while $name, then again by the command it prints", async ({ scene, atLimit }) => {
  const f = await waiting(scene);
  const command = [...wait, "--for-merge", ...bounds];
  const waited = await f.run(command);
  expect(waited).toMatchObject({ ...base, ...atLimit });
  expect(printedCommand(waited)).toEqual(command);
  await f.host.show(passing);
  expect(await f.run(printedCommand(waited))).toEqual(settledAllowed);
}, caseLimit);

it("hands back a failed check with its log and what else holds the merge, then waits again by the command it prints", async () => {
  const f = await waiting({ verdict: "held", run: "failed", required: true, reviewRequired: true });
  const command = [...wait, "--for-merge"];
  const failed = await f.run(command);
  expect(failed).toMatchObject({ ...base, state: "failed", nextAction: "stop", checks: [{ name: "test", state: "failed" }],
    verdict: "held", findings: [{ kind: "review-required" }], failureLogs: { state: "retrieved", logs: [{ name: "test" }] } });
  const { logs } = failed.failureLogs as { logs: { path: string }[] };
  expect(await readFile(logs[0]?.path ?? "", "utf8")).toBe("the test failed");

  const { failureLogs: _logs, ...stated } = failed;
  void _logs;
  const reading = expectReading(await f.read(command), stated, 0, "a failed wait");
  expect(reading[0]).toMatch(/test failed.*review is required/iu);
  expect(reading).toContain("Host verdict: held");

  await f.host.show({ verdict: "held", run: "passed", required: true, reviewRequired: true });
  const settled = await f.run(printedCommand(failed));
  expect(settled).toEqual({ ...settledAllowed, verdict: "held", findings: [{ kind: "review-required" }],
    detail: expect.stringMatching(/review is required/iu) });
  expect(expectReading(await f.read(command), settled, 0, "a settled wait")).toContain("Host verdict: held");
}, caseLimit);

it("keeps a draft waiting only under the project's draft lock, and says so where the lock cannot be read", async () => {
  const f = await waiting({ ...passing, verdict: "held", run: "running", draft: true });
  const system = join(f.directory, ".arc", "system");
  const lock = (value: string) => writeFile(join(system, "arc-config.yml"), `merge.lock: ${value}\n`);
  await mkdir(system, { recursive: true });
  await git(f.directory, ["init", "--initial-branch=main"]);
  const command = [...wait, "--for-merge", ...bounds];

  await lock("draught");
  const blocked = await f.run(command, 1);
  expect(blocked).toMatchObject({ ...base, state: "blocked", nextAction: "stop", reason: "checks-unavailable",
    detail: expect.stringContaining("merge.lock") });
  expect(printedCommand(blocked)).toEqual(command);

  await lock("draft");
  expect(await f.run(printedCommand(blocked))).toMatchObject({ state: "pending", detail: expect.stringContaining("mark the pull request ready") });
  await lock("none");
  expect(await f.run(command)).toMatchObject({ state: "settled", verdict: "held", detail: expect.stringContaining("draft") });
}, caseLimit);
