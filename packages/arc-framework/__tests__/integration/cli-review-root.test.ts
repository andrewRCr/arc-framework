import { access, mkdir, mkdtemp, readFile, rename, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { cleanupTempDir, git, runArcNoTty, type RunResult } from "../e2e/helpers.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import { prepareReviewRoot, type ReviewRootFixture } from "../helpers/prepared-local-review.js";
import { timeLimit } from "../helpers/time-limit.js";

const confirmingGit = ["rev-parse", "--git-common-dir"];
const schema = ["review", "local", "attest", "--schema"];

async function traceCommand(cwd: string, args: string[]) {
  const directory = await mkdtemp(join(tmpdir(), "arc-review-root-trace-"));
  try {
    const trace = join(directory, "git.jsonl");
    await writeFile(trace, "");
    const result = await runArcNoTty(args, cwd, { env: { GIT_TRACE2_EVENT: trace, FORCE_COLOR: undefined } });
    const events = (await readFile(trace, "utf8")).split("\n").filter(Boolean)
      .map(line => JSON.parse(line) as { event: string; argv?: string[] });
    const calls = events.filter(event => event.event === "start").map(event => event.argv?.slice(1));
    return { result, calls };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

function expectReviewRefusal(result: RunResult) {
  expect(result.exitCode, result.stderr || result.stdout).toBe(1);
  expect(result.stdout).toBe("");
  expect(result.stderr).toMatch(/^error:.*local review's root/);
  expect(result.stderr).toMatch(/recovery and session entry do not apply here/i);
  expect(result.stderr).toMatch(/continue the review from the instructions you were given/i);
  expect(result.stderr).toMatch(/if a recovery marker is pending, clear it with the command the recovery text printed/i);
  expect(result.stderr).toMatch(/continue whether or not that succeeds/i);
  expect(result.stderr).not.toContain("arc dev build is stale");
}

const commands = {
  audit: ["recover", "audit"],
  "audit with the author's seed": ["recover", "audit", "--seed-path"],
  "session entry": ["status", "--session-init"],
  "session entry with a seed and projection skipped": ["status", "--session-init", "--write-compaction-seed", "--skip-projection"],
  "agenda session entry": ["agenda", "session-init"],
  "status recovery": ["status", "--recover"],
  "locus as JSON": ["locus", "--json"],
  "view draft": ["view", "draft"],
  "increment check": ["check", "increment"],
  "attest schema": schema,
};

const locations = ["root", "subdirectory", "worktree", "repository"] as const;

describe("CLI commands in a local review root", () => {
  let review: ReviewRootFixture | undefined;
  let directories: Record<(typeof locations)[number], string>;
  let authorSeed: string;

  beforeAll(async () => {
    review = await prepareReviewRoot();
    const { author, checkout } = review;
    directories = { root: checkout, subdirectory: join(checkout, "subdirectory"),
      worktree: join(checkout, "worktree"), repository: join(checkout, "repository") };
    await mkdir(directories.subdirectory);
    await git(author, ["worktree", "add", "--detach", "--no-checkout", directories.worktree, "HEAD"]);
    await git(checkout, ["init", directories.repository]);
    for (const child of [directories.worktree, directories.repository]) {
      await expect(access(join(child, ".arc"))).rejects.toMatchObject({ code: "ENOENT" });
    }
    authorSeed = join(author, ".arc", "user", "test-user", ".internal", "compaction-seed.json");
    const seed = await runArcNoTty(["status", "--session-init", "--write-compaction-seed", "--json", "--skip-projection"], author);
    expect(seed.exitCode, seed.stderr).toBe(0);
    await expect(access(authorSeed)).resolves.toBeUndefined();
  }, timeLimit("derived65685ms"));

  afterAll(async () => { if (review !== undefined) await cleanupTempDir(review.author); });

  const refusalCases = locations.flatMap(location => Object.entries(commands).map(([name, args]) => ({ location, name, args })));
  it.each(refusalCases)("refuses $name at $location before any other Git operation", async ({ location, args }) => {
    const argv = args.includes("--seed-path") ? [...args, authorSeed] : args;
    const { result, calls } = await traceCommand(directories[location], argv);
    expectReviewRefusal(result);
    expect(result.stderr).not.toContain(authorSeed);
    expect(calls).toEqual([confirmingGit]);
  });

  it.each([
    { args: ["--help"], stdout: /Usage: arc / },
    { args: ["recover", "audit", "--help"], stdout: /Usage: arc recover audit/ },
    { args: ["--version"], stdout: /^\d+\.\d+\.\d+/ },
  ])("serves $args without a Git probe", async ({ args, stdout }) => {
    const { result, calls } = await traceCommand(directories.root, args);
    expect(result).toMatchObject({ exitCode: 0, stdout: expect.stringMatching(stdout), stderr: "" });
    expect(calls).toEqual([]);
  });
});

it("adds exactly one Git start in an initialized checkout with a lookalike path", async () => {
  const ordinary = await initializedRepository("initialized");
  const directory = await mkdtemp(join(tmpdir(), "arc-review-root-lookalike-"));
  const materializations = join(directory, "arc", "review-gate", "materializations");
  const lookalike = join(materializations, "operation-1");
  try {
    const args = ["--skip-projection", ...schema];
    const baseline = await traceCommand(ordinary, args);
    expect(baseline.result.exitCode, baseline.result.stderr).toBe(0);
    expect(baseline.calls).not.toContainEqual(confirmingGit);
    await mkdir(materializations, { recursive: true });
    await rename(ordinary, lookalike);
    const shaped = await traceCommand(lookalike, args);
    expect(shaped.result).toEqual(baseline.result);
    expect(shaped.calls[0]).toEqual(confirmingGit);
    expect(shaped.calls).toHaveLength(baseline.calls.length + 1);
  } finally {
    await cleanupTempDir(ordinary);
    await cleanupTempDir(directory);
  }
}, timeLimit("derived65685ms"));
