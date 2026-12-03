import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, it } from "vitest";

import { cleanupTempDir, createTempRepo, runArc } from "./helpers.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

useInRepoStoreForEach();

it("requires both ID options after the in-repo guard and preserves the inbox", async () => {
  const cwd = await createTempRepo();
  try {
    const init = await runArc(["init", "--yes", "--name", "test-project"], cwd);
    expect(init.exitCode, init.stdout + init.stderr).toBe(0);
    const inboxPath = join(cwd, ".arc", "user", "test-user", "USER-INBOX.md");
    const inbox = "# User Inbox\n\n## Errand\n\n### `[ ]` **Keep me**\n\n- _Observation:_ preserve the capture.\n";
    await mkdir(dirname(inboxPath), { recursive: true });
    await writeFile(inboxPath, inbox, "utf8");

    const missing = await runArc(["user", "inbox-remove"], cwd);
    expect(missing.exitCode).toBe(1);
    expect(missing.stdout + missing.stderr).toContain("Provide --id <id>.");
    expect(missing.stdout + missing.stderr).toContain("Provide --expected-version <version>.");

    const supplied = await runArc(["user", "inbox-remove", "--expected-version", "v1:1234567890abcdef"], cwd);
    expect(supplied.exitCode).toBe(1);
    expect(supplied.stdout + supplied.stderr).toContain("ID removal requires stateOffBranch.");
    expect(await readFile(inboxPath, "utf8")).toBe(inbox);
  } finally {
    await cleanupTempDir(cwd);
  }
});
