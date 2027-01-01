/** The package's published `arc` entry point starts the built CLI with Node's on-disk compile cache. */
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { isBuiltin } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { afterEach, beforeAll, describe, expect, it } from "vitest";

import { execFileWithTimeLimit } from "../helpers/exec-file-with-time-limit.js";
import { assertCliBuilt, CLI_BUNDLE_PATH, CLI_PATH } from "../helpers/cli-spawn.js";

const packageRoot = resolve(import.meta.dirname, "../..");
const dirs: string[] = [];

async function temporaryDirectory(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "arc-cli-entry-"));
  dirs.push(dir);
  return dir;
}

async function cachedFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((entry) => entry.isFile()).map((entry) => join(entry.parentPath, entry.name));
}

async function version(entry: string, env: NodeJS.ProcessEnv): Promise<string> {
  const { stdout } = await execFileWithTimeLimit(process.execPath, [entry, "--version"], { env, timeout: 30_000 });
  return stdout.trim();
}

/**
 * Point the system temporary directory, where Node puts its compile cache by default, at `temporary`. Setting
 * `NODE_COMPILE_CACHE` instead would turn the cache on by itself and hide whether the entry point turns it on.
 */
function environment(temporary: string, overrides: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = { ...process.env, ARC_DISABLE_UPDATE_CHECKS: "1", NO_COLOR: "1" };
  delete env.NODE_COMPILE_CACHE;
  delete env.NODE_DISABLE_COMPILE_CACHE;
  return { ...env, TMPDIR: temporary, TMP: temporary, TEMP: temporary, ...overrides };
}

beforeAll(() => {
  assertCliBuilt();
});

afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

describe("arc's published entry point", () => {
  it("runs the built CLI and caches its compiled code", async () => {
    const expected = await version(CLI_BUNDLE_PATH, environment(await temporaryDirectory()));
    const temporary = await temporaryDirectory();

    expect(await version(CLI_PATH, environment(temporary))).toBe(expected);
    expect(await cachedFiles(temporary)).not.toHaveLength(0);
  });

  it("runs the built CLI without caching when the compile cache is turned off", async () => {
    const expected = await version(CLI_BUNDLE_PATH, environment(await temporaryDirectory()));
    const temporary = await temporaryDirectory();

    expect(await version(CLI_PATH, environment(temporary, { NODE_DISABLE_COMPILE_CACHE: "1" }))).toBe(expected);
    expect(await cachedFiles(temporary)).toHaveLength(0);
  });

  it("loads only the packages every command needs before it runs", async () => {
    const metafile = JSON.parse(await readFile(join(packageRoot, "dist", "metafile-esm.json"), "utf8")) as {
      outputs: Record<string, { imports: { path: string; kind: string; external?: boolean }[] }>;
    };
    const bundle = Object.entries(metafile.outputs).find(([path]) => path.endsWith("/cli.js"))?.[1];
    const packages = bundle?.imports.filter(({ path, kind, external }) => external && kind === "import-statement" && !isBuiltin(path));

    // each of these adds to every command's start. load a package that only some commands use when they first use it
    expect([...new Set(packages?.map(({ path }) => path))].sort()).toEqual([
      "@clack/prompts", "commander", "execa", "js-yaml", "node-diff3", "semver", "string-width", "which-command", "zod",
    ]);
  });

  it("is the file the package's arc command names, and the package publishes it", async () => {
    const manifest = JSON.parse(await readFile(join(packageRoot, "package.json"), "utf8")) as {
      bin: Record<string, string>;
      files: string[];
    };
    const command = manifest.bin.arc;

    expect(command).toBeDefined();
    expect(resolve(packageRoot, command ?? "")).toBe(CLI_PATH);
    expect(manifest.files).toContain(command?.split("/")[0]);
  });
});
