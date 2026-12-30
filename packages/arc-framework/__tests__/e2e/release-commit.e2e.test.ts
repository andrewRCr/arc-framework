/** Built-CLI coverage for release-commit preflight and Git hook ordering. */

import { execFile, spawn } from "node:child_process";
import { access, chmod, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CLI_PATH } from "../helpers/cli-spawn.js";
import { assembleCommitMessageParagraphs } from "../../src/lib/release/commit-message-assembly.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { cleanupTempDir, createTempRepo } from "./helpers.js";
import { runCli } from "../helpers/run-cli.js";
import { timeLimit, unscaledTimeLimit, type TimeLimit } from "../helpers/time-limit.js";
import { TestTimeLimitError } from "../helpers/test-time-limit-error.js";

const execFileAsync = promisify(execFile);

let repository = "";
let hookLog = "";
let arcBin = "";

async function git(args: string[]): Promise<void> {
  await execFileAsync("git", args, { cwd: repository });
}

async function gitOutput(args: string[]): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd: repository });
  return stdout.trim();
}

function shellQuote(value: string): string {
  return `'${value.replaceAll("'", `'"'"'`)}'`;
}

async function installHook(name: string, lines: readonly string[]): Promise<void> {
  const path = join(repository, ".git", "hooks", name);
  await writeFile(path, ["#!/bin/sh", ...lines, ""].join("\n"));
  await chmod(path, 0o755);
}

async function installHuskyDispatcher(name: string, lines: readonly string[]): Promise<void> {
  const path = join(repository, ".husky", "_", name);
  await mkdir(join(repository, ".husky", "_"), { recursive: true });
  await writeFile(path, ["#!/bin/sh", ...lines, ""].join("\n"));
  await chmod(path, 0o755);
}

async function readHookLog(): Promise<string[]> {
  try {
    return (await readFile(hookLog, "utf8")).trim().split("\n").filter(Boolean);
  } catch (cause: unknown) {
    if (cause instanceof Error && "code" in cause && cause.code === "ENOENT") return [];
    throw cause;
  }
}

async function installPrepareHook(): Promise<void> {
  await installHook("prepare-commit-msg", [
    'printf "%s\\n" prepare-commit-msg >> "$ARC_HOOK_LOG"',
    'case "$ARC_PREPARE_MODE" in',
    '  repair) printf "%s\\n" "feat(release): repair invalid input before validation" > "$1" ;;',
    '  invalidate) printf "%s\\n" short > "$1" ;;',
    "esac",
  ]);
}

interface ShellResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

async function runShell(
  script: string,
  env: NodeJS.ProcessEnv = {},
  timeoutMs: TimeLimit = timeLimit("derived12975ms"),
): Promise<ShellResult> {
  return new Promise((resolveResult, rejectResult) => {
    const child = spawn("/bin/sh", ["-c", script], {
      cwd: repository,
      detached: process.platform !== "win32",
      env: { ...process.env, ...env },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    let settled = false;
    let exitCode: number | null | undefined;
    const resolveExit = (code: number | null) => {
      settled = true;
      clearTimeout(timer);
      resolveResult({
        exitCode: code ?? 1,
        stdout: Buffer.concat(stdout).toString("utf8"),
        stderr: Buffer.concat(stderr).toString("utf8"),
      });
    };
    const killShell = () => {
      if (process.platform !== "win32" && child.pid !== undefined) {
        try {
          process.kill(-child.pid, "SIGKILL");
        } catch {
          child.kill("SIGKILL");
        }
      } else {
        child.kill("SIGKILL");
      }
    };
    const timer = setTimeout(() => {
      if (exitCode !== undefined) {
        resolveExit(exitCode);
      } else {
        settled = true;
        rejectResult(new TestTimeLimitError(`runShell timed out after ${timeoutMs}ms`));
        killShell();
      }
      child.stdout.destroy();
      child.stderr.destroy();
    }, timeoutMs);
    child.stdout.on("data", (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on("data", (chunk: Buffer) => stderr.push(chunk));
    child.once("exit", (code) => { exitCode = code; });
    child.once("close", (code) => {
      if (!settled) resolveExit(code);
    });
    child.on("error", (cause: Error) => {
      if (settled || exitCode !== undefined) return;
      settled = true;
      clearTimeout(timer);
      rejectResult(cause);
    });
  });
}

async function installCapturingCommitMsgHook(): Promise<void> {
  await installHook("commit-msg", [
    'printf "%s\\n" commit-msg >> "$ARC_HOOK_LOG"',
    'cp "$1" "$ARC_MESSAGE_CAPTURE"',
    'if [ "${ARC_COMMIT_MSG_FAIL:-0}" = 1 ]; then exit 1; fi',
    `exec node ${shellQuote(CLI_PATH)} check commit-msg "$1"`,
  ]);
}

async function transientSnapshots(): Promise<string[]> {
  const gitDir = await gitOutput(["rev-parse", "--absolute-git-dir"]);
  return (await readdir(gitDir)).filter(
    (entry) => entry.startsWith(".arc-release-commit-message-")
      && entry !== ".arc-release-commit-message-retry",
  );
}

beforeEach(async () => {
  repository = await createTempRepo("arc-release-commit-e2e-");
  hookLog = join(repository, "hook-order.log");
  arcBin = join(repository, "test-bin");
  await mkdir(join(repository, ".arc", "system"), { recursive: true });
  await writeFile(join(repository, ".arc", "system", "arc-config.yml"), [
    "branch.base: main",
    "branch.protection: partial",
    "hooks.commit_msg: enabled",
    "commit.format: conventional",
    "commit.context_footer: disabled",
    "commit.custom_pattern:",
    "commit.context_pattern:",
    "",
  ].join("\n"));
  await git(["config", "arc.commitInterlock", "on-task-approval"]);
  await writeFile(join(repository, "tracked.txt"), "initial\n");
  await git(["add", "tracked.txt"]);
  await git(["commit", "-m", "initial"]);
  await writeFile(join(repository, "tracked.txt"), "changed\n");
  await git(["add", "tracked.txt"]);

  await installHook("pre-commit", [
    'printf "%s\\n" pre-commit >> "$ARC_HOOK_LOG"',
  ]);
  await installHook("commit-msg", [
    'printf "%s\\n" commit-msg >> "$ARC_HOOK_LOG"',
    `exec node ${shellQuote(CLI_PATH)} check commit-msg "$1"`,
  ]);
  await mkdir(arcBin, { recursive: true });
  const arcShim = join(arcBin, "arc");
  await writeFile(arcShim, [
    "#!/bin/sh",
    `exec node ${shellQuote(CLI_PATH)} "$@"`,
    "",
  ].join("\n"));
  await chmod(arcShim, 0o755);
});

afterEach(async () => {
  if (repository !== "") await cleanupTempDir(repository);
  repository = "";
  hookLog = "";
  arcBin = "";
});

describe("release commit hook ordering", () => {
  it("refuses an invalid deterministic message before pre-commit", async () => {
    const result = await runCli(["release", "commit", "-m", "short"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(result.exitCode).toBe(16);
    expect(result.stderr).toContain("Commit validation FAILED");
    expect(await readHookLog()).toEqual([]);
  });

  it("ignores a bare Husky dispatcher shim and refuses before pre-commit", async () => {
    await git(["config", "core.hooksPath", ".husky/_"]);
    await installHuskyDispatcher("pre-commit", [
      'printf "%s\\n" pre-commit >> "$ARC_HOOK_LOG"',
    ]);
    await installHuskyDispatcher("prepare-commit-msg", [
      'printf "%s\\n" prepare-commit-msg >> "$ARC_HOOK_LOG"',
    ]);
    await installHuskyDispatcher("commit-msg", [
      'printf "%s\\n" commit-msg >> "$ARC_HOOK_LOG"',
      `exec node ${shellQuote(CLI_PATH)} check commit-msg "$1"`,
    ]);

    const result = await runCli(["release", "commit", "-m", "short"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(result.exitCode).toBe(16);
    expect(result.stderr).toContain("Commit validation FAILED");
    expect(await readHookLog()).toEqual([]);
  });

  it("retains Git's ordinary pre-commit then commit-msg order for a valid message", async () => {
    const result = await runCli([
      "release",
      "commit",
      "-m",
      "feat(release): preserve ordinary hook ordering",
    ], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(result.exitCode).toBe(0);
    expect(await readHookLog()).toEqual(["pre-commit", "commit-msg"]);
  });

  it("returns at Git exit when a hook descendant retains captured output", async () => {
    const remote = join(repository, ".git", "push-target.git");
    const descendantRelease = join(repository, "release-hook-descendant");
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
    await git(["remote", "add", "origin", remote]);
    await git(["push", "-u", "origin", "main"]);
    await git(["config", "arc.pushInterlock", "on-workflow"]);
    const headBefore = await gitOutput(["rev-parse", "HEAD"]);

    await installHook("pre-commit", [
      'printf "%s\\n" delayed-pre-commit-start >> "$ARC_HOOK_LOG"',
      'printf "%s\\n" direct-hook-stdout',
      'printf "%s\\n" direct-hook-stderr >&2',
      '(while [ ! -f "$ARC_DESCENDANT_RELEASE" ]; do sleep 0.05; done; '
        + 'printf "%s\\n" retained-output-descendant-finish >> "$ARC_HOOK_LOG") &',
      'printf "%s\\n" delayed-pre-commit-finish >> "$ARC_HOOK_LOG"',
    ]);

    const headAfter = await (async () => {
      try {
        const commit = await runCli([
          "release",
          "commit",
          "-m",
          "fix(release): wait for commit finalization",
        ], {
          cwd: repository,
          env: {
            ARC_DESCENDANT_RELEASE: descendantRelease,
            ARC_HOOK_LOG: hookLog,
          },
        });

        const committedHead = await gitOutput(["rev-parse", "HEAD"]);
        const output = `${commit.stdout}\n${commit.stderr}`;
        expect(commit.exitCode, JSON.stringify(commit)).toBe(0);
        expect(output).toContain("direct-hook-stdout");
        expect(output).toContain("direct-hook-stderr");
        expect(output).toContain("fix(release): wait for commit finalization");
        expect(committedHead).not.toBe(headBefore);
        expect(await gitOutput(["diff", "--cached", "--name-only"])).toBe("");
        expect(await readHookLog()).toEqual([
          "delayed-pre-commit-start",
          "delayed-pre-commit-finish",
          "commit-msg",
        ]);
        return committedHead;
      } finally {
        await writeFile(descendantRelease, "release\n");
      }
    })();

    await expect.poll(() => readHookLog(), { timeout: timeLimit("derived1140ms") }).toContain("retained-output-descendant-finish");
    expect(await readHookLog()).toEqual([
      "delayed-pre-commit-start",
      "delayed-pre-commit-finish",
      "commit-msg",
      "retained-output-descendant-finish",
    ]);

    const push = await runCli(["release", "push"], { cwd: repository });

    expect(push.exitCode, JSON.stringify(push)).toBe(0);
    expect(await gitOutput(["ls-remote", "origin", "refs/heads/main"])).toBe(
      `${headAfter}\trefs/heads/main`,
    );
  }, timeLimit("derived29193ms"));

  it.runIf(process.platform !== "win32")(
    "leaves explicitly selected -F - stdin available when interaction is forbidden",
    async () => {
      await writeFile(join(repository, ".arc", "system", "arc-config.yml"), [
        "branch.base: main",
        "branch.protection: partial",
        "hooks.commit_msg: disabled",
        "commit.format: conventional",
        "commit.context_footer: disabled",
        "",
      ].join("\n"));

      const result = await runShell([
        "arc --no-input release commit -F - <<'ARC_TEST_MESSAGE'",
        "unrestricted disabled message",
        "ARC_TEST_MESSAGE",
      ].join("\n"), {
        ARC_HOOK_LOG: hookLog,
        PATH: `${arcBin}:${process.env.PATH ?? ""}`,
      });

      expect(result.exitCode, JSON.stringify(result)).toBe(0);
      expect(await gitOutput(["log", "-1", "--format=%B"])).toBe("unrestricted disabled message");
    },
  );

  it("lets prepare-commit-msg repair invalid input before the installed backstop", async () => {
    await installPrepareHook();

    const result = await runCli(["release", "commit", "-m", "short"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog, ARC_PREPARE_MODE: "repair" },
    });

    expect(result.exitCode).toBe(0);
    expect(await readHookLog()).toEqual(["pre-commit", "prepare-commit-msg", "commit-msg"]);
  });

  it("lets commit-msg reject a passing message invalidated by prepare-commit-msg", async () => {
    await installPrepareHook();
    const headBefore = await gitOutput(["rev-parse", "HEAD"]);

    const result = await runCli([
      "release",
      "commit",
      "-m",
      "feat(release): begin with a valid deterministic message",
    ], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog, ARC_PREPARE_MODE: "invalidate" },
    });

    expect(result.exitCode).toBe(1);
    expect(`${result.stdout}\n${result.stderr}`).toContain("Commit validation FAILED");
    expect(await readHookLog()).toEqual(["pre-commit", "prepare-commit-msg", "commit-msg"]);
    expect(await gitOutput(["rev-parse", "HEAD"])).toBe(headBefore);
    expect(await gitOutput(["diff", "--cached", "--name-only"])).toContain("tracked.txt");
  });

  it.each(["-n", "--no-verify"])(
    "refuses %s before a prepare-commit-msg hook can bypass validation",
    async (flag) => {
      await installPrepareHook();

      const result = await runCli([
        "release",
        "commit",
        flag,
        "-m",
        "feat(release): refuse hook bypass aliases",
      ], {
        cwd: repository,
        env: { ARC_HOOK_LOG: hookLog, ARC_PREPARE_MODE: "invalidate" },
      });

      expect(result.exitCode).toBe(12);
      expect(`${result.stdout}\n${result.stderr}`).toContain("destructive-flag");
      expect(await readHookLog()).toEqual([]);
    },
  );
});

it.runIf(process.platform !== "win32")("terminates a blocked shell helper", async () => {
  // eslint-disable-next-line arc/time-limit-class -- the case asserts runShell's own expiry at this limit
  const result = runShell("sleep 2 & wait", { FORCE_COLOR: undefined }, unscaledTimeLimit(20));
  await expect(result).rejects.toThrow(TestTimeLimitError);
  await expect(result).rejects.toThrow("runShell timed out after 20ms");
});

// `runShell` starts `/bin/sh`, which Windows lacks
it.runIf(process.platform !== "win32")("returns a shell's early exit while a descendant holds its output open", async () => {
  const started = performance.now();
  const result = runShell("sleep 8 & printf out; printf err >&2; exit 7", { FORCE_COLOR: undefined },
    // eslint-disable-next-line arc/time-limit-class -- the case asserts runShell returns at this limit, while the descendant still runs
    unscaledTimeLimit(2_000));
  await expect(result).resolves.toEqual({ exitCode: 7, stdout: "out", stderr: "err" });
  const elapsed = performance.now() - started;
  expect(elapsed).toBeGreaterThanOrEqual(1_975);
  expect(elapsed).toBeLessThan(6_000);
});

describe("release commit byte preservation", () => {
  it("persists a wrap-corrected file retry that validates without mutating its source", async () => {
    await writeFile(join(repository, ".arc", "system", "arc-config.yml"), [
      "branch.base: main",
      "branch.protection: partial",
      "hooks.commit_msg: enabled",
      "hooks.body_max_line_length: 60",
      "commit.format: conventional",
      "commit.context_footer: disabled",
      "commit.custom_pattern:",
      "commit.context_pattern:",
      "",
    ].join("\n"));
    const sourcePath = join(repository, "message.txt");
    const source = [
      "feat(release): persist a corrected retry",
      "",
      "This ordinary paragraph is deliberately long enough to exceed the configured body width before wrapping.",
      "",
    ].join("\n");
    await writeFile(sourcePath, source);

    const first = await runCli(["release", "commit", "-F", sourcePath], { cwd: repository });

    const gitDir = await gitOutput(["rev-parse", "--absolute-git-dir"]);
    const retryPath = join(gitDir, ".arc-release-commit-message-retry");
    const corrected = await readFile(retryPath, "utf8");
    expect(first.exitCode).toBe(16);
    expect(first.stderr).toContain(`arc release commit -F ${shellQuote(retryPath)}`);
    expect(corrected).not.toBe(source);
    expect(await readFile(sourcePath, "utf8")).toBe(source);

    const second = await runCli(["release", "commit", "-F", retryPath], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(second.exitCode).toBe(0);
    expect(await gitOutput(["log", "-1", "--format=%B"])).toBe(corrected.trimEnd());
    await expect(access(retryPath)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(sourcePath, "utf8")).toBe(source);
  });

  it.runIf(process.platform !== "win32")(
    "replays quoted-heredoc bytes from the emitted retry path and removes it on success",
    async () => {
      await installCapturingCommitMsgHook();
      const firstCapture = join(repository, "first-message.bin");
      const secondCapture = join(repository, "second-message.bin");
      const message = [
        "feat(release): preserve interpolation-sensitive retry bytes",
        "",
        "literal $HOME $(printf injected) `printf command` 'single' \\backslash",
        "",
      ].join("\n");
      const env = {
        ARC_HOOK_LOG: hookLog,
        ARC_MESSAGE_CAPTURE: firstCapture,
        ARC_COMMIT_MSG_FAIL: "1",
        PATH: `${arcBin}:${process.env.PATH ?? ""}`,
      };
      const first = await runShell([
        "arc release commit -F - <<'ARC_TEST_MESSAGE'",
        message.trimEnd(),
        "ARC_TEST_MESSAGE",
      ].join("\n"), env);

      const expected = Buffer.from(message);
      const gitDir = await gitOutput(["rev-parse", "--absolute-git-dir"]);
      const retryPath = join(gitDir, ".arc-release-commit-message-retry");
      const retryCommand = first.stderr
        .split("\n")
        .find((line) => line.startsWith("arc release commit -F "));
      expect(first.exitCode).toBe(1);
      expect(retryCommand).toBeDefined();
      expect(await readFile(firstCapture)).toEqual(expected);
      expect(await readFile(retryPath)).toEqual(expected);

      const second = await runShell(retryCommand ?? "exit 99", {
        ...env,
        ARC_MESSAGE_CAPTURE: secondCapture,
        ARC_COMMIT_MSG_FAIL: "0",
      });

      expect(second.exitCode).toBe(0);
      expect(await readFile(secondCapture)).toEqual(expected);
      await expect(access(retryPath)).rejects.toMatchObject({ code: "ENOENT" });
    },
  );

  it.runIf(process.platform !== "win32")(
    "isolates file snapshots, closes ambient non-TTY stdin, and cleans both outcomes",
    async () => {
      await installCapturingCommitMsgHook();
      const sourcePath = join(repository, "message source '$HOME;.txt");
      const hookCapture = join(repository, "file-message.bin");
      const stdinCapture = join(repository, "hook-stdin.txt");
      const message = Buffer.from([
        "feat(release): preserve captured file bytes",
        "",
        "literal $HOME $(printf injected) `printf command`",
        "",
      ].join("\n"));
      await writeFile(sourcePath, message);
      await installHook("pre-commit", [
        'if [ -e "/proc/$PPID/fd/0" ]; then readlink "/proc/$PPID/fd/0" > "$ARC_STDIN_CAPTURE"; fi',
        'printf "%s\\n" short > "$ARC_ORIGINAL_MESSAGE"',
      ]);
      const env = {
        ARC_HOOK_LOG: hookLog,
        ARC_MESSAGE_CAPTURE: hookCapture,
        ARC_STDIN_CAPTURE: stdinCapture,
        ARC_ORIGINAL_MESSAGE: sourcePath,
        ARC_COMMIT_MSG_FAIL: "0",
        PATH: `${arcBin}:${process.env.PATH ?? ""}`,
      };
      const success = await runShell(
        `printf '%s\\n' caller-stdin | arc release commit -F ${shellQuote(sourcePath)}`,
        env,
      );

      expect(success.exitCode).toBe(0);
      expect(await readFile(hookCapture)).toEqual(message);
      expect(await readFile(sourcePath, "utf8")).toBe("short\n");
      if (process.platform === "linux") {
        expect(await readFile(stdinCapture, "utf8")).toBe("/dev/null\n");
      }
      expect(await transientSnapshots()).toEqual([]);

      await writeFile(join(repository, "tracked.txt"), "changed again\n");
      await git(["add", "tracked.txt"]);
      await writeFile(sourcePath, message);
      const failure = await runShell(
        `printf '%s\\n' second-stdin | arc release commit -F ${shellQuote(sourcePath)}`,
        { ...env, ARC_COMMIT_MSG_FAIL: "1" },
      );

      expect(failure.exitCode).toBe(1);
      expect(await readFile(hookCapture)).toEqual(message);
      if (process.platform === "linux") {
        expect(await readFile(stdinCapture, "utf8")).toBe("/dev/null\n");
      }
      expect(await transientSnapshots()).toEqual([]);
    },
  );

  it("preserves Git's non-zero exit when retry persistence itself fails", async () => {
    await installCapturingCommitMsgHook();
    const gitDir = await gitOutput(["rev-parse", "--absolute-git-dir"]);
    await mkdir(join(gitDir, ".arc-release-commit-message-retry"));

    const result = await runCli([
      "release",
      "commit",
      "-m",
      "feat(release): preserve the original Git failure result",
    ], {
      cwd: repository,
      env: {
        ARC_HOOK_LOG: hookLog,
        ARC_MESSAGE_CAPTURE: join(repository, "failed-message.bin"),
        ARC_COMMIT_MSG_FAIL: "1",
      },
    });

    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("latest commit-message retry could not be persisted");
    expect(result.stderr).not.toContain("arc release commit -F '");
  });
});

describe("release commit body wrapping", () => {
  const WIDTH = 60;

  async function writeWrapConfig(): Promise<void> {
    await writeFile(join(repository, ".arc", "system", "arc-config.yml"), [
      "branch.base: main",
      "branch.protection: partial",
      "hooks.commit_msg: enabled",
      `hooks.body_max_line_length: ${String(WIDTH)}`,
      "commit.format: conventional",
      "commit.context_footer: disabled",
      "commit.custom_pattern:",
      "commit.context_pattern:",
      "",
    ].join("\n"));
  }

  const subject = "feat(release): wrap an overlong deterministic body";
  const body =
    "This body paragraph is deliberately far longer than sixty columns so the release "
    + "wrapper must reflow it into multiple lines before Git ever validates or stores it.";

  it("wraps an overlong -m body so the committed bytes equal the validated wrapped bytes", async () => {
    await writeWrapConfig();

    const result = await runCli(["release", "commit", "-m", subject, "-m", body], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(result.exitCode).toBe(0);

    const committed = await gitOutput(["log", "-1", "--format=%B"]);
    const expected = new TextDecoder()
      .decode(assembleCommitMessageParagraphs([subject, body], WIDTH))
      .trimEnd();
    expect(committed).toBe(expected);
    for (const line of committed.split("\n").slice(2)) {
      expect(line.length).toBeLessThanOrEqual(WIDTH);
    }
    expect(await transientSnapshots()).toEqual([]);
  });

  it("routes the wrapped snapshot before a pathspec option terminator", async () => {
    await writeWrapConfig();

    const result = await runCli([
      "release",
      "commit",
      "-m",
      subject,
      "-m",
      body,
      "--",
      "tracked.txt",
    ], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(result.exitCode).toBe(0);
    expect(await gitOutput(["show", "--format=", "--name-only", "HEAD"])).toBe("tracked.txt");
  });

  it("leaves the same body unwrapped under --no-wrap, so preflight refuses it", async () => {
    await writeWrapConfig();
    const headBefore = await gitOutput(["rev-parse", "HEAD"]);

    const result = await runCli(
      ["release", "commit", "--no-wrap", "-m", subject, "-m", body],
      { cwd: repository, env: { ARC_HOOK_LOG: hookLog } },
    );

    expect(result.exitCode).toBe(16);
    expect(result.stderr).toContain("Commit validation FAILED");
    expect(await gitOutput(["rev-parse", "HEAD"])).toBe(headBefore);
    expect(await readHookLog()).toEqual([]);
  });
});

describe("release commit amend", () => {
  // The store's wrapper refuses every amend, naming a new commit instead, so amending an unpushed HEAD and refusing a
  // pushed one are the in-repo wrapper's.
  useInRepoStoreForEach();
  it.each(["--am", "--ame", "--amen", "--amend"])("refuses %s on a pushed HEAD after an ordinary unpushed amend", async (flag) => {
    const commit = await runCli(["release", "commit", "-m", "feat(release): add the tracked change"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });
    expect(commit.exitCode).toBe(0);
    await writeFile(join(repository, "tracked.txt"), "amended\n");
    await git(["add", "tracked.txt"]);

    const beforeAmend = await gitOutput(["rev-parse", "HEAD"]);
    const messageBefore = await gitOutput(["show", "-s", "--format=%B", "HEAD"]);
    const invalid = await runCli(["--no-input", "release", "commit", "--amend", "-m", "short"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });
    expect(invalid.exitCode).toBe(16);
    expect(invalid.stderr).toContain("Commit validation FAILED");
    expect(await gitOutput(["rev-parse", "HEAD"])).toBe(beforeAmend);
    expect(await readHookLog()).toEqual(["pre-commit", "commit-msg"]);

    const amended = await runCli(["--no-input", "release", "commit", "--amend", "--no-edit"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });
    expect(amended.exitCode).toBe(0);
    expect(await gitOutput(["show", "-s", "--format=%B", "HEAD"])).toBe(messageBefore);
    expect(await readHookLog()).toEqual(["pre-commit", "commit-msg", "pre-commit", "commit-msg"]);
    expect(await gitOutput(["log", "--format=%s"])).toBe("feat(release): add the tracked change\ninitial");
    expect(await gitOutput(["show", "HEAD:tracked.txt"])).toBe("amended");

    const remote = join(repository, ".git", "push-target.git");
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
    await git(["remote", "add", "origin", remote]);
    await git(["push", "-u", "origin", "main"]);
    const pushed = await gitOutput(["rev-parse", "HEAD"]);
    await writeFile(join(repository, "tracked.txt"), "again\n");
    await git(["add", "tracked.txt"]);

    const refused = await runCli(["release", "commit", flag, "-m", "feat(release): add the tracked change"], {
      cwd: repository,
      env: { ARC_HOOK_LOG: hookLog },
    });

    expect(refused.exitCode).toBe(12);
    expect(refused.stderr).toContain("`--amend` would rewrite `HEAD`, which is already on `origin/main`.");
    expect(await gitOutput(["rev-parse", "HEAD"])).toBe(pushed);
    expect(await readHookLog()).toHaveLength(4);
  });
});
