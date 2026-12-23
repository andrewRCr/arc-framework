/** recorded hashes stay equal to what the package installs, whichever command writes the installed copies */
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Manifest } from "../../src/lib/types.js";
import { runMarkdownWriteCommand } from "../../src/scripts/markdown-write-command.js";
import { main } from "../../src/scripts/refresh-manifest-hashes.js";
import { execFileAsync } from "../helpers/integration.js";

const PACKAGE_ARC = "packages/arc-framework/arc";
const MANIFEST = ".arc/system/.internal/manifest.json";
const STALE = "0".repeat(64);
const CLAIMS = [
  { target: "guide.md", class: "Framework" }, { target: "start.template.md", class: "Framework" },
  { target: "method.md", class: "Configurable" }, { target: "rules.md", class: "Configurable" },
  { target: "notes.md", class: "Scaffolded" },
];
const sources: Record<string, string> = {
  "guide.md": "# Guide\n", "start.template.md": "# {{PROJECT_NAME}}\n", "method.md": "# Method\n",
  "rules.md": "# Rules\n", "notes.md": "# Notes\n",
};
const copies: Record<string, string> = {
  "guide.md": "# Guide\n", "start.md": "# Demo\n", "method.md": "# Method\n", "rules.md": "# Rules\n\nOurs.\n", "notes.md": "# Ours\n",
};
let root: string;
let stdout: string;

function sha256(content: string): string {
  return createHash("sha256").update(content).digest("hex");
}

async function write(path: string, content: string): Promise<void> {
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), content);
}

async function recorded(): Promise<Record<string, string | undefined>> {
  const { files } = JSON.parse(await readFile(join(root, MANIFEST), "utf8")) as Manifest;
  return Object.fromEntries(Object.entries(files).map(([path, entry]) => [path, entry.pristine_hash]));
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "arc-manifest-hashes-"));
  await write("packages/arc-framework/init-recipe.json", JSON.stringify({ prompts: [], claims: CLAIMS }));
  for (const [path, content] of Object.entries(sources)) await write(`${PACKAGE_ARC}/${path}`, content);
  for (const [path, content] of Object.entries(copies)) await write(`.arc/${path}`, content);
  await write(MANIFEST, `${JSON.stringify({ schema_version: 1, framework_version: "test", installed_at: "2026-07-20",
    install_config: { project_name: "Demo", pm_mode: "arc-in-git", tools: [] },
    files: Object.fromEntries(CLAIMS.map(({ target, class: classification }) => [target.replace(".template", ""), { classification, pristine_hash: STALE }])),
  }, null, 2)}\n`);
  await execFileAsync("git", ["init", "-q"], { cwd: root });
  await execFileAsync("git", ["-c", "core.autocrlf=false", "add", "--all"], { cwd: root });
  stdout = "";
  vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true, maxRetries: 3 });
});

describe("refreshing recorded hashes", () => {
  it("records what the package installs, and leaves an edited copy's hash alone", async () => {
    expect(await main(root)).toBe(0);

    expect(await recorded()).toEqual({ "guide.md": sha256("# Guide\n"), "start.md": sha256("# Demo\n"),
      "method.md": sha256("# Method\n"), "rules.md": STALE, "notes.md": STALE });
    for (const path of ["guide.md", "start.md", "method.md"]) expect(stdout).toContain(path);
    expect(stdout).not.toContain("rules.md");
  });

  it("changes nothing on a second run", async () => {
    await main(root);
    const refreshed = await readFile(join(root, MANIFEST), "utf8");

    expect(await main(root)).toBe(0);
    expect(await readFile(join(root, MANIFEST), "utf8")).toBe(refreshed);
  });

  it("reads the sources being edited, before they are staged", async () => {
    await write(`${PACKAGE_ARC}/guide.md`, "# Guide\n\nEdited.\n");
    await rm(join(root, PACKAGE_ARC, "method.md"));

    expect(await main(root)).toBe(0);
    expect(await recorded()).toMatchObject({ "guide.md": sha256("# Guide\n\nEdited.\n"), "method.md": STALE });
  });
});

describe("writing Framework copies", () => {
  it("records the rendered copy's hash, and only that one", async () => {
    await write(`${PACKAGE_ARC}/guide.md`, "# Guide\n\nEdited.\n");

    await runMarkdownWriteCommand("render-framework", root, [`${PACKAGE_ARC}/guide.md`]);

    expect(await readFile(join(root, ".arc/guide.md"), "utf8")).toBe("# Guide\n\nEdited.\n");
    expect(await recorded()).toEqual({ "guide.md": sha256("# Guide\n\nEdited.\n"), "start.md": STALE, "method.md": STALE,
      "rules.md": STALE, "notes.md": STALE });
  });

  it("repairs the hash of a copy that was already current", async () => {
    await runMarkdownWriteCommand("render-framework", root, [`${PACKAGE_ARC}/start.template.md`]);

    expect(await recorded()).toMatchObject({ "start.md": sha256("# Demo\n"), "guide.md": STALE });
  });

  it("records the hash when formatting a source rewrites its copy", async () => {
    await write(`${PACKAGE_ARC}/guide.md`, "| A |\n| - |\n| bb |\n");

    await runMarkdownWriteCommand("format-tables", root, [`${PACKAGE_ARC}/guide.md`]);

    const copy = await readFile(join(root, ".arc/guide.md"), "utf8");
    expect(copy).toBe("| A  |\n| -- |\n| bb |\n");
    expect(await recorded()).toMatchObject({ "guide.md": sha256(copy), "start.md": STALE });
  });

  it("leaves the manifest alone when no copy is written", async () => {
    await write("docs/a.md", "| A |\n| - |\n| bb |\n");
    const before = await readFile(join(root, MANIFEST), "utf8");

    await runMarkdownWriteCommand("format-tables", root, ["docs/a.md"]);

    expect(await readFile(join(root, MANIFEST), "utf8")).toBe(before);
  });
});
