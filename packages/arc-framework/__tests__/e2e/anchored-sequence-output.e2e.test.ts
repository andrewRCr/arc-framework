/** anchored shell transcript cleanup */

import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { cleanupTempDir, runArcAnchoredSequence } from "./helpers.js";

describe.skipIf(process.platform === "win32")("anchored output from a POSIX executable shell fixture", () => {
  const roots: string[] = [];

  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => cleanupTempDir(root)));
  });

  async function runWithShellMessage(message: string, script: string) {
    const cwd = await mkdtemp(join(tmpdir(), "arc-anchored-output-"));
    roots.push(cwd);
    const anchorShellPath = join(cwd, "anchor");
    await writeFile(anchorShellPath, `#!/bin/sh\nprintf '%s\\n' '${message}' >&2\nexec bash "$@"\n`, { mode: 0o755 });
    return runArcAnchoredSequence([{ command: [process.execPath, "-e", script] }], cwd, { anchorShellPath });
  }

  it("keeps command JSON readable when bash emits its child setpgid diagnostic", async () => {
    const result = await runWithShellMessage("bash: child setpgid (123 to 456): Operation not permitted",
      "process.stdout.write(JSON.stringify({ok: true}))");

    expect(result.exitCode).toBe(0);
    expect(JSON.parse(result.stdout)).toEqual({ ok: true });
  });

  it("preserves a different bash diagnostic and the command failure", async () => {
    const message = "bash: child setpgid (123 to 456): Permission denied";
    const result = await runWithShellMessage(message, "process.exit(7)");

    expect(result.exitCode).toBe(7);
    expect(result.stdout.split("\n")).toContain(message);
  });
});
