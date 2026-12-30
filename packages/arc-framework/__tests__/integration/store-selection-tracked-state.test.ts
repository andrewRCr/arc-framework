/** A ref store composed over a checkout whose HEAD still tracks ARC state refuses at its first use. */

import { execFile } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, readFile, rename, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { promisify } from "node:util";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { createExecaGitExec } from "../../src/lib/git/process-executor.js";
import { createStore, selectStore } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-store-ports.js";
import { bindProjectionFanOut, disposeProjectionFanOut } from "../../src/lib/store/projection/fan-out-binding.js";
import { locateProjection } from "../../src/lib/store/projection/location.js";
import { beginProjectionCommand } from "../../src/lib/store/projection/process-state.js";
import { findTrackedStateRoots } from "../../src/lib/store/selection.js";
import type { StoreResult } from "../../src/lib/store/refusal.js";
import { commitAll, createTempRepo, makeGitExec, makeGitExecInput } from "../helpers/integration.js";
import { removeGitBackedDirs } from "../helpers/temp-repo.js";
import { testStorePorts } from "../helpers/store/in-repo-ports.js";
import { createReferenceFixture } from "../helpers/store/reference-fixture.js";

import { setupMultiClone } from "../helpers/multi-clone.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { timeLimit } from "../helpers/time-limit.js";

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

/** Assert no store write reached the repository: no ref store directory, and no state refs. */
async function expectNoStoreWrites(root: string): Promise<void> {
  const commonDir = await git(root, "rev-parse", "--path-format=absolute", "--git-common-dir");
  await expect(lstat(join(commonDir, "arc"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(await git(root, "for-each-ref", "refs/arc/")).toBe("");
}

const provenance = { verb: "test", lifecycleAction: "update" };

afterEach(async () => { await removeGitBackedDirs(cleanup.splice(0)); });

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

  it("uses the target checkout for the refusal when Git defaults to another repository", async () => {
    const target = await repository();
    await track(target, ".arc/active/meta-one.md");
    await git(target, "update-ref", REGISTRY, "HEAD");
    const other = await repository();
    await track(other, "README.md");

    const ports = testStorePorts(target, makeGitExec(other), makeGitExecInput(other));
    const refusal = refusalOf(await selectStore(ports, {}).version());
    expect(refusal).toMatchObject({ code: "tracked-state", roots: [".arc/active/"] });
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

  it("gives the same prose remedy with and without a store registry", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    const absent = refusalOf(await store(root).version());
    await git(root, "update-ref", REGISTRY, "HEAD");
    const present = refusalOf(await store(root).version());

    const remedy = present.remedy.text;
    expect.soft(remedy).toBe(absent.remedy.text);
    expect.soft(remedy).toContain("Where the base branch still tracks files under any of ARC's state roots");
    expect.soft(remedy).toContain("migrate it by hand on a checkout of the base");
    expect.soft(remedy).toContain("Any other branch must hold the migrated base and track nothing under those roots, "
      + "with any state it still needs carried into the store.");
    for (const fragment of ["arc store migrate --import", "--import", "compare --branch", "refs/arc-window"]) {
      expect.soft(remedy).not.toContain(fragment);
    }
    expect.soft(JSON.stringify(present)).not.toContain("ARC_IN_REPO_STORE");
    expect.soft(remedy).not.toMatch(/```|~~~|\$\(|\|\||&&|\bfunction\s+\w+|\b\w+\s*\(\s*\)\s*\{/u);
  });

  it("names only the tracked root in the condition and all state roots in the base remedy", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    const refusal = refusalOf(await store(root).version());
    expect(refusal).toMatchObject({ code: "tracked-state", class: "recoverable", roots: [".arc/active/"],
      condition: "This checkout's HEAD tracks ARC state under .arc/active/, which this build of ARC keeps in its store rather than on the branch." });
    const listedRoots = STATE_ROOTS.map(stateRoot => `\`${stateRoot}\``).join(", ");
    const base = refusal.remedy.text.split("\n\n")[0];
    expect.soft(base).toContain(`(${listedRoots}; list its tree under them to check)`);
    expect.soft(base).toContain("carry the state the project still needs from `.arc-legacy/` and the saved copy into the store; "
      + "then publish the base with `git push`");
  });

  it("still refuses while the deletion is only staged, and opens once it is committed", async () => {
    const root = await repository();
    await track(root, ".arc/active/meta-one.md");
    await git(root, "rm", "-r", "-q", "--", ".arc/active/");
    expect(refusalOf(await store(root).version())).toMatchObject({ code: "tracked-state" });
    await git(root, "-c", "core.hooksPath=/dev/null", "commit", "-q", "-m", "delete tracked state");
    expect(await store(root).version()).toMatchObject({ status: "ok" });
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
const LEGACY_RECORD = ".arc/active/record.md";
const TRACKED_IGNORED = ".arc/active/notes.local.md";
const RECOVERY_TIMEOUT = timeLimit("derived332526ms");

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

it("migrates a base that still tracks state by following the refusal", async ({ signal }) => {
  const parent = await mkdtemp(join(tmpdir(), "arc-hand-migration-"));
  cleanup.push(parent);
  const { origin, cloneA: base, cloneB: next, cleanup: cleanupClones } = await setupMultiClone({ parent,
    cloneB: { config: { "arc.identity": IDENTITY, "remote.origin.arc-state": "push" } } });
  onTestFinished(cleanupClones);
  await put(base, ".gitignore", ".arc/user/\n.arc/active/*/temp-*\n*.local.md\n");
  await put(base, LEGACY_RECORD, "tracked state\n");
  await put(base, TRACKED_IGNORED, "tracked despite an ignore rule\n");
  await git(base, "add", "-f", TRACKED_IGNORED);
  await commitAll(base, "seed the legacy project");
  await git(base, "push");
  const personal = "user/owner/SESSION-NOTES.md";
  const draft = "active/example/temp-draft.md";
  const localFiles = [personal, draft].flatMap(path => [`.arc/${path}`, `.arc-legacy/${path}`]);
  await put(base, `.arc/${personal}`, "personal notes\n");
  await put(base, `.arc/${draft}`, "ignored draft\n");
  expect(await git(base, "status", "--porcelain")).toBe("");

  const remedy = await refusedStatus(base);
  expect(remedy).toContain("list its tree under them to check");
  expect(await git(origin, "ls-tree", "-r", "--name-only", "refs/heads/main", "--", ...STATE_ROOTS))
    .toContain(LEGACY_RECORD);
  expect(remedy).toContain("migrate it by hand on a checkout of the base");
  expect(await git(base, "branch", "--show-current")).toBe("main");

  const saved = join(parent, "saved ARC files");
  expect(remedy).toContain("save `.arc/` outside the repository");
  await cp(join(base, ".arc"), saved, { recursive: true });
  expect(remedy).toContain("remove every file Git does not track under it, personal files under `.arc/user/` included");
  await git(base, "clean", "-f", "-d", "-x", "-q", "--", ".arc");
  expect(await git(base, "ls-files", "--others", "--", ".arc")).toBe("");
  expect(remedy).toContain("move `.arc/` to `.arc-legacy/` and commit the move");
  await git(base, "mv", ".arc", ".arc-legacy");
  await commitAll(base, "archive tracked ARC state");
  expect(await git(base, "ls-tree", "-r", "--name-only", "HEAD", "--", ".arc", ...localFiles)).toBe("");
  expect(await git(base, "show", "HEAD:.arc-legacy/active/record.md")).toBe("tracked state");
  expect(await git(base, "show", `HEAD:${TRACKED_IGNORED.replace(".arc/", ".arc-legacy/")}`))
    .toBe("tracked despite an ignore rule");
  expect(await readFile(join(saved, personal), "utf8")).toBe("personal notes\n");
  expect(await readFile(join(saved, draft), "utf8")).toBe("ignored draft\n");

  expect(remedy).toContain("install ARC with `arc init` and commit the install");
  await arcOk(base, ["init", "--yes", "--identity", IDENTITY, "--pm-mode", "none"]);
  expect(remedy).toContain("Then run the command again.");
  await arcOk(base, ["status"]);
  expect(remedy).toContain("checking that the project's ignore rules left none of the installed files out of that commit");
  expect(await git(base, "check-ignore", ".arc/user/README.md")).toBe(".arc/user/README.md");
  await git(base, "add", "-f", "--", ".arc/user/README.md");
  await git(base, "add", "-A");
  const cliBin = resolve(import.meta.dirname, "../../../../node_modules/.bin");
  // the hooks a commit and a push run can outlast the time limit, so the test's signal stops them with their Git
  const gitWithHooks = createExecaGitExec(undefined, { ...process.env, PATH: `${cliBin}${delimiter}${process.env.PATH ?? ""}` });
  const installCommit = await gitWithHooks("git", [
    "commit", "-m", "chore: install ARC", "-m", "Context: standalone (maintenance)",
  ], { cwd: base, signal });
  expect(installCommit.stdout + installCommit.stderr).toContain("Pre-commit checks PASSED");
  expect(installCommit.stdout + installCommit.stderr).toContain("Commit validation PASSED");
  const { files: installed }: { files: Record<string, unknown> } =
    JSON.parse(await readFile(join(base, ".arc/system/.internal/manifest.json"), "utf8"));
  const committed = (await git(base, "ls-tree", "-r", "--name-only", "HEAD", "--", ".arc")).split("\n");
  expect(committed).toEqual(expect.arrayContaining(Object.keys(installed).map(path => `.arc/${path}`)));
  expect(await git(base, "ls-tree", "-r", "--name-only", "HEAD", "--", ...STATE_ROOTS, ...localFiles)).toBe("");

  expect(remedy).toContain("publish the base with `git push` and the store with `arc sync`");
  await gitWithHooks("git", ["push"], { cwd: base, signal });
  await arcOk(base, ["sync"]);
  await git(next, "pull", "--ff-only");
  expect(await git(next, "show", "HEAD:.arc-legacy/active/record.md")).toBe("tracked state");
  expect(await git(next, "ls-tree", "-r", "--name-only", "HEAD", "--", ...STATE_ROOTS)).toBe("");
  expect(await git(next, "for-each-ref", REGISTRY)).toBe("");
  await arcOk(next, ["status", "--fetch", "--skip-projection", "--json"]);
  expect(await git(next, "rev-parse", REGISTRY)).toBe(await git(base, "rev-parse", REGISTRY));
  expect(await git(next, "for-each-ref", "refs/arc/work/")).toBe("");
}, RECOVERY_TIMEOUT);
