import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { CALL_LIMIT } from "../helpers/call-limit.js";
import { expectedRejection } from "../helpers/expected-rejection.js";
import { measureStoreCli, type GitStart } from "../helpers/store/measure-cli.js";
import { configureEngineCheckout } from "../helpers/store/projection/engine-fixture.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { TestTimeLimitError } from "../helpers/test-time-limit-error.js";
import { cleanupTempDir, commitAll, createTempRepo, git } from "./helpers.js";
import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";

const SESSION_STATUS = ["status", "--session-init", "--json"];
const SESSION_STATUS_TIMEOUT = timeLimit("derived98527ms");
const CLI_FAILURE_TIMEOUT = timeLimit("derived65685ms");

function isStateFetch({ argv }: GitStart): boolean {
  return argv.includes("fetch") && argv.includes("--stdin");
}

async function createCheckoutWithRemote(): Promise<string> {
  const cwd = await createTempRepo("arc-measure-cli-");
  onTestFinished(() => cleanupTempDir(cwd));
  await configureEngineCheckout(cwd);
  await commitAll(cwd);
  const remote = join(cwd, ".git", "origin.git");
  await git(cwd, ["init", "--bare", "--initial-branch=main", remote]);
  await git(cwd, ["remote", "add", "origin", remote]);
  await git(cwd, ["config", "remote.origin.arc-state", "push"]);
  await seedProjectIdentity(cwd, SlugSchema.parse("andrew"));
  await git(cwd, ["push", "--set-upstream", "origin", "main", "refs/arc/*:refs/arc/*", "^refs/arc/tmp/*"]);
  return cwd;
}

it("counts the fetch started by the CLI and excludes Git's own children", async () => {
  const cwd = await createCheckoutWithRemote();
  const result = await measureStoreCli(SESSION_STATUS, { cwd, channels: ["pull"], timeout: CALL_LIMIT, warmUp: false });

  expect(result.gitStarts.filter(isStateFetch), result.stdout + result.stderr).toHaveLength(1);
  expect(result.gitStarts.filter(start => start.sid.includes("/")).map(start => start.argv)).toEqual([]);
}, SESSION_STATUS_TIMEOUT);

it("returns only the measured run's starts, subscribed events and output", async () => {
  const cwd = await createCheckoutWithRemote();
  const trace = join(cwd, ".git", "both-runs.trace");
  const result = await measureStoreCli(SESSION_STATUS, { cwd, channels: ["projection-start", "pull"], timeout: CALL_LIMIT,
    env: { GIT_TRACE: trace } });

  const combinedTrace = await readFile(trace, "utf8");
  expect(combinedTrace.match(/built-in: git fetch [^\r\n]*--stdin\b/gu) ?? []).toHaveLength(2);
  expect.soft(result.gitStarts.filter(isStateFetch)).toHaveLength(1);
  expect.soft(result.events).toMatchObject([
    { channel: "projection-start", payload: { outcome: { kind: "ready" }, applied: "none" } },
    { channel: "pull", payload: { remote: "origin", notices: [] } },
  ]);
  expect(JSON.parse(result.stdout)).toMatchObject({ mode: "session-init" });
}, SESSION_STATUS_TIMEOUT);

it.each([
  { phase: "warm-up", warmUp: true, args: ["store", "remote", "origin", "other", "--json"],
    output: /warm-up failed \(exit 1\)[\s\S]*stdout:\n[\s\S]*"request-invalid"/u },
  { phase: "measured", warmUp: false, args: ["store", "migrate", "--import"],
    output: /measured failed \(exit 1\)[\s\S]*stderr:\n[\s\S]*unknown option '--import'/u },
])("reports the command output when the $phase run fails", async ({ warmUp, args, output }) => {
  const cwd = await createTempRepo("arc-measure-cli-error-");
  onTestFinished(() => cleanupTempDir(cwd));
  expect(await expectedRejection(measureStoreCli(args, { cwd, channels: [], timeout: CALL_LIMIT, warmUp })))
    .toHaveProperty("message", expect.stringMatching(output));
}, CLI_FAILURE_TIMEOUT);

it.each([
  { phase: "warm-up", warmUp: true },
  { phase: "measured", warmUp: false },
])("reports the $phase run's time limit as the named error", async ({ phase, warmUp }) => {
  const cwd = await createTempRepo("arc-measure-cli-limit-");
  onTestFinished(() => cleanupTempDir(cwd));
  const error: unknown = await measureStoreCli(SESSION_STATUS, {
    cwd, channels: [],
    // eslint-disable-next-line arc/time-limit-class -- the case checks the run's report of its own expiry at this limit
    timeout: unscaledTimeLimit(1),
    warmUp,
  }).catch((cause: unknown) => cause);
  expect(error).toBeInstanceOf(TestTimeLimitError);
  expect(error).toHaveProperty("message", expect.stringContaining(`${phase} failed (over its 1ms limit)`));
}, CLI_FAILURE_TIMEOUT);
