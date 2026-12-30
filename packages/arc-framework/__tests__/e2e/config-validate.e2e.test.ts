/** Process-level E2E coverage for `arc config validate`. */

import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it } from "vitest";

import { CONFIG_COMPATIBILITY_CASES } from "../fixtures/config/cases.js";
import { timeLimit } from "../helpers/time-limit.js";
import { writeFakeProgram } from "../helpers/fake-program.js";

const testDir = fileURLToPath(new URL(".", import.meta.url));
const packageRoot = join(testDir, "..", "..");
const cliPath = join(packageRoot, "dist", "cli.js");
const packagedArcRoot = join(packageRoot, "arc");
const launcherPath = join(packagedArcRoot, "system", ".internal", "scripts", "validate-config.sh");
const verifyIntegrityPath = join(packagedArcRoot, "system", ".internal", "scripts", "verify-integrity.sh");
const roots: string[] = [];

function fixtureRoot(): string {
  const root = mkdtempSync(join(tmpdir(), "arc-config-validate-cli-"));
  roots.push(root);
  return root;
}

/** Make the root an installed project's repository: a Git repository with an identity, committing the ignore rule and
 * package policy an install writes for projected personal files. */
function installedRepository(root: string): void {
  const git = (...args: string[]) => {
    const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
    if (result.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${result.stderr}`);
  };
  git("init", "-q", "-b", "main");
  git("config", "user.email", "test@test.com");
  git("config", "user.name", "Test User");
  git("config", "arc.identity", "test-user");
  mkdirSync(join(root, ".arc", "user"), { recursive: true });
  writeFileSync(join(root, ".gitignore"), ".arc/user/*/\n");
  writeFileSync(join(root, ".arc", "user", ".npmignore"), "*\n");
  git("add", "-A");
  git("commit", "-q", "-m", "chore: install ARC");
}

function runConfigValidate(cwd: string, args: string[] = []) {
  return spawnSync(process.execPath, [cliPath, "config", "validate", ...args], {
    cwd,
    encoding: "utf8",
  });
}

async function builtCliEnvironment(root: string): Promise<NodeJS.ProcessEnv> {
  const binDir = join(root, "bin");
  mkdirSync(binDir, { recursive: true });
  const PATH = await writeFakeProgram(binDir, "arc", {
    runtime: "shell",
    basePath: process.env.PATH ?? "",
    body: 'exec "$ARC_TEST_NODE" "$ARC_TEST_CLI" "$@"\n',
  });
  return {
    ...process.env,
    PATH,
    ARC_TEST_NODE: process.execPath,
    ARC_TEST_CLI: cliPath,
  };
}

// E2E global setup builds the exact tree before these cases, so the staleness guard is silent;
// any stderr at all is therefore a real diagnostic worth failing on.
function expectCleanStderr(stderr: string): void {
  expect(stderr).toBe("");
}

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

describe("arc config validate", () => {
  it("defaults the active layout and refuses an unknown layout until it is corrected", () => {
    const root = fixtureRoot(), selected = join(root, "selected.yml");
    writeFileSync(selected, "");
    const absent = runConfigValidate(root, ["--file", "selected.yml"]);
    expect(absent.status).toBe(0);
    expect(absent.stdout).toContain("PASS  layout.active: [absent, default: nested]");
    expectCleanStderr(absent.stderr);
    writeFileSync(selected, "layout.active: unknown\n");
    const invalid = runConfigValidate(root, ["--file", "selected.yml"]);
    expect(invalid.status).toBe(2);
    expect(invalid.stdout).toContain("ERROR layout.active: 'unknown' is not valid (expected: nested flat)");
    expectCleanStderr(invalid.stderr);
    writeFileSync(selected, "layout.active: flat\n");
    const repaired = runConfigValidate(root, ["--file", "selected.yml"]);
    expect(repaired.status).toBe(0);
    expect(repaired.stdout).toContain("PASS  layout.active: flat");
    expectCleanStderr(repaired.stderr);
  });

  it("resolves the default config from a nested project directory", () => {
    const root = fixtureRoot();
    installedRepository(root);
    const configDir = join(root, ".arc", "system");
    const nested = join(root, "nested", "deeper");
    mkdirSync(configDir, { recursive: true });
    mkdirSync(nested, { recursive: true });
    writeFileSync(join(configDir, "arc-config.yml"), "branch.protection: full\n");

    const result = runConfigValidate(nested);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain("PASS  Config file exists: .arc/system/arc-config.yml");
    expect(result.stdout).toContain("PASS  branch.protection: full");
    expectCleanStderr(result.stderr);
  });

  it("resolves a relative explicit path outside an ARC root and preserves its token", () => {
    const root = fixtureRoot();
    writeFileSync(join(root, "selected.yml"), "unknown.setting: value\n");

    const result = runConfigValidate(root, ["--file", "selected.yml"]);

    expect(result.status).toBe(1);
    expect(result.stdout).toContain("PASS  Config file exists: selected.yml");
    expect(result.stdout).toContain("WARN  Unknown key: 'unknown.setting'");
    expect(result.stdout).not.toContain(join(root, "selected.yml"));
    expectCleanStderr(result.stderr);
  });

  it("warns about the retired task numbering setting", () => {
    const root = fixtureRoot();
    writeFileSync(join(root, "selected.yml"), "hooks.task_numbering: error\n");

    const result = runConfigValidate(root, ["--file", "selected.yml"]);

    expect(result.stdout).toContain("WARN  Unknown key: 'hooks.task_numbering' (possible typo?)");
    expect(result.status).toBe(1);
    expectCleanStderr(result.stderr);
  });

  it.each([
    ["user.notes_push", "on-sync"],
    ["session.init_pull.notes", "prompt"],
    ["session.init_load.notes", "prompt"],
  ])("loads a config with %s and warns that the key is unknown", (key, value) => {
    const root = fixtureRoot();
    writeFileSync(join(root, "selected.yml"), `branch.protection: full\n${key}: ${value}\n`);

    const result = runConfigValidate(root, ["--file", "selected.yml"]);

    expect(result.stdout).toContain("PASS  branch.protection: full");
    expect(result.stdout).toContain(`WARN  Unknown key: '${key}' (possible typo?)`);
    expect(result.status).toBe(1);
    expectCleanStderr(result.stderr);
  });

  it("preserves a whitespace-bearing explicit path token exactly", () => {
    const root = fixtureRoot();
    const selected = " selected.yml ";
    writeFileSync(join(root, selected), "branch.protection: full\n");

    const result = runConfigValidate(root, ["--file", selected]);

    expect(result.status).toBe(0);
    expect(result.stdout).toContain(`PASS  Config file exists: ${selected}`);
    expect(result.stdout).toContain("PASS  branch.protection: full");
    expectCleanStderr(result.stderr);
  });

  it("accepts an absolute explicit path and propagates validation errors", () => {
    const root = fixtureRoot();
    const selected = join(root, "absolute.yml");
    writeFileSync(selected, "branch.protection: impossible\n");

    const result = runConfigValidate(tmpdir(), ["--file", selected]);

    expect(result.status).toBe(2);
    expect(result.stdout).toContain(`PASS  Config file exists: ${selected}`);
    expect(result.stdout).toContain("ERROR branch.protection: 'impossible' is not valid");
    expectCleanStderr(result.stderr);
  });
});

describe("configuration compatibility corpus — process boundaries", () => {
  for (const fixture of CONFIG_COMPATIBILITY_CASES) {
    it(`${fixture.id}: direct command and launcher agree`, async () => {
      const root = fixtureRoot();
      if (fixture.config !== null) writeFileSync(join(root, "selected.yml"), fixture.config);

      const direct = runConfigValidate(root, ["--file", "selected.yml"]);
      const launcher = spawnSync("bash", [launcherPath], {
        cwd: root,
        encoding: "utf8",
        env: {
          ...await builtCliEnvironment(root),
          ARC_CONFIG_FILE: "selected.yml",
        },
      });

      expect(direct.status).toBe(fixture.expected.validator.exitCode);
      expect(launcher.status).toBe(fixture.expected.validator.exitCode);
      expect(launcher.stdout).toBe(direct.stdout);
      for (const line of fixture.expected.validator.lineIncludes) {
        expect(direct.stdout).toContain(line);
      }
      expectCleanStderr(direct.stderr);
      expectCleanStderr(launcher.stderr);
    }, timeLimit("derived19462ms"));
  }

  it("validates a corpus config selected through a custom ARC_DIR", async () => {
    const fixture = CONFIG_COMPATIBILITY_CASES.find(({ id }) =>
      id === "valid-values-survive-each-policy-boundary");
    expect(fixture?.config).toBeTypeOf("string");

    const root = fixtureRoot();
    const customArcRoot = join(root, "custom-arc");
    cpSync(packagedArcRoot, customArcRoot, { recursive: true });
    writeFileSync(join(customArcRoot, "system", "arc-config.yml"), fixture?.config ?? "");

    const result = spawnSync("bash", [verifyIntegrityPath], {
      cwd: root,
      encoding: "utf8",
      env: {
        ...await builtCliEnvironment(root),
        ARC_DIR: customArcRoot,
      },
    });

    expect(result.error).toBeUndefined();
    expect(result.stdout).toContain(`PASS  Config file exists: ${customArcRoot}/system/arc-config.yml`);
    expect(result.stdout).toContain("PASS  commit.format: any");
    expect(result.stdout).toContain("PASS  Config validation clean");
    expect(result.stderr).toBe("");
  }, timeLimit("derived19462ms"));
});
