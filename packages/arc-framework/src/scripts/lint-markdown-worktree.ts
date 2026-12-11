/** Public repository entry point for explicit-path worktree markdownlint. */

import { isMainModule } from "../lib/main-module.mjs";
import { spawn } from "node:child_process";
import { lstat, readFile, realpath } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import { formatUnexpectedError } from "../lib/errors.js";
import { createRawGitExec, gitExec } from "../lib/io-context.js";
import { resolveMarkdownRepositoryRoot, runExplicitMarkdownlint, runWorktreeMarkdownlint } from "../lib/markdown/index.js";

function executeLinter(root: string, args: readonly string[]): Promise<number> {
  const cli = fileURLToPath(new URL("./markdownlint-cli2-bin.mjs", import.meta.resolve("markdownlint-cli2")));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cli, ...args], { cwd: root, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => { resolve(code ?? 1); });
  });
}

/** Validate worktree configuration and run markdownlint over explicit selected paths. */
export async function main(cwd: string = process.cwd(), paths?: readonly string[]): Promise<number> {
  try {
    const explicit = paths === undefined ? undefined : parseArgs({ args: [...paths], allowPositionals: true,
      options: { "allow-ignored": { type: "boolean", default: false } } });
    const root = await resolveMarkdownRepositoryRoot({ cwd, exec: gitExec, realpath });
    const options = {
      root,
      exec: gitExec,
      readText: (path: string) => readFile(path, "utf8"),
      executeLinter,
    };
    const result = explicit === undefined
      ? await runWorktreeMarkdownlint(options)
      : await runExplicitMarkdownlint({ ...options, paths: explicit.positionals,
        allowIgnored: explicit.values["allow-ignored"], rawGit: createRawGitExec(root), lstat, realpath });
    return result.exitCode;
  } catch (error) {
    process.stderr.write(`${formatUnexpectedError(error)}\n`);
    return 1;
  }
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = await main();
