/** setup notes reflect the configured state publisher */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { runArcNoTty } from "../e2e/helpers.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { timeLimit } from "../helpers/time-limit.js";

it.each([true, false])("names the state publishing setting in init and join (publisher configured: %s)", async configured => {
  const { a, b } = await refSyncFixture();
  if (!configured) {
    await a.git(["config", "remote.origin.arc-state", "off"]);
    await b.git(["config", "remote.origin.arc-state", "off"]);
  }
  const config = join(b.root, ".arc", "system", "arc-config.yml");
  await mkdir(join(b.root, ".arc", "system"), { recursive: true });
  await writeFile(config, "pm.mode: none\n");
  await writeFile(join(b.root, ".gitignore"), ".arc/user/*/\n");
  const expected = configured ? "State publishing remote: origin." : "No state publishing remote is set.";
  const options = { env: { ARC_IN_REPO_STORE: undefined }, timeout: timeLimit("derived65685ms") };
  const initialized = await runArcNoTty(["--no-input", "init", "--yes", "--name", "test", "--pm-mode", "none", "--tools", "codex", "--identity", "andrew"], a.root, options);
  expect(initialized.exitCode, initialized.stdout + initialized.stderr).toBe(0);
  expect(initialized.stdout.split(expected)).toHaveLength(2);
  expect(initialized.stdout).toContain("arc sync will ask whether to publish them");
  const joined = await runArcNoTty(["--no-input", "join", "--contributor", "--tools", "", "--identity", "andrew"], b.root, options);
  expect(joined.exitCode, joined.stdout + joined.stderr).toBe(0);
  expect(joined.stdout.split(expected)).toHaveLength(2);
  expect(joined.stdout).toContain("arc sync will ask whether to publish them");
}, timeLimit("derived147790ms"));
