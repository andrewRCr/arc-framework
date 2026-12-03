/** End-to-end bounded-termination proof for interaction-capable CLI commands. */

import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";

import { copyPreparedRepository, prepareRepositoryTemplate, type PreparedRepositoryTemplate } from "../helpers/prepared-repository.js";
import { selectNoInputInvocations } from "../helpers/no-input-invocations.js";
import { useInRepoStoreForEach, withInRepoStore } from "../helpers/in-repo-store-override.js";
import { NO_INPUT_MATRIX, type NoInputMatrixCase } from "../fixtures/command-input/no-input-matrix.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcNoTty, runArcWithStdin } from "./helpers.js";

const STUB_CLASS_CASE_TIMEOUT_MS = 30_000;
const STORE_READ_TOKEN_REF = "refs/arc/tmp/version";
const TERMINATES_TITLE = "terminates $commandPath [$promptSite; upstream: $upstreamRefusalFor]"
  + " for each distinct unavailable-interaction context";

/** An initialized, committed repository on the test process's store selection. */
async function initializeMatrixRepository(): Promise<string> {
  const cwd = await createTempRepo("arc-command-input-template-");
  try {
    const initialized = await runArcNoTty(
      ["--no-input", "init", "--name", "matrix", "--identity", "matrix", "--tools", ""],
      cwd, { timeout: 10_000, env: { CI: "false" } },
    );
    expect(initialized.exitCode, JSON.stringify(initialized)).toBe(0);
    await git(cwd, ["add", "."]);
    await git(cwd, ["commit", "-m", "chore: initialize fixture"]);
    return cwd;
  } catch (error) {
    await cleanupTempDir(cwd);
    throw error;
  }
}

/** Snapshot all refs unless this fixture allows one named ref to change. */
async function stateRefs(cwd: string, ignoredRef?: string): Promise<string> {
  const refs = await git(cwd, ["show-ref"]);
  if (ignoredRef === undefined) return refs;
  return refs.split("\n").filter((line) => !line.endsWith(` ${ignoredRef}`)).join("\n");
}

describe("command-input no-input matrix", () => {
  const repositories: string[] = [];
  const spawnedWorktrees: Array<{ repository: string; path: string }> = [];

  const initializedShape = { kind: "plain", key: "no-input-matrix-initialized" } as const;
  const inRepoShape = { kind: "plain", key: "no-input-matrix-initialized-in-repo" } as const;
  let initializedTemplate: PreparedRepositoryTemplate | undefined;
  let inRepoTemplate: PreparedRepositoryTemplate | undefined;
  beforeAll(async () => {
    initializedTemplate = await prepareRepositoryTemplate(initializedShape, initializeMatrixRepository);
    inRepoTemplate = await withInRepoStore(() => prepareRepositoryTemplate(inRepoShape, initializeMatrixRepository));
  });
  afterAll(async () => {
    await Promise.all([initializedTemplate, inRepoTemplate].map(async (template) => {
      if (template !== undefined) await cleanupTempDir(template.root);
    }));
  });

  afterEach(async () => {
    await Promise.all(spawnedWorktrees.splice(0).map(async ({ repository, path }) => {
      await git(repository, ["worktree", "remove", "--force", path]).catch(() => cleanupTempDir(path));
    }));
    await Promise.all(repositories.splice(0).map((path) => cleanupTempDir(path)));
  });

  it("detects other ref writes when a refusal snapshot allows the store read token", async () => {
    const cwd = await createTempRepo("arc-command-input-refs-");
    repositories.push(cwd);
    await git(cwd, ["commit", "--allow-empty", "-m", "chore: seed fixture"]);
    const before = await stateRefs(cwd);
    await git(cwd, ["update-ref", STORE_READ_TOKEN_REF, "HEAD"]);
    expect(await stateRefs(cwd)).toContain(` ${STORE_READ_TOKEN_REF}`);
    expect(await stateRefs(cwd, STORE_READ_TOKEN_REF)).toBe(before);

    const moveRef = "refs/arc/tmp/migrate/move";
    await git(cwd, ["update-ref", moveRef, "HEAD"]);
    expect(await stateRefs(cwd, STORE_READ_TOKEN_REF)).toContain(` ${moveRef}`);
  });

  it("reports every missing release setup input using its declared syntax", async () => {
    if (initializedTemplate === undefined) throw new Error("Missing initialized matrix template");
    const cwd = await copyPreparedRepository(initializedTemplate, initializedShape);
    repositories.push(cwd);
    const result = await runArcNoTty(["--no-input", "release", "setup", "install"], cwd);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain(
      "error: missing required input: --harness <name>, --mode <mode>, --yes, --workflow-verified",
    );
  });

  it("requires an explicit idempotency choice for recorded release setup", async () => {
    if (initializedTemplate === undefined) throw new Error("Missing initialized matrix template");
    const cwd = await copyPreparedRepository(initializedTemplate, initializedShape);
    repositories.push(cwd);
    const installed = await runArcNoTty(["--no-input", "release", "setup", "install", "--harness", "matrix",
      "--mode", "bypass", "--yes", "--workflow-verified"], cwd);
    expect(installed.exitCode, JSON.stringify(installed)).toBe(0);
    const result = await runArcNoTty(["--no-input", "release", "setup", "install"], cwd);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("error: missing required input: --idempotency-action <action>");
  });

  it("refuses a planned stub without Class and succeeds after an explicit Class", async () => {
    if (initializedTemplate === undefined) throw new Error("Missing initialized matrix template");
    const cwd = await copyPreparedRepository(initializedTemplate, initializedShape);
    repositories.push(cwd);
    const args = ["--no-input", "stub", "class-required", "--commitment", "planned", "--priority", "P2"];
    const meta = join(cwd, ".arc", "backlog", "planned", "class-required", "meta-class-required.md");
    const before = await git(cwd, ["status", "--porcelain=v1"]);
    const refsBefore = await git(cwd, ["show-ref"]);

    const refused = await runArcNoTty(args, cwd, { timeout: 10_000, env: { CI: "false" } });
    expect(refused.exitCode, JSON.stringify(refused)).toBe(1);
    const output = `${refused.stdout}\n${refused.stderr}`.replace(/\s+/gu, " ");
    expect(output).toContain("--class");
    expect(output).toContain("--commitment provisional");
    expect(await git(cwd, ["status", "--porcelain=v1"])).toBe(before);
    expect(await git(cwd, ["show-ref"])).toBe(refsBefore);
    await expect(readFile(meta, "utf8")).rejects.toMatchObject({ code: "ENOENT" });

    const repaired = await runArcNoTty([...args, "--class", "Light"], cwd, { timeout: 10_000, env: { CI: "false" } });
    expect(repaired.exitCode, JSON.stringify(repaired)).toBe(0);
    expect(await readFile(meta, "utf8")).toContain("`Light`");
  }, STUB_CLASS_CASE_TIMEOUT_MS);

  /** Run one matrix case under each of its distinct unavailable-interaction contexts, each from its own repository. */
  async function terminatesInEveryContext(entry: NoInputMatrixCase): Promise<void> {
    const template = entry.store === "in-repo" ? inRepoTemplate : initializedTemplate;
    const shape = entry.store === "in-repo" ? inRepoShape : initializedShape;
    const invoke = async (
      run: (cwd: string) => ReturnType<typeof runArcNoTty>,
    ) => {
      const prepared = entry.fixture !== "bare";
      if (prepared && template === undefined) throw new Error("Missing initialized matrix template");
      const cwd = prepared
        ? await copyPreparedRepository(template!, shape)
        : await createTempRepo("arc-command-input-e2e-");
      repositories.push(cwd);
      if (prepared && entry.configuration === "full-protection") {
        const configPath = join(cwd, ".arc", "system", "arc-config.yml");
        const config = await readFile(configPath, "utf8");
        const updated = config.replace("branch.protection: partial", "branch.protection: full");
        expect(updated, "expected the installed partial-protection setting").not.toBe(config);
        await writeFile(configPath, updated);
        await git(cwd, ["add", "."]);
        await git(cwd, ["commit", "-m", "chore: configure fixture"]);
      }
      if (entry.setup === "provisional-stub" || entry.setup === "planned-stub") {
        const commitment = entry.setup === "provisional-stub" ? "provisional" : "planned";
        const stubbed = await runArcNoTty(
          [
            "--no-input",
            "stub",
            "matrix",
            "--commitment",
            commitment,
            "--priority",
            "P2",
            ...(commitment === "planned" ? ["--class", "Light"] : []),
          ],
          cwd,
          { timeout: 10_000, env: { CI: "false" } },
        );
        // The stub is a store record, so no tracked file changes.
        expect(stubbed.exitCode, JSON.stringify(stubbed)).toBe(0);
      }
      if (entry.setup === "local-notes") {
        const saved = await runArcNoTty(["--no-input", "user", "save"], cwd);
        expect(saved.exitCode, JSON.stringify(saved)).toBe(0);
      }
      if (entry.setup === "store-pointer") {
        await mkdir(join(cwd, ".arc", "system"), { recursive: true });
        await writeFile(join(cwd, ".arc", "system", "arc-config.yml"), 'storage.backing_repository: "https://example.invalid/project-state.git"\n');
        await git(cwd, ["remote", "add", "origin", join(cwd, "code.git")]);
        await git(cwd, ["config", "remote.origin.arc-state", "off"]);
        await git(cwd, ["commit", "--allow-empty", "-m", "chore: seed store command fixture"]);
      }
      if (entry.setup === "unreachable-origin") {
        await git(cwd, ["remote", "add", "origin", join(cwd, ".fixture-missing-origin.git")]);
      }
      if (entry.setup === "reachable-origin") {
        await git(cwd, ["config", "core.hooksPath", join(cwd, ".fixture-hooks")]);
        const origin = await mkdtemp(join(tmpdir(), "arc-command-input-origin-"));
        repositories.push(origin);
        await git(origin, ["init", "--bare", "--initial-branch=main"]);
        await git(cwd, ["remote", "add", "origin", origin]);
        await git(cwd, ["push", "-u", "origin", "main"]);
      }
      const before = entry.preservesWorktree === true ? await git(cwd, ["status", "--porcelain=v1"]) : undefined;
      const notesBefore = entry.setup === "local-notes"
        ? await git(cwd, ["rev-parse", "refs/notes/arc/user/matrix"]) : undefined;
      // Reading the store can write its version token before the command refuses.
      const ignoredRef = entry.setup === "store-pointer" ? STORE_READ_TOKEN_REF : undefined;
      const refsBefore = entry.preservesWorktree === true ? await stateRefs(cwd, ignoredRef) : undefined;
      const result = await run(cwd);
      const listed = await git(cwd, ["worktree", "list", "--porcelain"]);
      const spawned = listed.split("\n").filter((line) => line.startsWith("worktree "))
        .map((line) => line.slice("worktree ".length)).filter((path) => path !== cwd);
      for (const path of spawned) spawnedWorktrees.push({ repository: cwd, path });
      expect(result.exitCode, JSON.stringify(result)).toBe(entry.expected.exitCode);
      if (entry.expected.outputIncludes !== undefined) {
        expect(`${result.stdout}\n${result.stderr}`).toContain(entry.expected.outputIncludes);
      }
      if (entry.promptSite === "prompt.start.create-new") {
        expect(spawned, JSON.stringify(result)).toHaveLength(1);
        const worktree = spawned[0]!;
        expect(await git(worktree, ["branch", "--show-current"])).toBe("plan/matrix");
        const meta = await readFile(join(worktree, ".arc", "active", "meta-matrix.md"), "utf8");
        expect(meta).toContain("`Planning`");
        expect(meta).toContain("`plan/matrix`");
        expect(await git(worktree, ["log", "-1", "--format=%s"])).toContain("start matrix");
        expect(await git(cwd, ["ls-remote", "origin", "refs/heads/plan/matrix"])).not.toBe("");
      }
      if (entry.promptSite === "prompt.init.tools") {
        const manifest = JSON.parse(await readFile(join(cwd, ".arc", "system", ".internal", "manifest.json"), "utf8")) as
          { install_config: { tools: unknown } };
        expect(manifest.install_config.tools).toEqual([]);
      }
      if (entry.upstreamRefusalFor === "safety.indeterminate-lifecycle") {
        expect(spawned).toEqual([]);
        expect(`${result.stdout}\n${result.stderr}`).toContain(
          "could not completely expand remote work-unit candidates; retry `arc start`.",
        );
      }
      if (notesBefore !== undefined) {
        expect(await git(cwd, ["rev-parse", "refs/notes/arc/user/matrix"])).toBe(notesBefore);
      }
      if (refsBefore !== undefined) expect(await stateRefs(cwd, ignoredRef)).toBe(refsBefore);
      const after = entry.preservesWorktree === true ? await git(cwd, ["status", "--porcelain=v1"]) : undefined;
      return { result, mutationPreserved: before === after };
    };
    const settled = await Promise.allSettled(selectNoInputInvocations(entry).map((invocation) =>
      invoke((cwd) => entry.stdin !== undefined
        ? runArcWithStdin(invocation.args, cwd, entry.stdin, { timeout: 10_000, env: { CI: invocation.ci } })
        : invocation.forceNoTty
          ? runArcNoTty(invocation.args, cwd, { timeout: 10_000, env: { CI: invocation.ci } })
          : runArc(invocation.args, cwd, { timeout: 10_000, env: { CI: invocation.ci } }))
        .then((run) => ({ signal: invocation.signal, ...run })),
    ));

    const runs = settled.map((run) => {
      if (run.status === "rejected") throw run.reason;
      return run.value;
    });
    for (const { signal, result, mutationPreserved } of runs) {
      expect(result.timedOut, `${signal}: ${JSON.stringify(result)}`).not.toBe(true);
      expect(result.exitCode, `${signal}: ${JSON.stringify(result)}`).toBe(entry.expected.exitCode);
      if (entry.expected.outputIncludes !== undefined) {
        expect(`${result.stdout}\n${result.stderr}`, signal).toContain(entry.expected.outputIncludes);
      }
      if (entry.preservesWorktree === true) {
        expect(mutationPreserved, `${signal}: protected worktree changed`).toBe(true);
      }
    }
  }

  it.each(NO_INPUT_MATRIX.filter((entry) => entry.store !== "in-repo"))(
    TERMINATES_TITLE,
    async (entry) => { await terminatesInEveryContext(entry); },
  );

  /** A committed repository, pushed to a fresh bare origin, whose post-create script outlasts one progress frame. */
  async function createProgressRepository(): Promise<string> {
    const cwd = await createTempRepo("arc-command-input-progress-e2e-");
    repositories.push(cwd);
    const initialized = await runArcNoTty(
      ["--no-input", "init", "--name", "progress", "--identity", "matrix"],
      cwd,
      { timeout: 10_000, env: { CI: "false" } },
    );
    expect(initialized.exitCode, JSON.stringify(initialized)).toBe(0);
    const configPath = join(cwd, ".arc", "system", "arc-config.yml");
    const config = await readFile(configPath, "utf8");
    const slowed = config.replace(/worktree\.post_create:.*$/mu, "worktree.post_create: sleep 1");
    expect(slowed, "expected worktree.post_create in installed config").not.toBe(config);
    await writeFile(configPath, slowed, "utf8");
    await git(cwd, ["config", "core.hooksPath", "/dev/null"]);
    await git(cwd, ["add", "."]);
    await git(cwd, ["commit", "-m", "chore: initialize progress fixture"]);

    const origin = await mkdtemp(join(tmpdir(), "arc-command-input-progress-origin-"));
    repositories.push(origin);
    await git(origin, ["init", "--bare", "--initial-branch=main"]);
    await git(cwd, ["remote", "add", "origin", origin]);
    await git(cwd, ["push", "-u", "origin", "main"]);
    return cwd;
  }

  /** Register every worktree a command spawned beside `cwd` for removal after the test. */
  async function trackSpawnedWorktrees(cwd: string): Promise<void> {
    const listed = await git(cwd, ["worktree", "list", "--porcelain"]);
    for (const line of listed.split("\n")) {
      if (!line.startsWith("worktree ")) continue;
      const path = line.slice("worktree ".length);
      if (path !== cwd) spawnedWorktrees.push({ repository: cwd, path });
    }
  }

  /** Expect each label exactly once, and no animated spinner frame. */
  function expectStableProgress(output: string, labels: readonly string[]): void {
    for (const label of labels) {
      expect(output.split(label).length - 1, `${label}\n${output}`).toBe(1);
    }
    expect(output).not.toMatch(/[◒◐◓◑]/u);
  }

  it.runIf(process.platform === "linux").each([
    {
      arm: "create-new",
      args: ["start", "store-progress", "--new"],
      labels: ["Spawning worktree...", "Worktree ready."],
    },
    {
      arm: "graduation",
      args: ["start", "store-progress"],
      labels: ["Spawning graduated worktree...", "Worktree ready."],
    },
    {
      arm: "in-place graduation",
      args: ["start", "store-progress", "--here"],
      labels: ["Graduating onto plan branch...", "Graduation complete."],
    },
  ] as const)(
    "renders one stable progress line per step for a no-input store $arm start in a TTY",
    async ({ arm, args, labels }) => {
      const cwd = await createProgressRepository();
      if (arm !== "create-new") {
        const stubbed = await runArcNoTty(
          ["--no-input", "stub", "store-progress", "--commitment", "planned", "--priority", "P2", "--class", "Light"],
          cwd,
          { timeout: 10_000, env: { CI: "false" } },
        );
        expect(stubbed.exitCode, JSON.stringify(stubbed)).toBe(0);
      }

      const result = await runArc(["--no-input", ...args], cwd, { timeout: 30_000, env: { CI: "false" } });
      await trackSpawnedWorktrees(cwd);

      expect(result.exitCode, JSON.stringify(result)).toBe(0);
      expectStableProgress(`${result.stdout}\n${result.stderr}`, labels);
    },
  );

  it("preserves explicitly selected commit-message stdin bytes", async () => {
    const cwd = await createTempRepo("arc-command-input-stdin-e2e-");
    repositories.push(cwd);
    const initialized = await runArcNoTty(
      ["--no-input", "init", "--name", "matrix", "--identity", "matrix"],
      cwd,
      { timeout: 10_000, env: { CI: "true" } },
    );
    expect(initialized.exitCode).toBe(0);
    const message = "feat(check): validate exact piped bytes\n\nContext: standalone (maintenance)\n";
    const result = await runArcWithStdin(
      ["--no-input", "check", "commit-msg", "-", "--json"],
      cwd,
      message,
      { timeout: 10_000, env: { CI: "true" } },
    );

    expect(result.exitCode, JSON.stringify(result)).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ result: { kind: "validated", verdict: "pass" } });
  });

  describe("over the in-repo store", () => {
    // The store's start has no ROADMAP or ceremony phase and reaches neither the create-new confirmation nor a remote
    // lifecycle read, and the store retires user notes and title-keyed inbox operands, so these subjects are the
    // in-repo implementation's.
    useInRepoStoreForEach();

    it.runIf(process.platform === "linux")(
      "renders one stable progress line per phase for an explicit no-input start in a TTY",
      async () => {
        const cwd = await createProgressRepository();

        const result = await runArc(
          ["--no-input", "start", "stable-progress", "--new", "--yes"],
          cwd,
          { timeout: 30_000, env: { CI: "false" } },
        );
        await trackSpawnedWorktrees(cwd);

        expect(result.exitCode, JSON.stringify(result)).toBe(0);
        expectStableProgress(`${result.stdout}\n${result.stderr}`, [
          "Spawning worktree...",
          "Refreshing ROADMAP...",
          "Committing and pushing start ceremony...",
        ]);
      },
    );

    it.each(NO_INPUT_MATRIX.filter((entry) => entry.store === "in-repo"))(
      TERMINATES_TITLE,
      async (entry) => { await terminatesInEveryContext(entry); },
    );

    it("preserves explicitly selected inbox-title stdin", async () => {
      const cwd = await createTempRepo("arc-command-input-inbox-e2e-");
      repositories.push(cwd);
      const initialized = await runArcNoTty(
        ["--no-input", "init", "--name", "matrix", "--identity", "matrix"],
        cwd,
        { timeout: 10_000, env: { CI: "true" } },
      );
      expect(initialized.exitCode).toBe(0);
      const configPath = join(cwd, ".arc", "system", "arc-config.yml");
      const config = await readFile(configPath, "utf8");
      await writeFile(configPath, config.replace("branch.protection: partial", "branch.protection: full"), "utf8");

      const result = await runArcWithStdin(
        ["--no-input", "errand", "open", "matrix-stdin", "--inbox-title-file", "-"],
        cwd,
        "Exact stdin title\n",
        { timeout: 10_000, env: { CI: "true" } },
      );

      expect(result.exitCode).toBe(1);
      expect(`${result.stdout}\n${result.stderr}`).toContain("Exact stdin title");
      expect(await git(cwd, ["branch", "--show-current"])).toBe("main");
    });
  });
});
