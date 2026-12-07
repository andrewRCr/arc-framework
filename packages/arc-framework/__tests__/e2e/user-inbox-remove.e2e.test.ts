import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, it } from "vitest";

import { cleanupTempDir, createTempRepo, runArc, runArcNoTty } from "./helpers.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

useInRepoStoreForEach();

it("refuses in-repo removal with or without operands and preserves the inbox", async () => {
  const cwd = await createTempRepo();
  try {
    const init = await runArc(["init", "--yes", "--name", "test-project"], cwd);
    expect(init.exitCode, init.stdout + init.stderr).toBe(0);
    const inboxPath = join(cwd, ".arc", "user", "test-user", "USER-INBOX.md");
    const inbox = "# User Inbox\n\n## Errand\n\n### `[ ]` **Keep me**\n\n- _Observation:_ preserve the capture.\n";
    await mkdir(dirname(inboxPath), { recursive: true });
    await writeFile(inboxPath, inbox, "utf8");

    for (const operands of [
      [],
      ["--expected-version", "v1:1234567890abcdef"],
      ["--id", "12345678", "--expected-version", "v1:1234567890abcdef"],
    ]) {
      const result = await runArcNoTty(["user", "inbox-remove", ...operands], cwd);
      expect(result.exitCode).toBe(1);
      expect(result.stderr.trim()).toBe(
        "ID removal requires stateOffBranch. Inbox removal is unsupported on the in-repo storage backend.",
      );
    }
    expect(await readFile(inboxPath, "utf8")).toBe(inbox);
  } finally {
    await cleanupTempDir(cwd);
  }
});
