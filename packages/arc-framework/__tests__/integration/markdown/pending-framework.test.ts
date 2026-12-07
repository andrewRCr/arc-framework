import { lstat, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";

import { expect, it, onTestFinished } from "vitest";

import { gitExec } from "../../../src/lib/io-context.js";
import { runMarkdownWriteCommand } from "../../../src/scripts/markdown-write-command.js";
import { literalClaims, makeClaimsTable } from "../../helpers/claims-table.js";
import { createTempRepoCore, removeGitBackedDir } from "../../helpers/temp-repo.js";

async function write(root: string, path: string, content: string): Promise<void> {
  const native = join(root, ...path.split("/"));
  await mkdir(dirname(native), { recursive: true });
  await writeFile(native, content);
}

async function fixture(relative: string, content: string, claims = literalClaims([relative])) {
  const root = await createTempRepoCore({ prefix: "arc-pending-markdown-" });
  onTestFinished(() => removeGitBackedDir(root));
  const source = `packages/arc-framework/arc/${relative}`;
  const copy = `.arc/${relative}`;
  await write(root, source, content);
  await write(root, "packages/arc-framework/init-recipe.json", JSON.stringify(claims));
  await write(root, ".arc/system/.internal/manifest.json", JSON.stringify({
    schema_version: 1,
    framework_version: "test",
    installed_at: "2026-07-20",
    install_config: { project_name: "Demo", pm_mode: "arc-in-git", tools: [] },
    files: {},
  }));
  await gitExec("git", ["add", "--", source], { cwd: root });
  return { root, source, copy };
}

it.each([
  { relative: "reference/empty.md", content: "" },
  { relative: "system/.internal/skills/arc-demo/SKILL.md", content: "# Demo skill\n" },
])("renders a pending Framework copy at $relative", async ({ relative, content }) => {
  const { root, source, copy } = await fixture(relative, content);
  const output = join(root, ...copy.split("/"));
  await expect(lstat(dirname(output))).rejects.toMatchObject({ code: "ENOENT" });

  await expect(runMarkdownWriteCommand("render-framework", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "complete", files: [{ path: copy, write: "written" }] },
  });
  expect(await readFile(output, "utf8")).toBe(content);
});

it("refuses a pending copy below a symbolic link and renders after the link is removed", async (context) => {
  const { root, source, copy } = await fixture("reference/nested/demo.md", "# Demo\n");
  const link = join(root, ".arc", "reference");
  const target = join(root, "redirected");
  await mkdir(target);
  try {
    await symlink(target, link, "dir");
  } catch (error) {
    if (process.platform === "win32" && error instanceof Error && "code" in error
      && ["EPERM", "EACCES", "ENOSYS"].includes(String(error.code))) {
      context.skip("Directory links are unavailable on this platform");
      return;
    }
    throw error;
  }

  await expect(runMarkdownWriteCommand("render-framework", root, [source])).rejects.toMatchObject({
    code: "markdown.symlink",
    message: `Mutating Markdown path contains a symbolic link: ${copy}`,
    whatToDo: `Replace symbolic links at or above \`${copy}\` with real directories or files and retry.`,
  });
  await expect(lstat(join(target, "nested"))).rejects.toMatchObject({ code: "ENOENT" });

  await rm(link);
  await expect(runMarkdownWriteCommand("render-framework", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "complete" },
  });
  expect(await readFile(join(root, ...copy.split("/")), "utf8")).toBe("# Demo\n");
});

it("refuses a pending copy below a file standing in for its folder and renders once it is moved aside", async () => {
  const { root, source, copy } = await fixture("reference/nested/demo.md", "# Demo\n");
  const blocker = ".arc/reference/nested";
  await write(root, blocker, "not a folder\n");

  await expect(runMarkdownWriteCommand("render-framework", root, [source])).rejects.toMatchObject({
    code: "markdown.not-directory",
    message: `A file stands where a folder of ${copy} belongs: ${blocker}`,
    whatToDo: `Move \`${blocker}\` aside and retry.`,
  });
  expect(await readFile(join(root, ...blocker.split("/")), "utf8")).toBe("not a folder\n");

  await rm(join(root, ...blocker.split("/")));
  await expect(runMarkdownWriteCommand("render-framework", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "complete" },
  });
  expect(await readFile(join(root, ...copy.split("/")), "utf8")).toBe("# Demo\n");
});

it("refuses a Git-ignored pending copy and renders after the ignore rule is removed", async () => {
  const { root, source, copy } = await fixture("reference/demo.md", "# Demo\n");
  await write(root, ".gitignore", `/${copy}\n`);

  await expect(runMarkdownWriteCommand("render-framework", root, [source])).rejects.toMatchObject({
    code: "markdown.ignored",
    message: `Markdown path is ignored or excluded: ${copy}`,
    whatToDo: `Update the Git ignore rules to include \`${copy}\` and retry.`,
  });
  const output = join(root, ...copy.split("/"));
  await expect(lstat(output)).rejects.toMatchObject({ code: "ENOENT" });

  await write(root, ".gitignore", "");
  await expect(runMarkdownWriteCommand("render-framework", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "complete" },
  });
  expect(await readFile(output, "utf8")).toBe("# Demo\n");
});

it("refuses table formatting until the Framework copy has been rendered", async () => {
  const original = "| A |\n| - |\n| Wide |\n";
  const formatted = "| A    |\n| ---- |\n| Wide |\n";
  const { root, source, copy } = await fixture("reference/new guide.md", original);

  await expect(runMarkdownWriteCommand("format-tables", root, [source])).rejects.toMatchObject({
    code: "markdown.output-missing",
    message: `Mapped Framework output is missing: ${copy}`,
    whatToDo: `Run \`npm run render:framework -- '${source}'\`.`,
  });
  const sourcePath = join(root, ...source.split("/"));
  const output = join(root, ...copy.split("/"));
  expect(await readFile(sourcePath, "utf8")).toBe(original);
  await expect(lstat(output)).rejects.toMatchObject({ code: "ENOENT" });

  await expect(runMarkdownWriteCommand("render-framework", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "complete" },
  });
  await expect(runMarkdownWriteCommand("format-tables", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "complete" },
  });
  expect(await readFile(sourcePath, "utf8")).toBe(formatted);
  expect(await readFile(output, "utf8")).toBe(formatted);
});

it.each([
  { relative: "reference/settings.md", classification: "Configurable" as const },
  { relative: "reference/settings.txt", classification: "Framework" as const },
])("requires a hand-placed copy for $classification $relative", async ({ relative, classification }) => {
  const frameworkMarkdown = "reference/demo.md";
  const { root, source, copy } = await fixture(frameworkMarkdown, "# Demo\n", makeClaimsTable([
    { target: frameworkMarkdown, class: "Framework" },
    { target: relative, class: classification },
  ]));
  await write(root, copy, "# Demo\n");
  const packageSettings = `packages/arc-framework/arc/${relative}`;
  const projectSettings = `.arc/${relative}`;
  await write(root, packageSettings, "# Settings\n");
  const formatPath = classification === "Configurable" ? packageSettings : source;
  const refusal = {
    code: "markdown.output-missing",
    message: `Mapped ${classification} output is missing: ${projectSettings}`,
    whatToDo: `Place the copy by hand at \`${projectSettings}\` and retry.`,
  };

  await expect(runMarkdownWriteCommand("render-framework", root, [source])).rejects.toMatchObject(refusal);
  await expect(runMarkdownWriteCommand("format-tables", root, [formatPath])).rejects.toMatchObject(refusal);
  await expect(lstat(join(root, ...projectSettings.split("/")))).rejects.toMatchObject({ code: "ENOENT" });

  await write(root, projectSettings, "# Settings\n");
  await expect(runMarkdownWriteCommand("render-framework", root, [source])).resolves.toMatchObject({
    result: { writeStatus: "none" },
  });
  await expect(runMarkdownWriteCommand("format-tables", root, [formatPath])).resolves.toMatchObject({
    result: { writeStatus: "none" },
  });
});
