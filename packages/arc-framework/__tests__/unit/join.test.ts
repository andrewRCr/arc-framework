import { join } from "node:path";
import { virtualIgnoreSetup } from "../helpers/ignore-setup.js";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { runJoin, runJoinReconfigure, buildPostJoinMessage } from "../../src/commands/join.js";
import type {
  JoinIOContext, JoinOptions, JoinReconfigureOptions, JoinResult,
} from "../../src/commands/join.js";
import { UserFacingError } from "../../src/lib/errors.js";
import { CANONICAL_SKILLS } from "../../src/lib/skills/index.js";
import type { SkillRemovalIO } from "../../src/lib/skills/index.js";
import { ARC_IGNORE_BLOCK } from "../helpers/arc-ignore-block.js";
import { createLifecycleHarness } from "../helpers/store/lifecycle-harness.js";
import { personalReference } from "../helpers/store/personal-fixture.js";

/** A host-qualified fixture root: on Windows the layout accepts only a drive-qualified root. */
const PROJECT = process.platform === "win32" ? "C:\\project" : "/project";
const TEMPLATES = process.platform === "win32" ? "C:\\templates" : "/templates";
const INTERNAL_TEMPLATES = process.platform === "win32" ? "C:\\internal-templates" : "/internal-templates";
/**
 * File a path on the fixtures' own drive under the POSIX key they name. On Windows any other path, drive-less ones
 * included, gets a key no fixture names, so a write that misses the fixture root never satisfies an assertion.
 */
const key = (path: string): string => {
  if (process.platform !== "win32") return path;
  return path.startsWith("C:\\") ? path.slice(2).replaceAll("\\", "/") : `off-root:${path}`;
};

/** The shared ignore-file fake, reached through the same POSIX keys. */
function keyedIgnoreSetup(store: Map<string, string>): ReturnType<typeof virtualIgnoreSetup> {
  const ignore = virtualIgnoreSetup(store);
  return { ...ignore, lstat: path => ignore.lstat(key(path)), exclusiveCreate: (path, content) => ignore.exclusiveCreate(key(path), content) };
}

// --- Test Helpers ---

/** Build stub canonical skill files for a template directory. */
function canonicalSkillFiles(templateDir: string): Record<string, string> {
  const files: Record<string, string> = {};
  for (const name of CANONICAL_SKILLS) {
    files[`${templateDir}/system/.internal/skills/${name}/SKILL.md`] = [
      "---",
      `name: ${name}`,
      `description: Stub skill for testing.`,
      "disable-model-invocation: false",
      "---",
      "",
      `# ${name}`,
      "",
    ].join("\n");
  }
  return files;
}

/** Create a mock IOContext with an in-memory filesystem. */
function mockIO(files: Record<string, string> = {}): JoinIOContext {
  const store = new Map(Object.entries(files));

  return {
    ...keyedIgnoreSetup(store),
    writeEditorDocuments: async () => ({ ok: true, documents: [] }),
    readFile: vi.fn(async (path: string) => {
      const content = store.get(key(path));
      if (content === undefined) {
        const err = new Error(`ENOENT: ${path}`);
        (err as NodeJS.ErrnoException).code = "ENOENT";
        throw err;
      }
      return content;
    }),
    writeFile: vi.fn(async (path: string, content: string) => {
      store.set(key(path), content);
    }),
    mkdir: vi.fn(async () => undefined),
    exec: vi.fn(async () => ({ stdout: "", stderr: "" })),
    access: vi.fn(async (path: string) => {
      if (!store.has(key(path))) {
        const err = new Error(`ENOENT: ${path}`);
        (err as NodeJS.ErrnoException).code = "ENOENT";
        throw err;
      }
    }),
  };
}

const DEFAULT_PROMPTS = { role: "maintainer" as const, tools: ["claude"] };

function baseOptions(io: JoinIOContext): JoinOptions {
  return {
    store: createLifecycleHarness().store,
    cwd: PROJECT,
    io,
    templateDir: TEMPLATES,
    internalTemplateDir: INTERNAL_TEMPLATES,
    prompts: DEFAULT_PROMPTS,
    identityResult: "andrew",
  };
}

// --- Tests ---

describe("runJoin", () => {
  let io: JoinIOContext;
  let opts: JoinOptions;

  beforeEach(() => {
    io = mockIO({
      // Existing ARC installation
      "/project/.arc/system/arc-config.yml": "pm.mode: none\n",
      // Gitignore and gitattributes for block writes
      "/project/.gitignore": "node_modules/\n",
      "/project/.gitattributes": "",
      // Canonical skill templates
      ...canonicalSkillFiles("/templates"),
      // Internal templates for user directory setup
      "/internal-templates/user/WORKING-MEMORY.md": "# Working Memory\n",
      "/internal-templates/user/USER-INBOX.md": "# User Inbox\n",
    });
    opts = baseOptions(io);
  });

  it("errors when .arc/ doesn't exist (suggests arc init)", async () => {
    io = mockIO({
      // No arc-config.yml — no installation
      "/project/.gitignore": "",
      "/project/.gitattributes": "",
    });
    opts = baseOptions(io);

    try {
      await runJoin(opts);
      expect.unreachable("should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(UserFacingError);
      const ufErr = err as UserFacingError;
      expect(ufErr.code).toBe("NO_ARC_INSTALLATION");
      expect(ufErr.whatToDo).toContain("arc init");
    }
  });

  it("sets git config arc.role", async () => {
    await runJoin(opts);

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];
    const roleCall = execCalls.find(
      (c) => c[1]?.includes("arc.role"),
    );
    expect(roleCall).toBeDefined();
    expect(roleCall![1]).toEqual(["config", "--local", "arc.role", "maintainer"]);
  });

  it("sets contributor role when specified", async () => {
    opts.prompts = { role: "contributor", tools: [] };
    await runJoin(opts);

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];
    const roleCall = execCalls.find(
      (c) => c[1]?.includes("arc.role"),
    );
    expect(roleCall).toBeDefined();
    expect(roleCall![1]).toEqual(["config", "--local", "arc.role", "contributor"]);
  });

  it("sets git config arc.identity", async () => {
    await runJoin(opts);

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];
    const identityCall = execCalls.find(
      (c) => c[1]?.includes("arc.identity") && c[1]?.includes("andrew"),
    );
    expect(identityCall).toBeDefined();
  });

  it("configures git integration (hooks path)", async () => {
    await runJoin(opts);

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];

    // hooks path — exact call shape
    const hooksPath = execCalls.find(
      (c) => c[1]?.includes("core.hooksPath"),
    );
    expect(hooksPath).toBeDefined();
    expect(hooksPath).toEqual([
      "git",
      ["config", "core.hooksPath", ".arc/system/.internal/githooks"],
    ]);

    // Repository-local driver wiring is restored on every developer join.
    const mergeDriverCall = execCalls.find(
      (c) => c[1]?.includes("merge.arc-roadmap.driver"),
    );
    expect(mergeDriverCall).toBeDefined();
    expect(mergeDriverCall![1].join(" ")).toContain(
      "arc hook-remedy-roadmap-conflict",
    );
  });

  it("seeds the personal templates into the store", async () => {
    await runJoin(opts);

    const read = async (kind: "personal/working-memory" | "personal/inbox") =>
      opts.store?.read({ reference: personalReference(kind) });
    expect(await read("personal/working-memory")).toMatchObject({ status: "ok" });
    expect(await read("personal/inbox")).toMatchObject({ status: "ok" });
  });

  it("writes managed gitignore block", async () => {
    await runJoin(opts);

    const writeCalls = (io.writeFile as ReturnType<typeof vi.fn>).mock.calls as [string, string][];
    const gitignoreWrite = writeCalls.find(
      (c) => key(c[0]) === "/project/.gitignore",
    );
    expect(gitignoreWrite).toBeDefined();
    expect(gitignoreWrite![1]).toContain("# ARC Framework (managed by arc cli)");
    expect(gitignoreWrite![1]).toContain(".arc/user/*/");
  });

  it("writes ARC's managed .ignore block", async () => {
    await runJoin(opts);
    expect(await io.readFile(join(PROJECT, ".ignore"))).toBe(`${ARC_IGNORE_BLOCK}\n`);
  });

  it("returns result with role, tools, and identity", async () => {
    const result = await runJoin(opts);

    expect(result.role).toBe("maintainer");
    expect(result.tools).toEqual(["claude"]);
    expect(result.identity).toBe("andrew");
  });

  it("handles null identity gracefully", async () => {
    opts.identityResult = null;
    const result = await runJoin(opts);

    expect(result.identity).toBeNull();

    // Should not attempt to set arc.identity
    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];
    const identityCalls = execCalls.filter(
      (c) => c[1]?.includes("arc.identity"),
    );
    // Only the one from runPostInitSetup won't fire (guarded by identityResult check)
    // but runJoin itself also guards on identityResult
    expect(identityCalls.length).toBe(0);
  });

  it("is idempotent — second run succeeds without error", async () => {
    await runJoin(opts);

    // Reset mock call counts but keep the same store (files from first run persist)
    (io.exec as ReturnType<typeof vi.fn>).mockClear();
    (io.writeFile as ReturnType<typeof vi.fn>).mockClear();
    (io.mkdir as ReturnType<typeof vi.fn>).mockClear();

    // Second run should succeed
    const result = await runJoin(opts);
    expect(result.role).toBe("maintainer");
    expect(result.tools).toEqual(["claude"]);
  });

  it("persists tools in git config arc.tools", async () => {
    await runJoin(opts);

    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];
    const toolsCall = execCalls.find(
      (c) => c[1]?.includes("arc.tools"),
    );
    expect(toolsCall).toBeDefined();
    expect(toolsCall![1]).toEqual(["config", "--local", "arc.tools", "claude"]);
  });
});

// --- Join Reconfigure Tests ---

describe("runJoinReconfigure", () => {
  let io: JoinIOContext;
  let removeIO: SkillRemovalIO;
  const removedPaths: string[] = [];

  function buildReconfigureOpts(overrides?: Partial<JoinReconfigureOptions>): JoinReconfigureOptions {
    return {
      cwd: PROJECT,
      io,
      templateDir: TEMPLATES,
      prompts: { role: "maintainer", tools: ["cursor"] },
      previousTools: ["claude"],
      removeIO,
      ...overrides,
    };
  }

  /** Pre-populate skill files on disk for cleanup testing. */
  function addSkillFiles(store: Map<string, string>, dir: string): void {
    for (const name of CANONICAL_SKILLS) {
      const path = `/project/${dir}/${name}/SKILL.md`;
      store.set(path, `---\nname: ${name}\n---\n`);
    }
  }

  beforeEach(() => {
    removedPaths.length = 0;

    const store = new Map<string, string>([
      ["/project/.arc/system/arc-config.yml", "pm.mode: none\n"],
      ["/project/.gitignore", "node_modules/\n"],
      ["/project/.gitattributes", ""],
      ...Object.entries(canonicalSkillFiles("/templates")),
    ]);

    // Add existing claude skill files (the old tools)
    addSkillFiles(store, ".claude/skills");

    io = {
      ...keyedIgnoreSetup(store),
      readFile: vi.fn(async (path: string) => {
        const content = store.get(key(path));
        if (content === undefined) {
          const err = new Error(`ENOENT: ${path}`);
          (err as NodeJS.ErrnoException).code = "ENOENT";
          throw err;
        }
        return content;
      }),
      writeFile: vi.fn(async (path: string, content: string) => {
        store.set(key(path), content);
      }),
      mkdir: vi.fn(async () => undefined),
      exec: vi.fn(async () => ({ stdout: "", stderr: "" })),
      access: vi.fn(async (path: string) => {
        if (!store.has(key(path))) {
          const err = new Error(`ENOENT: ${path}`);
          (err as NodeJS.ErrnoException).code = "ENOENT";
          throw err;
        }
      }),
    };

    removeIO = {
      access: vi.fn(async (path: string) => {
        if (!store.has(key(path))) {
          const err = new Error(`ENOENT: ${path}`);
          (err as NodeJS.ErrnoException).code = "ENOENT";
          throw err;
        }
      }),
      unlink: vi.fn(async (path: string) => {
        if (store.has(key(path))) {
          store.delete(key(path));
          removedPaths.push(key(path));
        } else {
          const err = new Error(`ENOENT: ${path}`);
          (err as NodeJS.ErrnoException).code = "ENOENT";
          throw err;
        }
      }),
      rmdir: vi.fn(async () => {
        // Simulated rmdir — always succeeds (empty dir)
      }),
    };
  });

  it("role change updates git config", async () => {
    const result = await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "contributor", tools: ["claude"] },
      previousTools: ["claude"],
    }));

    expect(result.role).toBe("contributor");
    const execCalls = (io.exec as ReturnType<typeof vi.fn>).mock.calls as [string, string[]][];
    const roleCall = execCalls.find((c) => c[1]?.includes("arc.role"));
    expect(roleCall![1]).toEqual(["config", "--local", "arc.role", "contributor"]);
  });

  it("tool change regenerates skills for new selection", async () => {
    const result = await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "maintainer", tools: ["cursor"] },
      previousTools: ["claude"],
    }));

    expect(result.tools).toEqual(["cursor"]);

    // Verify new skill files were written to the universal dir (cursor is universal)
    const writeCalls = (io.writeFile as ReturnType<typeof vi.fn>).mock.calls as [string, string][];
    const skillWrites = writeCalls.filter(
      (c) => key(c[0]).startsWith("/project/.agents/skills/arc-") && c[0].endsWith("SKILL.md"),
    );
    // Should have written skills for cursor (resolves to .agents/skills/)
    expect(skillWrites.length).toBe(CANONICAL_SKILLS.length);
  });

  it("tool change removes skill files for deselected tools", async () => {
    const result = await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "maintainer", tools: ["cursor"] },
      previousTools: ["claude"],
    }));

    // Old claude skills should be removed
    expect(result.removedSkills.length).toBeGreaterThan(0);
    // Each removed path should be under .claude/skills/arc-*
    for (const p of result.removedSkills) {
      expect(p.replaceAll("\\", "/")).toMatch(/^\.claude\/skills\/arc-/);
    }
  });

  it("writes ARC's managed .ignore block", async () => {
    await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "maintainer", tools: ["claude"] },
      previousTools: ["claude"],
    }));
    expect(await io.readFile(join(PROJECT, ".ignore"))).toBe(`${ARC_IGNORE_BLOCK}\n`);
  });

  it("unchanged values produce no side effects", async () => {
    const result = await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "maintainer", tools: ["claude"] },
      previousTools: ["claude"],
    }));

    // No skills removed (same tool)
    expect(result.removedSkills).toHaveLength(0);
    expect(result.tools).toEqual(["claude"]);
  });

  it("works for both maintainer and contributor roles", async () => {
    // Contributor
    const contribResult = await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "contributor", tools: ["claude"] },
      previousTools: ["claude"],
    }));
    expect(contribResult.role).toBe("contributor");

    // Maintainer
    const maintainerResult = await runJoinReconfigure(buildReconfigureOpts({
      prompts: { role: "maintainer", tools: ["claude"] },
      previousTools: ["claude"],
    }));
    expect(maintainerResult.role).toBe("maintainer");
  });
});

// --- buildPostJoinMessage ---

describe("buildPostJoinMessage", () => {
  function makeJoinResult(overrides: Partial<JoinResult> = {}): JoinResult {
    return {
      role: "maintainer",
      tools: ["claude"],
      identity: "andrew",
      stateOffBranch: false,
      ...overrides,
    };
  }

  it("opens with role-confirmation line", () => {
    const msg = buildPostJoinMessage(makeJoinResult({ role: "contributor" }));

    expect(msg.startsWith("Joined as contributor.")).toBe(true);
  });

  it("includes skill restart cue when tools are configured", () => {
    const msg = buildPostJoinMessage(makeJoinResult());

    expect(msg).toContain("Restart your AI tool so the new /arc-session skill is available");
  });

  it("omits skill restart cue when no tools are configured", () => {
    const msg = buildPostJoinMessage(makeJoinResult({ tools: [] }));

    expect(msg).not.toContain("Restart your AI tool");
  });

  it("introduces user notes for an in-repo identity", () => {
    const msg = buildPostJoinMessage(makeJoinResult({ identity: "alice" }));

    expect(msg).toContain(".arc/user/alice/");
    expect(msg).toContain("(gitignored)");
    expect(msg).toContain("user notes");
    expect(msg).toContain("git notes ref");
    expect(msg).toContain("`arc sync`");
  });

  it("says where an off-branch identity's context lives, how store sync carries it, and where recovery reads", () => {
    const msg = buildPostJoinMessage(makeJoinResult({ identity: "alice", stateOffBranch: true }));

    expect(msg).toContain(".arc/user/alice/");
    expect(msg).toMatch(/stored rather than\s+carried by commits/u);
    expect(msg).toMatch(/`arc sync`.*personal records.*store/u);
    expect(msg).toMatch(/publishes and fetches[\s\S]*only when a state remote is designated/u);
    expect(msg).toMatch(/session-init[\s\S]*session context[\s\S]*\bmeta\b/u);
    expect(msg).not.toMatch(/git notes|user notes/iu);
  });

  it.each([false, true])("omits personal storage guidance when identity is null (off-branch: %s)", stateOffBranch => {
    const msg = buildPostJoinMessage(makeJoinResult({ identity: null, stateOffBranch }));

    expect(msg).not.toContain(".arc/user/");
    expect(msg).not.toContain("user notes");
    expect(msg).not.toContain("`arc sync`");
  });

  it("interpolates the resolved identity into the user directory path", () => {
    const msg = buildPostJoinMessage(makeJoinResult({ identity: "robin-q" }));

    expect(msg).toContain(".arc/user/robin-q/");
  });
});
