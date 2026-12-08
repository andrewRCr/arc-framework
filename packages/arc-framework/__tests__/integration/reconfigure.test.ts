/**
 * Integration tests for the reconfigure command.
 *
 * Tests run `runReconfigure` against real temporary repositories with a controlled installed state and template
 * directory.
 */

import { stat } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { runReconfigure } from "../../src/commands/reconfigure.js";
import { literalClaims } from "../helpers/claims-table.js";
import {
  cleanupTempDir,
  commitAll,
  createTemplateDir,
  createTempRepo,
  join,
  makeIOContext,
  readManifestFile,
  rm,
  setupInitialState,
} from "../helpers/integration.js";

const PRE_COMMIT = "system/.internal/githooks/pre-commit";
const NEW_HOOK = "system/.internal/githooks/post-merge";
const HOOK_SCRIPT = "#!/bin/sh\nexit 0\n";

describe("reconfigure integration — install modes", () => {
  let tempDir: string;
  let templateDir: string | undefined;

  beforeEach(async () => {
    tempDir = await createTempRepo("arc-reconfigure-test-");
  });

  afterEach(async () => {
    await cleanupTempDir(tempDir);
    if (templateDir) {
      await rm(templateDir, { recursive: true, force: true });
      templateDir = undefined;
    }
  });

  // Windows keeps no POSIX execute bit.
  it.skipIf(process.platform === "win32")("installs a hook added to the package as executable", async () => {
    await setupInitialState(tempDir, { [PRE_COMMIT]: { content: HOOK_SCRIPT, classification: "Framework" } });
    templateDir = await createTemplateDir({ [PRE_COMMIT]: HOOK_SCRIPT, [NEW_HOOK]: HOOK_SCRIPT });
    const recipe = literalClaims([PRE_COMMIT, NEW_HOOK]);
    await commitAll(tempDir);

    const result = await runReconfigure({
      cwd: tempDir,
      io: makeIOContext(tempDir),
      templateDir,
      recipe,
      newInstallConfig: (await readManifestFile(tempDir)).install_config,
    });

    expect(result).toMatchObject({ added: [NEW_HOOK] });
    expect((await stat(join(tempDir, ".arc", NEW_HOOK))).mode & 0o100, `${NEW_HOOK} should be executable`)
      .toBeTruthy();
  });
});
