/** how the hooks' shell library reads settings from the config file */

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";

const execFileAsync = promisify(execFile);
const library = resolve(import.meta.dirname, "../../arc/system/.internal/scripts/arc-lib.sh");
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function configPath(content?: string): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "arc-hook-config-"));
  roots.push(root);
  const path = join(root, "arc-config.yml");
  if (content !== undefined) await writeFile(path, content);
  return path;
}

/** source the library as a hook does, then run a script that has the config path as `$2` and any other path as `$3` */
async function withLibrary(script: string, config: string, other = ""): Promise<string[]> {
  const { stdout } = await execFileAsync("bash", ["-c", `set -eu; . "$1"; ${script}`, "bash", library, config, other],
    { env: { ...process.env, ARC_CONFIG_FILE: config } });
  return stdout.replace(/\n$/, "").split("\n");
}

describe("arc_config_get", () => {
  it.each([
    ["a plain value", "some.key: value\n", "value"],
    ["a last line with no line ending", "some.key: value", "value"],
    ["Windows line endings", "other: 1\r\nsome.key: value\r\n", "value"],
    ["space around the value", "some.key: \t value  \n", "value"],
    ["no space after the colon", "some.key:value\n", "value"],
    ["a colon and a hash in the value", "some.key: bash run.sh: a # b\n", "bash run.sh: a # b"],
    ["backslashes and pipes", "some.key: \\.test\\.|/tests/\n", "\\.test\\.|/tests/"],
    ["double quotes", 'some.key: "a b"\n', "a b"],
    ["single quotes", "some.key: 'a b'\n", "a b"],
    ["single quotes inside double quotes", "some.key: \"'a'\"\n", "a"],
    ["double quotes inside single quotes", "some.key: '\"a\"'\n", '"a"'],
    ["a quote on one side only", 'some.key: "a\n', '"a'],
    ["a lone quote", 'some.key: "\n', '"'],
    ["quoted emptiness", 'some.key: ""\n', ""],
    ["an empty value", "some.key:\n", "fallback"],
    ["an empty value before a set one", "some.key:\nsome.key: later\n", "fallback"],
    ["the first of two values", "some.key: first\nsome.key: second\n", "first"],
    ["a commented value", "# some.key: value\n", "fallback"],
    ["an indented value", "  some.key: value\n", "fallback"],
    ["a longer key", "some.key_more: value\n", "fallback"],
    ["an empty file", "", "fallback"],
  ])("reads %s", async (_name, content, expected) => {
    expect(await withLibrary('arc_config_get "some.key" "fallback"', await configPath(content))).toEqual([expected]);
  });

  it("starts no program for a setting, which is slow on Windows", async () => {
    const config = await configPath("one.key: 1\nother.key: 'two'\n");
    expect(await withLibrary('PATH=; arc_config_get "one.key" "-"; arc_config_get "other.key" "-"; arc_config_get "no.key" "-"', config))
      .toEqual(["1", "two", "-"]);
  });

  it("keeps the settings it loaded with, so that reads in subshells never open the file again", async () => {
    const config = await configPath("one.key: 1\nother.key: 2\n");
    expect(await withLibrary('rm "$2"; one=$(arc_config_get "one.key" "-"); other=$(arc_config_get "other.key" "-"); echo "$one $other"', config))
      .toEqual(["1 2"]);
  });

  it("reads another file when a caller names one, and the first again afterwards", async () => {
    const first = await configPath("some.key: first\n"), other = await configPath("some.key: other\n");
    expect(await withLibrary('arc_config_get "some.key" "-"; ARC_CONFIG_FILE="$3" arc_config_get "some.key" "-"; arc_config_get "some.key" "-"',
      first, other)).toEqual(["first", "other", "first"]);
  });

  it("falls back without a file, and reads one that appears later", async () => {
    expect(await withLibrary('arc_config_get "some.key" "-"; echo "some.key: now" > "$2"; arc_config_get "some.key" "-"', await configPath()))
      .toEqual(["-", "now"]);
  });
});
