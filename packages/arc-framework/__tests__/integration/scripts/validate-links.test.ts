/**
 * Regression coverage for the staged markdown link validator.
 */

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile, mkdir, readFile, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, dirname, relative } from "node:path";
import { promisify } from "node:util";
import { fileURLToPath } from "node:url";
import { describe, it, expect, afterEach } from "vitest";

const execFileAsync = promisify(execFile);
const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const repoRoot = join(__dirname, "..", "..", "..", "..", "..");
const validateLinksScript = join(
  repoRoot,
  "packages/arc-framework/arc/system/.internal/scripts/validate-links.sh",
);

describe("validate-links.sh", () => {
  let tmpDir: string | undefined;

  afterEach(async () => {
    if (tmpDir !== undefined) {
      await rm(tmpDir, { recursive: true, force: true });
      tmpDir = undefined;
    }
  });

  it("matches reference definitions case-insensitively", async () => {
    tmpDir = await mkdtemp(join(tmpdir(), "arc-validate-links-"));
    const targetPath = join(tmpDir, "target.md");
    const sourcePath = join(tmpDir, "source.md");

    await writeFile(targetPath, "# Target\n", "utf-8");
    await writeFile(sourcePath, "[Example][Foo]\n\n[foo]: ./target.md\n", "utf-8");

    await expect(execFileAsync("bash", [validateLinksScript, sourcePath])).resolves.toMatchObject({
      stderr: "",
    });
  });

  it.each([validateLinksScript, join(repoRoot, ".arc/system/.internal/scripts/validate-links.sh")])(
    "requires indexed source content and recovers after staging: %s", async script => {
      tmpDir = await mkdtemp(join(tmpdir(), "arc-validate-staged-source-"));
      await execFileAsync("git", ["init", "-q"], { cwd: tmpDir });
      await writeFile(join(tmpDir, "source.md"), "A valid source.\n");
      await expect(execFileAsync("bash", [script, "--staged", "source.md"], { cwd: tmpDir })).rejects.toMatchObject({
        code: 1, stderr: expect.stringContaining("could not read staged Markdown; restage the file and retry"),
      });
      await execFileAsync("git", ["add", "source.md"], { cwd: tmpDir });
      await expect(execFileAsync("bash", [script, "--staged", "source.md"], { cwd: tmpDir }))
        .resolves.toMatchObject({ stderr: "" });
    },
  );

  it("ships the same executable target rules as the installed validator", async () => {
    const installed = join(repoRoot, ".arc/system/.internal/scripts/validate-links.sh");
    expect(await readFile(validateLinksScript, "utf8")).toBe(await readFile(installed, "utf8"));
    if (process.platform === "win32") {
      const paths = [validateLinksScript, installed].map(path => relative(repoRoot, path).replaceAll("\\", "/"));
      const { stdout } = await execFileAsync("git", ["ls-files", "--format=%(objectmode)", "--", ...paths], { cwd: repoRoot });
      expect(stdout.trim().split(/\r?\n/u)).toEqual(["100755", "100755"]);
    } else {
      expect((await stat(validateLinksScript)).mode & 0o111).not.toBe(0);
      expect((await stat(installed)).mode & 0o111).not.toBe(0);
    }
    tmpDir = await mkdtemp(join(tmpdir(), "arc-validate-targets-"));
    await execFileAsync("git", ["init", "-q"], { cwd: tmpDir });
    await mkdir(join(tmpDir, ".arc/active"), { recursive: true });
    await mkdir(join(tmpDir, ".arc/user/alice"), { recursive: true });
    await writeFile(join(tmpDir, ".gitignore"), ".arc/user/*\n");
    await writeFile(join(tmpDir, ".arc/active/meta-example.md"), "# Target\n");
    await writeFile(join(tmpDir, ".arc/user/alice/private.md"), "# Private\n");
    const source = join(tmpDir, "README.md");
    await writeFile(source, "[movable](/.arc/active/meta-example.md)\n[ignored](.arc/user/alice/private.md)\n");
    await expect(execFileAsync("bash", [validateLinksScript, source], { cwd: tmpDir })).rejects.toMatchObject({
      code: 1, stderr: expect.stringContaining("link to movable artifact"),
    });
    await writeFile(join(tmpDir, "guide.md"), "# Guide\n");
    await writeFile(source, "[guide](/guide.md)\n");
    await expect(execFileAsync("bash", [validateLinksScript, source], { cwd: tmpDir })).resolves.toMatchObject({ stderr: "" });
  });
});
