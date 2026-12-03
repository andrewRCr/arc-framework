/** Verify complete package file listings and filesystem failure handling. */

import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { UserFacingError } from "../../../src/lib/errors.js";
import { listPackageFiles, type PackageListingFs } from "../../../src/lib/template/package-listing.js";

const packageRoot = resolve("package-fixture");
const nestedDirectory = join(packageRoot, "nested");
const filePath = join(packageRoot, "entry.txt");

function filesystemWithFault(
  operation: keyof PackageListingFs,
  faultPath: string,
  error: NodeJS.ErrnoException,
): PackageListingFs {
  return {
    async readdir(path) {
      if (operation === "readdir" && path === faultPath) throw error;
      return path === packageRoot ? ["keep.txt", "nested", "entry.txt"] : ["child.md"];
    },
    async stat(path) {
      if (operation === "stat" && path === faultPath) throw error;
      return {
        isDirectory: () => path === nestedDirectory,
        isFile: () => path !== nestedDirectory,
      };
    },
  };
}

describe("listPackageFiles", () => {
  it("returns sorted relative file paths including dot-files and internal files", async () => {
    const root = await mkdtemp(join(tmpdir(), "arc-package-listing-"));
    try {
      await mkdir(join(root, "system", ".internal"), { recursive: true });
      await writeFile(join(root, "system", ".internal", "guide.md"), "");
      await writeFile(join(root, "system", "README.md"), "");
      await writeFile(join(root, "system.md"), "");
      await writeFile(join(root, ".hidden"), "");
      await writeFile(join(root, "Z.txt"), "");

      await expect(listPackageFiles(root), "only files should appear, in default string order").resolves.toEqual([
        ".hidden",
        "Z.txt",
        "system.md",
        "system/.internal/guide.md",
        "system/README.md",
      ]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it.each([
    { location: "a nested directory", operation: "readdir", faultPath: nestedDirectory, code: "EACCES" },
    { location: "a file entry", operation: "stat", faultPath: filePath, code: "EACCES" },
    { location: "the root directory", operation: "readdir", faultPath: packageRoot, code: "ENOENT" },
  ] as const)("fails the entire listing when $operation fails at $location", async ({ operation, faultPath, code }) => {
    const message = "injected filesystem failure";
    const error = Object.assign(new Error(message), { code });
    const listing = listPackageFiles(packageRoot, filesystemWithFault(operation, faultPath, error));

    await expect(listing, "a failed listing should report a user-facing error").rejects.toBeInstanceOf(UserFacingError);
    await expect(listing).rejects.toMatchObject({
      code: "package.listing-failed",
      whatHappened: expect.stringContaining(faultPath),
      why: expect.stringMatching(new RegExp(`${code}.*${message}`)),
      whatToDo: expect.stringMatching(/retry/i),
    });
  });

  it.each([
    { operation: "stat", faultPath: filePath, expected: ["keep.txt", "nested/child.md"] },
    { operation: "readdir", faultPath: nestedDirectory, expected: ["entry.txt", "keep.txt"] },
  ] as const)("skips a vanished descendant when $operation reports ENOENT", async ({ operation, faultPath, expected }) => {
    const error = Object.assign(new Error("entry disappeared"), { code: "ENOENT" });
    const fs = filesystemWithFault(operation, faultPath, error);

    await expect(listPackageFiles(packageRoot, fs), "the other files should still appear").resolves.toEqual(expected);
  });
});
