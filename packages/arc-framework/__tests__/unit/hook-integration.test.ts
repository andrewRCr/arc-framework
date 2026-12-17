/**
 * Unit tests for hook manager integration.
 *
 * Tests the integrateHooks function which adds ARC hook calls into
 * each supported hook manager's configuration.
 */

import { describe, it, expect } from "vitest";
import { fixturePath } from "../helpers/fixture-path.js";
import yaml from "js-yaml";
import { integrateHooks } from "../../src/lib/hook-integration.js";
import type { HookManagerResult } from "../../src/lib/hook-manager.js";

/** Collects all writes for assertion. */
function makeIO(contents: Record<string, string> = {}) {
  const files = Object.fromEntries(Object.entries(contents).map(([path, content]) => [fixturePath(path), content]));
  const written: Record<string, string> = {};
  return {
    written,
    readFile: async (path: string): Promise<string> => {
      const content = files[fixturePath(path)];
      if (content !== undefined) return content;
      throw new Error(`ENOENT: no such file or directory, open '${path}'`);
    },
    writeFile: async (path: string, content: string) => {
      written[fixturePath(path)] = content;
    },
  };
}

// -- Husky integration --

describe("integrateHooks — husky", () => {
  const detection: HookManagerResult = {
    manager: "husky",
    configPath: "/repo/.husky",
  };

  it("appends ARC hook calls to existing husky hook files", async () => {
    const io = makeIO({
      "/repo/.husky/pre-commit": "#!/usr/bin/env sh\nnpm run lint\n",
      "/repo/.husky/commit-msg": "#!/usr/bin/env sh\nnpx commitlint --edit $1\n",
      "/repo/.husky/pre-push": "#!/usr/bin/env sh\nnpm test\n",
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written["/repo/.husky/pre-commit"]).toContain(".arc/system/.internal/githooks/pre-commit");
    expect(io.written["/repo/.husky/commit-msg"]).toContain('.arc/system/.internal/githooks/commit-msg "$1"');
    // Pre-push forwards the remote args so the canonical hook can name the remote.
    expect(io.written["/repo/.husky/pre-push"]).toContain('.arc/system/.internal/githooks/pre-push "$@"');
    // Preserves existing content
    expect(io.written["/repo/.husky/pre-commit"]).toContain("npm run lint");
    expect(io.written["/repo/.husky/commit-msg"]).toContain("npx commitlint --edit $1");
    expect(io.written["/repo/.husky/pre-push"]).toContain("npm test");
  });

  it("creates hook files with shebang when they don't exist", async () => {
    const io = makeIO({});

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written["/repo/.husky/pre-commit"]).toMatch(/^#!/);
    expect(io.written["/repo/.husky/pre-commit"]).toContain(".arc/system/.internal/githooks/pre-commit");
    expect(io.written["/repo/.husky/commit-msg"]).toMatch(/^#!/);
    expect(io.written["/repo/.husky/commit-msg"]).toContain('.arc/system/.internal/githooks/commit-msg "$1"');
    expect(io.written["/repo/.husky/pre-push"]).toMatch(/^#!/);
    expect(io.written["/repo/.husky/pre-push"]).toContain('.arc/system/.internal/githooks/pre-push "$@"');
  });

  it("is idempotent — does not duplicate entries on second run", async () => {
    const existing = "#!/usr/bin/env sh\n.arc/system/.internal/githooks/pre-commit\n";
    const existingMsg = '#!/usr/bin/env sh\n.arc/system/.internal/githooks/commit-msg "$1"\n';
    const existingPush = '#!/usr/bin/env sh\n.arc/system/.internal/githooks/pre-push "$@"\n';
    const io = makeIO({
      "/repo/.husky/pre-commit": existing,
      "/repo/.husky/commit-msg": existingMsg,
      "/repo/.husky/pre-push": existingPush,
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    // Should not write at all — nothing changed
    expect(io.written).toEqual({});
  });

  it.each([
    { event: "pre-commit", commentLine: ".arc/system/.internal/githooks/pre-commit", installedLine: ".arc/system/.internal/githooks/pre-commit" },
    { event: "commit-msg", commentLine: ".arc/system/.internal/githooks/commit-msg", installedLine: '.arc/system/.internal/githooks/commit-msg "$1"' },
    { event: "pre-push", commentLine: '.arc/system/.internal/githooks/pre-push "$@"', installedLine: '.arc/system/.internal/githooks/pre-push "$@"' },
  ].flatMap(row => ["", "  "].map(indent => ({ ...row, indent, label: indent === "" ? "plain" : "indented" }))))(
    "installs $event when its command appears only in a $label comment, then stays idempotent",
    async ({ event, commentLine, installedLine, indent }) => {
      const hookPath = `/repo/.husky/${event}`;
      const existing = `#!/usr/bin/env sh\n${indent}# ${commentLine}\n`;
      const io = makeIO({ [hookPath]: existing });

      await integrateHooks(detection, io.readFile, io.writeFile);

      expect(io.written[hookPath]).toBe(`${existing}${installedLine}\n`);
      const repeat = makeIO(io.written);
      await integrateHooks(detection, repeat.readFile, repeat.writeFile);
      expect(repeat.written).toEqual({});
    },
  );

  it("leaves an existing commit-msg invocation unchanged without upgrading its arguments", async () => {
    const io = makeIO({
      "/repo/.husky/commit-msg": [
        "#!/usr/bin/env sh",
        ".arc/system/.internal/githooks/commit-msg $1",
        "if custom; then .arc/system/.internal/githooks/commit-msg $1; fi",
        "",
      ].join("\n"),
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written["/repo/.husky/commit-msg"]).toBeUndefined();
  });

  it("preserves a customized commit-msg invocation", async () => {
    const existing = [
      "#!/usr/bin/env sh",
      "ARC_MODE=custom .arc/system/.internal/githooks/commit-msg $1",
      "",
    ].join("\n");
    const io = makeIO({ "/repo/.husky/commit-msg": existing });

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written["/repo/.husky/commit-msg"]).toBeUndefined();
  });

  it("preserves one message argument when repository and message paths contain spaces", async () => {
    const spacedDetection: HookManagerResult = {
      manager: "husky",
      configPath: "/repo with spaces/.husky",
    };
    const io = makeIO({
      "/repo with spaces/.husky/commit-msg": "#!/usr/bin/env sh\necho existing\n",
    });

    await integrateHooks(spacedDetection, io.readFile, io.writeFile);

    const output = io.written["/repo with spaces/.husky/commit-msg"];
    expect(output).toContain("echo existing");
    expect(output).toContain('.arc/system/.internal/githooks/commit-msg "$1"');
  });
});

// -- Lefthook integration --

describe("integrateHooks — lefthook", () => {
  const detection: HookManagerResult = {
    manager: "lefthook",
    configPath: "/repo/lefthook.yml",
  };

  it("adds ARC commands to existing lefthook config", async () => {
    const io = makeIO({
      "/repo/lefthook.yml": [
        "pre-commit:",
        "  commands:",
        "    lint:",
        "      run: npm run lint",
        "",
      ].join("\n"),
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    const output = io.written["/repo/lefthook.yml"];
    expect(output).toBeDefined();
    expect(output).toContain("arc-pre-commit");
    expect(output).toContain(".arc/system/.internal/githooks/pre-commit");
    expect(output).toContain("arc-commit-msg");
    expect(output).toContain('.arc/system/.internal/githooks/commit-msg "{1}"');
    expect(output).toContain("arc-pre-push");
    expect(output).toContain(".arc/system/.internal/githooks/pre-push {1} {2}");
    const generated = yaml.load(output ?? "") as {
      "pre-push": { commands: Record<string, unknown> };
    };
    expect(generated["pre-push"].commands["arc-pre-push"]).toMatchObject({ use_stdin: true });
    // Preserves existing commands
    expect(output).toContain("npm run lint");
  });

  it("creates hook sections when lefthook.yml has no pre-commit or commit-msg", async () => {
    const io = makeIO({
      "/repo/lefthook.yml": "# empty config\n",
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    const output = io.written["/repo/lefthook.yml"];
    expect(output).toBeDefined();
    expect(output).toContain("arc-pre-commit");
    expect(output).toContain("arc-commit-msg");
    expect(output).toContain("arc-pre-push");
  });

  it("is idempotent — does not duplicate entries on second run", async () => {
    const existing = [
      "pre-commit:",
      "  commands:",
      "    arc-pre-commit:",
      "      run: .arc/system/.internal/githooks/pre-commit",
      "commit-msg:",
      "  commands:",
      "    arc-commit-msg:",
      '      run: .arc/system/.internal/githooks/commit-msg "{1}"',
      "pre-push:",
      "  commands:",
      "    arc-pre-push:",
      "      run: .arc/system/.internal/githooks/pre-push {1} {2}",
      "",
    ].join("\n");
    const io = makeIO({ "/repo/lefthook.yml": existing });

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written).toEqual({});
  });

  it("preserves an existing lefthook command without upgrading its arguments", async () => {
    const io = makeIO({
      "/repo/lefthook.yml": [
        "commit-msg:",
        "  commands:",
        "    arc-commit-msg:",
        "      run: .arc/system/.internal/githooks/commit-msg {1}",
        "      glob: '*.md'",
        "",
      ].join("\n"),
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    const output = io.written["/repo/lefthook.yml"];
    expect(output).toContain("run: .arc/system/.internal/githooks/commit-msg {1}");
    expect(output).toContain("glob: '*.md'");
  });

  it("preserves a customized commit-msg command", async () => {
    const existing = [
      "commit-msg:",
      "  commands:",
      "    arc-commit-msg:",
      "      run: ARC_MODE=custom .arc/system/.internal/githooks/commit-msg {1}",
      "",
    ].join("\n");
    const io = makeIO({ "/repo/lefthook.yml": existing });

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written["/repo/lefthook.yml"]).toContain(
      "run: ARC_MODE=custom .arc/system/.internal/githooks/commit-msg {1}",
    );
  });

  it("quotes the message placeholder when the config path contains spaces", async () => {
    const spacedDetection: HookManagerResult = {
      manager: "lefthook",
      configPath: "/repo with spaces/lefthook.yml",
    };
    const io = makeIO({
      "/repo with spaces/lefthook.yml": "pre-commit:\n  commands:\n    keep:\n      run: npm test\n",
    });

    await integrateHooks(spacedDetection, io.readFile, io.writeFile);

    const output = io.written["/repo with spaces/lefthook.yml"];
    expect(output).toContain("run: npm test");
    expect(output).toContain('.arc/system/.internal/githooks/commit-msg "{1}"');
  });
});

// -- Pre-commit integration --

describe("integrateHooks — pre-commit", () => {
  const detection: HookManagerResult = {
    manager: "pre-commit",
    configPath: "/repo/.pre-commit-config.yaml",
  };

  it("adds ARC local hooks to existing pre-commit config", async () => {
    const io = makeIO({
      "/repo/.pre-commit-config.yaml": [
        "repos:",
        "  - repo: https://github.com/pre-commit/pre-commit-hooks",
        "    rev: v4.5.0",
        "    hooks:",
        "      - id: trailing-whitespace",
        "",
      ].join("\n"),
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    const output = io.written["/repo/.pre-commit-config.yaml"];
    expect(output).toBeDefined();
    expect(output).toContain("arc-pre-commit");
    expect(output).toContain(".arc/system/.internal/githooks/pre-commit");
    expect(output).toContain("arc-commit-msg");
    expect(output).toContain(".arc/system/.internal/githooks/commit-msg");
    expect(output).toContain("arc-pre-push");
    expect(output).toContain(".arc/system/.internal/githooks/pre-push");
    // Pre-push runs at the pre-push stage, not commit.
    expect(output).toContain("pre-push");
    expect(output).toContain("unsupported_script");
    // Preserves existing repos
    expect(output).toContain("trailing-whitespace");
  });

  it("generates one commit invocation including deletion-only commits", async () => {
    const io = makeIO({ "/repo/.pre-commit-config.yaml": "repos: []\n" });
    await integrateHooks(detection, io.readFile, io.writeFile);
    const generated = yaml.load(io.written["/repo/.pre-commit-config.yaml"] ?? "") as {
      default_install_hook_types: string[]; repos: { hooks: Record<string, unknown>[] }[];
    };
    const hooks = generated.repos[0]?.hooks;
    expect(hooks?.find(hook => hook.id === "arc-pre-commit")).toMatchObject({
      pass_filenames: false, require_serial: true, always_run: true,
    });

  });

  it("runs the push entry even when no filenames match", async () => {
    const io = makeIO({ "/repo/.pre-commit-config.yaml": "repos: []\n" });
    await integrateHooks(detection, io.readFile, io.writeFile);
    const generated = yaml.load(io.written["/repo/.pre-commit-config.yaml"] ?? "") as {
      repos: { hooks: Record<string, unknown>[] }[];
    };
    expect(generated.repos[0]?.hooks.find(hook => hook.id === "arc-pre-push"))
      .toMatchObject({ always_run: true });
  });

  it("passes the commit message file through the generated entry", async () => {
    const io = makeIO({ "/repo/.pre-commit-config.yaml": "repos: []\n" });
    await integrateHooks(detection, io.readFile, io.writeFile);
    const generated = yaml.load(io.written["/repo/.pre-commit-config.yaml"] ?? "") as {
      repos: { hooks: Record<string, unknown>[] }[];
    };
    expect(generated.repos[0]?.hooks.find(hook => hook.id === "arc-commit-msg")).not.toHaveProperty("files");
  });

  it("lists all three installable hook event types", async () => {
    const io = makeIO({ "/repo/.pre-commit-config.yaml": "repos: []\n" });
    await integrateHooks(detection, io.readFile, io.writeFile);
    const generated = yaml.load(io.written["/repo/.pre-commit-config.yaml"] ?? "") as {
      default_install_hook_types: string[];
    };
    expect(generated.default_install_hook_types).toEqual(["pre-commit", "commit-msg", "pre-push"]);
  });

  it("keeps existing hook types and unrelated configuration when completing installation types", async () => {
    const io = makeIO({ "/repo/.pre-commit-config.yaml": [
      "default_install_hook_types: [post-checkout, pre-commit]",
      "default_stages: [pre-push]", "repos: []", "",
    ].join("\n") });
    await integrateHooks(detection, io.readFile, io.writeFile);
    expect(yaml.load(io.written["/repo/.pre-commit-config.yaml"] ?? "")).toMatchObject({
      default_install_hook_types: ["post-checkout", "pre-commit", "commit-msg", "pre-push"],
      default_stages: ["pre-push"],
    });
  });

  it("creates repos list when config has none", async () => {
    const io = makeIO({
      "/repo/.pre-commit-config.yaml": "# minimal config\n",
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    const output = io.written["/repo/.pre-commit-config.yaml"];
    expect(output).toBeDefined();
    expect(output).toContain("arc-pre-commit");
    expect(output).toContain("arc-pre-push");
    expect(output).toContain("repo: local");
  });

  it("retains argv-based message passing when the config path contains spaces", async () => {
    const spacedDetection: HookManagerResult = {
      manager: "pre-commit",
      configPath: "/repo with spaces/.pre-commit-config.yaml",
    };
    const io = makeIO({
      "/repo with spaces/.pre-commit-config.yaml": [
        "repos:",
        "  - repo: local",
        "    hooks:",
        "      - id: keep-me",
        "        entry: tool --check",
        "        language: system",
        "",
      ].join("\n"),
    });

    await integrateHooks(spacedDetection, io.readFile, io.writeFile);

    const output = io.written["/repo with spaces/.pre-commit-config.yaml"];
    expect(output).toContain("id: keep-me");
    expect(output).toContain("entry: .arc/system/.internal/githooks/commit-msg");
    expect(output).toContain("- commit-msg");
  });

  it("appends to existing local repo entry if one exists", async () => {
    const io = makeIO({
      "/repo/.pre-commit-config.yaml": [
        "repos:",
        "  - repo: local",
        "    hooks:",
        "      - id: my-custom-hook",
        "        name: My Hook",
        "        entry: scripts/check.sh",
        "        language: system",
        "        stages: [commit]",
        "",
      ].join("\n"),
    });

    await integrateHooks(detection, io.readFile, io.writeFile);

    const output = io.written["/repo/.pre-commit-config.yaml"];
    expect(output).toBeDefined();
    expect(output).toContain("arc-pre-commit");
    expect(output).toContain("arc-pre-push");
    expect(output).toContain("my-custom-hook");
  });

  it("is idempotent — does not duplicate entries on second run", async () => {
    const existing = [
      "default_install_hook_types: [pre-commit, commit-msg, pre-push]",
      "repos:",
      "  - repo: local",
      "    hooks:",
      "      - id: arc-pre-commit",
      "        name: ARC Pre-Commit",
      "        entry: .arc/system/.internal/githooks/pre-commit",
      "        language: unsupported_script",
      "        stages:",
      "          - commit",
      "        files: .",
      "      - id: arc-commit-msg",
      "        name: ARC Commit Message",
      "        entry: .arc/system/.internal/githooks/commit-msg",
      "        language: unsupported_script",
      "        stages:",
      "          - commit-msg",
      '        files: ^$',
      "      - id: arc-pre-push",
      "        name: ARC Pre-Push",
      "        entry: .arc/system/.internal/githooks/pre-push",
      "        language: unsupported_script",
      "        stages:",
      "          - pre-push",
      '        files: ^$',
      "",
    ].join("\n");
    const io = makeIO({ "/repo/.pre-commit-config.yaml": existing });

    await integrateHooks(detection, io.readFile, io.writeFile);

    expect(io.written).toEqual({});
  });
});
