/**
 * Integration tests for identity setup and work-unit workspace management.
 */

import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
  type Mock,
} from "vitest";
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { join } from "node:path";

import {
  cleanupTempDir,
  copyPreparedRepository,
  makeUserIO,
  makeCommit,
  execFileAsync,
  prepareRepositoryTemplate,
  PREPARED_REMOTE_PATH,
  DEFAULT_PROMPTS,
  type PreparedRepositoryShape,
  type PreparedRepositoryTemplate,
} from "../helpers/integration.js";
import { initInTempRepo, getInternalTemplatePath } from "../helpers/init-temp-repo.js";
import { runUserClose } from "../../src/commands/user/close.js";
import { runUserOpen } from "../../src/commands/user/open.js";
import { runUserAdd } from "../../src/commands/user.js";
import { runUserRenameWorkspace } from "../../src/lib/work-unit/rename-user-workspace.js";
import { useInRepoStoreForEach, withInRepoStore } from "../helpers/in-repo-store-override.js";
import { openPersonalIdentityStore } from "../../src/lib/personal-identity-setup.js";
import { personalReference } from "../helpers/store/personal-fixture.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";

const initializedShape: PreparedRepositoryShape = {
  kind: "plain",
  key: "user-test-initialized",
};
const committedShape: PreparedRepositoryShape = {
  kind: "plain",
  key: "user-test-committed",
};
const remoteShape: PreparedRepositoryShape = {
  kind: "remote-bearing",
  key: "user-test-remote",
};
const firstUserShape: PreparedRepositoryShape = {
  kind: "plain",
  key: "user-test-first-user",
};
const templateRoots = new Set<string>();
let initializedTemplate: PreparedRepositoryTemplate;
let committedTemplate: PreparedRepositoryTemplate;
let remoteTemplate: PreparedRepositoryTemplate;
let firstUserTemplate: PreparedRepositoryTemplate;

beforeAll(async () => {
  // The workspace commands' templates are initialized by the pre-flip build, which builds the in-repo store.
  await withInRepoStore(async () => { await prepareWorkspaceTemplates(); });
  firstUserTemplate = await prepareRepositoryTemplate(firstUserShape, async () => {
    const root = await initInTempRepo(DEFAULT_PROMPTS, "first-user");
    templateRoots.add(root);
    return root;
  });
});

async function prepareWorkspaceTemplates(): Promise<void> {
  initializedTemplate = await prepareRepositoryTemplate(initializedShape, async () => {
    const root = await initInTempRepo(DEFAULT_PROMPTS, "test-user");
    templateRoots.add(root);
    return root;
  });
  committedTemplate = await prepareRepositoryTemplate(committedShape, async () => {
    const root = await copyPreparedRepository(initializedTemplate, initializedShape);
    templateRoots.add(root);
    await makeCommit(root, "initial commit");
    return root;
  });
  remoteTemplate = await prepareRepositoryTemplate(remoteShape, async () => {
    const root = await copyPreparedRepository(committedTemplate, committedShape);
    templateRoots.add(root);
    await mkdir(join(root, ".arc-fixture"), { recursive: true });
    await writeFile(join(root, ".git", "info", "exclude"), "\n/.arc-fixture/\n", { flag: "a" });
    const remote = join(root, PREPARED_REMOTE_PATH);
    await execFileAsync("git", ["init", "--bare", "--initial-branch=main", remote]);
    await execFileAsync("git", ["remote", "add", "origin", remote], { cwd: root });
    await execFileAsync("git", ["push", "-u", "origin", "HEAD"], { cwd: root });
    return root;
  });
}

afterAll(async () => {
  await Promise.all([...templateRoots].map(async (root) => cleanupTempDir(root)));
  templateRoots.clear();
});

const {
  mockLog,
  mockNote,
  mockSelect,
  mockIsCancel,
  mockSpinner,
} = vi.hoisted(() => ({
  mockLog: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  mockNote: vi.fn(),
  mockSelect: vi.fn(),
  mockIsCancel: vi.fn(() => false) as Mock<(value: unknown) => boolean>,
  mockSpinner: { start: vi.fn(), stop: vi.fn() },
}));

vi.mock("@clack/prompts", () => ({
  intro: vi.fn(),
  outro: vi.fn(),
  log: mockLog,
  note: (...args: unknown[]) => mockNote(...args),
  select: (...args: unknown[]) => mockSelect(...args),
  confirm: vi.fn(),
  isCancel: (value: unknown) => mockIsCancel(value),
  spinner: () => mockSpinner,
}));

// --- Tests ---

async function readFetchRefspecs(cwd: string): Promise<string[]> {
  const { stdout } = await execFileAsync(
    "git", ["config", "--get-all", "remote.origin.fetch"], { cwd },
  );
  return stdout.trim().split("\n").filter(Boolean);
}

describe("user workspace rename", () => {
  // The per-work-unit workspace is the pre-flip build's, which builds the in-repo store.
  useInRepoStoreForEach();
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await copyPreparedRepository(committedTemplate, committedShape);
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
  });

  it("moves session notes non-interactively", async () => {
    const io = makeUserIO(tempDir);
    const userDir = join(tempDir, ".arc", "user", "test-user");
    const oldDir = join(userDir, "old-name");
    const newDir = join(userDir, "new-name");
    await mkdir(oldDir, { recursive: true });
    await writeFile(join(oldDir, "SESSION-NOTES.md"), "# Preserved continuity\n", "utf8");

    const result = await runUserRenameWorkspace({
      cwd: tempDir,
      exec: io.exec,
      identity: "test-user",
      oldWuName: "old-name",
      newWuName: "new-name",
    });

    expect(result.status).toBe("moved");
    await expect(readFile(join(newDir, "SESSION-NOTES.md"), "utf8"))
      .resolves.toBe("# Preserved continuity\n");
    await expect(readFile(join(oldDir, "SESSION-NOTES.md"), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  });
});

describe("user add", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await copyPreparedRepository(firstUserTemplate, firstUserShape);
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
  });

  it("creates user directory with WORKING-MEMORY.md and USER-INBOX.md", async () => {
    const io = makeUserIO(tempDir);

    await runUserAdd({
      cwd: tempDir,
      io,
      identity: "new-dev",
      internalTemplateDir: getInternalTemplatePath(),
    });

    const store = openPersonalIdentityStore(tempDir, io.exec, "new-dev");
    const seeded = async (kind: "personal/working-memory" | "personal/inbox") =>
      lifecycleSuccess(await store.read({ reference: personalReference(kind, undefined, "new-dev") })).content;
    expect(await seeded("personal/working-memory")).toContain("Working Memory");
    expect(await seeded("personal/inbox")).toContain("User Inbox");
  });

  it("seeds the per-user file set cross-PM-mode (no ATOMIC-INBOX.md at user root)", async () => {
    const io = makeUserIO(tempDir);

    await runUserAdd({
      cwd: tempDir,
      io,
      identity: "new-dev",
      internalTemplateDir: getInternalTemplatePath(),
    });

    // Per R65b the user-directory seed set is the same regardless of pm.mode;
    // the legacy user/ATOMIC-INBOX seed path retired here.
    await expect(
      readFile(join(tempDir, ".arc", "user", "new-dev", "ATOMIC-INBOX.md"), "utf-8"),
    ).rejects.toThrow();
  });

  it("relies on wildcard gitignore from init (no per-identity entry)", async () => {
    const io = makeUserIO(tempDir);

    await runUserAdd({
      cwd: tempDir,
      io,
      identity: "new-dev",
      internalTemplateDir: getInternalTemplatePath(),
    });

    const gitignore = await readFile(
      join(tempDir, ".gitignore"), "utf-8",
    );
    // Wildcard from init covers all user directories — no per-identity entry needed
    expect(gitignore).toContain(".arc/user/*/");
    expect(gitignore).not.toContain(".arc/user/new-dev/");
  });
});

describe("branch fetch configuration", () => {
  useInRepoStoreForEach();
  async function initRepoWithRemote(): Promise<{ repo: string; remote: string }> {
    const repo = await copyPreparedRepository(remoteTemplate, remoteShape);
    return { repo, remote: join(repo, PREPARED_REMOTE_PATH) };
  }

  it("init on a repo with origin keeps branch fetch configured without adding a notes wildcard", async () => {
    const { repo, remote } = await initRepoWithRemote();
    try {
      const refspecs = await readFetchRefspecs(repo);

      expect(refspecs).toContain("+refs/heads/*:refs/remotes/origin/*");
      expect(refspecs).not.toContain("+refs/notes/arc/user/*:refs/notes/arc/user/*");
    } finally {
      await cleanupTempDir(repo);
      await cleanupTempDir(remote);
    }
  });
});

describe("runUserOpen", () => {
  // The per-work-unit workspace is the pre-flip build's, which builds the in-repo store.
  useInRepoStoreForEach();
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await copyPreparedRepository(initializedTemplate, initializedShape);
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
  });

  it("seeds SESSION-NOTES.md from template into user/{identity}/{wuName}/", async () => {
    const io = makeUserIO(tempDir);

    await runUserOpen({
      cwd: tempDir,
      io,
      identity: "test-user",
      wuName: "feature-x",
      internalTemplateDir: getInternalTemplatePath(),
    });

    const sessionNotes = await readFile(
      join(tempDir, ".arc", "user", "test-user", "feature-x", "SESSION-NOTES.md"),
      "utf-8",
    );
    const template = await readFile(
      join(getInternalTemplatePath(), "user", "SESSION-NOTES.md"),
      "utf-8",
    );
    expect(sessionNotes).toBe(template);
  });

  it("uses a caller-supplied SESSION-NOTES seed when provided", async () => {
    const io = makeUserIO(tempDir);
    const seed = "# Session Notes\n\n## Handoff Metadata\n\n**Working On:** meta-feature-x.md\n";

    await runUserOpen({
      cwd: tempDir,
      io,
      identity: "test-user",
      wuName: "feature-x",
      internalTemplateDir: getInternalTemplatePath(),
      sessionNotesSeed: seed,
    });

    await expect(
      readFile(
        join(tempDir, ".arc", "user", "test-user", "feature-x", "SESSION-NOTES.md"),
        "utf-8",
      ),
    ).resolves.toBe(seed);
  });

  it("idempotent on second invocation — preserves existing SESSION-NOTES edits", async () => {
    const io = makeUserIO(tempDir);

    await runUserOpen({
      cwd: tempDir,
      io,
      identity: "test-user",
      wuName: "feature-x",
      internalTemplateDir: getInternalTemplatePath(),
    });

    const seedPath = join(tempDir, ".arc", "user", "test-user", "feature-x", "SESSION-NOTES.md");
    const customContent = "# Custom session notes\n\nIn-flight edits.\n";
    await writeFile(seedPath, customContent, "utf-8");

    await runUserOpen({
      cwd: tempDir,
      io,
      identity: "test-user",
      wuName: "feature-x",
      internalTemplateDir: getInternalTemplatePath(),
    });

    expect(await readFile(seedPath, "utf-8")).toBe(customContent);
  });
});

describe("runUserClose", () => {
  // The per-work-unit workspace is the pre-flip build's, which builds the in-repo store.
  useInRepoStoreForEach();
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await copyPreparedRepository(initializedTemplate, initializedShape);
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
  });

  it("recursively removes the workspace created for the same work unit", async () => {
    const io = makeUserIO(tempDir);

    await runUserOpen({
      cwd: tempDir, io, identity: "test-user", wuName: "feature-x",
      internalTemplateDir: getInternalTemplatePath(),
    });
    const seedPath = join(tempDir, ".arc", "user", "test-user", "feature-x", "SESSION-NOTES.md");
    await expect(readFile(seedPath, "utf-8")).resolves.toBeTruthy();

    await runUserClose({ cwd: tempDir, identity: "test-user", wuName: "feature-x" });

    await expect(readFile(seedPath, "utf-8")).rejects.toThrow();
  });

  it("idempotent on absent subdir — no error when nothing to remove", async () => {
    await expect(
      runUserClose({ cwd: tempDir, identity: "test-user", wuName: "never-opened" }),
    ).resolves.toBeUndefined();
  });
});
