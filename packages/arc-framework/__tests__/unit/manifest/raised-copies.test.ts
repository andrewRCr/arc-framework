import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { readRaisedCopies } from "../../../src/lib/manifest/raised-copies.js";
import { resolveInstallSet } from "../../../src/lib/template/claims-resolution.js";
import type { Manifest } from "../../../src/lib/types.js";
import { literalClaims } from "../../helpers/claims-table.js";

const arcDir = "/project/.arc";
const outputPath = "reference/nested/example.md";

function raisedInstall(): { manifest: Manifest; installed: ReturnType<typeof resolveInstallSet>["installed"] } {
  const manifest: Manifest = {
    schema_version: 1,
    framework_version: "1.0.0",
    installed_at: "2026-01-01T00:00:00Z",
    install_config: { project_name: "test", pm_mode: "none", tools: [] },
    files: { [outputPath]: { classification: "Scaffolded", pristine_hash: "abc" } },
  };
  const { installed } = resolveInstallSet(literalClaims([outputPath], "Framework"), [outputPath], {});
  return { manifest, installed };
}

function errno(code: string): NodeJS.ErrnoException {
  return Object.assign(new Error(`${code}: test`), { code });
}

/** A file system whose reads report absence for every path, as Windows does below a file standing in for a folder. */
function absentReads(files: ReadonlySet<string>) {
  return {
    readFile: async (): Promise<string> => { throw errno("ENOENT"); },
    statPath: async (path: string) => {
      if (files.has(path)) return { isDirectory: () => false };
      if (path === join(arcDir, "reference")) return { isDirectory: () => true };
      throw errno("ENOENT");
    },
  };
}

describe("readRaisedCopies", () => {
  test("leaves out a copy whose path does not exist", async () => {
    const { manifest, installed } = raisedInstall();
    const { readFile, statPath } = absentReads(new Set());

    const copies = await readRaisedCopies(arcDir, manifest, installed, readFile, statPath);

    expect(copies.size).toBe(0);
  });

  test("refuses a copy reported absent while a file stands where its parent folder belongs", async () => {
    const { manifest, installed } = raisedInstall();
    const { readFile, statPath } = absentReads(new Set([join(arcDir, "reference", "nested")]));

    await expect(readRaisedCopies(arcDir, manifest, installed, readFile, statPath)).rejects.toMatchObject({
      name: "UserFacingError",
      code: "manifest.raised-copy-unreadable",
      why: expect.stringContaining("ENOTDIR: .arc/reference/nested"),
    });
  });
});
