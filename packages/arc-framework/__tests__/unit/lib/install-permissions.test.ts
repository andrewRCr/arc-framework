/** Verify which installed paths take an executable mode. */

import { describe, expect, it } from "vitest";

import { isExecutableInstallPath } from "../../../src/lib/install-permissions.js";

describe("isExecutableInstallPath", () => {
  it.each(["commit-msg", "pre-commit", "pre-push"])("keeps the %s hook executable", (hook) => {
    expect(isExecutableInstallPath(`system/.internal/githooks/${hook}`)).toBe(true);
  });

  it("makes a new file under the hooks directory executable", () => {
    expect(isExecutableInstallPath("system/.internal/githooks/post-merge")).toBe(true);
  });

  it("leaves the hooks directory's README.md non-executable", () => {
    expect(isExecutableInstallPath("system/.internal/githooks/README.md")).toBe(false);
  });

  it.each([
    "system/.internal/scripts/verify-integrity.sh",
    "system/.internal/scripts/arc-lib.sh",
  ])("keeps the shell script %s executable outside the hooks directory", (script) => {
    expect(isExecutableInstallPath(script)).toBe(true);
  });

  it("leaves other files outside the hooks directory non-executable", () => {
    expect(isExecutableInstallPath("system/.internal/scripts/README.md")).toBe(false);
  });
});
