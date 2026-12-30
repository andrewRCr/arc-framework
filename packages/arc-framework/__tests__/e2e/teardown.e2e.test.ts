/** Real CLI teardown refusals, self-teardown, and exact husk replay over temporary Git repositories. */

import { resolvedWorktreePaths } from "../helpers/resolved-worktree-paths.js";
import { describe, it, expect, afterEach } from "vitest";
import { chmod, mkdir, mkdtemp as createTempDirectory, realpath, rm, writeFile, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, normalize, posix, resolve } from "node:path";
import { runArc, git, unwrapPresentationOutput } from "./helpers.js";
import { initializedRepository as initializedRepositoryCore } from "../helpers/initialized-repository.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { seededWorkUnitSubject, seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { useInRepoStore } from "../helpers/in-repo-store-override.js";
import { timeLimit } from "../helpers/time-limit.js";
import { PROJECTION_LOCK_REASON } from "../../src/lib/git/worktree-removal.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";

const { join } = posix;
async function fixturePath(path: string): Promise<string> {
  // Match Git's long absolute spelling before constructing operands or exact output assertions.
  const root = await realpath(path);
  return process.platform === "win32" ? root.replaceAll("\\", "/") : root;
}
async function mkdtemp(prefix: string): Promise<string> {
  return fixturePath(await createTempDirectory(prefix));
}
async function initializedRepository(start: Parameters<typeof initializedRepositoryCore>[0]): Promise<string> {
  return fixturePath(await initializedRepositoryCore(start));
}

async function gitFailureEnvironment(dir: string,
  fault: { kind: "remove" } | { kind: "status"; checkoutPath: string } = { kind: "remove" }): Promise<NodeJS.ProcessEnv> {
  await mkdir(dir);
  const script = ["#!/usr/bin/env node", 'const { spawnSync } = require("node:child_process");',
    'const { delimiter, resolve } = require("node:path");', "const args = process.argv.slice(2);",
    `const fault = ${JSON.stringify(fault)};`,
    'if (fault.kind === "remove" ? args.includes("worktree") && args[args.indexOf("worktree") + 1] === "remove"',
    '  : args[0] === "status" && resolve(process.cwd()) === resolve(fault.checkoutPath)) {',
    '  process.stderr.write(fault.kind === "remove" ? "injected physical removal failure\\n" : "injected removal observation failure\\n");',
    '  process.exit(97);', "}",
    'const path = (process.env.PATH ?? "").split(delimiter).filter(entry => resolve(entry) !== resolve(__dirname)).join(delimiter);',
    'const result = spawnSync("git", args, { env: { ...process.env, PATH: path }, stdio: "inherit" });',
    "process.exit(result.status ?? 1);", ""].join("\n");
  const driver = join(dir, process.platform === "win32" ? "git-shim.cjs" : "git");
  await writeFile(driver, script);
  if (process.platform === "win32") await writeFile(join(dir, "git.cmd"), '@node "%~dp0git-shim.cjs" %*\r\n');
  else await chmod(driver, 0o755);
  return { PATH: `${dir}${delimiter}${process.env.PATH ?? ""}` };
}

/** Restore a word boundary where the note wrapped prose across matching box borders. */
function unwrapBoxedProse(output: string): string {
  return output.replace(/[ \t]*([│|])\r?\n\1[ \t]*/gu, " ");
}

/** Verify the printed husk operand and read the primary checkout and UID for replay. */
function printedHuskContinuation(output: string, worktree: string): { from: string; uid: string; husk: string } {
  const match = /From the primary checkout (.+?), run: arc teardown (\S+) --husk ([^\r\n]+)/u
    .exec(unwrapPresentationOutput(output));
  if (match === null) throw new Error(`No outside removal was printed:\n${output}`);
  const operand = match[3]!.trimEnd();
  expect(operand).toMatch(/^'[^']*'(?:"'"'[^']*')*$/u);
  const husk = operand.slice(1, -1).replaceAll(`'"'"'`, "'");
  expect(husk).toBe(normalize(worktree));
  return { from: match[1]!, uid: match[2]!, husk };
}

/** Build the linked teardown fixture from an initialized repository. */
async function prepareSelfTeardown(
  repo: string,
  worktreeParent: string,
  options: { marked: boolean },
): Promise<string> {
  await git(repo, ["add", "."]);
  await git(repo, ["commit", "--allow-empty", "-m", "chore: initialize ARC"]);
  await git(repo, ["checkout", "-b", "feat/demo"]);
  await writeFile(join(repo, "demo.txt"), "demo\n");
  await git(repo, ["add", "demo.txt"]);
  await git(repo, ["commit", "-m", "feat: demo"]);
  await git(repo, ["checkout", "main"]);
  await git(repo, ["merge", "--no-ff", "feat/demo", "-m", "merge: demo"]);
  // The shipped work unit is held completed in the store, linked to its branch, as archival leaves it.
  const { meta } = await seedWorkUnit(repo, "demo", {
    identity: "test-user",
    meta: { state: "Shipped", owner: "test-user", branch: "feat/demo", currentWorkflow: null,
      completed: "2026-07-14", prUrl: "https://example.test/pull/1" },
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q3") },
    branch: "feat/demo",
  });
  await writeFile(join(repo, ".git", "info", "exclude"), ".arc/system/.internal/worktree-marker.json\n", { flag: "a" });

  const worktree = join(worktreeParent, "wt");
  await git(repo, ["worktree", "add", worktree, "feat/demo"]);
  if (options.marked) {
    await writeWorktreeMarker(worktree, { spawnedByArc: true, wuName: "demo", createdFor: seededWorkUnitSubject(meta),
      spawningIdentity: "test-user", createdAt: "2026-07-14T00:00:00.000Z" });
  }
  expect(await git(worktree, ["status", "--porcelain"])).toBe("");
  return worktree;
}

it.each((["│", "|"] as const).flatMap(border => ["\n", "\r\n"].map(newline => ({ border, newline }))))(
  "joins $border presentation continuations with newline $newline and preserves literal bars", ({ border, newline }) => {
  const wrapped = `${border} /tmp/literal|│/   ${border}${newline}${border} name.md ${border}`;
  expect(unwrapPresentationOutput(wrapped)).toBe(`${border} /tmp/literal|│/name.md ${border}`);
  const prose = `${border} physical removal   ${border}${newline}${border} deferred ${border}`;
  expect(unwrapBoxedProse(prose)).toBe(`${border} physical removal deferred ${border}`);
});

it("keeps literal presentation bars inside an unwrapped value", () => {
  const value = "/tmp/literal|│/name.md";
  expect(unwrapPresentationOutput(value)).toBe(value);
});

describe("arc teardown (CLI surface)", () => {
  // each test names its folders in variables of its own: a test cut at its time limit runs on beside the next one, which
  // variables they shared would point at the other's repository
  const folders: string[] = [];
  function track(folder: string): string {
    folders.push(folder);
    return folder;
  }

  afterEach(async () => { await removeGitBackedDirs(folders.splice(0)); });

  it("removes a detached branch husk through branch-scoped CLI replay", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-branch-husk-e2e-")));
    await git(tmpDir, ["add", "."]);
    await git(tmpDir, ["commit", "--allow-empty", "-m", "chore: initialize ARC"]);
    const branch = "chore/leftover", worktree = join(worktreeParent, "wt");
    await git(tmpDir, ["worktree", "add", "-b", branch, worktree, "main"]);
    await writeFile(join(tmpDir, ".git/info/exclude"), "\n.arc/system/.internal/worktree-marker.json\n", { flag: "a" });
    const markerPath = join(worktree, ".arc/system/.internal/worktree-marker.json");
    await mkdir(join(worktree, ".arc/system/.internal"), { recursive: true });
    await writeFile(markerPath, JSON.stringify({ spawnedByArc: true, createdFor: { kind: "branch", ref: branch },
      spawningIdentity: "test-user", createdAt: "2026-10-24T00:00:00Z" }));
    expect(await git(worktree, ["status", "--porcelain"])).toBe("");
    const husked = await runArc(["teardown", "--branch", branch], worktree);
    expect(husked.exitCode, husked.stdout + husked.stderr).toBe(0);
    expect(await git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
    expect(JSON.parse(await readFile(markerPath, "utf8"))).toMatchObject({ husk: { subject: { kind: "branch", ref: branch } } });
    expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).toContain(resolve(worktree));
    const replay = await runArc(["teardown", "--branch", branch], tmpDir);
    expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
    await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
    expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).not.toContain(resolve(worktree));
    expect(await git(tmpDir, ["branch", "--list", branch])).toBe("");
  });

  it("reports an empty stamped-husk sweep without requiring confirmation", async () => {
    const tmpDir = track(await initializedRepository("initialized"));

    const result = await runArc(["teardown"], tmpDir);

    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    expect(result.stdout + result.stderr).toMatch(/no stamped husks/iu);
  });

  it.each([
    { mode: "husk", staged: false }, { mode: "remove", staged: false }, { mode: "husk", staged: true },
  ])("honors self disposition for a marked recordless branch: $mode, staged=$staged", async ({ mode, staged }) => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-candidate-self-")));
    await git(tmpDir, ["add", "."]);
    await git(tmpDir, ["commit", "--allow-empty", "-m", "chore: initialize ARC"]);
    await git(tmpDir, ["init", "--bare", join(worktreeParent, "origin.git")]);
    await git(tmpDir, ["remote", "add", "origin", join(worktreeParent, "origin.git")]);
    await git(tmpDir, ["push", "-u", "origin", "main"]);
    await git(tmpDir, ["config", "arc.selfTeardownMode", mode]);
    const branch = "chore/decompose-demo", worktree = join(worktreeParent, "candidate");
    await git(tmpDir, ["worktree", "add", "-b", branch, worktree, "main"]);
    await writeFile(join(tmpDir, ".git/info/exclude"), "\n.arc/system/.internal/worktree-marker.json\n", { flag: "a" });
    const markerPath = join(worktree, ".arc/system/.internal/worktree-marker.json");
    await mkdir(join(worktree, ".arc/system/.internal"), { recursive: true });
    await writeFile(markerPath, JSON.stringify({ spawnedByArc: true, createdFor: { kind: "branch", ref: branch },
      spawningIdentity: "test-user", createdAt: "2026-10-24T00:00:00Z" }));
    if (staged) {
      await writeFile(join(worktree, "generated.txt"), "preserve\n");
      await git(worktree, ["add", "generated.txt"]);
    }
    const result = await runArc(["teardown", "--branch", branch], worktree);
    const output = result.stdout + result.stderr;
    expect(result.exitCode, output).toBe(staged ? 1 : 0);
    if (staged) {
      expect(await readFile(join(worktree, "generated.txt"), "utf8")).toBe("preserve\n");
      expect(await git(worktree, ["branch", "--show-current"])).toBe(branch);
    } else if (mode === "husk" || process.platform === "win32") {
      expect(await stat(worktree)).toMatchObject({});
      expect(await git(worktree, ["branch", "--show-current"])).toBe("");
      expect(output).toMatch(/folder remains/iu);
    } else {
      await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
      expect(output).toMatch(/session.*deleted directory|shell.*deleted directory/iu);
    }
  }, timeLimit("derived43790ms"));

  it("previews the stamped husk sweep and requires confirmation before removing it", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-sweep-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    expect((await runArc(["teardown", "demo"], worktree)).exitCode).toBe(0);
    const result = await runArc(["teardown"], tmpDir);
    expect(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect(unwrapPresentationOutput(result.stdout + result.stderr)).toContain(normalize(worktree));
    expect(result.stdout + result.stderr).toContain("--yes");
    expect(await stat(worktree)).toMatchObject({});
  });

  it("fails a sweep on physical cleanup failure and completes the same sweep after repair", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-failure-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    expect((await runArc(["teardown", "demo"], worktree)).exitCode).toBe(0);
    const env = await gitFailureEnvironment(join(worktreeParent, "bin"));
    const failed = await runArc(["teardown", "--yes"], tmpDir, { env });
    expect(failed.stdout + failed.stderr).toContain("injected physical removal failure");
    expect(failed.exitCode).toBe(1);
    expect(await stat(worktree)).toMatchObject({});
    const repaired = await runArc(["teardown", "--yes"], tmpDir);
    expect(repaired.exitCode, repaired.stdout + repaired.stderr).toBe(0);
    await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
  }, timeLimit("derived43790ms"));

  it("fails a sweep on an unobservable removal check and completes after repair", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-observation-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    expect((await runArc(["teardown", "demo"], worktree)).exitCode).toBe(0);
    const markerPath = join(worktree, ".arc/system/.internal/worktree-marker.json");
    const before = await readFile(markerPath, "utf8");
    const env = await gitFailureEnvironment(join(worktreeParent, "bin"), { kind: "status", checkoutPath: worktree });
    const failed = await runArc(["teardown", "--yes"], tmpDir, { env });
    expect(failed.stdout + failed.stderr).toContain("injected removal observation failure");
    expect(failed.exitCode).toBe(1);
    expect(failed.stdout + failed.stderr).toContain("1 failed");
    expect(await readFile(markerPath, "utf8")).toBe(before);
    expect(await stat(worktree)).toMatchObject({});
    const repaired = await runArc(["teardown", "--yes"], tmpDir);
    expect(repaired.exitCode, repaired.stdout + repaired.stderr).toBe(0);
    await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
  }, timeLimit("derived43790ms"));

  it("sweeps stamped husks from outside and leaves live and unstamped checkouts alone", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-sweep-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    expect((await runArc(["teardown", "demo"], worktree)).exitCode).toBe(0);
    const external = join(worktreeParent, "external"), live = join(worktreeParent, "live");
    const branch = "chore/extra-husk", branchHusk = join(worktreeParent, "branch");
    await git(tmpDir, ["worktree", "add", "-b", branch, branchHusk, "main"]);
    const markerPath = join(branchHusk, ".arc/system/.internal/worktree-marker.json");
    await mkdir(join(branchHusk, ".arc/system/.internal"), { recursive: true });
    await writeFile(markerPath, JSON.stringify({ spawnedByArc: true, createdFor: { kind: "branch", ref: branch },
      spawningIdentity: "test-user", createdAt: "2026-10-24T00:00:00Z" }));
    const branchResult = await runArc(["teardown", "--branch", branch], branchHusk);
    expect(branchResult.exitCode, branchResult.stdout + branchResult.stderr).toBe(0);
    await git(tmpDir, ["worktree", "add", "--detach", external, "main"]);
    await git(tmpDir, ["worktree", "add", "-b", "feat/live", live, "main"]);
    const result = await runArc(["teardown", "--yes"], tmpDir);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(stat(branchHusk)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await stat(external)).toMatchObject({}); expect(await stat(live)).toMatchObject({});
    expect(await git(live, ["branch", "--show-current"])).toBe("feat/live");
  });

  it("refuses the husk sweep from inside a husk and names the outside continuation", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-sweep-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    expect((await runArc(["teardown", "demo"], worktree)).exitCode).toBe(0);
    const result = await runArc(["teardown", "--yes"], worktree);
    expect(result.exitCode, result.stdout + result.stderr).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/outside.*husk|primary/iu);
    expect(await stat(worktree)).toMatchObject({});
  });

  it.each(["dirty", "head-moved", "operator-lock"] as const)("leaves a %s husk in the sweep with its reason", async fault => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-sweep-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    expect((await runArc(["teardown", "demo"], worktree)).exitCode).toBe(0);
    if (fault === "dirty") await writeFile(join(worktree, "keep.txt"), "keep\n");
    if (fault === "head-moved") await git(worktree, ["commit", "--allow-empty", "-m", "feat: keep"]);
    if (fault === "operator-lock") await git(tmpDir, ["worktree", "lock", "--reason", "operator", worktree]);
    const result = await runArc(["teardown", "--yes"], tmpDir);
    const output = unwrapPresentationOutput(result.stdout + result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toContain(normalize(worktree));
    expect(output).toMatch(fault === "dirty" ? /uncommitted|dirty/iu : fault === "head-moved" ? /head-moved/iu : /locked/iu);
    expect(await stat(worktree)).toMatchObject({});
  });

  // A retirement receipt is tracked state; on the store a target no record names refuses as not found.
  it("refuses a nonexistent receipt-backed target without a branch or detached husk", async () => {
    useInRepoStore();
    const tmpDir = track(await initializedRepository("initialized"));
    await git(tmpDir, ["add", "."]);
    await git(tmpDir, ["commit", "-m", "chore: initialize ARC"]);

    const result = await runArc(["teardown", "ghost"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/no branch or detached husk remains/i);
  });

  it("refuses a target no record names as not found", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    await git(tmpDir, ["add", "."]);
    await git(tmpDir, ["commit", "--allow-empty", "-m", "chore: initialize ARC"]);

    const result = await runArc(["teardown", "ghost"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/not-found/u);
  });

  it("refuses branch-scoped teardown for non-chore branches", async () => {
    const tmpDir = track(await initializedRepository("initialized"));

    const result = await runArc(["teardown", "--branch", "feat/demo"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/chore\/<slug>|cheap branches/i);
  });

  it("refuses malformed branch-scoped chore values before treating them as absent", async () => {
    const tmpDir = track(await initializedRepository("initialized"));

    const result = await runArc(["teardown", "--branch", "chore/groom demo"], tmpDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toMatch(/slug-safe/i);
    expect(result.stdout + result.stderr).not.toMatch(/already reaped/i);
  });

  it("accepts an already-absent recordless chore branch as an idempotent no-op", async () => {
    const tmpDir = track(await initializedRepository("initialized"));

    const result = await runArc(["teardown", "--branch", "chore/missing"], tmpDir);

    expect(result.exitCode).toBe(0);
    expect(unwrapBoxedProse(result.stdout + result.stderr)).toMatch(/already reaped/i);
  });

  it("removes one missing shipped checkout registration while preserving other stale registrations", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    const other = join(worktreeParent, "other");
    await git(tmpDir, ["worktree", "add", "--detach", other, "main"]);
    await rm(worktree, { recursive: true, force: true });
    await rm(other, { recursive: true, force: true });
    const result = await runArc(["teardown", "demo"], tmpDir);
    expect(result.exitCode).toBe(0);
    const registrations = resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]));
    expect(registrations).not.toContain(resolve(worktree));
    expect(registrations).toContain(resolve(other));
  });

  it("refuses a missing checkout held by an operator lock with the unlock remedy", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    await git(tmpDir, ["worktree", "lock", "--reason", "operator", worktree]);
    await rm(worktree, { recursive: true, force: true });
    const result = await runArc(["teardown", "demo"], tmpDir);
    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toContain(`git worktree unlock '${worktree}'`);
    expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).toContain(resolve(worktree));
  });

  it("names dirty paths before removing a shipped checkout", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    await writeFile(join(worktree, "dirty-file"), "keep me\n");
    const result = await runArc(["teardown", "demo"], tmpDir);
    expect(result.exitCode).toBe(1);
    expect(result.stdout + result.stderr).toContain("dirty-file");
    expect(await git(worktree, ["status", "--porcelain"])).toContain("dirty-file");
  });

  it("reports marked self-teardown as a live husk", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });

    const result = await runArc(["teardown", "demo"], worktree);
    const output = unwrapBoxedProse(result.stdout + result.stderr);

    expect(result.exitCode).toBe(0);
    expect(output).toMatch(/Worktree husked/iu);
    expect(output).toMatch(/physical removal deferred/iu);
    expect(output).toMatch(/Marker:\s+stamped/iu);
    expect(await git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
    expect(output).toMatch(/folder remains/iu);
  });

  it("states that a self-teardown folder remains and names its exact outside removal", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    const result = await runArc(["teardown", "demo"], worktree);
    const output = unwrapPresentationOutput(result.stdout + result.stderr);
    expect(result.exitCode, output).toBe(0);
    expect(output).toMatch(/folder remains/iu);
    const { from, uid } = printedHuskContinuation(output, worktree);
    expect(await realpath(from)).toBe(await realpath(tmpDir));
    expect(uid).toMatch(/^[0-9a-f-]{36}$/u);
    expect(await stat(worktree)).toMatchObject({});
  });

  it("unlocks an ARC-locked worktree when self-teardown leaves its stamped husk", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    await git(tmpDir, ["worktree", "lock", "--reason", PROJECTION_LOCK_REASON, worktree]);
    const result = await runArc(["teardown", "demo"], worktree);
    expect(result.exitCode, result.stdout + result.stderr).toBe(0);
    const registration = (await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))
      .split("\0\0").find(entry => resolvedWorktreePaths(entry).includes(resolve(worktree)))?.split("\0");
    expect(registration).toContain("detached");
    expect(registration).not.toContainEqual(expect.stringMatching(/^locked(?: |$)/u));
    const marker = JSON.parse(await readFile(join(worktree, ".arc/system/.internal/worktree-marker.json"), "utf8"));
    expect(marker).toMatchObject({ husk: { subject: { kind: "work-unit", name: "demo" } } });
  });

  it("honors the personal remove preference and reports an occupied Windows fallback", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    await git(tmpDir, ["config", "arc.selfTeardownMode", "remove"]);
    const result = await runArc(["teardown", "demo"], worktree);
    const output = result.stdout + result.stderr;
    expect(result.exitCode, output).toBe(0);
    if (process.platform === "win32") {
      expect(output).toMatch(/Windows.*husk|husk.*Windows/iu);
      expect(await stat(worktree)).toMatchObject({});
    } else {
      await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
      expect(output).toMatch(/session.*deleted directory|shell.*deleted directory/iu);
      expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).not.toContain(resolve(worktree));
    }
  });

  it("refuses markerless linked self-teardown as externally managed", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: false });

    const result = await runArc(["teardown", "demo"], worktree);
    const output = result.stdout + result.stderr;

    expect(result.exitCode, output).toBe(1);
    expect(output).toMatch(/no ARC ownership marker/iu);
    expect(await git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("feat/demo");
  });

  it.each(["linux", "xterm-256color"])("reports outside husk replay as physical removal under %s", async term => {
    const tmpDir = track(await initializedRepository("initialized"));
    if (process.platform === "win32") await git(tmpDir, ["config", "core.longpaths", "true"]);
    const worktreeParent = track(await mkdtemp(join(tmpdir(), `arc-teardown-O'Brien-${process.platform === "win32" ? "│" : "|│"}-${"long-".repeat(24)}`)));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    const created = await runArc(["teardown", "demo"], worktree);
    expect(created.exitCode).toBe(0);
    const { from, uid, husk } = printedHuskContinuation(created.stdout + created.stderr, worktree);
    expect(await realpath(from)).toBe(await realpath(tmpDir));

    const replay = await runArc(["teardown", uid, "--husk", husk], from, { env: { TERM: term, CI: "true", FORCE_COLOR: "0", NO_COLOR: "1" } });
    const output = replay.stdout + replay.stderr;
    expect(output).toMatch(process.platform !== "win32" && term === "linux" ? /\|\r?\n\|/u : /│\r?\n│/u);
    expect(output).not.toContain(normalize(worktree));
    const unwrappedOutput = unwrapPresentationOutput(output);

    expect(replay.exitCode).toBe(0);
    expect(unwrappedOutput).toContain(normalize(worktree));
    expect(unwrapBoxedProse(output)).not.toMatch(/physical removal deferred|stale-worktree sweep|Worktree husked/iu);
    expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).not.toContain(resolve(worktree));
  });

  it.each(["primary", "linked"])("removes the old husk and keeps the restarted same-slug projection in a %s checkout", async placement => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    const created = await runArc(["teardown", "demo"], worktree);
    expect(created.exitCode).toBe(0);
    const holder = placement === "primary" ? tmpDir : join(worktreeParent, "restarted");
    if (placement === "primary") await git(tmpDir, ["checkout", "-b", "feat/demo"]);
    else await git(tmpDir, ["worktree", "add", "-b", "feat/demo", holder, "main"]);

    const replay = await runArc(["teardown", "demo", "--husk", worktree], tmpDir);

    const output = unwrapPresentationOutput(replay.stdout + replay.stderr);
    expect(await git(holder, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("feat/demo");
    expect.soft(replay.exitCode, output).toBe(0);
    await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
    expect(output).toContain(`Kept feat/demo: another checkout holds it at ${normalize(holder)}`);
    expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).not.toContain(resolve(worktree));
  });

  it.each(["arc-teardown-e2e-wt-", "arc-teardown-(retry)-", "arc-teardown-O'Brien's-"])("reports a surviving local ref and retry guidance after detach in %s", async prefix => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), prefix)));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    const lock = join(tmpDir, ".git", "refs", "heads", "feat", "demo.lock");
    await mkdir(join(tmpDir, ".git", "refs", "heads", "feat"), { recursive: true });
    await writeFile(lock, "locked\n");

    const result = await runArc(["teardown", "demo"], worktree);
    const output = unwrapPresentationOutput(result.stdout + result.stderr);

    expect(result.exitCode, output).toBe(1);
    expect(output).toContain("cannot lock ref 'refs/heads/feat/demo'");
    expect(await git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("HEAD");
    expect(await git(tmpDir, ["branch", "--list", "feat/demo"])).toContain("feat/demo");

    const operand = /arc teardown demo --husk (?:'((?:[^'\r\n]|'"'"')*)'|([A-Za-z0-9_./:@+-]+))[ \t]*$/mu.exec(output);
    const retryPath = operand?.[1]?.replaceAll(`'"'"'`, "'") ?? operand?.[2];
    if (!retryPath) throw new Error(`No husk retry operand in:\n${output}`);
    if (process.platform === "win32" || /[(']/u.test(prefix)) expect(operand?.[1]).toBeDefined();
    expect(await realpath(retryPath)).toBe(await realpath(worktree));
    await rm(lock);
    const retried = await runArc(["teardown", "demo", "--husk", retryPath], tmpDir);
    expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
    expect(await git(tmpDir, ["branch", "--list", "feat/demo"])).toBe("");
    await expect(stat(worktree)).rejects.toMatchObject({ code: "ENOENT" });
    expect(resolvedWorktreePaths(await git(tmpDir, ["worktree", "list", "--porcelain", "-z"]))).not.toContain(resolve(worktree));
  });

  it("reports a dirty preflight refusal as still branched and unchanged", async () => {
    const tmpDir = track(await initializedRepository("initialized"));
    const worktreeParent = track(await mkdtemp(join(tmpdir(), "arc-teardown-e2e-wt-")));
    const worktree = await prepareSelfTeardown(tmpDir, worktreeParent, { marked: true });
    await writeFile(join(worktree, "dirty.txt"), "dirty\n");

    const result = await runArc(["teardown", "demo"], worktree);
    const output = result.stdout + result.stderr;

    expect(result.exitCode, output).toBe(1);
    expect(output).toMatch(/dirty worktree; commit or discard changes: dirty\.txt/iu);
    expect(await git(worktree, ["rev-parse", "--abbrev-ref", "HEAD"])).toBe("feat/demo");
    expect(await git(worktree, ["status", "--porcelain"])).toContain("dirty.txt");
  });
});
