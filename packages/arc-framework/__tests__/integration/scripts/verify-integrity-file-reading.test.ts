/** how the installation check reads the files it covers, and how many programs it starts to do so */

import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runScript } from "../../helpers/run-script.js";

const script = resolve(import.meta.dirname, "../../../arc/system/.internal/scripts/verify-integrity.sh");
const roots: string[] = [];

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

/** write the files, named from `.arc/`, into a new directory */
async function install(files: Record<string, string>): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "arc-verify-reading-"));
  roots.push(root);
  for (const [path, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, ".arc", path)), { recursive: true });
    await writeFile(join(root, ".arc", path), content);
  }
  return root;
}

const fields = "name: a\ndescription: b\noverride-active: false\n";

describe("verify-integrity.sh file reading", () => {
  it("reports each file by its own content", async () => {
    const root = await install({
      "system/methods/no-line-ending.md": `---\n${fields}---`,
      "system/methods/spaced-fence.md": `---\n${fields}--- \n`,
      "system/methods/two-missing.md": "---\n name: a\ndescription: b\n---\nname: a\n",
      "active/current/meta-plain.md": "# Metadata: a\n\n---\n",
      "backlog/planned/a unit/meta-a unit.md": "# Metadata: a\n \t--- \n",
      "backlog/provisional/b/meta-rule-first.md": "---\n# Metadata: b\n",
      "completed/meta-untitled.md": "## Metadata: c\n---\n",
      "system/rules/DEV-RULES.ARC.md": ["[here]: DEV-RULES.ARC.md#part", "[gone]: gone.md#part", "[spaced]:  spaced.md \t", "[a][b]: two.md",
        "[site]: https://example.test", "[anchor]: #part", "[last]: last.md"].join("\n"),
      "reference/strategies/STRATEGY-INDEX.md": "- `arc/strategy-one.md`\n- `arc/strategy-gone.md`\n",
      "reference/strategies/arc/strategy-one.md": "",
      "reference/strategies/arc/strategy-two.md": "",
    });
    const { stdout } = await runScript(script, [], { cwd: root });
    const section = (name: string): string[] => (stdout.split(`--- ${name} ---\n`)[1]?.split("\n\n")[0] ?? "").split("\n");

    expect(section("Methods")).toEqual([
      "PASS  no-line-ending.md: frontmatter present",
      "ERROR spaced-fence.md: frontmatter block not closed",
      "ERROR two-missing.md: missing frontmatter key(s): name override-active",
    ]);
    expect(section("Meta Files")).toEqual([
      "PASS  active/current/meta-plain.md: meta field block anchor present",
      "PASS  backlog/planned/a unit/meta-a unit.md: meta field block anchor present",
      "ERROR backlog/provisional/b/meta-rule-first.md: missing closing `---` metadata delimiter after managed fields",
      "ERROR completed/meta-untitled.md: missing metadata H1 heading (`# Metadata: <name>`)",
    ]);
    expect(section("Reference Integrity")).toEqual([
      "ERROR Broken link [gone] in DEV-RULES.ARC.md: gone.md",
      "ERROR Broken link [spaced] in DEV-RULES.ARC.md:  spaced.md",
      "ERROR Broken link [a][b] in DEV-RULES.ARC.md: two.md",
      "ERROR Broken link [last] in DEV-RULES.ARC.md: last.md",
    ]);
    expect(section("Strategy Index")).toEqual([
      "ERROR Strategy indexed but file missing: arc/strategy-gone.md",
      "WARN  Strategy file exists but not indexed: arc/strategy-two.md",
      "PASS  Strategy index consistency checked",
    ]);
  });

  it("finishes when the config check prints nothing of its own and the methods directory is missing", async () => {
    const root = await install({ "system/.internal/scripts/validate-config.sh": "echo 'Summary: 0 errors'\n" });
    const { stdout, exitCode } = await runScript(script, [], { cwd: root });
    expect(stdout).toContain("--- Config Validation ---\nPASS  Config validation clean\n");
    expect(stdout).toContain("ERROR Methods directory missing: .arc/system/methods\n");
    expect(stdout).toMatch(/Integrity check: \d+ errors/);
    expect(exitCode).toBe(2);
  });

  it("reports an error, not an empty result, when the meta file scan stops partway", async () => {
    const root = await install({ "active/meta-a.md": "# Metadata: a\n---\n", "active/meta-b.md": "# Metadata: b\n", "wrappers.sh":
      'awk() { command awk "$@" | head -n 1; return 1; }\n' });
    const { stdout, exitCode } = await runScript(script, [], { cwd: root, env: { BASH_ENV: join(root, ".arc", "wrappers.sh") } });
    expect(stdout).toContain("--- Meta Files ---\nPASS  active/meta-a.md: meta field block anchor present\n"
      + "ERROR Meta files not fully checked: the scan stopped early\n\n--- Manifest ---\n");
    expect(exitCode).toBe(2);
  });

  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)("names a file it cannot read and carries on", async () => {
    const root = await install({ "system/rules/DEV-RULES.ARC.md": "", "system/methods/a.md": "", "system/methods/b.md": `---\n${fields}---\n` });
    for (const path of ["system/rules/DEV-RULES.ARC.md", "system/methods/a.md"]) await chmod(join(root, ".arc", path), 0o000);
    const { stdout, exitCode } = await runScript(script, [], { cwd: root });
    expect(stdout).toContain("--- Reference Integrity ---\nERROR Cannot read .arc/system/rules/DEV-RULES.ARC.md\n\n--- Methods ---\n"
      + "ERROR a.md: cannot be read\nPASS  b.md: frontmatter present\n\n--- Meta Files ---\n");
    expect(stdout).toMatch(/Integrity check: \d+ errors/);
    expect(exitCode).toBe(2);
  });

  it("starts no more programs for many files than for one, since each start is slow on Windows", async () => {
    const programs = ["awk", "basename", "cat", "cut", "dirname", "find", "grep", "head", "sed", "sort", "tail", "tr", "wc"];
    /** run the check over this many files of each kind and list the programs it started */
    async function programsFor(count: number): Promise<string[]> {
      const files: Record<string, string> = {};
      const names = Array.from({ length: count }, (_, index) => `n${index}`);
      for (const name of names) {
        files[`system/methods/${name}.md`] = `---\n${fields}---\n`;
        files[`completed/${name}/meta-${name}.md`] = "# Metadata: a\n---\n";
        files[`reference/strategies/arc/strategy-${name}.md`] = "";
      }
      files["reference/strategies/STRATEGY-INDEX.md"] = names.map((name) => `[${name}]: arc/strategy-${name}.md\n`).join("");
      const root = await install(files), log = join(root, "programs.log"), wrappers = join(root, "wrappers.sh");
      // bash reads this file first, so each function stands in for the program it names
      await writeFile(wrappers, programs.map((name) => `${name}() { echo ${name} >> programs.log; command ${name} "$@"; }\n`).join(""));
      const { stdout } = await runScript(script, [], { cwd: root, env: { BASH_ENV: wrappers } });
      expect(stdout.match(/^PASS {2}(n\d+\.md|completed\/)/gm)).toHaveLength(count * 2);
      return (await readFile(log, "utf8")).trim().split("\n").sort();
    }
    expect(await programsFor(12)).toEqual(await programsFor(1));
  });
});
