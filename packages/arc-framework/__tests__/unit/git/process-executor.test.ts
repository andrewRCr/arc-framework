import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { execaMock, gitExecutableMock } = vi.hoisted(() => ({ execaMock: vi.fn(), gitExecutableMock: vi.fn() }));

vi.mock("execa", () => ({ execa: execaMock }));
vi.mock("../../../src/lib/git/executable.mjs", () => ({ gitExecutable: gitExecutableMock }));

import {
  createExecaGitExec,
  createExecaGitExecInput,
  createExecaRawGitExec,
} from "../../../src/lib/git/process-executor.js";

beforeEach(() => {
  vi.resetAllMocks();
  gitExecutableMock.mockReturnValue("git");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("captured command output", () => {
  it("cancels an active byte-preserving process through its supplied cancellation boundary", async () => {
    const controller = new AbortController();
    let running!: () => void;
    const started = new Promise<void>(resolve => { running = resolve; });
    const kill = vi.fn();
    execaMock.mockImplementation((_command, _args, options: { cancelSignal?: AbortSignal }) => Object.assign(new Promise((resolve, reject) => {
      running();
      if (options.cancelSignal === undefined) { resolve({ stdout: Buffer.from("uncancelled"), stderr: Buffer.alloc(0) }); return; }
      options.cancelSignal.addEventListener("abort", () => {
        reject(Object.assign(new Error("The operation was canceled"), { isCanceled: true, name: "AbortError" }));
      }, { once: true });
    }), { pid: undefined, kill }));
    const pending = createExecaRawGitExec()(["--version"], { signal: controller.signal });
    await started;
    controller.abort();
    await expect(pending).rejects.toMatchObject({ kind: "canceled", isCanceled: true });
    expect(kill).toHaveBeenCalledWith("SIGKILL");
  });

  it("preserves stdout whitespace when the caller requests exact output", async () => {
    execaMock.mockResolvedValue({ stdout: "command\\ \t\n", stderr: "" });
    await expect(createExecaGitExec()("git", ["var", "GIT_EDITOR"], { preserveOutput: true }))
      .resolves.toEqual({ stdout: "command\\ \t\n", stderr: "" });
    await expect(createExecaGitExec()("git", ["var", "GIT_EDITOR"]))
      .resolves.toEqual({ stdout: "command\\", stderr: "" });
  });
});

it("feeds owned input while preserving exact output and diagnostics under closed ambient stdin", async () => {
  execaMock.mockImplementation(async (_command, _args, options) => ({
    stdout: options.input ?? "No owned input reached the child", stderr: "Retained diagnostic\n",
  }));
  const input = "refs/arc/history/work/example*:refs/arc-remotes/origin/history/work/example*\n";
  await expect(createExecaGitExec()("git", ["fetch", "--stdin", "origin"], { input, preserveOutput: true,
    interaction: { terminalPrompts: "forbidden", presenters: "forbidden", ambientStdin: "closed" } }))
    .resolves.toEqual({ stdout: input, stderr: "Retained diagnostic\n" });
});

it("guards the final Windows argv including repository and executor prefixes", async () => {
  vi.stubGlobal("process", { ...process, platform: "win32" });
  execaMock.mockResolvedValue({ stdout: "Child started", stderr: "" });
  const args = ["--git-dir=C:/" + "x".repeat(32_738), "push"];
  await expect(createExecaGitExec()("git", args, { checkNativeWindowsArgv: true }))
    .resolves.toEqual({ stdout: "Child started", stderr: "" });
  await expect(createExecaGitExec()("git", args, { checkNativeWindowsArgv: true, objectAccess: "local-only" }))
    .rejects.toMatchObject({ kind: "command-line-capacity", stdout: "", stderr: "", commandLine: { limit: 32_767 } });
});

describe("the Git executable", () => {
  const binary = "C:\\Program Files\\Git\\mingw64\\bin\\git.exe";

  it("starts what the resolver names for each executor's environment", async () => {
    gitExecutableMock.mockReturnValue(binary);
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });

    await createExecaGitExec()("git", ["status"]);
    await createExecaRawGitExec("/repo")(["status"]);
    await createExecaGitExecInput()(["hash-object", "--stdin"], "bytes");

    expect(execaMock.mock.calls.map(([command]) => command)).toEqual([binary, binary, binary]);
    expect(gitExecutableMock.mock.calls[0]).toEqual([undefined]);
    expect(gitExecutableMock.mock.calls[1]?.[0]).toMatchObject({ GIT_TERMINAL_PROMPT: "0" });
  });

  it("starts any other command by its own name", async () => {
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });

    await createExecaGitExec()("gh", ["--version"]);

    expect(execaMock).toHaveBeenCalledWith("gh", ["--version"], expect.anything());
    expect(gitExecutableMock).not.toHaveBeenCalled();
  });

  it("sizes the Windows argv guard by the executable it starts, refusing as git", async () => {
    vi.stubGlobal("process", { ...process, platform: "win32" });
    gitExecutableMock.mockReturnValue(binary);
    const args = ["--git-dir=C:/" + "x".repeat(32_738), "push"];

    await expect(createExecaGitExec()("git", args, { checkNativeWindowsArgv: true }))
      .rejects.toMatchObject({ kind: "command-line-capacity", command: "git" });
    expect(execaMock).not.toHaveBeenCalled();
  });
});

it("preserves already-aborted cancellation ahead of Windows capacity", async () => {
  vi.stubGlobal("process", { ...process, platform: "win32" });
  const controller = new AbortController(); controller.abort();
  await expect(createExecaGitExec()("git", ["push", "x".repeat(40_000)], {
    checkNativeWindowsArgv: true, signal: controller.signal,
  })).rejects.toMatchObject({ kind: "canceled" });
});

describe("push gate identifier", () => {
  const pushGateId = "0123456789abcdef0123456789abcdef";

  it("hands a push's identifier to Git's hooks alongside the inherited environment", async () => {
    vi.stubEnv("ARC_TEST_INHERITED", "kept");
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });

    await createExecaGitExec()("git", ["push", "origin", "main"], { pushGateId });

    expect(execaMock.mock.calls[0]?.[2]).toMatchObject({ extendEnv: false,
      env: { ARC_PUSH_GATE_ID: pushGateId, ARC_TEST_INHERITED: "kept" } });
  });

  it("keeps the identifier when the call also forbids terminal prompts", async () => {
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });

    await createExecaGitExec()("git", ["push", "origin", "main"], { cwd: "/repo", pushGateId,
      interaction: { terminalPrompts: "forbidden", presenters: "forbidden", ambientStdin: "closed" } });

    expect(execaMock.mock.calls[0]?.[2]?.env).toMatchObject({ ARC_PUSH_GATE_ID: pushGateId, GIT_TERMINAL_PROMPT: "0" });
  });

  it("names no push when the caller supplies no identifier", async () => {
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });

    await createExecaGitExec()("git", ["push", "origin", "main"]);

    expect(execaMock.mock.calls[0]?.[2]).toMatchObject({ env: undefined, extendEnv: true });
  });
});

describe("local-only object access", () => {
  it("keeps byte-preserving Git reads noninteractive without invocation-specific policy", async () => {
    vi.stubEnv("GIT_SSH_COMMAND", undefined);
    execaMock.mockImplementation(async (_command, _args, options) => {
      expect(options.env).toMatchObject({
        GIT_TERMINAL_PROMPT: "0",
        GIT_EDITOR: "true",
        GIT_PAGER: "cat",
        PAGER: "cat",
        GIT_SSH_COMMAND: "ssh -oBatchMode=yes -oNumberOfPasswordPrompts=0",
        SSH_ASKPASS_REQUIRE: "never",
      });
      expect(options.stdin).toBe("ignore");
      return { stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) };
    });

    await expect(createExecaRawGitExec("/repo")(["cat-file", "blob", "a".repeat(40)]))
      .resolves.toEqual({ stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) });
  });

  it("composes SSH prompt suppression with user commands after cwd environment sanitization", async () => {
    vi.stubEnv("GIT_SSH_COMMAND", 'ssh -F "/configs/work account" -i "/keys/work key"');
    vi.stubEnv("GIT_DIR", "/wrong/repository");
    vi.stubEnv("GIT_CONFIG_COUNT", "1");

    execaMock.mockImplementation(async (_command, _args, options) => {
      expect(options.env).toMatchObject({
        GIT_SSH_COMMAND: 'ssh -oBatchMode=yes -oNumberOfPasswordPrompts=0 -F "/configs/work account" -i "/keys/work key"',
        SSH_ASKPASS_REQUIRE: "never",
      });
      expect(options.env.GIT_DIR).toBeUndefined();
      expect(options.env.GIT_CONFIG_COUNT).toBeUndefined();
      return { stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) };
    });

    await expect(createExecaRawGitExec("/intended/repository")(["rev-parse", "HEAD"]))
      .resolves.toEqual({ stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) });
  });

  it.each([
    {
      sshCommand: "'/opt/OpenSSH Client/bin/ssh' -F '/configs/work account'",
      expected: "'/opt/OpenSSH Client/bin/ssh' -oBatchMode=yes -oNumberOfPasswordPrompts=0 -F '/configs/work account'",
    },
    {
      sshCommand: '"C:\\Program Files\\OpenSSH\\ssh.exe" -i "C:/keys/work key"',
      expected: '"C:\\Program Files\\OpenSSH\\ssh.exe" -oBatchMode=yes -oNumberOfPasswordPrompts=0 -i "C:/keys/work key"',
    },
  ])("preserves a safely quoted OpenSSH executable: $sshCommand", async ({
    sshCommand,
    expected,
  }) => {
    vi.stubEnv("GIT_SSH_COMMAND", sshCommand);

    execaMock.mockImplementation(async (_command, _args, options) => {
      expect(options.env.GIT_SSH_COMMAND).toBe(expected);
      return { stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) };
    });

    await expect(createExecaRawGitExec("/repo")(["rev-parse", "HEAD"]))
      .resolves.toEqual({ stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) });
  });

  it("places prompt suppression before inherited conflicting OpenSSH options", async () => {
    vi.stubEnv(
      "GIT_SSH_COMMAND",
      "ssh -oBatchMode=no -o NumberOfPasswordPrompts=3 -F '/configs/work account'",
    );

    execaMock.mockImplementation(async (_command, _args, options) => {
      expect(options.env.GIT_SSH_COMMAND).toBe(
        "ssh -oBatchMode=yes -oNumberOfPasswordPrompts=0 -oBatchMode=no -o NumberOfPasswordPrompts=3 -F '/configs/work account'",
      );
      return { stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) };
    });

    await expect(createExecaRawGitExec("/repo")(["rev-parse", "HEAD"]))
      .resolves.toEqual({ stdout: Buffer.from("raw"), stderr: Buffer.alloc(0) });
  });

  it.each([
    "sh -c 'exec ssh \"$@\"' arc-ssh",
    "ssh -i $SSH_KEY",
    "ssh -F config; ssh",
    '"$SSH_BIN" -i key',
    "'sh' -c 'exec ssh \"$@\"'",
  ])("refuses an inherited shell expression before starting Git: %s", async (sshCommand) => {
    vi.stubEnv("GIT_SSH_COMMAND", sshCommand);

    await expect(createExecaRawGitExec("/repo")(["rev-parse", "HEAD"]))
      .rejects.toThrow(/GIT_SSH_COMMAND must be a literal OpenSSH command/u);
    expect(execaMock).not.toHaveBeenCalled();
  });

  it("pairs the Git global option and environment guard for captured output", async () => {
    execaMock.mockImplementation(async (_command, args, options) => {
      if (args[0] !== "--no-lazy-fetch" || options.env?.GIT_NO_LAZY_FETCH !== "1") {
        throw new Error("object access was allowed to materialize");
      }
      return { stdout: "local-only", stderr: "" };
    });

    await expect(createExecaGitExec()("git", ["cat-file", "-e", "HEAD"], {
      objectAccess: "local-only",
    })).resolves.toEqual({ stdout: "local-only", stderr: "" });
  });

  it("puts the untracked-files setting between the object guard and the caller's own arguments", async () => {
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });
    await createExecaGitExec()("git", ["worktree", "remove", "/checkout"], { objectAccess: "local-only", untrackedFiles: "shown" });
    await createExecaGitExec()("git", ["worktree", "remove", "/checkout"]);
    // on Windows, a configuration read comes before each removal
    expect(execaMock.mock.calls.map(([, args]) => args).filter((args) => args.includes("remove"))).toEqual([
      ["--no-lazy-fetch", "-c", "status.showUntrackedFiles=normal", "worktree", "remove", "/checkout"], ["worktree", "remove", "/checkout"]]);
  });

  it("counts every changed submodule by a flag of the command itself, which outranks each submodule's own setting", async () => {
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });
    await createExecaGitExec()("git", ["status", "--porcelain", "--", "vendor"], { untrackedFiles: "shown", submodules: "shown" });
    await createExecaGitExec()("git", ["-c", "core.quotePath=false", "diff", "main", "--name-only"], { submodules: "shown" });
    expect(execaMock.mock.calls.map(([, args]) => args)).toEqual([
      ["-c", "status.showUntrackedFiles=normal", "status", "--ignore-submodules=none", "--porcelain", "--", "vendor"],
      ["-c", "core.quotePath=false", "diff", "--ignore-submodules=none", "main", "--name-only"],
    ]);
  });

  it("pairs the Git global option and environment guard for stdin-fed output", async () => {
    execaMock.mockImplementation(async (_command, args, options) => {
      if (
        args[0] !== "--no-lazy-fetch"
        || options.env?.GIT_NO_LAZY_FETCH !== "1"
        || options.input !== "HEAD\n"
      ) {
        throw new Error("stdin-fed object access was allowed to materialize");
      }
      return { stdout: "HEAD commit 1\n", stderr: "" };
    });

    await expect(createExecaGitExecInput()(
      ["cat-file", "--batch-check"],
      "HEAD\n",
      { objectAccess: "local-only" },
    )).resolves.toBe("HEAD commit 1\n");
  });

  it("places the capability guard before an unsupported Git can enter the object subcommand", async () => {
    let objectSubcommandRan = false;
    execaMock.mockImplementation(async (_command, args) => {
      if (args[0] === "--no-lazy-fetch") {
        throw Object.assign(new Error("unknown option: --no-lazy-fetch"), {
          exitCode: 129,
          stderr: "unknown option: --no-lazy-fetch",
        });
      }
      objectSubcommandRan = true;
      return { stdout: "unexpected", stderr: "" };
    });

    await expect(createExecaGitExec()("git", ["cat-file", "-e", "HEAD"], {
      objectAccess: "local-only",
    })).rejects.toMatchObject({ kind: "nonzero-exit", exitCode: 129 });
    expect(objectSubcommandRan).toBe(false);
  });

  it("preserves captured-output argv and environment for ordinary or explicit calls", async () => {
    execaMock.mockImplementation(async (_command, args, options) => {
      if (args[0] !== "fetch" || options.env?.GIT_NO_LAZY_FETCH !== undefined) {
        throw new Error("default acquisition policy changed");
      }
      return { stdout: "fetched", stderr: "" };
    });

    await expect(createExecaGitExec()("git", ["fetch", "origin", "main"]))
      .resolves.toEqual({ stdout: "fetched", stderr: "" });
  });

  it("preserves stdin-fed argv and environment for ordinary or explicit calls", async () => {
    execaMock.mockImplementation(async (_command, args, options) => {
      if (
        args[0] !== "hash-object"
        || options.env?.GIT_NO_LAZY_FETCH !== undefined
        || options.input !== "payload"
      ) {
        throw new Error("default stdin-fed acquisition policy changed");
      }
      return { stdout: "object\n", stderr: "" };
    });

    await expect(createExecaGitExecInput()(["hash-object", "--stdin"], "payload"))
      .resolves.toBe("object\n");
  });

  it("binds forbidden terminal policy to stdin-fed Git execution", async () => {
    execaMock.mockImplementation(async (_command, _args, options) => {
      expect(options.env).toMatchObject({
        GIT_TERMINAL_PROMPT: "0",
        GIT_EDITOR: "true",
        GIT_PAGER: "cat",
        PAGER: "cat",
      });
      return { stdout: "object\n", stderr: "" };
    });

    const execInput = createExecaGitExecInput(1024, {
      terminalPrompts: "forbidden",
      presenters: "forbidden",
      ambientStdin: "closed",
    });

    await expect(execInput(["hash-object", "--stdin"], "payload"))
      .resolves.toBe("object\n");
  });

  it("leaves prompt policy untouched for allowed stdin-fed Git execution", async () => {
    execaMock.mockImplementation(async (_command, _args, options) => {
      expect(options.env?.GIT_TERMINAL_PROMPT).toBeUndefined();
      expect(options.env?.GIT_EDITOR).toBeUndefined();
      expect(options.env?.GIT_PAGER).toBeUndefined();
      expect(options.env?.PAGER).toBeUndefined();
      return { stdout: "object\n", stderr: "" };
    });

    const execInput = createExecaGitExecInput(1024, {
      terminalPrompts: "allowed",
      presenters: "allowed",
      ambientStdin: "inherit",
    });

    await expect(execInput(["hash-object", "--stdin"], "payload"))
      .resolves.toBe("object\n");
  });
});

describe("Windows long paths", () => {
  const unset = Object.assign(new Error("Command failed with exit code 1"), { exitCode: 1, stdout: "", stderr: "" });

  it("sets core.longpaths in the repository's config before a worktree change on Windows", async () => {
    vi.stubGlobal("process", { ...process, platform: "win32" });
    execaMock.mockRejectedValueOnce(unset)
      .mockResolvedValueOnce({ stdout: "", stderr: "" })
      .mockResolvedValueOnce({ stdout: "Preparing worktree", stderr: "" });

    await createExecaGitExec()("git", ["worktree", "add", "--detach", "C:/review/root", "HEAD"], { cwd: "C:/repo" });

    expect(execaMock.mock.calls.map(([, args, options]) => [args, (options as { cwd?: string }).cwd])).toEqual([
      [["config", "--type=bool", "--get", "core.longpaths"], "C:/repo"],
      [["config", "--local", "core.longpaths", "true"], "C:/repo"],
      [["worktree", "add", "--detach", "C:/review/root", "HEAD"], "C:/repo"],
    ]);
  });

  it("runs worktree changes elsewhere, and other Windows commands, without reading the key", async () => {
    execaMock.mockResolvedValue({ stdout: "", stderr: "" });
    vi.stubGlobal("process", { ...process, platform: "linux" });
    await createExecaGitExec()("git", ["worktree", "remove", "/checkout"]);
    vi.stubGlobal("process", { ...process, platform: "win32" });
    await createExecaGitExec()("git", ["worktree", "list", "--porcelain", "-z"]);

    expect(execaMock.mock.calls.map(([, args]) => args)).toEqual([
      ["worktree", "remove", "/checkout"],
      ["worktree", "list", "--porcelain", "-z"],
    ]);
  });

  it("reads and writes the key without an inherited GIT_CONFIG, which redirects only git config", async () => {
    vi.stubEnv("GIT_CONFIG", "C:/elsewhere.gitconfig");
    vi.stubGlobal("process", { ...process, platform: "win32" });
    execaMock.mockRejectedValueOnce(unset)
      .mockResolvedValueOnce({ stdout: "", stderr: "" })
      .mockResolvedValueOnce({ stdout: "", stderr: "" });

    await createExecaGitExec()("git", ["worktree", "add", "C:/root", "HEAD"]);

    const environments = execaMock.mock.calls.map(([, , options]) => (options as { env?: NodeJS.ProcessEnv }).env);
    expect(environments).toHaveLength(3);
    for (const environment of environments.slice(0, 2)) {
      expect(environment).toBeDefined();
      expect(Object.keys(environment ?? {}).some((name) => name.toUpperCase() === "GIT_CONFIG")).toBe(false);
    }
    // the worktree change itself keeps the environment it inherits
    expect(environments[2]).toBeUndefined();
  });

  it("reads and writes the key without Git's trace variables, whose output would hide an unset key", async () => {
    vi.stubEnv("GIT_TRACE", "1");
    vi.stubEnv("GIT_TRACE2_PERF", "1");
    vi.stubGlobal("process", { ...process, platform: "win32" });
    execaMock.mockRejectedValueOnce(unset)
      .mockResolvedValueOnce({ stdout: "", stderr: "" })
      .mockResolvedValueOnce({ stdout: "", stderr: "" });

    await createExecaGitExec()("git", ["worktree", "add", "C:/root", "HEAD"]);

    const environments = execaMock.mock.calls.map(([, , options]) => (options as { env?: NodeJS.ProcessEnv }).env);
    expect(environments).toHaveLength(3);
    for (const environment of environments.slice(0, 2)) {
      expect(environment).toBeDefined();
      expect(Object.keys(environment ?? {}).filter((name) => name.toUpperCase().startsWith("GIT_TRACE"))).toEqual([]);
    }
    // the worktree change itself keeps the tracing its caller asked for
    expect(environments[2]).toBeUndefined();
  });

  it("names the key when a repository that sets it false cannot fit a worktree change's path", async () => {
    vi.stubGlobal("process", { ...process, platform: "win32" });
    execaMock.mockResolvedValueOnce({ stdout: "false\n", stderr: "" })
      .mockRejectedValueOnce(Object.assign(new Error("Command failed with exit code 128"), {
        exitCode: 128, stdout: "", stderr: "fatal: cannot create directory at 'deep/file.md': Filename too long\n",
      }));

    const failure = createExecaGitExec()("git", ["worktree", "add", "C:/root", "HEAD"]);

    await expect(failure).rejects.toMatchObject({ kind: "nonzero-exit", exitCode: 128 });
    await expect(failure).rejects.toThrow(/core\.longpaths is false/u);
    expect(execaMock).toHaveBeenCalledTimes(2);
  });
});
