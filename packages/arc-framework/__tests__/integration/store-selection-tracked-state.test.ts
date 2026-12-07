/** A ref store composed over a checkout whose HEAD still tracks ARC state refuses at its first use. */

import { execFile } from "node:child_process";
import { lstat, mkdir, mkdtemp, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createCommitCheckContext, readCommitCheckConfiguration, validateCommitMessage } from "../../src/lib/commit-check/index.js";
import { createStore, selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-store-ports.js";
import { bindProjectionFanOut, disposeProjectionFanOut } from "../../src/lib/store/projection/fan-out-binding.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { beginProjectionCommand } from "../../src/lib/store/projection/process-state.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { findTrackedStateRoots } from "../../src/lib/store/selection.js";
import type { StoreResult } from "../../src/lib/store/refusal.js";
import { cleanupTempDir, commitAll, createTempRepo, makeGitExec, makeGitExecInput } from "../helpers/integration.js";
import { testStorePorts } from "../helpers/store/in-repo-ports.js";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";

import { setupMultiClone } from "../helpers/multi-clone.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";

const execFileAsync = promisify(execFile);
const REGISTRY = "refs/arc/project/registry";
const STATE_ROOTS = [".arc/active/", ".arc/backlog/", ".arc/completed/", ".arc/system/.internal/candidates/",
  ".arc/system/.internal/transitions/"];
const cleanup: string[] = [];

async function git(cwd: string, ...args: string[]): Promise<string> {
  return (await execFileAsync("git", args, { cwd })).stdout.trim();
}

async function repository(): Promise<string> {
  const root = await createTempRepo("arc-tracked-state-");
  cleanup.push(root);
  return root;
}

async function track(root: string, path: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), "tracked\n", "utf8");
  await commitAll(root, `track ${path}`);
}

function store(checkoutRoot: string) {
  return selectStore(testStorePorts(checkoutRoot, makeGitExec(checkoutRoot), makeGitExecInput(checkoutRoot)), {});
}

function refusalOf(result: StoreResult<unknown>) {
  if (result.status !== "refused") throw new Error(`Expected a refusal, got ${JSON.stringify(result)}`);
  return result.refusal;
}

function recoveryArgs(remedy: string, prefix: string): string[] {
  const command = printedCommand(remedy, `git ${prefix}`);
  return command.slice("git ".length).split(" ");
}

function printedCommands(remedy: string): string[] {
  return remedy.split("`").filter((_part, index) => index % 2 === 1);
}

function printedCommand(remedy: string, prefix: string): string {
  const commands = printedCommands(remedy).filter(part => part.startsWith(prefix));
  expect(commands, `printed command starting with ${prefix}`).toHaveLength(1);
  return commands[0]!;
}

/** Assert no store write reached the repository: no ref store directory, and no state refs. */
async function expectNoStoreWrites(root: string): Promise<void> {
  const commonDir = await git(root, "rev-parse", "--path-format=absolute", "--git-common-dir");
  await expect(lstat(join(commonDir, "arc"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await git(root, "for-each-ref", "refs/arc/")).toBe("");
}

const provenance = { verb: "test", lifecycleAction: "update" };

afterEach(async () => { await Promise.all(cleanup.splice(0).map((dir) => cleanupTempDir(dir))); });

describe("the tracked-state refusal", () => {
  it.each(STATE_ROOTS)("refuses at first use, before any store write, over a tree tracking %s",
    async (stateRoot) => {
      const root = await repository();
      await track(root, `${stateRoot}record.md`);
      const reference = createReferenceFixture().reference("work-item/meta");
      const refusal = refusalOf(await store(root).write({ action: "put", reference, expected: null, content: "x", provenance }));
      expect(refusal).toMatchObject({ code: "tracked-state", class: "recoverable", roots: [stateRoot] });
      await expectNoStoreWrites(root);
    });

  it("uses the target checkout for the refusal and its remedy when Git defaults to another repository", async () => {
    const target = await repository();
    await track(target, ".arc/active/meta-one.md");
    await git(target, "update-ref", REGISTRY, "HEAD");
    const other = await repository();
    await track(other, "README.md");

    const ports = testStorePorts(target, makeGitExec(other), makeGitExecInput(other));
    const refusal = refusalOf(await selectStore(ports, {}).version());
    expect(refusal).toMatchObject({ code: "tracked-state", roots: [".arc/active/"] });
    expect(refusal.remedy.text).not.toContain("arc store migrate --import");
    await git(target, "rm", "-r", ".arc/active/");
    await commitAll(target, "delete tracked state");
    expect(await selectStore(ports, {}).version()).toMatchObject({ status: "ok" });
  });

  it("does not fan out when the public store refuses sync in a linked checkout", async () => {
    const primary = await repository();
    await commitAll(primary, "seed clean checkout");
    const sibling = await mkdtemp(join(tmpdir(), "arc-tracked-sibling-"));
    cleanup.push(sibling);
    await git(primary, "worktree", "add", "--detach", sibling);
    await track(sibling, ".arc/active/record.md");

    const command = beginProjectionCommand();
    onTestFinished(disposeProjectionFanOut);
    const ports = createDefaultStorePorts({ checkoutRoot: primary });
    let rounds = 0;
    await bindProjectionFanOut({ checkout: primary, location: await locateProjection(primary, ports), ports,
      run: async () => { rounds++; return undefined; } });
    expect(command.fanOutBinding?.active).toBe(true);

    const linkedStore = createStore(createDefaultStorePorts({ checkoutRoot: sibling }));
    for (const operation of ["pull", "push"] as const) {
      expect(refusalOf(await linkedStore[operation]())).toMatchObject({ code: "tracked-state", roots: [".arc/active/"] });
      expect.soft(rounds, `projection rounds after refused ${operation}`).toBe(0);
    }
  });

  it("gives the same worktree route when the repository holds a store", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    const absent = refusalOf(await store(root).version()).remedy.text;
    await git(root, "update-ref", REGISTRY, "HEAD");
    const present = refusalOf(await store(root).version()).remedy.text;

    expect(absent).toMatch(/^This repository does not hold a store/u);
    expect(absent).toContain("migrate it by hand");
    expect(absent).not.toContain("arc store migrate --import");
    expect(present).toMatch(/^This repository holds a store/u);
    expect(present).not.toContain("arc store migrate --import");
    expect(present.slice(present.indexOf("2. Integrate"))).toBe(absent.slice(absent.indexOf("2. Integrate")));
  });

  it.each([[false, 4], [true, 2]] as const)("prints valid commit messages with store present: %s", async (holdsStore, count) => {
    const root = await repository();
    await track(root, ".arc/active/record.md");
    if (holdsStore) await git(root, "update-ref", REGISTRY, "HEAD");
    const remedy = refusalOf(await store(root).version()).remedy.text;
    const commits = printedCommands(remedy).filter(command => command.startsWith("git commit -m "));
    expect(commits).toHaveLength(count);
    const context = createCommitCheckContext({
      configuration: readCommitCheckConfiguration({}), mergeInProgress: false, resolveArtifact: () => "not-found",
    });
    for (const command of commits) {
      const match = /^git commit -m '([^']+)' -m '([^']+)'$/u.exec(command);
      if (match === null) throw new Error(`Expected a subject and footer in ${command}`);
      expect(await validateCommitMessage(match.slice(1).join("\n\n"), context), command)
        .toEqual({ kind: "validated", verdict: "pass", findings: [] });
    }
  });

  it("directs recovery from a subdirectory to the repository top level for both Git commands", async () => {
    const root = await repository();
    const record = ".arc/active/record.md";
    await track(root, record);
    await git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
    await git(root, "switch", "-c", "work");
    const nested = join(root, "packages");
    await mkdir(nested);

    const refusal = refusalOf(await store(nested).version());
    expect(refusal).toMatchObject({ code: "tracked-state", roots: [".arc/active/"] });
    expect(refusal.remedy.text).toMatch(/(?:top level|top-level).*git rev-parse --show-toplevel/iu);
    const top = await git(nested, ...recoveryArgs(refusal.remedy.text, "rev-parse --show-toplevel"));
    const list = recoveryArgs(refusal.remedy.text, "ls-tree -r --full-tree --name-only HEAD");
    expect(await git(top, ...list)).toBe(record);
    await git(top, ...recoveryArgs(refusal.remedy.text, "rm -r -f -q --ignore-unmatch -- .arc/active/"));
    expect(await git(root, "diff", "--cached", "--diff-filter=D", "--name-only")).toBe(record);
    await commitAll(root, "delete tracked state");
    expect(await findTrackedStateRoots(makeGitExec(nested))).toEqual([]);
    expect(await store(root).version()).toMatchObject({ status: "ok" });
  });

  it("never names the in-repo override", async () => {
    const root = await repository();
    await track(root, ".arc/completed/archive.md");
    const absent = refusalOf(await store(root).version());
    await git(root, "update-ref", REGISTRY, await git(root, "rev-parse", "HEAD"));
    const present = refusalOf(await store(root).version());
    for (const refusal of [absent, present]) expect(JSON.stringify(refusal)).not.toContain("ARC_IN_REPO_STORE");
  });

  it("still refuses while the deletion is only staged, and opens once it is committed", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    await git(root, "rm", "-r", "-q", "--", ".arc/active/");
    expect(refusalOf(await store(root).version())).toMatchObject({ code: "tracked-state" });
    await git(root, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "delete tracked state");
    expect(await store(root).version()).toMatchObject({ status: "ok" });
  });

  it("finishes removing tracked state with literal pathspecs and one root's removal already staged", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    await track(root, ".arc/backlog/stub.md");
    await git(root, "update-ref", REGISTRY, "HEAD");
    await git(root, "switch", "-c", "work");
    await git(root, "rm", "-r", "--", ".arc/active/");

    const refusal = refusalOf(await store(root).version());
    await execFileAsync("git", recoveryArgs(refusal.remedy.text, "rm -r -f -q --ignore-unmatch -- .arc/active/"), {
      cwd: root, env: { ...process.env, GIT_LITERAL_PATHSPECS: "1" },
    });
    expect(await git(root, "ls-files", "--", ".arc/active/", ".arc/backlog/")).toBe("");
    await expect(lstat(join(root, ".arc/backlog/stub.md"))).rejects.toMatchObject({ code: "ENOENT" });
    await commitAll(root, "delete tracked state");
    expect(await store(root).version()).toMatchObject({ status: "ok" });
  });

  it("keeps case-insensitive pathspecs from including files outside the protected roots", async () => {
    const root = await repository();
    const record = ".arc/active/record.md";
    await track(root, record);
    await track(root, ".arc/Backlog/other.md");
    await git(root, "update-ref", "refs/remotes/origin/main", "HEAD");
    const { remedy } = refusalOf(await store(root).version());
    const env: NodeJS.ProcessEnv = { ...process.env, GIT_ICASE_PATHSPECS: "1" };
    if (/`unset GIT_ICASE_PATHSPECS`/u.test(remedy.text)) delete env.GIT_ICASE_PATHSPECS;

    const args = recoveryArgs(remedy.text, "rm -r -f -q --ignore-unmatch -- .arc/active/");
    args.splice(1, 0, "--dry-run");
    args.splice(args.indexOf("-q"), 1);
    const removal = await execFileAsync("git", args, { cwd: root, env });
    expect.soft(removal.stdout.trim()).toBe(`rm '${record}'`);
    const listing = await execFileAsync("git", recoveryArgs(remedy.text, "ls-tree -r --full-tree --name-only HEAD"), { cwd: root, env });
    expect(listing.stdout.trim()).toBe(record);
  });

  it("composes the ref backend over a tree that tracks no state", async () => {
    const root = await repository();
    await track(root, ".arc/system/arc-config.yml");
    expect(await store(root).version()).toMatchObject({ status: "ok" });
  });

  it("composes the ref backend over an unborn HEAD", async () => {
    const root = await repository();
    expect(await store(root).version()).toMatchObject({ status: "ok" });
  });

  it("reports an unavailable HEAD tree and leaves it absent in a treeless clone", async () => {
    const source = await repository();
    await track(source, ".arc/active/meta-one.md");
    const tree = await git(source, "rev-parse", "HEAD^{tree}");
    await git(source, "config", "uploadpack.allowFilter", "true");
    const clone = await mkdtemp(join(tmpdir(), "arc-tracked-state-treeless-"));
    cleanup.push(clone);
    await git(source, "clone", "--filter=tree:0", "--no-checkout", pathToFileURL(source).href, clone);

    const treePresent = async () =>
      (await git(clone, "cat-file", "--batch-all-objects", "--batch-check=%(objectname)")).split("\n").includes(tree);
    expect(await treePresent()).toBe(false);
    const [inspection] = await Promise.allSettled([findTrackedStateRoots(makeGitExec(clone))]);
    expect({ treePresent: await treePresent(), inspection: inspection?.status })
      .toEqual({ treePresent: false, inspection: "rejected" });
    await git(clone, "checkout", "--force", "HEAD");
    expect(await findTrackedStateRoots(makeGitExec(clone))).toEqual([".arc/active/"]);
  });

  it("propagates the Git failure at first use when the branch's commit object is missing", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    const commit = await git(root, "rev-parse", "HEAD");
    const path = join(root, ".git", "objects", commit.slice(0, 2), commit.slice(2));
    await rename(path, `${path}.saved`);
    expect(await git(root, "rev-parse", "--verify", "refs/heads/main")).toBe(commit);
    await expect(store(root).version()).rejects.toMatchObject({ kind: "nonzero-exit" });
    await rename(`${path}.saved`, path);
    expect(refusalOf(await store(root).version())).toMatchObject({ code: "tracked-state" });
  });

  it("reads the whole tree from a checkout root below the repository's top level", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    const nested = join(root, "packages", "nested");
    await mkdir(nested, { recursive: true });
    expect(refusalOf(await store(nested).version())).toMatchObject({ code: "tracked-state", roots: [".arc/active/"] });
  });

  it("finds nothing tracked outside a Git repository", async () => {
    const outside = await mkdtemp(join(tmpdir(), "arc-not-a-repository-"));
    cleanup.push(outside);
    expect(await findTrackedStateRoots(makeGitExec(outside))).toEqual([]);
  });
});

const IDENTITY = "test-user";
const UNIT = "known-unit";
const RECOVERY_BRANCH = "recover/state";
const LOCAL_PIN = "recover/local";
const HOST_PIN = "recover/host";
const BASE_PIN = "recover/base";
const HIDDEN = ".arc/active/hidden.md";
const STAGED = ".arc/active/staged.md";
const LEGACY = ".arc/legacy.md";
const OUTSIDE_CONE = ".arc/backlog/outside.md";
const HUNKS = ".arc/active/hunks.md";
const DISCARD = ".arc/active/discard.md";
const IGNORED = ".arc/active/ignored.tmp";
const TRACKED_IGNORED = ".arc/active/notes.local.md";
const RECOVERY_TIMEOUT = 90_000;

function hunks(top: string, bottom: string): string {
  return `${top}\n${"unchanged\n".repeat(12)}${bottom}\n`;
}

async function put(root: string, path: string, contents: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), contents);
}

async function runArc(cwd: string, args: string[]) {
  const exit = process.exitCode;
  const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(cwd);
  const out: string[] = [];
  const err: string[] = [];
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    out.push(chunk.toString());
    return true;
  });
  const stderr = vi.spyOn(process.stderr, "write").mockImplementation((chunk: string | Uint8Array) => {
    err.push(chunk.toString());
    return true;
  });
  try {
    process.exitCode = 0;
    const error = await dispatchRegisteredCli(args).catch((cause: unknown) => cause);
    return { stdout: out.join(""), stderr: err.join(""), exitCode: Number(process.exitCode), error };
  } finally {
    process.exitCode = exit;
    cwdSpy.mockRestore();
    stdout.mockRestore();
    stderr.mockRestore();
  }
}

async function arcOk(root: string, args: string[]): Promise<string> {
  const report = await runArc(root, args);
  if (report.error !== undefined) throw report.error;
  expect(report.exitCode, report.stdout + report.stderr).toBe(0);
  return report.stdout;
}

async function refusedStatus(root: string): Promise<string> {
  const result = await runArc(root, ["status"]);
  expect(result.error).toMatchObject({ refusal: { code: "tracked-state" } });
  const refusal = result.error as { refusal: { remedy: { text: string } } };
  return refusal.refusal.remedy.text;
}

async function legacyProject(origin: string, publisher: string, refused: string, trackedIgnored = false): Promise<void> {
  const generic = trackedIgnored ? "*.local.md\n" : "";
  await put(publisher, ".gitignore", `${IGNORED}\n.arc/user/\n.arc/active/*/temp-*\n${generic}src/host-only.txt\n`);
  await put(publisher, HIDDEN, "committed hidden\n");
  await put(publisher, STAGED, "committed stage\n");
  await put(publisher, OUTSIDE_CONE, "outside cone\n");
  await put(publisher, HUNKS, hunks("old top", "old bottom"));
  await put(publisher, DISCARD, "committed discarded path\n");
  await put(publisher, LEGACY, "common\n".repeat(12) + "old legacy\n");
  await put(publisher, "src/code.txt", "committed code\n");
  if (trackedIgnored) {
    await put(publisher, TRACKED_IGNORED, "tracked despite an ignore rule\n");
    await git(publisher, "add", "-f", TRACKED_IGNORED);
  }
  await commitAll(publisher, "seed the legacy project");
  await git(publisher, "push", origin, "main");
  await git(refused, "fetch", "origin");
  await git(refused, "merge", "--ff-only", "origin/main");
}

it("migrates a base that still tracks state by following the refusal", async () => {
  const parent = await mkdtemp(join(tmpdir(), "arc-hand-migration-"));
  cleanup.push(parent);
  const { origin, cloneA: base, cloneB: next, cleanup: cleanupClones } = await setupMultiClone({ parent,
    cloneB: { config: { "arc.identity": IDENTITY, "remote.origin.arc-state": "push" } } });
  onTestFinished(cleanupClones);
  await legacyProject(origin, base, next, true);
  const personal = "user/owner/SESSION-NOTES.md";
  const draft = "active/example/temp-draft.md";
  const localFiles = [personal, draft].flatMap(path => [`.arc/${path}`, `.arc-legacy/${path}`]);
  await put(base, `.arc/${personal}`, "personal notes\n");
  await put(base, `.arc/${draft}`, "ignored draft\n");
  expect(await git(base, "status", "--porcelain")).toBe("");

  const tip = await git(origin, "rev-parse", "refs/heads/main");
  await git(origin, "update-ref", "refs/heads/refs/heads/main", "refs/heads/main^");
  await git(base, "update-ref", "refs/remotes/origin/main", "HEAD^");
  await git(base, "config", "remote.origin.fetch", "+refs/heads/other:refs/remotes/origin/other");
  const remedy = await refusedStatus(base);
  expect(remedy).not.toContain("arc store migrate --import");
  const check = printedScript(remedy, "Check the remote base");
  const saved = join(parent, "saved ARC files");
  const fill = (command: string) => command.replaceAll("<base>", "main").replaceAll("<saved-path>", saved.replaceAll("\\", "/"));
  const shell = (command: string) => runRecoveryShell(base, `${printedCommand(remedy, "unset ")}\n${fill(command)}`);
  const migration = remedy.slice(0, remedy.indexOf("1. Pin the tips"));
  const run = (prefix: string) => shell(printedCommand(migration, prefix));
  const runPrintedArc = (prefix: string, ...flags: string[]) =>
    arcOk(base, [...printedCommand(migration, prefix).split(" ").slice(1), ...flags]);

  await git(origin, "update-ref", "-d", "refs/heads/main");
  await expect(shell(check)).rejects.toMatchObject({ stderr: expect.stringContaining("did not list the exact ref refs/heads/main") });
  await git(origin, "update-ref", "refs/heads/main", tip);
  expect((await shell(check)).stdout).toContain(HIDDEN);
  expect(await git(base, "rev-parse", "FETCH_HEAD")).toBe(tip);
  expect(await git(base, "rev-parse", "refs/remotes/origin/main")).not.toBe(tip);
  await git(origin, "update-ref", "-d", "refs/heads/refs/heads/main");
  await git(base, "config", "remote.origin.fetch", "+refs/heads/*:refs/remotes/origin/*");

  expect(await git(base, "branch", "--show-current")).toBe("main");
  await run("cp -R .arc ");
  await run("git clean -f -d -x -q -- .arc");
  expect((await run("git ls-files --others -- .arc")).stdout).toBe("");
  await run("git mv .arc .arc-legacy");
  await run("git commit -m 'chore(arc): archive");
  expect(await git(base, "ls-tree", "-r", "--name-only", "HEAD", "--", ".arc", ...localFiles)).toBe("");
  expect(await git(base, "show", "HEAD:.arc-legacy/active/hidden.md")).toBe("committed hidden");
  expect(await git(base, "show", `HEAD:${TRACKED_IGNORED.replace(".arc/", ".arc-legacy/")}`)).toBe("tracked despite an ignore rule");
  expect(await readFile(join(saved, personal), "utf8")).toBe("personal notes\n");
  expect(await readFile(join(saved, draft), "utf8")).toBe("ignored draft\n");

  await runPrintedArc("arc init", "--yes", "--identity", IDENTITY, "--pm-mode", "none");
  await arcOk(base, ["status"]);
  // Keep the fixture's install commit independent of the shipped hook checks.
  const hooks = join(parent, "empty-hooks");
  await mkdir(hooks);
  await git(base, "config", "core.hooksPath", hooks);
  await run("git add --all");
  await run("git commit -m 'chore(arc): install");
  expect(await git(base, "ls-tree", "-r", "--name-only", "HEAD", "--", ...STATE_ROOTS, ...localFiles)).toBe("");
  await git(base, "config", "branch.main.pushRemote", "wrong-remote");
  const push = printedCommand(migration, 'git push origin "HEAD:');
  const lookup = printedCommand(migration, 'remote_tip "refs/heads/$base"');
  const published = await shell(`set -e\n${check}\n${push}\n${lookup}`);
  expect(published.stdout.trimEnd().split("\n").at(-1)).toBe(await git(base, "rev-parse", "HEAD"));
  await runPrintedArc("arc sync");

  await git(next, "pull", "--ff-only");
  expect(await git(next, "show", "HEAD:.arc-legacy/active/hidden.md")).toBe("committed hidden");
  expect(await git(next, "ls-tree", "-r", "--name-only", "HEAD", "--", ...STATE_ROOTS)).toBe("");
  expect(await git(next, "for-each-ref", REGISTRY)).toBe("");
  const pulled: PullRecoveryReport = JSON.parse(await arcOk(next, ["status", "--fetch", "--skip-projection", "--json"]));
  expect(pulled.warnings ?? []).toEqual([]);
  expect(await git(next, "rev-parse", REGISTRY)).toBe(await git(base, "rev-parse", REGISTRY));
  expect(await git(next, "for-each-ref", "refs/arc/work/")).toBe("");
}, RECOVERY_TIMEOUT);

function printedScript(remedy: string, heading: string): string {
  const script = /^```sh\n([\s\S]+?)^```$/mu.exec(remedy.slice(remedy.indexOf(heading)))?.[1];
  if (script === undefined) throw new Error(`The refusal did not print the shell commands for ${heading}`);
  return script;
}

function runRecoveryShell(cwd: string, source: string, env = process.env) {
  if (process.platform === "win32") {
    return execFileAsync("bash", ["-c", 'eval "$ARC_TEST_RECOVERY_SCRIPT"'], {
      cwd, env: { ...env, ARC_TEST_RECOVERY_SCRIPT: source },
    });
  }
  return execFileAsync("sh", ["-c", source], { cwd, env });
}

async function publishMigratedBase(publisher: string, kind: "live" | "base", publishStore: boolean) {
  await rename(join(publisher, ".arc"), join(publisher, ".arc-legacy"));
  if (kind === "base") await put(publisher, ".arc-legacy/legacy.md", "common\n".repeat(12) + "base legacy\n");
  await commitAll(publisher, "archive tracked state");
  await arcOk(publisher, ["init", "--yes", "--identity", IDENTITY, "--pm-mode", "none"]);
  await put(publisher, ".gitattributes", ".arc-legacy/** diff=trusted\n");
  if (kind === "live") {
    // The updated archive has revised state files, so only the legacy documentation follows a rename.
    for (const path of [HIDDEN, STAGED, OUTSIDE_CONE, HUNKS, DISCARD]) {
      await put(publisher, path.replace(".arc/", ".arc-legacy/"), `updated archive for ${path}\n`);
    }
  }
  await commitAll(publisher, "install ARC");
  const unit = kind === "live" ? await seedWorkUnit(publisher, UNIT, { identity: IDENTITY, taskList: "# Tasks\n" }) : undefined;
  await git(publisher, "push");
  if (publishStore) await arcOk(publisher, ["sync"]);
  return unit;
}

async function liveDivergence(publisher: string, refused: string): Promise<void> {
  await git(publisher, "switch", "-c", "feature");
  await put(publisher, ".arc/active/host.md", "host state\n");
  await put(publisher, STAGED, "host stage conflict\n");
  await put(publisher, "src/host-only.txt", "host tracked\n");
  await git(publisher, "add", "-f", "src/host-only.txt");
  await commitAll(publisher, "host-only commit");
  await git(publisher, "push", "origin", "feature");
  await git(publisher, "tag", "feature", "HEAD");
  await git(publisher, "push", "origin", "refs/tags/feature");
  await git(publisher, "switch", "main");
  await git(refused, "switch", "-c", "feature");
  await git(refused, "branch", "--set-upstream-to=origin/main");
  await git(refused, "config", "remote.origin.fetch", "+refs/heads/main:refs/remotes/origin/main");
  await git(refused, "tag", "feature");
}

async function addStateMerge(root: string): Promise<string> {
  await git(root, "branch", "side", "HEAD");
  await put(root, HUNKS, hunks("local top", "local bottom"));
  await commitAll(root, "edit both hunks locally");
  await git(root, "switch", "side");
  await put(root, HUNKS, hunks("side top", "side bottom"));
  await put(root, DISCARD, "discarded side edit\n");
  await commitAll(root, "edit both hunks and another state file on the side");
  await git(root, "switch", "feature");
  await git(root, "merge", "--no-ff", "--no-commit", "-s", "ours", "side");
  await put(root, HUNKS, hunks("local top", "side bottom"));
  await commitAll(root, "take a hunk from each parent and discard the side edit");
  return git(root, "rev-parse", "HEAD");
}

async function stageConflictedPath(root: string): Promise<void> {
  const input = makeGitExecInput(root);
  const committed = await git(root, "rev-parse", `HEAD:${DISCARD}`);
  const entry = (stage: number, oid: string) => `100644 ${oid} ${stage}\t${DISCARD}\n`;
  const ours = (await input(["hash-object", "-w", "--stdin"], "conflicted ours\n")).trim();
  const theirs = (await input(["hash-object", "-w", "--stdin"], "conflicted theirs\n")).trim();
  await input(["update-index", "--index-info"],
    `0 ${"0".repeat(committed.length)}\t${DISCARD}\n` + entry(1, committed) + entry(2, ours) + entry(3, theirs));
}

async function dirtyLiveCheckout(root: string): Promise<void> {
  await git(root, "sparse-checkout", "set", "--cone", ".arc/active", "src");
  await expect(lstat(join(root, ".arc/backlog/outside.md"))).rejects.toMatchObject({ code: "ENOENT" });
  await put(root, STAGED, "staged only\n");
  await git(root, "add", STAGED);
  await put(root, STAGED, "working only\n");
  await put(root, ".arc/active/untracked.md", "untracked\n");
  await put(root, ".arc/user/test-user/inbox.md", "personal\n");
  await put(root, "src/code.txt", "pending code\n");
  await put(root, "src/host-only.txt", "ignored local bytes\n");
  await stageConflictedPath(root);
}

async function recoveryFixture(kind: "live" | "base", publishStore = true) {
  const parent = await mkdtemp(join(tmpdir(), "arc-state-recovery-"));
  cleanup.push(parent);
  const topology = await setupMultiClone({ parent, cloneA: { config: { "arc.identity": IDENTITY } },
    cloneB: { config: { "arc.identity": IDENTITY, "remote.origin.arc-state": "push" } } });
  onTestFinished(topology.cleanup);
  const { origin, cloneA: publisher, cloneB: root } = topology;
  await legacyProject(origin, publisher, root);
  if (kind === "live") await liveDivergence(publisher, root);
  await put(root, LEGACY, "common\n".repeat(12) + "local legacy\n");
  await put(root, ".arc/active/local.md", "local addition\n");
  await put(root, STAGED, "local committed stage\n");
  if (kind === "base") await put(root, ".arc/system/arc-config.yml", "local legacy config\n");
  if (kind === "live") await put(root, OUTSIDE_CONE, "locally edited outside cone\n");
  await commitAll(root, "local committed state");
  const stateMerge = kind === "live" ? await addStateMerge(root) : undefined;
  const unit = await publishMigratedBase(publisher, kind, publishStore);
  if (kind === "live") await dirtyLiveCheckout(root);
  await git(root, "update-index", kind === "live" ? "--assume-unchanged" : "--skip-worktree", HIDDEN);
  await put(root, HIDDEN, "hidden working file\n");
  await put(root, IGNORED, "ignored state\n");
  await git(root, "config", "diff.trusted.command", "true");
  await git(root, "config", "diff.trusted.trustExitCode", "true");
  await git(root, "config", "log.diffMerges", "first-parent");
  return { origin, root, publisher, stateMerge, unit, path: join(parent, "recovered checkout"), branch: kind === "live" ? "feature" : "main" };
}
type RecoveryFixture = Awaited<ReturnType<typeof recoveryFixture>>;

async function checkoutSnapshot(root: string) {
  const files: Record<string, Buffer> = {};
  for (const entry of await readdir(root, { recursive: true, withFileTypes: true })) {
    const location = join(entry.parentPath, entry.name);
    const path = relative(root, location);
    if (entry.isFile() && !path.split(/[\\/]/u).includes(".git")) files[path] = await readFile(location);
  }
  const index = await git(root, "rev-parse", "--path-format=absolute", "--git-path", "index");
  return { head: await git(root, "rev-parse", "HEAD"), files, index: await readFile(index),
    sparse: await readGitFile(root, "info/sparse-checkout"), worktreeConfig: await readGitFile(root, "config.worktree") };
}

async function readGitFile(root: string, name: string): Promise<Buffer | null> {
  const path = await git(root, "rev-parse", "--path-format=absolute", "--git-path", name);
  return readFile(path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return null;
  });
}

const remoteRefs = (root: string) => git(root, "for-each-ref", "--format=%(refname) %(objectname)");

async function startRecovery(fixture: RecoveryFixture) {
  const { origin, root } = fixture;
  const status = await git(root, "status", "--porcelain");
  expect(status).not.toContain(HIDDEN);
  expect(status).not.toContain(IGNORED);
  expect(await git(root, "for-each-ref", "refs/arc-window/")).toBe("");
  const before = await checkoutSnapshot(root);
  const remote = await remoteRefs(origin);
  expect(remote).not.toContain("refs/arc-window/");
  const remedy = await refusedStatus(root);
  const replace: Record<string, string> = {
    "<branch>": fixture.branch, "<base>": "main", "<path>": fixture.path, "<new-branch>": RECOVERY_BRANCH,
    "<local-tip>": LOCAL_PIN, "<host-tip>": HOST_PIN, "<base-tip>": BASE_PIN, "<slug>": UNIT,
  };
  const fill = (command: string) => command.replace(/<[^>]+>/gu, placeholder => replace[placeholder] ?? placeholder);
  const env = { ...process.env, GIT_ICASE_PATHSPECS: "1" };
  const shell = async (cwd: string, script: string) => {
    const clear = printedCommand(remedy, "unset ");
    const source = `${clear}\n${fill(script)}`;
    return runRecoveryShell(cwd, source, env);
  };
  const inWorktree = (command: string) => shell(root, `${printedCommand(remedy, "cd ")} && ${command}`);
  const run = (cwd: string, prefix: string) => {
    const command = printedCommand(remedy, prefix);
    return cwd === fixture.path ? inWorktree(command) : shell(cwd, command);
  };
  const pinScript = () => printedScript(remedy, "1. Pin the tips");
  const pin = (prelude = "") => shell(root, prelude + pinScript());
  const checkBase = () => shell(root, printedScript(remedy, "Check the remote base"));
  const runPrintedArc = (prefix: string) => arcOk(fixture.path, fill(printedCommand(remedy, prefix)).split(" ").slice(1));
  async function unchanged(): Promise<void> {
    expect(await checkoutSnapshot(root)).toEqual(before);
    expect(await remoteRefs(origin)).toBe(remote);
    expect(await git(root, "for-each-ref", "refs/arc-window/")).toBe("");
  }
  return { remedy, checkBase, pin, pinScript, run, shell, inWorktree, runPrintedArc, unchanged };
}
type Recovery = Awaited<ReturnType<typeof startRecovery>>;

async function integrate(fixture: RecoveryFixture, steps: Recovery) {
  const { root, path } = fixture;
  if (steps.remedy.startsWith("This repository does not hold a store.")) {
    const baseState = await steps.checkBase();
    expect(baseState.stdout.trim()).toBe("");
  }
  const pinned = await steps.pin();
  const hostAbsent = pinned.stdout.includes("Host branch is absent");
  await steps.run(root, "git worktree add ");
  await steps.run(path, "git sparse-checkout disable");
  const archive = (await steps.run(path, "git ls-tree -d ")).stdout.trim() !== "";
  const hostConflicts: string[] = [];
  let baseStopped = false;
  let archiveBeforeTake: string | undefined;
  for (const pin of hostAbsent ? ["<base-tip>"] : ["<host-tip>", "<base-tip>"]) {
    if (pin === "<base-tip>") {
      await steps.run(path, "git rm -r -f -q --ignore-unmatch -- .arc/active/");
      const changed = await steps.run(path, "git diff-index --quiet --cached HEAD -- .arc/active/").then(() => false, () => true);
      if (changed) await steps.run(path, "git commit -m 'chore(arc): remove tracked ARC state'");
    }
    const merge = await steps.run(path, `git merge --no-edit refs/heads/${pin}`).then(() => false, () => true);
    if (merge) {
      const unmerged = await git(path, "diff", "--name-only", "--diff-filter=U");
      expect(unmerged).not.toBe("");
      if (pin === "<host-tip>") hostConflicts.push(...unmerged.split("\n"));
      else baseStopped = true;
      const stateConflicts = await steps.run(path, "git diff --no-ext-diff --name-only --diff-filter=U -- .arc/active/");
      if (stateConflicts.stdout !== "") await steps.run(path, "git diff --no-ext-diff --name-only --diff-filter=U -z");
    }
    const hostArcConflicts = archive && pin === "<host-tip>" && merge
      && (await steps.run(path, "git diff --no-ext-diff --name-only --diff-filter=U -- .arc .arc-legacy")).stdout !== "";
    if (archive && (hostArcConflicts || pin === "<base-tip>")) {
      if (pin === "<base-tip>" && !merge) archiveBeforeTake = await readFile(join(path, ".arc-legacy/legacy.md"), "utf8");
      await steps.run(path, "git rm -r -f -q --ignore-unmatch -- .arc .arc-legacy");
      await steps.run(path, "git checkout refs/heads/<base-tip>");
    }
    if (merge) await steps.run(path, "git commit --no-edit");
    else if (archive && pin === "<base-tip>") {
      const changed = await steps.run(path, "git diff-index --quiet --cached HEAD -- .arc .arc-legacy").then(() => false, () => true);
      if (changed) await steps.run(path, "git commit -m 'chore(arc): take ARC trees from the base'");
    }
  }
  return { hostConflicts, baseStopped, archiveBeforeTake };
}

async function checkRecovery(fixture: RecoveryFixture, steps: Recovery): Promise<void> {
  const { path } = fixture;
  expect((await steps.run(path, "git ls-tree -r --full-tree --name-only HEAD")).stdout.trim()).toBe("");
  await steps.run(path, "git merge-base --is-ancestor refs/heads/<local-tip> HEAD");
  await steps.run(path, "git merge-base --is-ancestor refs/heads/<host-tip> HEAD");
  await steps.run(path, "git merge-base --is-ancestor refs/heads/<base-tip> HEAD");
  await steps.run(path, "git diff-tree ");
}

interface PullRecoveryReport { warnings?: { code: string; rendered: string }[] }

async function pullRecovery(steps: Recovery): Promise<PullRecoveryReport> {
  return JSON.parse(await steps.runPrintedArc("arc status --fetch --skip-projection --json")) as PullRecoveryReport;
}

async function expectLocalHistory({ root, stateMerge }: RecoveryFixture, steps: Recovery): Promise<void> {
  for (const setting of ["first-parent", "off"]) {
    await git(root, "config", "log.diffMerges", setting);
    const { stdout } = await steps.run(root, "git log --no-ext-diff --no-textconv -p --diff-merges=separate --full-history refs/heads/<base-tip>");
    expect(stdout).toContain("+local addition");
    expect(stdout).toContain("+discarded side edit");
    const patches = stdout.split(`commit ${stateMerge} (from `).slice(1).map(part => part.split("\ncommit ")[0]);
    expect(patches).toHaveLength(2);
    expect(patches).toEqual(expect.arrayContaining([
      expect.stringContaining("+side bottom"), expect.stringContaining("+local top"),
    ]));
  }
  await git(root, "config", "log.diffMerges", "first-parent");
}

async function expectStagedHistory({ root }: RecoveryFixture, steps: Recovery): Promise<void> {
  const entries = await steps.run(root, "git ls-files -s");
  expect(entries.stdout).toContain(`0\t${STAGED}`);
  const command = printedCommand(steps.remedy, "git show ");
  const show = async (stage: number, path: string) => {
    const filled = command.replace("<stage>", String(stage)).replace("<path>", path);
    return (await steps.shell(root, filled)).stdout.trim();
  };
  expect(await show(0, STAGED)).toBe("staged only");
  expect(await show(1, DISCARD)).toBe("committed discarded path");
  expect(await show(2, DISCARD)).toBe("conflicted ours");
  expect(await show(3, DISCARD)).toBe("conflicted theirs");
}

describe("recovering a checkout that still tracks state", () => {
  it("recovers a sparse live branch and finds the work unit without changing the refused checkout or publishing", async () => {
    const fixture = await recoveryFixture("live");
    const steps = await startRecovery(fixture);
    expect(steps.remedy).toMatch(/^This repository does not hold a store/u);
    const integration = await integrate(fixture, steps);
    expect(integration.hostConflicts).toContain(STAGED);
    expect(integration.baseStopped).toBe(false);
    expect(integration.archiveBeforeTake).toContain("local legacy");
    expect(await readFile(join(fixture.path, "src/host-only.txt"), "utf8")).toMatch(/^host tracked\r?\n$/u);
    expect(await git(fixture.path, "log", "-1", "--format=%s")).toBe("chore(arc): take ARC trees from the base");
    await git(fixture.path, "diff", "--ext-diff", "--exit-code", `refs/heads/${BASE_PIN}`, "HEAD^", "--", ".arc-legacy/legacy.md");
    const treeCheck = printedCommand(steps.remedy, "git diff-tree ");
    await expect(steps.inWorktree(treeCheck.replace(" HEAD -- ", " HEAD^ -- "))).rejects.toMatchObject({ code: 1 });
    await checkRecovery(fixture, steps);
    expect((await pullRecovery(steps)).warnings ?? []).toEqual([]);
    expect(await refusedStatus(fixture.root)).toMatch(/^This repository holds a store/u);
    expect(await steps.runPrintedArc("arc status <slug>")).toContain(UNIT);
    await expectLocalHistory(fixture, steps);
    expect((await steps.run(fixture.root, "git log --no-ext-diff --no-textconv -p --diff-merges=separate --full-history refs/heads/<local-tip>")).stdout)
      .toContain("host state");
    await expectStagedHistory(fixture, steps);
    await arcOk(fixture.path, ["status"]);
    await steps.unchanged();
  }, RECOVERY_TIMEOUT);

  it("stops before pulling when the recovery branch squashes the host tip", async () => {
    const fixture = await recoveryFixture("live");
    await git(fixture.root, "config", `branch.${RECOVERY_BRANCH}.mergeoptions`, "--squash");
    const steps = await startRecovery(fixture);
    await integrate(fixture, steps);
    await steps.run(fixture.path, "git merge-base --is-ancestor refs/heads/<local-tip> HEAD");
    await expect(steps.run(fixture.path, "git merge-base --is-ancestor refs/heads/<host-tip> HEAD")).rejects.toMatchObject({ code: 1 });
    await expect(checkRecovery(fixture, steps)).rejects.toMatchObject({ code: 1 });
    expect(await git(fixture.root, "for-each-ref", REGISTRY)).toBe("");
    await steps.unchanged();

    await steps.run(fixture.root, "git worktree remove ");
    await steps.run(fixture.root, "git branch -D ");
    const retry = await startRecovery(fixture);
    await integrate(fixture, retry);
    await checkRecovery(fixture, retry);
    expect((await pullRecovery(retry)).warnings ?? []).toEqual([]);
    expect(await refusedStatus(fixture.root)).toMatch(/^This repository holds a store/u);
    await retry.unchanged();
  }, RECOVERY_TIMEOUT);

  it("recovers a diverged base checkout and confirms a registry with no work unit", async () => {
    const fixture = await recoveryFixture("base");
    const steps = await startRecovery(fixture);
    const { hostConflicts } = await integrate(fixture, steps);
    expect(hostConflicts).toEqual(expect.arrayContaining([".arc/system/arc-config.yml", ".arc-legacy/legacy.md"]));
    await checkRecovery(fixture, steps);
    expect((await pullRecovery(steps)).warnings ?? []).toEqual([]);
    expect(await refusedStatus(fixture.root)).toMatch(/^This repository holds a store/u);
    expect(await git(fixture.root, "for-each-ref", "refs/arc/work/")).toBe("");
    await arcOk(fixture.path, ["status"]);
    await steps.unchanged();
  }, RECOVERY_TIMEOUT);

  it("stops when the pull has no warning but the repository still holds no store", async () => {
    const fixture = await recoveryFixture("base", false);
    const steps = await startRecovery(fixture);
    await integrate(fixture, steps);
    await checkRecovery(fixture, steps);
    expect((await pullRecovery(steps)).warnings ?? []).toEqual([]);
    expect(await refusedStatus(fixture.root)).toMatch(/^This repository does not hold a store/u);
    await steps.unchanged();
  }, RECOVERY_TIMEOUT);

  it("stops a retry on a ref update warning even though its first pull brought the registry", async () => {
    const fixture = await recoveryFixture("live");
    const first = await startRecovery(fixture);
    await integrate(fixture, first);
    await checkRecovery(fixture, first);
    expect((await pullRecovery(first)).warnings ?? []).toEqual([]);
    await first.unchanged();
    await first.run(fixture.root, "git worktree remove ");
    await first.run(fixture.root, "git branch -D ");

    const task = fixture.unit?.taskList;
    if (task === undefined) throw new Error("Expected a stored task list before the retry");
    const movedRef = await git(fixture.publisher, "for-each-ref", "--format=%(refname)", "refs/arc/work/");
    const oldTip = await git(fixture.publisher, "rev-parse", movedRef);
    await seedStore(fixture.publisher, SlugSchema.parse(IDENTITY), [
      { reference: task.reference, content: "# Tasks\n\nChanged during retry.\n", expected: task.version },
    ]);
    await arcOk(fixture.publisher, ["sync"]);
    expect(await git(fixture.publisher, "rev-parse", movedRef)).not.toBe(oldTip);
    const tracking = movedRef.replace("refs/arc/", "refs/arc-remotes/origin/");
    expect(await git(fixture.root, "rev-parse", tracking)).toBe(oldTip);
    const lock = await git(fixture.root, "rev-parse", "--path-format=absolute", "--git-path", `${tracking}.lock`);
    await mkdir(dirname(lock), { recursive: true });
    await writeFile(lock, "");

    const retry = await startRecovery(fixture);
    await integrate(fixture, retry);
    await checkRecovery(fixture, retry);
    const warnings = (await pullRecovery(retry)).warnings?.map(warning => ({
      code: warning.code, rendered: warning.rendered.replaceAll("\\", "/"),
    }));
    expect(warnings).toContainEqual({ code: "pull-notice", rendered: expect.stringContaining(`${tracking}.lock`) });
    expect(await git(fixture.root, "rev-parse", tracking)).toBe(oldTip);
    expect(await refusedStatus(fixture.root)).toMatch(/^This repository holds a store/u);
    await retry.unchanged();
  }, RECOVERY_TIMEOUT);
});

describe("looking up the recovery branches", () => {
  it.each(["feature", "main"])("stops when only a ref that looks like %s remains at lookup", async (branch) => {
    const fixture = await recoveryFixture("live");
    const ref = `refs/heads/${branch}`;
    const alias = `refs/heads/${ref}`;
    await git(fixture.origin, "update-ref", alias, ref);
    await git(fixture.origin, "update-ref", "-d", ref);
    const steps = await startRecovery(fixture);
    await expect(steps.pin()).rejects.toMatchObject({
      code: 1, stderr: expect.stringContaining(`Remote lookup did not list the exact ref ${ref}`),
    });
    await expect(lstat(fixture.path)).rejects.toMatchObject({ code: "ENOENT" });
    await steps.unchanged();

    // The separate publication lookup also rejects the full-ref lookalike.
    if (branch === fixture.branch) {
      const defineRemoteTip = steps.pinScript().split("\npin_remote_tip() {")[0];
      const lookup = printedCommand(steps.remedy, 'remote_tip "refs/heads/<branch>"');
      await expect(steps.shell(fixture.root, `${defineRemoteTip}\n${lookup}`)).rejects.toMatchObject({ code: 1 });
      await steps.unchanged();
    }
  }, RECOVERY_TIMEOUT);

  it.each([
    { branch: "feature", mode: "disappears" }, { branch: "main", mode: "disappears" },
    { branch: "feature", mode: "moves" }, { branch: "main", mode: "moves" },
  ])("stops if $branch $mode between the lookup and fetch", async ({ branch, mode }) => {
    const fixture = await recoveryFixture("live");
    const ref = `refs/heads/${branch}`;
    const alias = `refs/heads/${ref}`;
    const original = await git(fixture.origin, "rev-parse", ref);
    const replacement = await git(fixture.origin, "rev-parse", `${ref}^`);
    await git(fixture.origin, "update-ref", alias, original);
    const steps = await startRecovery(fixture);
    const change = mode === "disappears" ? `update-ref -d "${ref}"` : `update-ref "${ref}" "${replacement}"`;
    const scheduleChange = [
      "git() {",
      `  if [ "$1" = fetch ] && [ "$5" = "${ref}" ]; then`,
      `    command git -C '${fixture.origin}' ${change} || return 1`,
      "  fi",
      '  command git "$@"',
      "}",
      "",
    ].join("\n");
    try {
      const reason = mode === "disappears" ? "did not list the exact ref" : "moved during fetch";
      await expect(steps.pin(scheduleChange)).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining(reason) });
      await expect(git(fixture.root, "show-ref", "--verify", `refs/heads/${branch === "main" ? BASE_PIN : HOST_PIN}`)).rejects.toBeDefined();
    } finally {
      await git(fixture.origin, "update-ref", ref, original);
    }
    await steps.unchanged();
  }, RECOVERY_TIMEOUT);

  it("skips an absent host branch and stops for unrelated lookup failures or an absent base", async () => {
    const fixture = await recoveryFixture("live");
    const { root, origin, path } = fixture;
    await git(origin, "update-ref", "-d", "refs/heads/feature");
    const absentHost = await startRecovery(fixture);
    await integrate(fixture, absentHost);
    expect(await git(path, "ls-tree", "-r", "HEAD", "--", ...STATE_ROOTS)).toBe("");
    await absentHost.run(path, "git merge-base --is-ancestor refs/heads/<local-tip> HEAD");
    await absentHost.run(path, "git merge-base --is-ancestor refs/heads/<base-tip> HEAD");
    await absentHost.unchanged();

    await git(root, "remote", "set-url", "origin", join(origin, "missing"));
    const failedLookup = await startRecovery(fixture);
    await expect(failedLookup.pin()).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("fatal:") });
    await failedLookup.unchanged();

    await git(root, "remote", "set-url", "origin", origin);
    await git(origin, "update-ref", "-d", "refs/heads/main");
    const absentBase = await startRecovery(fixture);
    await expect(absentBase.pin()).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Could not pin the base branch main") });
    await absentBase.unchanged();
  }, RECOVERY_TIMEOUT);
});
