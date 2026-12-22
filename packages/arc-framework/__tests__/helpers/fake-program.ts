import { chmod, writeFile } from "node:fs/promises";
import { delimiter, dirname, join, resolve } from "node:path";

import { execa } from "execa";
import { whichCommandSync } from "which-command";

interface FakeProgram {
  runtime: "shell" | "node";
  body: string;
  basePath: string;
}

/** write a fake program in an existing directory and return the PATH that finds it first */
export async function writeFakeProgram(directory: string, name: string, program: FakeProgram): Promise<string> {
  const { runtime, body, basePath } = program;
  const file = join(directory, name);
  const shebang = runtime === "node" ? "#!/usr/bin/env node" : "#!/bin/sh";
  await writeFile(file, `${shebang}\n${body}`);
  if (process.platform === "win32") {
    const runner = runtime === "node" ? process.execPath : await gitShell(basePath);
    // the shell's own directory holds Git's POSIX tools; last on PATH, it shadows nothing the caller put ahead of it
    const tools = runtime === "node" ? "" : `@set "PATH=%PATH%;${dirname(runner)}"\r\n`;
    await writeFile(`${file}.cmd`, `${tools}@"${runner}" "%~dp0${name}" %*\r\n`);
  } else {
    await chmod(file, 0o755);
  }
  return [directory, basePath].join(delimiter);
}

/** resolve a program to its absolute path before a fake shadows it on PATH */
export function resolveRealProgram(name: string, basePath: string): string {
  const executable = whichCommandSync(name, { path: basePath });
  if (executable === undefined) throw new Error(`Could not resolve ${name} on the base PATH`);
  return executable;
}

async function gitShell(basePath: string): Promise<string> {
  const { stdout } = await execa("git", ["--exec-path"], { env: { PATH: basePath } });
  // Git for Windows reports <root>/<system>/libexec/git-core
  return resolve(stdout, "../../../usr/bin/sh.exe");
}
